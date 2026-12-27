export type Depth = "lite" | "standard" | "deep" | "exhaustive";
export type Inquiry = {
  question: string;
  depth: Depth;
  freshness?: "day" | "week" | "month" | "year";
};
export type Passage = { text: string; origin: string };
export type Source = {
  id: number;
  url: string;
  title: string | null;
  page_age?: string;
  extraction: string;
  passages: Passage[];
};
export type Match = { source_id: number; passage: Passage; relation: string };
export type Claim = {
  text: string;
  source_ids: number[];
  unresolved: number[];
  status: string;
  conflicting: boolean;
  matches: Match[];
};
export type Report = {
  sources: Source[];
  findings: Claim[];
  limitations: Claim[];
  candidate_gaps: Claim[];
  conflicts: Claim[];
  warnings: string[];
  disagreements: {
    finding_index: number;
    supporting: Match;
    opposing: Match;
  }[];
};
export const stages = [
  "queued",
  "searching",
  "extracting",
  "analyzing",
  "verifying",
  "completed",
] as const;
export type Job = {
  id: string;
  request: Inquiry;
  stage: (typeof stages)[number] | "failed" | "cancelled";
  progress: number;
  result: Report | null;
  error: string | null;
  plan: { steps: string[]; intent: string };
};
export type Session = Job & {
  time: number;
  name?: string;
  answers: { question: string; report: Report }[];
};
export const running = (j: Job) =>
  !["completed", "failed", "cancelled"].includes(j.stage);
const messages: Record<string, string> = {
  sign_in_required: "Sign in with a valid account to continue.",
  auth_unavailable:
    "The account service is unavailable. Check the server configuration.",
  account_changed:
    "The account or workspace changed. Reload to see the saved version. Your changes have not been saved.",
  interrupted:
    "The worker stopped before completion. Restart the search when ready.",
  auth_request_failed:
    "Account request declined. Check your email address and password or try again later.",
  expired_link:
    "The link has expired or was opened in a different browser. Request a new link.",
  verify_email: "Verify your email before signing in.",
  sync_failed:
    "Could not sync your workspace. Check your connection and database setup.",
  invalid_section: "Select sections available for this template.",
  invalid_source: "A selected source has an invalid URL or identifier.",
  analysis_too_large:
    "Evidence exceeds the analysis limit. Select fewer sources or a smaller session.",
  too_many_clauses: "Choose a shorter claim with at most 32 clauses.",
  job_not_ready: "Research is still running. Retry after the session finishes.",
  select_two_to_five: "Choose two to five distinct sources.",
  offline: "Cannot reach the research service. Check that FastAPI is running.",
  timeout: "The request timed out. Check the session before retrying.",
  paid_disabled:
    "Live research is disabled. No credits were used. Enable paid access only after approving a budget.",
  local_only: "Open the app on localhost to use private research.",
  local_auth_disabled:
    "Local access is not configured. Start both services with the local launcher.",
  unauthorized:
    "Local credentials do not match. Restart both services together.",
  job_not_found:
    "This session expired on the server. Start a new search to run it again.",
  budget_exceeded: "The local spending limit was reached.",
  credits_exhausted: "The provider has no credits remaining.",
  rate_limited: "Request limit reached. Wait a minute before trying again.",
  invalid_request: "Check your question and research options.",
  queue_full: "All research slots are busy. Try again shortly.",
  invalid_key: "Check the server’s You.com credentials.",
};
export const explain = (code?: string | null) =>
  messages[code || ""] || "Research could not finish. Please try again later.";
export async function call<T>(path: string, body?: object): Promise<T> {
  const signal = AbortSignal.timeout(path === "answer" ? 50000 : 12000);
  try {
    const res = await fetch("/api/" + path, {
      headers: { "X-ResearchForge": "web", "Content-Type": "application/json" },
      method: body ? "POST" : "GET",
      body: body ? JSON.stringify(body) : undefined,
      signal,
      cache: "no-store",
    });
    const data = await res.json();
    if (!res.ok) throw new ApiError(explain(data.detail), data.detail);
    return data;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(explain(signal.aborted ? "timeout" : "offline"));
  }
}
export class ApiError extends Error {
  constructor(
    message: string,
    public code?: string,
  ) {
    super(message);
  }
}
export const api = {
  health: () => call<{ status: string }>("health"),
  start: (q: Inquiry) => call<Job>("research", q),
  read: (id: string) => call<Job>("research/" + id),
  cancel: (id: string) => call<Job>("research/" + id + "/cancel", {}),
  answer: (query: string) => call<Report>("answer", { query }),
};
export function safeUrl(value: string) {
  try {
    const u = new URL(value);
    if (["http:", "https:"].includes(u.protocol) && !u.username && !u.password)
      return u;
  } catch {}
  return null;
}
