"use client";
import { useState, useMemo } from "react";
import type { Session } from "@/lib/api";
import { demo, input } from "@/lib/publication";
import { Button } from "./ui/button";
import Knowledge from "./knowledge";
import Reports from "./reports";
import "./publication.css";
export default function Output({
  path,
  sessions,
  active,
  launch,
  go,
}: {
  path: string;
  sessions: Session[];
  active: string;
  launch: (q: string) => void;
  go: (route: string, id?: string) => void;
}) {
  const list = useMemo(
    () => sessions.filter((j) => j.result).map(input),
    [sessions],
  );
  const [id, set] = useState(active);
  const job = id === "demo" ? demo : list.find((s) => s.id === id) || list[0];
  const graph = path === "/graph";
  return (
    <section className="pub">
      <div className="pubhead">
        <h1>{graph ? "Knowledge graph" : "Report builder"}</h1>
        <select
          aria-label="Research session"
          value={job?.id || ""}
          onChange={(e) => set(e.target.value)}
        >
          {!list.length && <option value="">Select a session</option>}
          {list.map((j) => (
            <option key={j.id} value={j.id}>
              {j.question}
            </option>
          ))}
          <option value="demo">{demo.question}</option>
        </select>
      </div>
      {!job ? (
        <div className="empty">
          <h3>No completed sessions in this browser</h3>
          <p>
            Choose a synthetic example to explore this tool without credits. It
            stays separate from your history.
          </p>
          <Button onClick={() => set("demo")}>Explore synthetic demo</Button>
        </div>
      ) : graph ? (
        <Knowledge key={job.id} job={job} launch={launch} go={go} />
      ) : (
        <Reports key={job.id} job={job} />
      )}
    </section>
  );
}
