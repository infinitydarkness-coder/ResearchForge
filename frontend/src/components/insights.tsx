import { useState } from "react";
import {
  Bar,
  BarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  PieChart,
  Pie,
} from "recharts";
import { statuses, type Paper, type Inspect } from "@/lib/intelligence";
export type Coverage = {
  total: number;
  counts: Record<string, number>;
  claims: Record<string, string[]>;
  supported_percent: number | null;
  unique_sources: number;
  extracted: number;
  candidate_gaps: number;
};
export type Timeline = {
  events: {
    date: string;
    paper: Paper;
    findings: string[];
    changes: string[];
    conflicts: string[];
  }[];
  unknown: Paper[];
};
const palette = ["#5be0b7", "#ffce76", "#ff929b", "#c3a1ff", "#8994af"];
export function CoverageView({ data: d }: { data: Coverage }) {
  const [selection, select] = useState(statuses[0]);
  const items = statuses.map((name, i) => ({
    name,
    value: d.counts[name],
    fill: palette[i],
  }));
  return (
    <>
      <div className="totals">
        {[
          ["Total claims", d.total],
          ["Unique sources", d.unique_sources],
          ["Extracted sources", d.extracted],
          ["Candidate gaps", d.candidate_gaps],
        ].map(([title, n]) => (
          <div key={title}>
            <small>{title}</small>
            <b>{n}</b>
          </div>
        ))}
      </div>
      <section className="chartPanel">
        <div className="coverage">
          <div className="ring">
            {d.total > 0 && (
              <ResponsiveContainer width="100%" height={230}>
                <PieChart>
                  <Pie
                    data={items}
                    innerRadius={78}
                    outerRadius={103}
                    dataKey="value"
                    nameKey="name"
                    stroke="#101426"
                    strokeWidth={3}
                    isAnimationActive={false}
                    onClick={(_, i) => select(items[i].name)}
                  />
                </PieChart>
              </ResponsiveContainer>
            )}
            <div>
              <strong>
                {d.supported_percent === null
                  ? "N/A"
                  : d.supported_percent + "%"}
              </strong>
              <small>Fully supported</small>
            </div>
          </div>
          <div>
            {items.map(({ name, value, fill }) => (
              <button
                key={name}
                aria-pressed={selection === name}
                onClick={() => select(name)}
              >
                <i style={{ background: fill }} />
                {name}
                <b>{value}</b>
              </button>
            ))}
          </div>
        </div>
        <p>
          Fully supported findings ÷ all assessed findings × 100. Mixed and
          partial matches are excluded from the numerator. Coverage measures
          text support, not factual accuracy.
        </p>
        <h2>{selection}</h2>
        {d.claims[selection].length ? (
          d.claims[selection].map((claim, i) => (
            <blockquote key={i}>{claim}</blockquote>
          ))
        ) : (
          <p>No findings in this category.</p>
        )}
      </section>
    </>
  );
}
export function TimelineView({
  data,
  inspect,
}: {
  data: Timeline;
  inspect: Inspect;
}) {
  const [year, set] = useState("");
  const years = Array.from(
    new Set(data.events.map((e) => e.date.slice(0, 4))),
  ).map((y) => ({
    year: y,
    count: data.events.filter((e) => e.date.startsWith(y)).length,
  }));
  function open(p: Paper) {
    inspect({
      title: p.source.title || p.source.url,
      source: p.source,
      excerpt: p.fields["Publication date"]?.excerpt,
    });
  }
  return (
    <>
      {years.length > 0 ? (
        <div className="chartPanel">
          <div className="panelTitle">
            Publications by year
            <select
              aria-label="Publication year"
              value={year}
              onChange={(e) => set(e.target.value)}
            >
              <option value="">All years</option>
              {years.map((y) => (
                <option key={y.year}>{y.year}</option>
              ))}
            </select>
          </div>
          <ResponsiveContainer width="100%" height={160}>
            <BarChart data={years}>
              <XAxis dataKey="year" />
              <YAxis width={32} allowDecimals={false} />
              <Tooltip
                cursor={{ fill: "#202443" }}
                contentStyle={{ background: "#101426", borderColor: "#343959" }}
              />
              <Bar
                dataKey="count"
                name="Sources"
                fill="#9180ff"
                radius={[6, 6, 0, 0]}
                maxBarSize={64}
                isAnimationActive={false}
                onClick={(_, i) => set(years[i].year)}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <p className="empty">
          No explicit publication dates. Page age is excluded.
        </p>
      )}
      <div className="milestones">
        {data.events
          .filter((e) => e.date.startsWith(year))
          .map((e) => (
            <button key={e.paper.source.id} onClick={() => open(e.paper)}>
              <time>{e.date}</time>
              <strong>{e.paper.source.title || e.paper.source.url}</strong>
              {e.paper.fields.Methodology && (
                <span>Method · {e.paper.fields.Methodology.value}</span>
              )}
              {e.changes.map((s) => (
                <small key={s}>{s}</small>
              ))}
              {e.findings.map((s) => (
                <span key={s}>{s}</span>
              ))}
              {e.conflicts.map((s) => (
                <span className="tone2" key={s}>
                  Opposing evidence · {s}
                </span>
              ))}
            </button>
          ))}
      </div>
      <h2>Unknown publication date · {data.unknown.length}</h2>
      {data.unknown.map((p) => (
        <button key={p.source.id} className="source" onClick={() => open(p)}>
          {p.source.title || p.source.url}
        </button>
      ))}
    </>
  );
}
