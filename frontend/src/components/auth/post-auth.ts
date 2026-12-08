/** POSTs a sign-in form; a failure always comes back as a sentence to show the user. */
export async function postAuth(url: string, body: unknown, headers: Record<string, string> = {}) {
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    });
  } catch (err) {
    const slow = err instanceof DOMException && err.name === "TimeoutError";
    return {
      ok: false as const,
      status: 0,
      message: slow
        ? "The server is taking too long to answer. Try again in a moment."
        : "Could not reach the server. Check your connection and try again.",
    };
  }
  const data = (await res.json().catch(() => null)) ?? {};
  if (res.ok) return { ok: true as const, status: res.status, data };
  const said = [data.message ?? data.error].flat().filter((m) => typeof m === "string").join(" ");
  return {
    ok: false as const,
    status: res.status,
    message: res.status >= 500 ? "The server had a problem. Try again in a moment." : said || "Something went wrong. Try again.",
  };
}
