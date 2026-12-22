import { Router } from "express";
import { z } from "zod";

import { config } from "../config/env.js";
import { requestUser } from "../middleware/authenticate.js";
import {
  createUploadSignature,
  deleteCloudinaryAsset,
  validateUploadRequest,
  verifyUploadResult,
} from "../services/cloudinary.js";
import { createAdminSupabaseClient } from "../services/supabase.js";
import { HttpError } from "../utils/errors.js";
import { sendData } from "../utils/http.js";

export const mediaRouter = Router();

const signatureSchema = z.object({
  mime_type: z.string().min(1).max(100),
  bytes: z.number().int().positive(),
  file_name: z.string().trim().min(1).max(255),
  upload_id: z.string().uuid().optional(),
});

const uploadResultSchema = z.object({
  public_id: z.string().min(1).max(500),
  resource_type: z.enum(["image", "video"]),
  secure_url: z.string().url(),
  format: z.string().min(1).max(20),
  bytes: z.number().int().positive(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  duration: z.number().positive().max(180).optional(),
  version: z.number().int().positive(),
  signature: z.string().regex(/^[a-f0-9]{40,128}$/i),
});

mediaRouter.post("/upload-signature", async (request, response, next) => {
  try {
    const input = signatureSchema.parse(request.body);
    const { user, supabase } = requestUser(request);
    validateUploadRequest(input.mime_type, input.bytes);
    if (input.upload_id) {
      const { data: existing, error } = await supabase
        .from("media")
        .select("id")
        .eq("user_id", user.id)
        .eq("cloudinary_public_id", `users/${user.id}/uploads/${input.upload_id}`)
        .maybeSingle();
      if (error) {
        console.error("Could not verify upload retry identity.", error.message);
        throw new HttpError(500, "UPLOAD_SIGNATURE_FAILED", "Media upload could not be authorized.");
      }
      if (existing) {
        throw new HttpError(409, "MEDIA_ALREADY_REGISTERED", "This media upload has already been registered.");
      }
    }
    return sendData(
      response,
      createUploadSignature(
        user.id,
        input.mime_type,
        input.bytes,
        input.file_name,
        input.upload_id,
      ),
    );
  } catch (error) {
    next(error);
  }
});

mediaRouter.post("/complete", async (request, response, next) => {
  try {
    const input = z
      .object({
        mime_type: z.string().min(1).max(100),
        requested_bytes: z.number().int().positive(),
        result: uploadResultSchema,
      })
      .parse(request.body);
    const { user, supabase } = requestUser(request);
    const metadata = verifyUploadResult(
      user.id,
      input.mime_type,
      input.requested_bytes,
      input.result,
    );
    console.info("Cloudinary upload verified for media registration.", {
      user_id: user.id,
      cloudinary_public_id: metadata.public_id,
      resource_type: metadata.resource_type,
    });
    const adminSupabase = createAdminSupabaseClient();
    const insertPayload = {
      user_id: user.id,
      cloudinary_public_id: metadata.public_id,
      secure_url: metadata.secure_url,
      resource_type: metadata.resource_type,
      format: metadata.format,
      bytes: metadata.bytes,
      width: metadata.width,
      height: metadata.height,
      duration_seconds: metadata.duration_seconds,
    };
    console.info("Registering media in Supabase.", {
      user_id: user.id,
      cloudinary_public_id: metadata.public_id,
      resource_type: metadata.resource_type,
    });
    const { error } = await adminSupabase
      .from("media")
      .insert(insertPayload);

    const readOwnedMedia = () =>
      supabase
        .from("media")
        .select("*")
        .eq("cloudinary_public_id", insertPayload.cloudinary_public_id)
        .eq("user_id", user.id)
        .maybeSingle();

    if (error?.code === "23505") {
      const { data: existing, error: lookupError } = await readOwnedMedia();
      if (lookupError) {
        console.error("Could not verify existing media registration.", {
          user_id: user.id,
          cloudinary_public_id: insertPayload.cloudinary_public_id,
          error_code: lookupError.code,
          error_message: lookupError.message,
        });
        throw new HttpError(500, "MEDIA_REGISTER_FAILED", "Media could not be registered.");
      }
      if (existing && !existing.deleting) {
        console.info("Media registration retry returned the existing row.", {
          user_id: user.id,
          media_id: existing.id,
          cloudinary_public_id: insertPayload.cloudinary_public_id,
        });
        return sendData(response, existing);
      }
      if (existing?.deleting) {
        throw new HttpError(409, "MEDIA_DELETE_IN_PROGRESS", "This media is being deleted.");
      }
      throw new HttpError(409, "MEDIA_ALREADY_REGISTERED", "This upload is already registered.");
    }
    if (error) {
      console.error("Could not register media.", {
        user_id: user.id,
        cloudinary_public_id: insertPayload.cloudinary_public_id,
        error_code: error.code,
        error_message: error.message,
      });
      throw new HttpError(500, "MEDIA_REGISTER_FAILED", "Media could not be registered.");
    }

    console.info("Media inserted in Supabase.", {
      user_id: user.id,
      cloudinary_public_id: insertPayload.cloudinary_public_id,
      resource_type: insertPayload.resource_type,
    });
    const { data, error: readError } = await readOwnedMedia();
    if (readError || !data) {
      console.error("Media was inserted but could not be read back for its owner.", {
        user_id: user.id,
        cloudinary_public_id: insertPayload.cloudinary_public_id,
        error_code: readError?.code ?? null,
        error_message: readError?.message ?? "No owned media row was returned.",
      });
      throw new HttpError(500, "MEDIA_REGISTER_FAILED", "Media could not be registered.");
    }

    console.info("Media registered in Supabase.", {
      user_id: user.id,
      media_id: data.id,
      cloudinary_public_id: insertPayload.cloudinary_public_id,
      resource_type: insertPayload.resource_type,
    });
    return sendData(response, data, 201);
  } catch (error) {
    next(error);
  }
});

mediaRouter.get("/", async (request, response, next) => {
  try {
    const { user, supabase } = requestUser(request);
    const limit = z.coerce.number().int().min(1).max(100).default(50).parse(request.query.limit);
    const { data, error } = await supabase
      .from("media")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(limit);
    if (error) {
      console.error("Could not list media.", error.message);
      throw new HttpError(500, "MEDIA_LIST_FAILED", "Media could not be loaded.");
    }
    return sendData(response, data);
  } catch (error) {
    next(error);
  }
});

mediaRouter.delete("/:id", async (request, response, next) => {
  try {
    const id = z.string().uuid().parse(request.params.id);
    const { supabase } = requestUser(request);
    const { data: reservation, error: reserveError } = await supabase.rpc(
      "reserve_media_delete",
      { p_media_id: id },
    );
    if (reserveError) {
      if (reserveError.code === "P0002") {
        throw new HttpError(404, "MEDIA_NOT_FOUND", "Media not found.");
      }
      if (reserveError.code === "23503") {
        throw new HttpError(
          409,
          "MEDIA_IN_USE",
          "Remove this media from its posts before deleting it.",
        );
      }
      console.error("Could not reserve media for deletion.", reserveError.message);
      throw new HttpError(500, "MEDIA_DELETE_FAILED", "Media could not be deleted.");
    }

    const media = Array.isArray(reservation) ? reservation[0] : null;
    if (
      !media ||
      (media.resource_type !== "image" && media.resource_type !== "video")
    ) {
      throw new HttpError(500, "MEDIA_DELETE_FAILED", "Media could not be deleted.");
    }

    try {
      await deleteCloudinaryAsset(media.cloudinary_public_id, media.resource_type);
    } catch (error) {
      const { error: releaseError } = await supabase.rpc("release_media_delete", {
        p_media_id: id,
      });
      if (releaseError) {
        console.error("Could not release the media deletion reservation.", releaseError.message);
      }
      throw error;
    }

    const { data: deleted, error: completeError } = await supabase.rpc(
      "complete_media_delete",
      { p_media_id: id },
    );
    if (completeError || deleted !== true) {
      console.error(
        "Cloudinary media was removed but database registration could not be completed.",
        completeError?.message ?? "No media row was deleted.",
      );
      throw new HttpError(500, "MEDIA_DELETE_FAILED", "Media deletion could not be completed.");
    }
    return response.status(204).end();
  } catch (error) {
    next(error);
  }
});
