const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json; charset=utf-8",
};
const json = (body: unknown, status = 200, extra: Record<string,string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, ...extra } });
async function proxyBibleLexicon(path: string, apiKey: string) {
  try {
    const upstream = await fetch(`https://biblelexicon.com.br${path}`, {
      headers: { "X-API-Key": apiKey, "Accept": "application/json" },
    });
    const body = await upstream.text();
    const headers: Record<string,string> = {};
    const retryAfter = upstream.headers.get("Retry-After");
    if (retryAfter) headers["Retry-After"] = retryAfter;
    return new Response(body, { status: upstream.status, headers: { ...corsHeaders, ...headers, "Content-Type": upstream.headers.get("Content-Type") || "application/json; charset=utf-8" } });
  } catch {
    return json({ error: "BibleLexicon is temporarily unavailable" }, 502);
  }
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
  // The Supabase gateway validates the signed-in user's JWT; the BibleLexicon
  // key remains server-side and is never returned to the caller.
  if (!request.headers.get("apikey")) return json({ error: "Supabase API key required" }, 401);
  let input: { version?: unknown; book?: unknown; chapter?: unknown };
  try { input = await request.json(); } catch { return json({ error: "Invalid JSON body" }, 400); }
  const apiKey = Deno.env.get("BIBLELEXICON_API_KEY");
  if (!apiKey) return json({ error: "BIBLELEXICON_API_KEY não está configurada no Supabase." }, 503);
  const book = typeof input.book === "string" ? input.book.trim() : "";
  const chapter = Number(input.chapter);
  const version = input.version === "ara" ? "ra" : input.version === "naa" ? "naa" : "";
  if (!version || !/^[\p{L}\p{N} ._-]{1,40}$/u.test(book) || !Number.isInteger(chapter) || chapter < 1 || chapter > 150) {
    return json({ error: "Invalid Bible reference" }, 400);
  }

  const path = `/api/v1/bibles/${version}/${encodeURIComponent(book)}/${chapter}`;
  return proxyBibleLexicon(path, apiKey);
});
