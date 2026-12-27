import { call, ApiError, type Session, type Report, explain } from "./api";
export const categories = {
  topic: ["Research topic", "#9987ff"],
  paper: ["Research paper", "#69a5ff"],
  web: ["Web source", "#45d9f4"],
  author: ["Author", "#49cabb"],
  finding: ["Research finding", "#69db9b"],
  contradiction: ["Contradiction", "#ff808a"],
  gap: ["Candidate gap", "#c48cff"],
  direction: ["Suggested direction", "#ffbd65"],
} as const;
export type Kind = keyof typeof categories;
export type Vertex = {
  id: string;
  title: string;
  kind: Kind;
  description: string;
  refs: number[];
  question: string;
  status: string;
  evidence: {
    number: number;
    text: string;
    origin: string;
    relation: string;
    reason: string;
  }[];
};
export type Edge = {
  id: string;
  source: string;
  target: string;
  relation: string;
};
export type Reference = {
  number: number;
  title: string;
  urls: string[];
  authors: string;
  published: string;
  kind: string;
  method: string;
  dataset: string;
  metric: string;
  population: string;
};
export type Graph = {
  title: string;
  origin: string;
  nodes: Vertex[];
  edges: Edge[];
  references: Reference[];
};
export type Publication = {
  title: string;
  template: string;
  origin: string;
  author: string;
  disclosure: string;
  question: string;
  sections: {
    name: string;
    paragraphs: string[];
    columns: string[];
    rows: string[][];
  }[];
  references: Reference[];
  graph?: Graph;
};
export type Input = { id: string; question: string; report: Report };
export function input(s: Session): Input {
  return { id: s.id, question: s.request.question, report: s.result! };
}
export const snapshot = (job: Input) => ({
  report: job.report,
  question: job.question,
});
export async function scoped<T>(job: Input, settings?: object) {
  const send = (local: boolean) =>
    settings
      ? call<T>("reports/preview", {
          ...settings,
          ...(local ? { snapshot: snapshot(job) } : { session_id: job.id }),
        })
      : local
        ? call<T>("snapshots/graph", snapshot(job))
        : call<T>("research/" + job.id + "/graph");
  try {
    return await send(job.id === "demo");
  } catch (e) {
    if (e instanceof ApiError && e.code === "job_not_found") return send(true);
    throw e;
  }
}
export function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
export async function download(
  job: Input,
  settings: object,
  format: string,
  local: boolean,
): Promise<void> {
  const res = await fetch("/api/reports/export", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-ResearchForge": "web" },
    body: JSON.stringify({
      ...settings,
      format,
      ...(local ? { snapshot: snapshot(job) } : { session_id: job.id }),
    }),
    signal: AbortSignal.timeout(92000),
  });
  if (!res.ok) {
    const code = (await res.json()).detail;
    if (code === "job_not_found" && !local)
      return download(job, settings, format, true);
    throw new Error(explain(code));
  }
  save(
    await res.blob(),
    res.headers
      .get("Content-Disposition")
      ?.match(/filename="([\w.-]+)"/)?.[1] || "ResearchForge." + format,
  );
}
const testClaims = [
  "The test canopy reduced surface temperature by 3 °C",
  "The simulated park stayed cooler after sunset",
  "The field pilot measured wind speed",
];
export const demo: Input = {
  id: "demo",
  question: "Synthetic demo · Can urban shade reduce heat exposure?",
  report: {
    sources: [
      [
        "Canopy simulation",
        "Source type: Preprint",
        "Authors: Synthetic team A",
        "Published: 2023",
        "Methodology: Thermal simulation",
        "Dataset: Model grid A",
        "Metric: Surface temperature",
        "Results: " + testClaims[0],
        testClaims[1],
        "Limitations: Our study was limited to one neighborhood.",
      ],
      [
        "Field pilot",
        "Source type: Academic paper",
        "Authors: Synthetic team B",
        "Published: 2024-05-12",
        "Methodology: Field sensors",
        "Dataset: Test block B",
        "Metric: Surface temperature",
        "Results: " + testClaims[0].replace("3 °C", "1 °C"),
        testClaims[2],
      ],
      [
        "Park monitoring notes",
        "Published: 2025",
        "Results: " + testClaims[1],
        "Future work: Real-world evaluation across seasons remains open.",
      ],
    ].map(([title, ...passages], i) => ({
      id: i + 1,
      title,
      url: "https://example.org/synthetic/" + (i + 1),
      extraction: "extracted",
      passages: passages.map((text) => ({ text, origin: "markdown" })),
    })),
    findings: testClaims.map((text, i) => ({
      text,
      source_ids: [[1, 2], [1, 3], [2]][i],
      status: "Insufficient Evidence",
      matches: [],
      unresolved: [],
      conflicting: false,
    })),
    conflicts: [],
    disagreements: [],
    warnings: [],
    limitations: [],
    candidate_gaps: [],
  },
};
