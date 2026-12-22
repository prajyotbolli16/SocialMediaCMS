import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  platform: "web",
  nativeUri: "",
  nativeUpload: vi.fn(),
  responseStatus: 200,
  responseBody: "",
  requestUrl: "",
  formData: null as FormData | null,
}));

vi.mock("react-native", () => ({
  Platform: {
    get OS() {
      return mocks.platform;
    },
  },
}));

vi.mock("expo-file-system", () => ({
  File: class {
    uri: string;
    exists = true;
    size = 8;

    constructor(uri: string) {
      this.uri = uri;
      mocks.nativeUri = uri;
    }

    upload(url: string, options: unknown) {
      return mocks.nativeUpload(url, options);
    }
  },
  UploadType: { MULTIPART: 1 },
}));

import { UploadType } from "expo-file-system";
import { uploadToCloudinary } from "./cloudinaryUpload";

type TestMedia = {
  fileName: string;
  mimeType: string;
  resourceType: "image" | "video";
  format: string;
};

const mediaCases: TestMedia[] = [
  { fileName: "photo.jpg", mimeType: "image/jpeg", resourceType: "image", format: "jpg" },
  { fileName: "photo.png", mimeType: "image/png", resourceType: "image", format: "png" },
  { fileName: "clip.mp4", mimeType: "video/mp4", resourceType: "video", format: "mp4" },
];

function authorization(media: TestMedia) {
  return {
    upload_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    api_key: "test-api-key",
    cloud_name: "test-cloud",
    resource_type: media.resourceType,
    timestamp: 1_800_000_000,
    public_id: `users/test/uploads/${media.fileName}`,
    upload_preset: `signed-${media.resourceType}s`,
    filename_override: media.fileName,
    overwrite: true,
    unique_filename: false,
    signature: "a".repeat(40),
  } as const;
}

function responseBody(media: TestMedia) {
  return JSON.stringify({
    public_id: `users/test/uploads/${media.fileName}`,
    resource_type: media.resourceType,
    secure_url: `https://res.cloudinary.com/test-cloud/${media.resourceType}/upload/v1/${media.fileName}`,
    format: media.format,
    bytes: 8,
    width: 10,
    height: 10,
    version: 1,
    signature: "b".repeat(40),
  });
}

class MockXhr {
  upload: {
    onprogress: ((event: ProgressEvent) => void) | null;
  } = { onprogress: null };
  onload: (() => void) | null = null;
  onerror: ((event: ProgressEvent) => void) | null = null;
  ontimeout: (() => void) | null = null;
  onabort: (() => void) | null = null;
  timeout = 0;
  status = 200;
  readyState = 4;
  responseText = "";

  open(_method: string, url: string) {
    mocks.requestUrl = url;
  }

  send(body: unknown) {
    mocks.formData = body as FormData;
    this.status = mocks.responseStatus;
    this.responseText = mocks.responseBody;
    this.upload.onprogress?.({
      lengthComputable: true,
      loaded: 50,
      total: 100,
      type: "progress",
    } as ProgressEvent);
    this.onload?.();
  }
}

