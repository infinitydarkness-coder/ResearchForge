import { useEffect, useState, useMemo } from "react";
import { ArrowDown, ArrowUp, Download, LoaderCircle } from "lucide-react";
import { call, safeUrl } from "@/lib/api";
import {
  type Publication,
  type Input,
  download,
  scoped,
} from "@/lib/publication";
import { Button } from "./ui/button";

const labels: Record<string, string> = {
  brief: "Executive brief",
  academic: "Academic research report",
  gaps: "Research gap report",
};
export default function Reports({ job }: { job: Input }) {
  const [templates, load] = useState<Record<string, string[]>>(),
    [kind, select] = useState("academic");
  const [author, by] = useState(""),
    [title, name] = useState(job.question),
    [format, file] = useState("pdf");
  const [order, arrange] = useState<string[]>([]),
    [off, exclude] = useState<string[]>([]),
    [ids, sources] = useState(job.report.sources.map((s) => s.id));
  const [error, fail] = useState(""),
    [attempt, retry] = useState(0),
    [saving, save] = useState(false);
  const [ready, show] = useState<{ settings: object; doc: Publication }>();
  const settings = useMemo(
    () => ({
      title,
      author,
      template: kind,
      sections: order.filter((s) => !off.includes(s)),
      source_ids: ids,
    }),
    [title, author, kind, order, off, ids],
  );
  function list(t: Record<string, string[]>, key: string) {
    const base = t[key].filter((s) => s !== "References");
    const extra = t.optional.filter((s) => !base.includes(s));
    select(key);
    arrange([...base, ...extra, "References"]);
    exclude(extra);
  }
  useEffect(() => {
    if (templates) return;
    let stale = false;
    call<Record<string, string[]>>("reports/templates")
      .then((t) => {
        if (!stale) {
          load(t);
          list(t, "academic");
        }
      })
      .catch((e) => {
        if (!stale) fail(e.message);
      });
    return () => {
      stale = true;
    };
  }, [attempt, templates]);
  useEffect(() => {
    if (!templates) return;
    let stale = false;
    const timer = setTimeout(() => {
      fail("");
      scoped<Publication>(job, settings)
        .then((doc) => {
          if (!stale) show({ doc, settings });
        })
        .catch((e) => {
          if (!stale) fail(e.message);
        });
    }, 280);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [settings, job, attempt, templates]);
  const doc = ready?.settings === settings ? ready.doc : undefined;
  function move(i: number, delta: number) {
    const next = order.slice();
    next.splice(i + delta, 0, ...next.splice(i, 1));
    arrange(next);
  }
  async function exportFile() {
    if (!doc) return;
    save(true);
    fail("");
    try {
      await download(
        job,
        settings,
        format,
        doc.origin !== "Research collected via You.com",
      );
    } catch (e) {
      fail((e as Error).message);
    } finally {
      save(false);
    }
  }
  return (
    <div className="builder">
      <div className="setup">
        <h2>Report settings</h2>
        <label>
          Template
          <select
            value={kind}
            disabled={!templates}
            onChange={(e) => templates && list(templates, e.target.value)}
          >
            {Object.entries(labels).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Report title
          <textarea
            maxLength={500}
            value={title}
            onChange={(e) => name(e.target.value)}
          />
        </label>
        <label>
          Author
          <input
            value={author}
            placeholder="Optional"
            maxLength={140}
            onChange={(e) => by(e.target.value)}
          />
        </label>
        <details open>
          <summary>Sources · {ids.length}</summary>
          {job.report.sources.map((s) => (
            <label key={s.id} className="check">
              <input
                type="checkbox"
                checked={ids.includes(s.id)}
                onChange={(e) =>
                  sources(
                    e.target.checked
                      ? [...ids, s.id]
                      : ids.filter((id) => id !== s.id),
                  )
                }
              />
              {s.title || s.url}
            </label>
          ))}
        </details>
        <details open>
          <summary>Sections · {settings.sections.length}</summary>
          {order.map((s, i) => (
            <div className="sectionItem" key={s}>
              <label className="check">
                <input
                  type="checkbox"
                  checked={!off.includes(s)}
                  disabled={s === "References"}
                  onChange={(e) =>
                    exclude(
                      e.target.checked
                        ? off.filter((x) => x !== s)
                        : [...off, s],
                    )
                  }
                />
                {s}
              </label>
              {s !== "References" && s !== "Title page" && (
                <>
                  <button
                    aria-label={"Move " + s + " up"}
                    disabled={i === 0 || order[i - 1] === "Title page"}
                    onClick={() => move(i, -1)}
                  >
                    <ArrowUp />
                  </button>
                  <button
                    aria-label={"Move " + s + " down"}
                    disabled={i >= order.length - 2}
                    onClick={() => move(i, 1)}
                  >
                    <ArrowDown />
                  </button>
                </>
              )}
            </div>
          ))}
        </details>
      </div>
      <div className="preview">
        <div className="exportbar">
          <strong>Live preview</strong>
          <select
            aria-label="Export format"
            value={format}
            onChange={(e) => file(e.target.value)}
          >
            <option value="pdf">PDF</option>
            <option value="md">Markdown</option>
            <option value="json">JSON</option>
          </select>
          <Button disabled={!doc || saving} onClick={exportFile}>
            {saving ? <LoaderCircle className="animate-spin" /> : <Download />}
            Download
          </Button>
        </div>
        {error && (
          <p role="alert" className="error">
            {error}{" "}
            <button
              onClick={() => {
                fail("");
                retry(attempt + 1);
              }}
            >
              Retry
            </button>
          </p>
        )}
        {!doc && !error ? (
          <div className="skeleton" />
        ) : (
          doc && (
            <article className="sheet">
              <div className="imprint">
                ResearchForge <span>{labels[kind]}</span>
              </div>
              <h1>{doc.title}</h1>
              {doc.author && <p>{doc.author}</p>}
              <small>{doc.origin}</small>
              <p>{doc.disclosure}</p>
              {doc.sections
                .filter((s) => s.name !== "Title page")
                .map((s, i) => (
                  <section key={s.name}>
                    <h2>
                      {i + 1}. {s.name}
                    </h2>
                    {s.paragraphs.map((p, j) => (
                      <p key={j}>{p}</p>
                    ))}
                    {s.rows.length > 0 && (
                      <div className="reportTable">
                        <table>
                          <thead>
                            <tr>
                              {s.columns.map((c) => (
                                <th key={c}>{c}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {s.rows.map((r, k) => (
                              <tr key={k}>
                                {r.map((v, j) => (
                                  <td key={j}>{v}</td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                    {s.name === "References" &&
                      (doc.references.length ? (
                        doc.references.map((r) => (
                          <div key={r.number} id={"ref-" + r.number}>
                            <strong>
                              [{r.number}]{" "}
                              {[r.title, r.authors, r.published]
                                .filter(Boolean)
                                .join(" · ")}
                            </strong>
                            {r.urls.map((url) => (
                              <a
                                key={url}
                                target="_blank"
                                rel="noreferrer"
                                href={safeUrl(url)?.href}
                              >
                                {url}
                              </a>
                            ))}
                          </div>
                        ))
                      ) : (
                        <p>No selected sources.</p>
                      ))}
                  </section>
                ))}
            </article>
          )
        )}
      </div>
    </div>
  );
}
