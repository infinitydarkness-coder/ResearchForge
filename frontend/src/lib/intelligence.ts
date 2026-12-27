import { ApiError, call, type Passage, type Source, type Session } from "./api";
export type Trace = {
  source_id: number;
  passage: Passage;
  clause: string;
  reason: string;
  relation: "supports" | "opposes" | "context";
};
export type Assessment = { status: string; traces: Trace[]; reasons: string[] };
export type Check = Assessment & { sources: Source[] };
export type Matrix = {
  sources: Source[];
  rows: {
    text: string;
    cited: number[];
    cells: Assessment[];
    overall: Assessment;
  }[];
};
export type Fact = { value: string; excerpt: string };
export type Paper = { source: Source; fields: Record<string, Fact> };
export type Comparison = {
  papers: Paper[];
  warnings: string[];
  differences: string[];
};
export type Gap = {
  title: string;
  category: string;
  description: string;
  attribution: string;
  evidence: Trace[];
  limitations: string[];
  question: string;
  methodology: string;
  direction: string;
  strength: string;
  uncertainty: string;
};
export type Gaps = { gaps: Gap[]; sources: Source[] };
export type Detail = {
  title: string;
  source?: Source;
  excerpt?: string;
  assessment?: Assessment;
};
export type Inspect = (detail: Detail) => void;
export const statuses = [
  "Supported",
  "Partially Supported",
  "Contradicted",
  "Mixed Evidence",
  "Insufficient Evidence",
];
export const strengths = ["Strong", "Moderate", "Limited", "Insufficient"];
export function available(sessions: Session[], saved: Source[]) {
  const byUrl = new Map<string, Source>();
  for (const s of [
    ...sessions.flatMap((j) => [
      ...(j.result?.sources || []),
      ...j.answers.flatMap((a) => a.report.sources),
    ]),
    ...saved,
  ]) {
    const key = s.url.split("#")[0],
      old = byUrl.get(key);
    if (!old)
      byUrl.set(key, { ...s, id: byUrl.size + 1, passages: [...s.passages] });
    else
      for (const p of s.passages)
        if (
          !old.passages.some((x) => x.text === p.text && x.origin === p.origin)
        )
          old.passages.push(p);
  }
  return [...byUrl.values()];
}
export async function analyze<T>(job: Session, kind: string) {
  const gaps = kind === "research-gaps";
  try {
    const data = await (gaps
      ? call<T>(kind, { session_id: job.id })
      : call<T>("research/" + job.id + "/" + kind));
    return { data, local: false };
  } catch (e) {
    if (!(e instanceof ApiError && e.code === "job_not_found" && job.result))
      throw e;
    const data = await (gaps
      ? call<T>(kind, { snapshot: job.result })
      : call<T>("snapshots/" + kind, job.result));
    return { data, local: true };
  }
}
