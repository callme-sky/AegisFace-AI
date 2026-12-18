import { createClient } from "@supabase/supabase-js";

/**
 * Creates a server-only Supabase client initialized with the Service Role Key.
 * MUST NEVER be imported into client components or exposed to the browser.
 */
export function createAdminClient() {
  const supabaseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || "")
    .trim()
    .replace(/^['"]|['"]$/g, "");
  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || "")
    .trim()
    .replace(/^['"]|['"]$/g, "");

  if (
    !supabaseUrl ||
    !serviceRoleKey ||
    serviceRoleKey.startsWith("sb_publishable_")
  ) {
    return null;
  }

  return createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
