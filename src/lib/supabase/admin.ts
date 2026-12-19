import { createClient, type SupabaseClient } from "@supabase/supabase-js";

function normalizeEnvValue(value: string | undefined): string {
  return (value || "").trim().replace(/^['"]|['"]$/g, "");
}

function decodeJwtPayload(token: string): Record<string, unknown> | null {
  const parts = token.split(".");
  if (parts.length !== 3 || !parts[1]) return null;
  try {
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const json = Buffer.from(base64, "base64").toString("utf8");
    return JSON.parse(json) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export function validateAdminSupabaseConfig(): {
  ok: boolean;
  supabaseUrl?: string;
  serviceRoleKey?: string;
  error?: string;
} {
  if (typeof window !== "undefined") {
    return {
      ok: false,
      error: "Supabase admin client must only be initialized on the server.",
    };
  }

  const supabaseUrl = normalizeEnvValue(process.env.NEXT_PUBLIC_SUPABASE_URL).replace(
    /\/+$/,
    ""
  );
  const serviceRoleKey = normalizeEnvValue(process.env.SUPABASE_SERVICE_ROLE_KEY);

  if (!supabaseUrl || /\[PROJECT_REF\]|placeholder/i.test(supabaseUrl)) {
    return {
      ok: false,
      error: "NEXT_PUBLIC_SUPABASE_URL is missing or invalid in the server environment.",
    };
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(supabaseUrl);
  } catch {
    return {
      ok: false,
      error: "NEXT_PUBLIC_SUPABASE_URL is not a valid URL.",
    };
  }

  if (!serviceRoleKey || /your-secret-key|placeholder/i.test(serviceRoleKey)) {
    return {
      ok: false,
      error:
        "Server account provisioning requires SUPABASE_SERVICE_ROLE_KEY to be configured.",
    };
  }

  if (serviceRoleKey.startsWith("sb_publishable_")) {
    return {
      ok: false,
      error:
        "SUPABASE_SERVICE_ROLE_KEY is set to a publishable key (sb_publishable_...). Configure the Supabase Secret key (sb_secret_...) or service_role JWT instead.",
    };
  }

  const jwtPayload = decodeJwtPayload(serviceRoleKey);
  if (jwtPayload) {
    if (jwtPayload.role && jwtPayload.role !== "service_role") {
      return {
        ok: false,
        error: `SUPABASE_SERVICE_ROLE_KEY has JWT role "${String(jwtPayload.role)}" instead of "service_role".`,
      };
    }
    const urlProjectRef = parsedUrl.hostname.split(".")[0];
    if (
      typeof jwtPayload.ref === "string" &&
      urlProjectRef &&
      jwtPayload.ref !== urlProjectRef
    ) {
      return {
        ok: false,
        error:
          "SUPABASE_SERVICE_ROLE_KEY belongs to a different Supabase project than NEXT_PUBLIC_SUPABASE_URL.",
      };
    }
  }

  return { ok: true, supabaseUrl, serviceRoleKey };
}

/**
 * Creates a server-only Supabase client initialized with the Service Role Key.
 * MUST NEVER be imported into client components or exposed to the browser.
 */
export function createAdminClient(): SupabaseClient | null {
  const cfg = validateAdminSupabaseConfig();
  if (!cfg.ok || !cfg.supabaseUrl || !cfg.serviceRoleKey) {
    return null;
  }

  return createClient(cfg.supabaseUrl, cfg.serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

export function getAdminClientOrError():
  | { client: SupabaseClient; error: null }
  | { client: null; error: string } {
  const cfg = validateAdminSupabaseConfig();
  if (!cfg.ok || !cfg.supabaseUrl || !cfg.serviceRoleKey) {
    return {
      client: null,
      error:
        cfg.error ??
        "Server account provisioning requires SUPABASE_SERVICE_ROLE_KEY to be configured.",
    };
  }

  return {
    client: createClient(cfg.supabaseUrl, cfg.serviceRoleKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    }),
    error: null,
  };
}
