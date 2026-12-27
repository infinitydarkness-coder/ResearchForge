"use client";
import { useEffect, useState, useRef } from "react";
import {
  CheckCircle2,
  CircleDashed,
  CircleX,
  Split,
  MinusCircle,
  X,
  ExternalLink,
  ArrowRight,
  Bookmark,
  Search,
} from "lucide-react";
import { safeUrl, call, type Source, type Session } from "@/lib/api";
import {
  analyze,
  available,
  statuses,
  strengths,
  type Check,
  type Comparison,
  type Matrix,
  type Gaps,
  type Inspect,
  type Detail,
  type Trace,
} from "@/lib/intelligence";
import { Button } from "./ui/button";
import "./intelligence.css";
import {
  CoverageView,
  TimelineView,
  type Coverage,
  type Timeline,
} from "./insights";

type Props = {
  sessions: Session[];
  saved: Source[];
  active: string;
  launch: (q: string) => void;
  title: string;
  path: string;
};
const text: Record<string, string> = {
  "/coverage":
    "Measure the share of findings supported by the evidence in one session.",
  "/timeline":
    "Trace findings and methodology by explicitly reported publication dates.",
  "/verification":
    "Test a statement against passages from your research library.",
  "/compare":
    "Compare two to five sources. Open a field to inspect its original wording.",
  "/gaps":
    "Explore limitations and open questions in one session. Novelty is unverified.",
  "/matrix":
    "Inspect each finding against each source, including sources it did not cite.",
};
function Status({ value }: { value: string }) {
  const i = statuses.indexOf(value),
    Icon =
      [CheckCircle2, MinusCircle, CircleX, Split, CircleDashed][i] ||
      CircleDashed;
  return (
    <span className={"verdict tone" + i}>
      <Icon />
      {value}
    </span>
  );
}
function Original({ source: s }: { source: Source }) {
  const url = safeUrl(s.url);
  return url ? (
    <a
      className="original"
      href={url.href}
      target="_blank"
      rel="noopener noreferrer"
    >
      {s.title || url.hostname}
      <ExternalLink />
    </a>
  ) : (
    <span>Unavailable</span>
  );
}
function TraceView({ t, s }: { t: Trace; s?: Source }) {
  return (
    <blockquote>
      <strong>
        {t.relation} · {t.passage.origin}
      </strong>
      <small>Checked clause · {t.clause}</small>
      <p>{t.reason}</p>
      {t.passage.text}
      {s && <Original source={s} />}
    </blockquote>
  );
}
function Drawer({ item, close }: { item: Detail; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  const { source: s, assessment: a } = item;
  return (
    <dialog
      ref={ref}
      className="evidenceDialog"
      aria-label="Evidence inspector"
      onCancel={close}
    >
      <div className="panelTitle">
        Evidence inspector
        <button aria-label="Close evidence" onClick={close}>
          <X />
        </button>
      </div>
      <h2>{item.title}</h2>
      {s && <Original source={s} />}
      {item.excerpt && <blockquote>{item.excerpt}</blockquote>}
      {a && (
        <>
          <Status value={a.status} />
          {a.reasons.map((r, i) => (
            <p key={i}>{r}</p>
          ))}
          {a.traces.map((t, i) => (
            <TraceView key={i} t={t} />
          ))}
          {!a.traces.length && <p>No relevant passage was found.</p>}
        </>
      )}
      {s && (
        <>
          <h4>Source passages</h4>
          {s.passages.map((p, i) => (
            <blockquote key={i}>
              <small>{p.origin}</small>
              {p.text}
            </blockquote>
          ))}
          {!s.passages.length && <p>No passages available.</p>}
        </>
      )}
    </dialog>
  );
}
function Selection({
  jobs,
  saved,
  compare,
  inspect,
}: {
  jobs: Session[];
  saved: Source[];
  compare: boolean;
  inspect: Inspect;
}) {
  const sources = available(jobs, saved);
  const findings = jobs.flatMap((j) => j.result?.findings || []);
  const [selected, choose] = useState<string[]>([]),
    [search, filter] = useState(""),
    [scope, setScope] = useState("");
  const [claim, type] = useState(""),
    [index, pick] = useState("");
  const [check, result] = useState<Check>(),
    [table, display] = useState<Comparison>(),
    [busy, wait] = useState(false),
    [error, fail] = useState("");
  const allowed =
    scope === "saved"
      ? saved
      : jobs.find((j) => j.id === scope)?.result?.sources;
  const subset = sources.filter(
    (s) =>
      (!allowed ||
        allowed.some((a) => a.url.split("#")[0] === s.url.split("#")[0])) &&
      ((s.title || "") + " " + s.url)
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  function clear() {
    result(undefined);
    display(undefined);
    fail("");
  }
  async function run() {
    wait(true);
    clear();
    const body = { sources: sources.filter((s) => selected.includes(s.url)) };
    try {
      if (compare) display(await call<Comparison>("compare", body));
      else
        result(
          await call<Check>("verify-citation", {
            ...body,
            claim,
            unresolved: index ? findings[Number(index)].unresolved : [],
          }),
        );
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <fieldset disabled={busy} className="labPanel">
        {!compare && (
          <>
            <label>
              Research finding
              <select
                value={index}
                onChange={(e) => {
                  const v = e.target.value;
                  pick(v);
                  type(v ? findings[Number(v)].text : "");
                  clear();
                }}
              >
                <option value="">Enter a claim manually</option>
                {findings.map((f, i) => (
                  <option value={i} key={i}>
                    {f.text}
                  </option>
                ))}
              </select>
            </label>
            <textarea
              placeholder="Enter a claim to verify"
              aria-label="Claim"
              maxLength={8000}
              value={claim}
              onChange={(e) => {
                type(e.target.value);
                pick("");
                clear();
              }}
            />
            <p>
              Heuristic text check · No semantic model. Related words alone
              cannot establish support.
            </p>
          </>
        )}
        <div className="panelTitle">
          Sources · {selected.length} selected
          <button
            onClick={() => {
              choose([]);
              clear();
            }}
          >
            Clear
          </button>
        </div>
        <div className="filters">
          <select
            aria-label="Source collection"
            value={scope}
            onChange={(e) => setScope(e.target.value)}
          >
            <option value="">All sessions and bookmarks</option>
            <option value="saved">Saved sources</option>
            {jobs.map((j) => (
              <option value={j.id} key={j.id}>
                {j.name || j.request.question}
              </option>
            ))}
          </select>
          <label className="searchBox">
            <Search />
            <input
              aria-label="Search sources"
              placeholder="Search sources"
              value={search}
              onChange={(e) => filter(e.target.value)}
            />
          </label>
        </div>
        <div className="sourcePick">
          {subset.map((s) => (
            <label key={s.url}>
              <input
                type="checkbox"
                checked={selected.includes(s.url)}
                disabled={
                  !selected.includes(s.url) &&
                  selected.length >= (compare ? 5 : 100)
                }
                onChange={(e) => {
                  choose(
                    e.target.checked
                      ? [...selected, s.url]
                      : selected.filter((x) => x !== s.url),
                  );
                  clear();
                }}
              />
              <span>
                {s.title || s.url}
                <small>
                  {safeUrl(s.url)?.hostname} · {s.passages.length} passages
                </small>
              </span>
            </label>
          ))}
          {!subset.length && (
            <p>
              {sources.length
                ? "No matching sources."
                : "Complete research or bookmark a source to populate the library."}
            </p>
          )}
        </div>
        <Button
          disabled={
            busy ||
            selected.length < (compare ? 2 : 1) ||
            (!compare && !claim.trim())
          }
          onClick={run}
        >
          {compare ? "Compare papers" : "Verify claim"}
          <ArrowRight />
        </Button>
      </fieldset>
      {busy && <div className="skeleton" />}
      {error && (
        <p className="error" role="alert">
          {error} <button onClick={run}>Retry</button>
        </p>
      )}
      {check && (
        <section className="labPanel" aria-live="polite">
          <Status value={check.status} />
          {check.reasons.map((r, i) => (
            <p key={i}>{r}</p>
          ))}
          {check.traces.map((t, i) => (
            <TraceView
              t={t}
              s={check.sources.find((s) => s.id === t.source_id)}
              key={i}
            />
          ))}
          {!check.traces.length && (
            <p>
              No corresponding evidence was located in the selected passages.
            </p>
          )}
        </section>
      )}
      {table && <ComparisonView data={table} inspect={inspect} />}
    </>
  );
}
const fields = [
  "Source type",
  "Verified authors",
  "Publication year",
  "Research objective",
  "Methodology",
  "Dataset",
  "Sample size",
  "Evaluation metrics",
  "Key findings",
  "Limitations",
  "Future scope",
  "Agreements",
  "Contradictions",
];
function ComparisonView({
  data,
  inspect,
}: {
  data: Comparison;
  inspect: Inspect;
}) {
  return (
    <section>
      <h2>Comparison matrix</h2>
      {data.warnings.length > 0 && (
        <div className="caution">{data.warnings.join(" ")}</div>
      )}
      <p>
        Highlighted rows differ in wording or values. Authors are taken from
        explicit bylines only.
      </p>
      <div className="tableScroll" tabIndex={0}>
        <table>
          <thead>
            <tr>
              <th>Paper title</th>
              {data.papers.map(({ source: s }, i) => (
                <th key={s.id}>
                  <small>Column {i + 1}</small>
                  <Original source={s} />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {fields.map((field) => (
              <tr
                key={field}
                className={data.differences.includes(field) ? "different" : ""}
              >
                <th>{field}</th>
                {data.papers.map(({ source: s, fields: f }) => (
                  <td key={s.id}>
                    {f[field] ? (
                      <button
                        onClick={() =>
                          inspect({
                            title: field,
                            source: s,
                            excerpt: f[field].excerpt,
                          })
                        }
                      >
                        {f[field].value}
                      </button>
                    ) : (
                      <small>Not reported</small>
                    )}
                  </td>
                ))}
              </tr>
            ))}
            <tr>
              <th>Original source URL</th>
              {data.papers.map(({ source: s }) => (
                <td key={s.id}>
                  <Original source={{ ...s, title: s.url }} />
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  );
}
function MatrixView({ data, inspect }: { data: Matrix; inspect: Inspect }) {
  const [filter, set] = useState(""),
    [id, source] = useState(""),
    [query, search] = useState("");
  const columns = data.sources
    .map((s, i) => ({ s, i }))
    .filter(({ s }) => !id || String(s.id) === id);
  const rows = data.rows.filter(
    (r) =>
      r.text.toLowerCase().includes(query.toLowerCase()) &&
      (!filter ||
        (filter === "Unsupported"
          ? r.overall.status !== "Supported"
          : filter === "Contradictions"
            ? ["Mixed Evidence", "Contradicted"].includes(r.overall.status)
            : r.overall.status === filter)),
  );
  return (
    <>
      <div className="filters">
        <input
          placeholder="Search claims"
          aria-label="Search claims"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
        <select
          aria-label="Claim status"
          value={filter}
          onChange={(e) => set(e.target.value)}
        >
          <option value="">All claims</option>
          {[
            "Supported",
            "Unsupported",
            "Contradictions",
            ...statuses.slice(1),
          ].map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <select
          aria-label="Matrix source"
          value={id}
          onChange={(e) => source(e.target.value)}
        >
          <option value="">All sources</option>
          {data.sources.map((s) => (
            <option value={s.id} key={s.id}>
              {s.title || s.url}
            </option>
          ))}
        </select>
      </div>
      <p>
        Heuristic matching across all sources. A dot indicates an original
        citation.
      </p>
      {!rows.length ? (
        <p className="empty">No matching findings.</p>
      ) : (
        <div className="tableScroll" tabIndex={0}>
          <table>
            <thead>
              <tr>
                <th>Finding</th>
                {columns.map(({ s }) => (
                  <th key={s.id}>
                    <Original source={s} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, k) => (
                <tr key={k}>
                  <th>
                    {r.text}
                    <small>{r.overall.status}</small>
                  </th>
                  {columns.map(({ s, i }) => (
                    <td key={i}>
                      <button
                        onClick={() =>
                          inspect({
                            title: r.text,
                            source: s,
                            assessment: r.cells[i],
                          })
                        }
                      >
                        <Status value={r.cells[i].status} />
                        {r.cited.includes(s.id) && (
                          <span aria-label="Cited source"> •</span>
                        )}
                      </button>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
import { useWorkspace } from "./account";
function Explorer({ data, launch }: { data: Gaps; launch: Props["launch"] }) {
  const localStorage = useWorkspace();
  const [category, filter] = useState(""),
    [sort, order] = useState("Strength"),
    [query, search] = useState(""),
    [saved, only] = useState(false);
  const [marks, mark] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem("rf.gaps") || "[]");
    } catch {
      return [];
    }
  });
  const [error, fail] = useState("");
  const rows = data.gaps
    .filter(
      (g) =>
        (!category || g.category === category) &&
        (!saved || marks.includes(g.description)) &&
        g.description.toLowerCase().includes(query.toLowerCase()),
    )
    .sort((a, b) =>
      sort === "Strength"
        ? strengths.indexOf(a.strength) - strengths.indexOf(b.strength)
        : a.title.localeCompare(b.title),
    );
  return (
    <>
      <div className="filters">
        <input
          aria-label="Search gaps"
          placeholder="Search gaps"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
        <select
          aria-label="Category"
          value={category}
          onChange={(e) => filter(e.target.value)}
        >
          <option value="">All categories</option>
          {Array.from(new Set(data.gaps.map((g) => g.category))).map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <select
          aria-label="Sort gaps"
          value={sort}
          onChange={(e) => order(e.target.value)}
        >
          <option>Strength</option>
          <option>Title</option>
        </select>
        <button aria-pressed={saved} onClick={() => only(!saved)}>
          <Bookmark /> Saved only
        </button>
      </div>
      {!rows.length && (
        <p className="empty">No candidate gaps found for this selection.</p>
      )}
      {error && <p role="alert">{error}</p>}
      {rows.map((g) => (
        <article className="labPanel" key={g.description}>
          <div className="panelTitle">
            <span>
              {g.category} · {g.strength}
            </span>
            <button
              aria-label="Bookmark gap"
              aria-pressed={marks.includes(g.description)}
              onClick={() => {
                const next = marks.includes(g.description)
                  ? marks.filter((t) => t !== g.description)
                  : [...marks, g.description];
                mark(next);
                try {
                  localStorage.setItem("rf.gaps", JSON.stringify(next));
                } catch {
                  fail("Bookmark saved for this view only.");
                }
              }}
            >
              <Bookmark />
            </button>
          </div>
          <h3>{g.title}</h3>
          <small>{g.attribution}</small>
          {g.title !== g.description && <p>{g.description}</p>}
          <details>
            <summary>Evidence and limitations ({g.evidence.length})</summary>
            {g.evidence.map((t, i) => (
              <TraceView
                key={i}
                t={t}
                s={data.sources.find((s) => s.id === t.source_id)}
              />
            ))}
            <strong>Limitations</strong>
            <p>{g.limitations.join(" ") || "No explicit limitation linked."}</p>
          </details>
          <p>{g.uncertainty}</p>
          <h4>Suggested question</h4>
          {g.question}
          <h4>Proposed methodology</h4>
          {g.methodology}
          <h4>Future direction</h4>
          {g.direction}
          <div>
            <Button onClick={() => launch(g.question.slice(0, 1000))}>
              Research this gap <ArrowRight />
            </Button>
          </div>
        </article>
      ))}
    </>
  );
}
export default function Intelligence({
  path,
  title,
  sessions,
  saved,
  launch,
  active,
}: Props) {
  const jobs = sessions.filter((j) => j.result);
  const [id, select] = useState(active),
    [detail, inspect] = useState<Detail>();
  const job = jobs.find((j) => j.id === id) || jobs[0];
  const kind =
    path === "/matrix"
      ? "evidence-matrix"
      : path === "/gaps"
        ? "research-gaps"
        : ["/timeline", "/coverage"].includes(path)
          ? path.slice(1)
          : "";
  const [response, display] = useState<{
      id: string;
      data?: unknown;
      error?: string;
      local?: boolean;
    }>(),
    [retry, repeat] = useState(0);
  useEffect(() => {
    if (!job || !kind) return;
    let stale = false;
    analyze(job, kind)
      .then((res) => {
        if (!stale) display({ id: job.id, ...res });
      })
      .catch((e) => {
        if (!stale) display({ id: job.id, error: e.message });
      });
    return () => {
      stale = true;
    };
  }, [job, kind, retry]);
  return (
    <section className="lab">
      <h1>{title}</h1>
      <p>{text[path]}</p>
      {!kind ? (
        <Selection
          jobs={jobs}
          saved={saved}
          compare={path === "/compare"}
          inspect={inspect}
        />
      ) : !job ? (
        <div className="empty">
          Complete a research session to explore its evidence.
        </div>
      ) : (
        <>
          <label className="jobSelect">
            Research session
            <select value={job.id} onChange={(e) => select(e.target.value)}>
              {jobs.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.name || j.request.question}
                </option>
              ))}
            </select>
          </label>
          {response?.id !== job.id ? (
            <div className="skeleton" />
          ) : response.error ? (
            <p role="alert" className="error">
              {response.error}{" "}
              <button
                onClick={() => {
                  display(undefined);
                  repeat(retry + 1);
                }}
              >
                Retry
              </button>
            </p>
          ) : (
            <>
              {response.local && (
                <small>
                  Server session expired · Using the saved browser snapshot.
                </small>
              )}
              {path === "/timeline" ? (
                <TimelineView
                  key={job.id}
                  data={response.data as Timeline}
                  inspect={inspect}
                />
              ) : path === "/coverage" ? (
                <CoverageView key={job.id} data={response.data as Coverage} />
              ) : path === "/matrix" ? (
                <MatrixView
                  key={job.id}
                  data={response.data as Matrix}
                  inspect={inspect}
                />
              ) : (
                <Explorer
                  key={job.id}
                  data={response.data as Gaps}
                  launch={launch}
                />
              )}
            </>
          )}
        </>
      )}
      {detail && <Drawer item={detail} close={() => inspect(undefined)} />}
    </section>
  );
}
