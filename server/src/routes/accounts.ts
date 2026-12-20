import { Router } from "express";

import { requestUser } from "../middleware/authenticate.js";
import { HttpError } from "../utils/errors.js";
import { sendData } from "../utils/http.js";

export const accountsRouter = Router();

accountsRouter.get("/", async (request, response, next) => {
  try {
    const { user, supabase } = requestUser(request);
    const { data, error } = await supabase
      .from("social_accounts")
      .select("id, platform, account_id, handle, display_name, is_mock")
      .eq("user_id", user.id)
      .order("created_at", { ascending: true });
    if (error) {
      console.error("Could not list social accounts.", error.message);
      throw new HttpError(500, "ACCOUNT_LIST_FAILED", "Connected accounts could not be loaded.");
    }
    return sendData(response, data);
  } catch (error) {
    next(error);
  }
});

accountsRouter.post("/mock-connect", async (request, response, next) => {
  try {
    if (process.env.NODE_ENV === "production") {
      throw new HttpError(404, "NOT_FOUND", "No route for this request.");
    }
    const { user, supabase } = requestUser(request);
    const accounts = [
      {
        user_id: user.id,
        platform: "instagram",
        account_id: "demo-instagram",
        handle: "@socialstudio.demo",
        display_name: "Social Studio Demo",
        is_mock: true,
      },
      {
        user_id: user.id,
        platform: "linkedin",
        account_id: "demo-linkedin",
        handle: "Social Studio",
        display_name: "Social Studio Demo",
        is_mock: true,
      },
      {
        user_id: user.id,
        platform: "tiktok",
        account_id: "demo-tiktok",
        handle: "@socialstudio",
        display_name: "Social Studio Demo",
        is_mock: true,
      },
    ];
    const { data: existing, error: existingError } = await supabase
      .from("social_accounts")
      .select("id, platform, account_id, handle, display_name, is_mock")
      .eq("user_id", user.id)
      .in("account_id", accounts.map((account) => account.account_id));
    if (existingError) {
      console.error("Could not check existing demo accounts.", existingError.message);
      throw new HttpError(500, "ACCOUNT_CONNECT_FAILED", "Demo accounts could not be connected.");
    }

    const existingIds = new Set((existing ?? []).map((account) => account.account_id));
    const missing = accounts.filter((account) => !existingIds.has(account.account_id));
    if (!missing.length) return sendData(response, existing);

    const { data: added, error } = await supabase
      .from("social_accounts")
      .insert(missing)
      .select("id, platform, account_id, handle, display_name, is_mock");
    if (error) {
      if (error.code === "23505") {
        const { data: current, error: refreshError } = await supabase
          .from("social_accounts")
          .select("id, platform, account_id, handle, display_name, is_mock")
          .eq("user_id", user.id)
          .in("account_id", accounts.map((account) => account.account_id));
        if (!refreshError && current?.length === accounts.length) {
          return sendData(response, current);
        }
      }
      console.error("Could not create demo social accounts.", error.message);
      throw new HttpError(500, "ACCOUNT_CONNECT_FAILED", "Demo accounts could not be connected.");
    }
    return sendData(response, [...(existing ?? []), ...(added ?? [])], 201);
  } catch (error) {
    next(error);
  }
});
