import { createClient } from "@supabase/supabase-js";

import { config } from "../config/env.js";

export function createAdminSupabaseClient() {
  return createClient(config.supabaseUrl, config.supabaseServiceRoleKey, {
    auth: {
      autoRefreshToken: false,
      detectSessionInUrl: false,
      persistSession: false,
    },
  });
}
