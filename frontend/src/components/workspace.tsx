"use client";
import { useState, useEffect, useEffectEvent } from "react";
import {
  ArrowUpRight,
  Bookmark,
  BookOpen,
  ChevronRight,
  Send,
  X,
  Check,
  ShieldCheck,
  LoaderCircle,
} from "lucide-react";
import {
  api,
  running,
  safeUrl,
  stages,
  explain,
  type Session,
  type Report,
  type Source,
  type Claim,
} from "@/lib/api";
import { Composer, type QueryProps } from "./home";
import { Button } from "./ui/button";
type Props = QueryProps & {
  job: Session;
  update: (p: Partial<Session>) => void;
  saved: Source[];
  bookmark: (s: Source) => void;
};
export default function Workspace({
  job,
  update,
  saved,
  bookmark,
  ...props
}: Props) {
  const [error, fail] = useState(""),
    [retry, restart] = useState(0),
    [busy, wait] = useState(false),
    [q, set] = useState("");
  const [focus, pick] = useState<{
      report: Report;
      source?: Source;
      claim?: Claim;
    }>(),
    [drawer, show] = useState(false);
  const apply = useEffectEvent(update);
  const live = running(job);
  useEffect(() => {
    if (!live) return;
    let stopped = false,
      timer: ReturnType<typeof setTimeout>;
    const until = Date.now() + 600000;
    async function poll() {
      try {
        const next = await api.read(job.id);
        if (stopped) return;
        apply(next);
        if (running(next)) {
          if (Date.now() > until) fail("Polling paused after ten minutes.");
          else timer = setTimeout(poll, 1200);
        }
      } catch (e) {
        if (!stopped) {
          if ((e as Error).message === explain("job_not_found"))
            apply({ stage: "failed", error: "job_not_found" });
          else fail((e as Error).message);
        }
      }
    }
    timer = setTimeout(poll, 450);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [live, job.id, retry]);
  async function cancel() {
    wait(true);
    fail("");
    try {
      update(await api.cancel(job.id));
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  async function follow() {
    if (!q.trim() || busy) return;
    wait(true);
    fail("");
    try {
      const context = job.request.question + "\nFollow-up: " + q.trim();
      if (context.length > 400) {
        fail(
          "Question and follow-up exceed 400 characters. Start a new research session for this question.",
        );
        return;
      }
      const report = await api.answer(context);
      update({ answers: [...job.answers, { question: q, report }] });
      set("");
      pick({ report });
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  const result = job.result;
  const report = focus?.report || result;
  const src = focus?.source,
    claim = focus?.claim;
  function inspect(r: Report, id?: number, c?: Claim) {
    pick({ report: r, source: r.sources.find((s) => s.id === id), claim: c });
    show(true);
    document.getElementById("inspector")?.scrollTo(0, 0);
  }
  function line(c: Claim, r: Report, i: number) {
    return (
      <div key={i} className="finding">
        {c.text.replace(/\[\[?\d+(?:,\s*\d+)*\]\]?/g, "").trim()}
        {c.source_ids.map((id) => (
          <button
            className="cite"
            key={id}
            onClick={() => inspect(r, id, c)}
            aria-label={"Inspect citation " + id}
          >
            {id}
          </button>
        ))}
        <button
          className={"status " + (c.status === "Supported" ? "positive" : "")}
          onClick={() => inspect(r, c.source_ids[0], c)}
        >
          <ShieldCheck />
          {c.status}
          {c.conflicting ? " · Disagreement" : ""}
          {c.unresolved.length ? " · Missing citation" : ""}
        </button>
      </div>
    );
  }
  const summary = result?.findings
    .filter((f) => f.status === "Supported" && !f.conflicting)
    .slice(0, 2);
  const url = src && safeUrl(src.url);
  return (
    <div className="workspace">
      <section className="paper">
        <div className="meta">
          <span>{job.request.depth} research</span> · {job.plan.intent}{" "}
          {result && (
            <button
              className="ml-auto flex gap-2"
              onClick={() => inspect(result)}
            >
              <BookOpen />
              {result.sources.length}{" "}
              {result.sources.length === 1 ? "source" : "sources"}
            </button>
          )}
        </div>
        <h1>{job.request.question}</h1>
        {live && (
          <>
            <div className="flex justify-between">
              <h2>Research in progress</h2>
              <button onClick={cancel} disabled={busy}>
                Cancel research
              </button>
            </div>
            <progress value={job.progress} max={100} />
            <ol>
              {job.plan.steps.map((s, i) => (
                <li key={s}>
                  {stages.indexOf(job.stage as (typeof stages)[number]) >
                  i + 1 ? (
                    <Check />
                  ) : stages[i + 1] === job.stage ? (
                    <LoaderCircle className="animate-spin" />
                  ) : (
                    <span>○</span>
                  )}
                  {s}
                </li>
              ))}
            </ol>
            <div className="skeleton" />
          </>
        )}
        {!live && !result && (
          <>
            <p className="error">
              {job.stage === "cancelled"
                ? "Research cancelled."
                : explain(job.error)}
            </p>
            <Composer initial={job.request} {...props} />
          </>
        )}
        {result && (
          <>
            <h2>Executive summary</h2>
            <div className="summary">
              {summary?.length
                ? summary.map((item, i) => line(item, result, i))
                : "No uncontested finding has an exact citation match. Review the evidence below."}
            </div>
            {(
              [
                ["Key findings", result.findings],
                ["Candidate research gaps", result.candidate_gaps],
                ["Contradictory findings", result.conflicts],
                ["Limitations", result.limitations],
              ] as const
            ).map(([title, lines]) => (
              <section key={title}>
                <h2>{title}</h2>
                {lines.map((c, i) => line(c, result, i))}
                {title === "Contradictory findings" &&
                  result.disagreements.map((d, i) => (
                    <div key={i}>
                      {[d.supporting, d.opposing].map((m) => (
                        <blockquote key={m.source_id}>
                          {m.passage.text}
                          <button
                            className="cite"
                            onClick={() => inspect(result, m.source_id)}
                          >
                            {m.source_id}
                          </button>
                        </blockquote>
                      ))}
                    </div>
                  ))}
                {!lines.length &&
                  !(
                    title === "Contradictory findings" &&
                    result.disagreements.length > 0
                  ) && <p>None reported for this run.</p>}
              </section>
            ))}
            {result.warnings.map((w) => (
              <small key={w}>{w}</small>
            ))}
            {job.answers.map(({ question, report: r }, i) => (
              <section key={i}>
                <h2>{question}</h2>
                {r.findings.map((c, k) => line(c, r, k))}
                <button onClick={() => inspect(r)}>
                  View follow-up sources
                </button>
              </section>
            ))}
            <form
              className="follow"
              onSubmit={(e) => {
                e.preventDefault();
                follow();
              }}
            >
              <input
                required
                maxLength={400}
                placeholder="Ask a follow-up question"
                aria-label="Follow-up question"
                value={q}
                onChange={(e) => set(e.target.value)}
              />
              <Button disabled={busy} aria-label="Ask follow-up">
                {busy ? <LoaderCircle className="animate-spin" /> : <Send />}
              </Button>
            </form>
          </>
        )}
        {error && (
          <div className="error" role="alert">
            {error}{" "}
            {live && (
              <button
                onClick={() => {
                  fail("");
                  restart(retry + 1);
                }}
              >
                Resume polling
              </button>
            )}
          </div>
        )}
      </section>
      {drawer && (
        <button
          aria-label="Close sources"
          className="shade"
          onClick={() => show(false)}
        />
      )}
      <section
        className={"inspector " + (drawer ? "visible" : "")}
        id="inspector"
      >
        <div className="flex items-center justify-between">
          <h2>{src || claim ? "Evidence inspector" : "Sources"} </h2>
          <button
            className="dismiss"
            aria-label="Dismiss evidence"
            onClick={() => show(false)}
          >
            <X />
          </button>
        </div>
        {claim && (
          <>
            <p
              className={
                "status " + (claim.status === "Supported" ? "positive" : "")
              }
            >
              <ShieldCheck />
              {claim.status}
            </p>
            <small>
              Literal text check across cited passages. Review context.
            </small>
          </>
        )}
        {src && (
          <>
            <h3>{src.title || src.url}</h3>
            <div className="flex gap-4 items-center my-4">
              {url && (
                <a
                  className="flex items-center"
                  href={url.href}
                  rel="noreferrer"
                  target="_blank"
                >
                  Original source <ArrowUpRight />
                </a>
              )}
              <button className="flex gap-1" onClick={() => bookmark(src)}>
                <Bookmark />
                {saved.some((s) => s.url === src.url) ? "Saved" : "Save"}
              </button>
            </div>
            {src.extraction === "unavailable" && (
              <small>Full page unavailable.</small>
            )}
            {claim?.matches
              .filter((m) => m.source_id === src.id)
              .map((m, i) => (
                <blockquote key={i}>
                  <small>
                    {m.relation} · {m.passage.origin}
                  </small>
                  {m.passage.text}
                </blockquote>
              ))}
            {src.passages
              .filter(
                (p) =>
                  !claim?.matches.some(
                    (m) => m.source_id === src.id && m.passage.text === p.text,
                  ),
              )
              .map((p, i) => (
                <blockquote key={i}>
                  <small>{p.origin}</small>
                  {p.text}
                </blockquote>
              ))}
            {!src.passages.length && <small>No readable excerpts.</small>}
          </>
        )}
        {report?.sources.length ? (
          <>
            <h4>
              {report === result ? "Research" : "Follow-up"} sources ·{" "}
              {report.sources.length}
            </h4>
            {report.sources.map((s) => (
              <button
                className={"source " + (src === s ? "selected" : "")}
                key={s.id}
                onClick={() =>
                  inspect(
                    report,
                    s.id,
                    claim?.source_ids.includes(s.id) ? claim : undefined,
                  )
                }
              >
                <b>{s.id}</b>
                <span>
                  {s.title || s.url}
                  <small>{safeUrl(s.url)?.hostname}</small>
                </span>
                <ChevronRight />
              </button>
            ))}
          </>
        ) : (
          <small>
            {live
              ? "Sources will appear when analysis finishes."
              : "No sources available."}
          </small>
        )}
      </section>
    </div>
  );
}
