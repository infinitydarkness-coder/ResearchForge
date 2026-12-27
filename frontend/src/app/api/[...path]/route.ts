import { NextRequest } from "next/server";
import { account } from "@/lib/account-server";
const allowed =
  /^research\/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
async function proxy(
  req: NextRequest,
  ctx: { params: Promise<{ path: string[] }> },
) {
  const route = (await ctx.params).path.join("/");
  const post = req.method === "POST";
  const error = (detail: string, status: number) =>
    Response.json({ detail }, { status });
  const host = req.headers.get("host") || "";
  const mode = process.env.RESEARCHFORGE_AUTH_MODE ?? "local";
  const external = process.env.RESEARCHFORGE_ORIGIN;
  const loopback = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host);
  const origin = external || "http://" + host;
  if (
    (external
      ? mode !== "supabase" || external !== "https://" + host
      : !loopback) ||
    req.headers.get("x-researchforge") !== "web" ||
    (req.headers.get("origin") && req.headers.get("origin") !== origin)
  )
    return error("local_only", 403);
  if (Number(req.headers.get("content-length")) > 10000000)
    return error("analysis_too_large", 413);
  if (!["local", "supabase"].includes(mode))
    return error("auth_unavailable", 503);
  const auth =
    mode === "supabase" &&
    [
      "account",
      "account/login",
      "account/logout",
      "account/save",
      "account/register",
      "account/recovery",
      "account/password",
      "account/exchange",
      "account/resend",
      "account/stats",
      "account/library",
      "account/google",
    ].includes(route);
  if (
    !auth &&
    !(post
      ? route === "research" ||
        [
          "verify-citation",
          "research-gaps",
          "compare",
          "snapshots/evidence-matrix",
          "snapshots/coverage",
          "snapshots/timeline",
          "snapshots/graph",
          "reports/preview",
          "reports/export",
        ].includes(route) ||
        route === "answer" ||
        (route.endsWith("/cancel") && allowed.test(route.slice(0, -7)))
      : route === "health" ||
        route === "reports/templates" ||
        allowed.test(
          route.replace(
            /\/(evidence-matrix|timeline|coverage|graph(?:\/node\/[a-z]{3,14}-[a-f0-9]{20})?)$/,
            "",
          ),
        ))
  )
    return error("not_found", 404);
  let token = process.env.RESEARCHFORGE_LOCAL_TOKEN;
  if (mode === "supabase" && route !== "health") {
    try {
      const result = await account(req, route);
      if (typeof result !== "string") return result;
      token = result;
    } catch (e) {
      return e instanceof SyntaxError
        ? error("invalid_request", 422)
        : error("auth_unavailable", 503);
    }
  }
  if (route !== "health" && !token) return error("local_auth_disabled", 503);
  const body = post ? await req.text() : undefined;
  if (
    body &&
    body.length > (["research", "answer"].includes(route) ? 8192 : 2000000)
  )
    return error("analysis_too_large", 422);
  try {
    const base = new URL(process.env.API_BASE_URL || "http://127.0.0.1:8000");
    if (
      external
        ? base.protocol !== "https:" ||
          !(
            base.hostname.endsWith(".run.app") ||
            base.hostname.endsWith(".vercel.app")
          ) ||
          base.origin !== process.env.API_BASE_URL
        : !["localhost", "127.0.0.1", "[::1]"].includes(base.hostname) ||
          base.protocol !== "http:"
    )
      return error("local_only", 403);
    const res = await fetch(base.origin + "/api/" + route, {
      method: req.method,
      headers: {
        "Content-Type": "application/json",
        ...(route !== "health" ? { Authorization: "Bearer " + token } : {}),
      },
      body,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(
        route === "reports/export" ? 90000 : route === "answer" ? 48000 : 10000,
      ),
    });
    if (res.ok && route === "reports/export")
      return new Response(res.body, {
        headers: {
          "Content-Type":
            res.headers.get("content-type") || "application/octet-stream",
          "Content-Disposition":
            res.headers.get("content-disposition") || "attachment",
          "Cache-Control": "private, no-store",
          "X-Content-Type-Options": "nosniff",
        },
      });
    const data = await res.json();
    return Response.json(data, {
      status: res.status,
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (e) {
    return error(
      e instanceof Error && e.name === "TimeoutError" ? "timeout" : "offline",
      502,
    );
  }
}
export const maxDuration = 100;
export { proxy as GET, proxy as POST };
