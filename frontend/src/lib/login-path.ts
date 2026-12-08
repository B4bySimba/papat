/** The login page, set to come back to `path` after signing in. */
export const loginPath = (path?: string | null) =>
  path && path !== "/" ? `/login?next=${encodeURIComponent(path)}` : "/login";

/** A page inside this app to go to after login; anything else lands on the dashboard. */
export function safeNext(raw: unknown) {
  try {
    const url = new URL(typeof raw === "string" ? raw : "/", "http://app.invalid");
    if (url.origin === "http://app.invalid" && url.pathname !== "/login") return url.pathname + url.search;
  } catch {}
  return "/";
}
