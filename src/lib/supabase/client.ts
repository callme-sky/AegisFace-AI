import { createBrowserClient } from "@supabase/ssr";

function cleanEnv(value: string | undefined): string {
  return (value || "").trim().replace(/^['"]|['"]$/g, "");
}

export function createClient() {
  const supabaseUrl =
    cleanEnv(process.env.NEXT_PUBLIC_SUPABASE_URL).replace(/\/+$/, "") ||
    "https://placeholder.supabase.co";
  const supabaseAnonKey =
    cleanEnv(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) ||
    cleanEnv(process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) ||
    "placeholder-anon-key";

  return createBrowserClient(supabaseUrl, supabaseAnonKey);
}
