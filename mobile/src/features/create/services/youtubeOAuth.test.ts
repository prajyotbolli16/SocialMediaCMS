import { describe, expect, it, vi } from "vitest";

import {
  awaitYoutubeOAuthSession,
  createYoutubeOAuthCallbackGate,
  createYoutubeOAuthRedirectUri,
  isYoutubeOAuthExpoGo,
  parseYoutubeOAuthCallback,
} from "./youtubeOAuth";

describe("YouTube OAuth runtime detection", () => {
  it("recognizes Expo Go config when ownership is null and execution is reported as bare", () => {
    expect(
      isYoutubeOAuthExpoGo({
        appOwnership: null,
        executionEnvironment: "bare",
        expoGoConfig: {
          developer: {
            projectRoot: "mobile",
            tool: "expo-cli",
          },
        },
      }),
    ).toBe(true);
  });

  it("recognizes Expo Go ownership and developer markers", () => {
    expect(isYoutubeOAuthExpoGo({ appOwnership: "expo" })).toBe(true);
    expect(isYoutubeOAuthExpoGo({ expoVersion: "58.0.0" })).toBe(true);
    expect(isYoutubeOAuthExpoGo({ expoGoConfig: { developer: true } })).toBe(true);
  });

  it("does not mistake an installed app for Expo Go", () => {
    expect(
      isYoutubeOAuthExpoGo({
        appOwnership: null,
        expoVersion: null,
        executionEnvironment: "bare",
        expoGoConfig: null,
      }),
    ).toBe(false);
  });
});

describe("YouTube OAuth redirect URI selection", () => {
  const expoGoInitialUrl = "exp://192.168.1.26:8081";
  const expoGoUri = "exp://192.168.1.26:8081/--/create";
  const customSchemeUri = "socialmediacms://create";

  it("uses the current Expo Go host and route without falling back to the app scheme", () => {
    const redirectUri = createYoutubeOAuthRedirectUri(true, customSchemeUri, expoGoInitialUrl);

    expect(redirectUri).toBe(expoGoUri);
    expect(redirectUri).not.toBe("exp://create");
  });

  it("uses the registered custom scheme in an installed build", () => {
    expect(createYoutubeOAuthRedirectUri(false, customSchemeUri, null)).toBe(customSchemeUri);
  });

  it("does not fall back to the installed scheme when Expo Go has no initial host URL", () => {
    expect(() =>
      createYoutubeOAuthRedirectUri(true, customSchemeUri, null),
    ).toThrow("The Expo Go development URL is unavailable.");
  });
});

describe("YouTube OAuth browser session", () => {
  it.each([
    ["socialmediacms://create?connected=1", "connected"],
    ["exp://192.168.1.23:8081/--/create?connected=1", "connected"],
    ["exp://192.168.1.23:8081/--/create?error=connection_failed", "error"],
  ] as const)("waits for the browser return and handles %s", async (callbackUrl, expected) => {
    const authorizationUrl = "https://accounts.google.com/o/oauth2/auth";
    const redirectUri = "exp://192.168.1.23:8081/--/create";
    const openSession = vi.fn(async (_url: string, _redirectUri: string) => ({
      type: "success",
      url: callbackUrl,
    }));
    const onCallback = vi.fn();

    const returned = await awaitYoutubeOAuthSession(
      authorizationUrl,
      redirectUri,
      openSession,
      onCallback,
    );

    expect(returned).toBe("callback");
    expect(openSession).toHaveBeenCalledWith(authorizationUrl, redirectUri);
    expect(onCallback).toHaveBeenCalledWith(callbackUrl);
    expect(parseYoutubeOAuthCallback(callbackUrl)).toBe(expected);
  });

  it("does not resolve the callback before the awaited browser session completes", async () => {
    const callbackUrl = "exp://192.168.1.23:8081/--/create?connected=1";
    let finishSession: ((result: { type: string; url?: string }) => void) | undefined;
    const openSession = vi.fn(
      () =>
        new Promise<{ type: string; url?: string }>((resolve) => {
          finishSession = resolve;
        }),
    );
    const onCallback = vi.fn();
    const pending = awaitYoutubeOAuthSession(
      "https://accounts.google.com/o/oauth2/auth",
      "exp://192.168.1.23:8081/--/create",
      openSession,
      onCallback,
    );

    expect(onCallback).not.toHaveBeenCalled();
    finishSession?.({ type: "success", url: callbackUrl });
    await expect(pending).resolves.toBe("callback");
    expect(onCallback).toHaveBeenCalledWith(callbackUrl);
  });

  it("reports cancellation when the browser session is cancelled", async () => {
    const onCallback = vi.fn();

    const returned = await awaitYoutubeOAuthSession(
      "https://accounts.google.com/o/oauth2/auth",
      "socialmediacms://create",
      async () => ({ type: "cancel" }),
      onCallback,
    );

    expect(returned).toBe("cancelled");
    expect(onCallback).not.toHaveBeenCalled();
  });

  it("reports Android browser dismissal separately from cancellation", async () => {
    const returned = await awaitYoutubeOAuthSession(
      "https://accounts.google.com/o/oauth2/auth",
      "socialmediacms://create",
      async () => ({ type: "dismiss" }),
      vi.fn(),
    );

    expect(returned).toBe("dismissed");
  });
});

describe("YouTube OAuth callback de-duplication", () => {
  it("processes one success across the browser result and deep-link event", () => {
    const onCallback = vi.fn();
    const gate = createYoutubeOAuthCallbackGate(onCallback);

    expect(gate.handle("socialmediacms://create?connected=1")).toBe(true);
    expect(gate.handle("socialmediacms://create?connected=1&source=browser")).toBe(false);
    expect(gate.isHandled()).toBe(true);
    expect(onCallback).toHaveBeenCalledTimes(1);
    expect(onCallback).toHaveBeenCalledWith("connected");
  });

  it("resets for a later explicit connection attempt", () => {
    const onCallback = vi.fn();
    const gate = createYoutubeOAuthCallbackGate(onCallback);

    expect(gate.handle("socialmediacms://create?connected=1")).toBe(true);
    gate.reset();
    expect(gate.handle("socialmediacms://create?connected=1")).toBe(true);
    expect(onCallback).toHaveBeenCalledTimes(2);
  });

  it("does not consume unrelated deep links", () => {
    const gate = createYoutubeOAuthCallbackGate(vi.fn());

    expect(gate.handle("socialmediacms://settings?connected=1")).toBe(false);
    expect(gate.isHandled()).toBe(false);
  });
});

describe("YouTube OAuth deep-link callback", () => {
  it.each([
    "socialmediacms://create?connected=1",
    "exp://192.168.1.23:8081/--/create?connected=1",
  ])("recognizes a successful callback at %s", (url) => {
    expect(parseYoutubeOAuthCallback(url)).toBe("connected");
  });

  it.each([
    "socialmediacms://create?error=connection_failed",
    "exp://192.168.1.23:8081/--/create?error=access_denied",
  ])("recognizes a failed callback at %s", (url) => {
    expect(parseYoutubeOAuthCallback(url)).toBe("error");
  });

  it("ignores URLs outside the create deep link", () => {
    expect(parseYoutubeOAuthCallback("https://example.test/create?connected=1")).toBeNull();
    expect(parseYoutubeOAuthCallback("exp://192.168.1.23:8081/--/settings?connected=1")).toBeNull();
  });
});
