"use client";
import { useWorkspace } from "./account";
import Link from "next/link";
import { useState } from "react";
import { motion } from "framer-motion";
import {
  ArrowRight,
  ChevronDown,
  Clock3,
  Layers,
  Search,
  ScanSearch,
  BookOpen,
  Network,
  ShieldCheck,
  Menu,
  X,
  LoaderCircle,
  Lightbulb,
  TrendingUp,
  Atom,
  Globe2,
} from "lucide-react";
import type { Inquiry, Depth } from "@/lib/api";
import Landscape from "./landscape";
import { Button } from "./ui/button";

export function Brand() {
  return (
    <Link className="brand" href="/">
      <svg width="34" height="34" viewBox="0 0 36 36" fill="none" aria-hidden>
        <path d="M2 10 18 1 34 10 18 19Z" fill="#a899ff" />
        <path d="m2 17 5-3 11 6 11-6 5 3-16 9z" fill="#8268ff" />
        <path d="m2 24 5-3 11 6 11-6 5 3-16 9z" fill="#5844da" />
      </svg>
      ResearchForge
    </Link>
  );
}
export const templates = [
  {
    icon: Atom,
    title: "Quantum computing",
    q: "What barriers remain to fault-tolerant quantum computing?",
  },
  {
    icon: TrendingUp,
    title: "AI in education",
    q: "How does generative AI affect student learning outcomes?",
  },
  {
    icon: Globe2,
    title: "Climate adaptation",
    q: "Compare the evidence for urban heat adaptation strategies.",
  },
];
export type QueryProps = {
  start: (q: Inquiry) => void;
  busy: boolean;
  error: string;
  initial?: Inquiry;
};
export function Composer({ start, busy, error, initial }: QueryProps) {
  const [question, set] = useState(initial?.question || "");
  const memory = useWorkspace();
  const [depth, level] = useState<Depth>(
    () =>
      initial?.depth ||
      (typeof window !== "undefined" &&
        (memory.getItem("rf.depth") as Depth)) ||
      "standard",
  );
  const [fresh, filter] = useState(initial?.freshness || "");
  function submit() {
    if (!question.trim()) {
      document.getElementById("question")?.focus();
      return;
    }
    if (!busy)
      start({
        question: question.trim(),
        depth,
        freshness: (fresh || undefined) as Inquiry["freshness"],
      });
  }
  return (
    <div className="composerWrap">
      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <div className="flex gap-3 items-start">
          <Search size={22} />
          <textarea
            id="question"
            aria-label="Research question"
            value={question}
            onChange={(e) => set(e.target.value)}
            maxLength={1000}
            onKeyDown={(e) => {
              if (
                e.key === "Enter" &&
                !e.shiftKey &&
                !e.nativeEvent.isComposing
              ) {
                e.preventDefault();
                submit();
              }
            }}
            rows={2}
            placeholder="What would you like to research?"
          />
        </div>
        <div className="controls">
          <label>
            <Layers />
            {depth}
            <ChevronDown />
            <select
              aria-label="Research depth"
              value={depth}
              onChange={(e) => level(e.target.value as Depth)}
            >
              {["lite", "standard", "deep", "exhaustive"].map((d) => (
                <option key={d} value={d}>
                  {d[0].toUpperCase() + d.slice(1)}
                </option>
              ))}
            </select>
          </label>
          <label>
            <Clock3 />
            {fresh ? "Past " + fresh : "Any time"}
            <ChevronDown />
            <select
              aria-label="Freshness"
              value={fresh}
              onChange={(e) => filter(e.target.value)}
            >
              <option value="">Any time</option>
              {["day", "week", "month", "year"].map((f) => (
                <option value={f} key={f}>
                  Past {f}
                </option>
              ))}
            </select>
          </label>
          <Button aria-label="Start research" disabled={busy}>
            {busy ? (
              <LoaderCircle className="animate-spin" />
            ) : (
              <>
                <span>Start research</span>
                <ArrowRight />
              </>
            )}
          </Button>
        </div>
      </form>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <div className="suggestions">
        {templates.map(({ icon: Icon, title, q }) => (
          <button
            key={title}
            onClick={() => {
              set(q);
              document.getElementById("question")?.focus();
            }}
          >
            <Icon />
            {title}
          </button>
        ))}
      </div>
    </div>
  );
}
const flow = [
  {
    icon: ScanSearch,
    name: "Discover",
    copy: "Search the web for relevant papers and articles, filtered by research depth and date.",
  },
  {
    icon: BookOpen,
    name: "Extract",
    copy: "Read passages from the original pages and keep their source links attached.",
  },
  {
    icon: ShieldCheck,
    name: "Verify",
    copy: "Inspect exact text matches, missing references and opposing evidence for each finding.",
  },
  {
    icon: Lightbulb,
    name: "Explore gaps",
    copy: "Review unanswered questions and limitations from standard or deeper research.",
  },
];
export default function Home(props: QueryProps) {
  const [step, choose] = useState(0),
    [open, toggle] = useState(false);
  return (
    <main className="home">
      <header>
        <Brand />
        <nav className={open ? "shown" : ""}>
          <Link href="#workflow" onClick={() => toggle(false)}>
            How it works
          </Link>
          <Link href="#features" onClick={() => toggle(false)}>
            Features
          </Link>
          <Link href="/dashboard">Dashboard</Link>
        </nav>
        <Link className="primary" href="/dashboard">
          Get started <ArrowRight />
        </Link>
        <button
          aria-label="Toggle navigation"
          className="mobile"
          onClick={() => toggle(!open)}
        >
          {open ? <X /> : <Menu />}
        </button>
      </header>
      <section className="hero">
        <Landscape />
        <motion.div
          className="heroBody"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55 }}
        >
          <div className="byline">
            <i>
              <b />
              <b />
              <b />
              <b />
            </i>
            Powered by <strong>You.com</strong>
          </div>
          <h1>
            Research beyond search<span>.</span>
          </h1>
          <p>Search deeper. Verify evidence. Discover research gaps.</p>
          <Composer {...props} />
        </motion.div>
      </section>
      <section className="flow" id="workflow">
        <h2>How it works</h2>
        <div className="steps">
          {flow.map(({ icon: Icon, name }, i) => (
            <button
              key={name}
              onClick={() => choose(i)}
              aria-pressed={i === step}
            >
              <span>
                <Icon />
              </span>
              {name}
            </button>
          ))}
        </div>
        <p aria-live="polite">{flow[step].copy}</p>
      </section>
      <section id="features">
        <h2>Research tools</h2>
        <div>
          {[
            [
              Network,
              "Connected evidence",
              "Follow a finding to its citations and compare excerpts side by side.",
            ],
            [
              ShieldCheck,
              "Citation checks",
              "Separate literal support from partial matches and missing evidence.",
            ],
            [
              BookOpen,
              "Personal library",
              "Save useful sources and return to research sessions on this device.",
            ],
          ].map(([Icon, title, copy]) => {
            const I = Icon as typeof Network;
            return (
              <article key={String(title)}>
                <I />
                <h3>{String(title)}</h3>
                <p>{String(copy)}</p>
              </article>
            );
          })}
        </div>
        <Link className="primary" href="/dashboard">
          Open dashboard <ArrowRight />
        </Link>
      </section>
    </main>
  );
}
