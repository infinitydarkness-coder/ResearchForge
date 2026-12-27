import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import type { NextRequest } from "next/server";

function reply(data: object, status = 200) {
  return Response.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
}
export async function account(
  req: NextRequest,
  route: string,
): Promise<Response | string> {
  const url = process.env.SUPABASE_URL || "",
    key = process.env.SUPABASE_PUBLISHABLE_KEY || "";
  if (
    !/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url) ||
    !key.startsWith("sb_publishable_")
  )
    return reply({ detail: "auth_unavailable" }, 503);
  const jar = await cookies();
  const db = createServerClient(url, key, {
    cookies: {
      getAll: () => jar.getAll(),
      setAll: (items) => {
        for (const { name, value, options } of items)
          jar.set(name, value, {
            ...options,
            httpOnly: true,
            sameSite: "lax",
            secure:
              !!process.env.RESEARCHFORGE_ORIGIN ||
              req.nextUrl.protocol === "https:",
          });
      },
    },
  });
  const post = req.method === "POST";
  const invalid = () => reply({ detail: "invalid_request" }, 422);
  const redirectTo =
    (process.env.RESEARCHFORGE_ORIGIN || "http://" + req.headers.get("host")) +
    "/";
  if (post && route === "account/google" && process.env.RF_GOOGLE === "true") {
    const { data, error } = await db.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo, skipBrowserRedirect: true },
    });
    if (error || !data.url || new URL(data.url).origin !== url)
      return reply({ detail: "auth_unavailable" }, 503);
    return reply({ url: data.url });
  }
  if (
    post &&
    [
      "account/register",
      "account/recovery",
      "account/exchange",
      "account/resend",
      "account/password",
    ].includes(route)
  ) {
    const raw = await req.text();
    if (raw.length > 2048) return invalid();
    const body = JSON.parse(raw);
    const { email, password, code } = body || {};
    if (route === "account/exchange") {
      if (typeof code !== "string" || !code) return invalid();
      const { data, error } = await db.auth.exchangeCodeForSession(code);
      return error
        ? reply({ detail: "expired_link" }, 400)
        : reply({
            recovery:
              ("redirectType" in data && data.redirectType === "recovery") ||
              jar.get("rf-recovery")?.value === "pending",
          });
    }
    if (
      route !== "account/password" &&
      (typeof email !== "string" || email.length > 254)
    )
      return invalid();
    if (route === "account/password" || route === "account/register") {
      if (
        typeof password !== "string" ||
        password.length < 12 ||
        password.length > 128
      )
        return invalid();
    }
    if (route === "account/password" && !(await db.auth.getUser()).data.user)
      return reply({ detail: "sign_in_required" }, 401);
    const { error } =
      route === "account/recovery"
        ? await db.auth.resetPasswordForEmail(email, { redirectTo })
        : route === "account/register"
          ? await db.auth.signUp({
              email,
              password,
              options: { emailRedirectTo: redirectTo },
            })
          : route === "account/resend"
            ? await db.auth.resend({
                type: "signup",
                email,
                options: { emailRedirectTo: redirectTo },
              })
            : await db.auth.updateUser({ password });
    if (error)
      return reply(
        {
          detail: error.status === 429 ? "rate_limited" : "auth_request_failed",
        },
        400,
      );
    if (route === "account/recovery")
      jar.set("rf-recovery", "pending", {
        httpOnly: true,
        secure: !!process.env.RESEARCHFORGE_ORIGIN,
        sameSite: "lax",
        path: "/",
        maxAge: 3600,
      });
    else jar.delete("rf-recovery");
    return reply({ ok: true });
  }
  if (post && route === "account/login") {
    const raw = await req.text();
    if (raw.length > 2048) return invalid();
    const body = JSON.parse(raw);
    if (typeof body?.email !== "string" || typeof body.password !== "string")
      return invalid();
    const { error } = await db.auth.signInWithPassword({
      email: body.email,
      password: body.password,
    });
    return error
      ? reply(
          {
            detail:
              error.code === "email_not_confirmed"
                ? "verify_email"
                : "sign_in_required",
          },
          401,
        )
      : reply({ ok: true });
  }
  if (post && route === "account/logout") {
    const { error } = await db.auth.signOut({ scope: "local" });
    return error
      ? reply({ detail: "auth_unavailable" }, 503)
      : reply({ ok: true });
  }
  const {
    data: { user },
    error,
  } = await db.auth.getUser();
  if (error && error.status && error.status >= 500)
    return reply({ detail: "auth_unavailable" }, 503);
  if (!user || user.is_anonymous)
    return reply({ detail: "sign_in_required" }, 401);
  if (!post && route === "account/stats") {
    const { data, error } = await db.rpc("rf_stats");
    return error ? reply({ detail: "sync_failed" }, 503) : reply(data);
  }
  if (!post && route === "account/library") {
    const { data, error } = await db
      .from("reports")
      .select("id,created_at,payload")
      .order("created_at", { ascending: false })
      .limit(10);
    return error
      ? reply({ detail: "sync_failed" }, 503)
      : reply({ reports: data });
  }
  if (!post && route === "account") {
    const { data, error } = await db.rpc("rf_read");
    if (
      error ||
      !Array.isArray(data?.sessions) ||
      !data.sessions.every(
        (s: {
          id?: string;
          request?: { question?: string };
          answers?: unknown[];
          result?: { findings?: unknown[]; sources?: unknown[] };
        }) =>
          typeof s?.id === "string" &&
          typeof s.request?.question === "string" &&
          Array.isArray(s.answers) &&
          (!s.result ||
            (Array.isArray(s.result.findings) &&
              Array.isArray(s.result.sources))),
      )
    )
      return reply({ detail: "sync_failed" }, 503);
    return reply({ id: user.id, email: user.email, ...data });
  }
  if (post && route === "account/save") {
    const raw = await req.text();
    if (raw.length > 10000000) return invalid();
    const body = JSON.parse(raw);
    if (body?.id !== user.id) return reply({ detail: "account_changed" }, 409);
    if (
      !Array.isArray(body.sessions) ||
      !Number.isSafeInteger(body.revision) ||
      !body.preferences
    )
      return invalid();
    const { data, error } = await db.rpc("rf_save", {
      expected: body.revision,
      preferences: body.preferences,
      sessions: body.sessions,
    });
    return error
      ? reply(
          {
            detail:
              error.message === "stale_workspace"
                ? "account_changed"
                : "sync_failed",
          },
          409,
        )
      : reply({ revision: data });
  }
  if (route.startsWith("account")) return reply({ detail: "not_found" }, 404);
  const session = (await db.auth.getSession()).data.session;
  return session?.user.id === user.id
    ? session.access_token
    : reply({ detail: "sign_in_required" }, 401);
}