beforeEach(() => {
  mocks.platform = "web";
  mocks.nativeUri = "";
  mocks.nativeUpload.mockReset();
  mocks.responseStatus = 200;
  mocks.responseBody = "";
  mocks.requestUrl = "";
  mocks.formData = null;
  vi.stubGlobal("XMLHttpRequest", MockXhr);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Cloudinary browser uploads", () => {
  it.each(mediaCases)("sends $mimeType as a real Blob with its filename", async (media) => {
    mocks.responseBody = responseBody(media);
    const selectedFile = new File(["media"], media.fileName, { type: media.mimeType });
    const progress: number[] = [];

    await uploadToCloudinary(
      {
        uri: "blob:picker-selection",
        fileName: media.fileName,
        mimeType: media.mimeType,
        webFile: selectedFile,
      },
      authorization(media),
      (value) => progress.push(value),
    );

    const uploadedFile = mocks.formData?.get("file");
    expect(uploadedFile).toBeInstanceOf(Blob);
    expect((uploadedFile as File).name).toBe(media.fileName);
    expect((uploadedFile as Blob).type).toBe(media.mimeType);
    expect(mocks.formData?.get("filename_override")).toBe(media.fileName);
    expect(mocks.requestUrl).toBe(
      `https://api.cloudinary.com/v1_1/test-cloud/${media.resourceType}/upload`,
    );
    expect(progress).toEqual([50, 100]);
  });

  it("reports Cloudinary HTTP errors instead of a generic network failure", async () => {
    const media = mediaCases[0];
    mocks.responseStatus = 400;
    mocks.responseBody = JSON.stringify({ error: { message: "Invalid upload preset" } });

    await expect(
      uploadToCloudinary(
        {
          uri: "blob:picker-selection",
          fileName: media.fileName,
          mimeType: media.mimeType,
          webFile: new File(["media"], media.fileName, { type: media.mimeType }),
        },
        authorization(media),
        () => {},
      ),
    ).rejects.toThrow("Cloudinary returned HTTP 400: Invalid upload preset");
  });

  it("rejects a URI string when the browser picker did not provide a Blob", async () => {
    const media = mediaCases[0];

    await expect(
      uploadToCloudinary(
        {
          uri: "file:///photo.jpg",
          fileName: media.fileName,
          mimeType: media.mimeType,
        },
        authorization(media),
        () => {},
      ),
    ).rejects.toThrow("did not provide a file object or a readable blob URL");
  });

  it("converts a browser blob URL when the picker File is unavailable", async () => {
    const media = mediaCases[1];
    mocks.responseBody = responseBody(media);
    const blob = new Blob(["media"], { type: media.mimeType });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        blob: async () => blob,
      }),
    );

    await uploadToCloudinary(
      {
        uri: "blob:picker-selection",
        fileName: media.fileName,
        mimeType: media.mimeType,
      },
      authorization(media),
      () => {},
    );

    expect(mocks.formData?.get("file")).toBeInstanceOf(Blob);
    expect((mocks.formData?.get("file") as Blob).type).toBe(media.mimeType);
  });
});

describe("Cloudinary native uploads", () => {
  it.each(mediaCases)("uploads $mimeType from its native file URI", async (media) => {
    mocks.platform = "android";
    mocks.responseBody = responseBody(media);
    mocks.nativeUpload.mockImplementation(
      async (url: string, options: {
        uploadType: number;
        fieldName: string;
        mimeType: string;
        parameters: Record<string, string>;
        onProgress: (progress: { bytesSent: number; totalBytes: number }) => void;
      }) => {
        options.onProgress({ bytesSent: 50, totalBytes: 100 });
        return { status: 200, body: mocks.responseBody, headers: {} };
      },
    );
    const nativeUri = `file:///data/user/0/app/cache/${media.fileName}`;
    const progress: number[] = [];

    await uploadToCloudinary(
      { uri: nativeUri, fileName: media.fileName, mimeType: media.mimeType },
      authorization(media),
      (value) => progress.push(value),
    );

    expect(mocks.nativeUri).toBe(nativeUri);
    expect(mocks.nativeUpload).toHaveBeenCalledWith(
      `https://api.cloudinary.com/v1_1/test-cloud/${media.resourceType}/upload`,
      expect.objectContaining({
        uploadType: UploadType.MULTIPART,
        fieldName: "file",
        mimeType: media.mimeType,
        parameters: expect.objectContaining({
          api_key: "test-api-key",
          signature: "a".repeat(40),
          filename_override: media.fileName,
        }),
      }),
    );
    expect(progress).toEqual([50, 100]);
  });

  it("surfaces the native network exception without logging credentials", async () => {
    mocks.platform = "android";
    const media = mediaCases[0];
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    mocks.nativeUpload.mockRejectedValue(new Error("Network request failed: connection reset"));

    await expect(
      uploadToCloudinary(
        { uri: "file:///cache/photo.jpg", fileName: media.fileName, mimeType: media.mimeType },
        authorization(media),
        () => {},
      ),
    ).rejects.toThrow("Native upload failed: Network request failed: connection reset");

    expect(warn).toHaveBeenCalledWith(
      "Native Cloudinary upload failed.",
      expect.objectContaining({
        error_message: "Network request failed: connection reset",
        resource_type: "image",
      }),
    );
    expect(JSON.stringify(warn.mock.calls)).not.toContain("test-api-key");
    warn.mockRestore();
  });
});
