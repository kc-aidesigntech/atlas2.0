import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { AtlasDatabase } from "./contracts";
import { projectOrigin, publicProjectKey } from "./transport";

export interface AtlasSupabaseConfig {
  url?: string;
  publishableKey?: string;
  allowLocalHttp?: boolean;
}

export function resolveSupabaseConfig(config: AtlasSupabaseConfig) {
  return {
    url: projectOrigin(config.url, config.allowLocalHttp),
    publishableKey: publicProjectKey(config.publishableKey),
  };
}

export function hasSupabaseConfig(config: AtlasSupabaseConfig) {
  const resolved = resolveSupabaseConfig(config);
  return Boolean(resolved.url && resolved.publishableKey);
}

export function createAtlasSupabaseClient(
  config: AtlasSupabaseConfig,
  options?: Parameters<typeof createClient<AtlasDatabase>>[2],
): SupabaseClient<AtlasDatabase> | null {
  const resolved = resolveSupabaseConfig(config);
  // Returning null (instead of throwing) lets app shells decide whether to show
  // offline/unauthenticated states before network clients are initialized.
  if (!resolved.url || !resolved.publishableKey) {
    return null;
  }
  const send = options?.global?.fetch ?? fetch;
  return createClient<AtlasDatabase>(resolved.url, resolved.publishableKey, {
    ...options,
    global: {
      ...options?.global,
      fetch: (input, init) => {
        const url = new URL(typeof input === "string" ? input : "url" in input ? input.url : input.href);
        if (url.origin !== resolved.url || url.username || url.password) {
          throw new Error("Unconfigured Supabase destination");
        }
        return send(input, { ...init, redirect: "error" });
      },
    },
  });
}
