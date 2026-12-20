/** Accept a project origin, not a path, credentials, query, or fragment. */
export function projectOrigin(value: unknown, allowLocalHttp = false): string {
  const raw = typeof value === "string" ? value.trim() : "";
  if (!/^https?:\/\/[^/@\\?#\s]+\/?$/i.test(raw)) return "";
  try {
    const url = new URL(raw);
    if (url.protocol === "https:") return url.origin;
    if (allowLocalHttp && /^http:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?\/?$/i.test(raw)) {
      return url.origin;
    }
  } catch {
    // An invalid origin leaves the client unconfigured.
  }
  return "";
}

/** Accept a publishable key or a legacy anonymous JSON Web Token (JWT), never a service credential. */
export function publicProjectKey(value: unknown): string {
  const key = typeof value === "string" ? value.trim() : "";
  if (/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)) return key;
  const parts = key.split(".");
  if (parts.length !== 3 || !parts.every((part) => /^[A-Za-z0-9_-]+$/.test(part))) return "";
  try {
    const payload = JSON.parse(atob(parts[1].replace(/-/g, "+").replace(/_/g, "/")));
    return payload.role === "anon" ? key : "";
  } catch {
    return "";
  }
}
