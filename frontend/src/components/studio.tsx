"use client";
import { useEffect, useState } from "react";
import { useSettings, useWorkspace } from "./account";
import { usePathname } from "next/navigation";
import Intelligence from "./intelligence";
import dynamic from "next/dynamic";
const Output = dynamic(() => import("./publication"), {
  loading: () => <div className="skeleton" />,
});
import {
  LayoutDashboard,
  Grid2X2,
  ChartPie,
  CalendarRange,
  PanelLeft,
  Plus,
  Bookmark,
  Library,
  Orbit,
  Files,
  ShieldCheck,
  Lightbulb,
  Settings,
  FileText,
  Trash2,
  Pencil,
  X,
  Menu,
  History,
  ArrowUpRight,
  BookOpen,
  CheckCircle2,
} from "lucide-react";
import Home, { Brand, Composer } from "./home";
import { Button } from "./ui/button";
import Workspace from "./workspace";
import {
  api,
  running,
  safeUrl,
  type Session,
  type Source,
  type Inquiry,
} from "@/lib/api";
const modules = [
  ["/verification", "Citation Verification", ShieldCheck],
  ["/gaps", "Research Gap Explorer", Lightbulb],
  ["/compare", "Paper Comparison", Files],
  ["/matrix", "Evidence Matrix", Grid2X2],
  ["/coverage", "Evidence Coverage", ChartPie],
  ["/timeline", "Research Timeline", CalendarRange],
  ["/graph", "Knowledge Graph", Orbit],
  ["/reports", "Reports", FileText],
] as const;
const upcoming = [["Settings", Settings]] as const;
export default function Studio() {
  const localStorage = useWorkspace();
  const settings = useSettings();
  const path = usePathname();
  const current = modules.find(([url]) => url === path);
  const [draft, setDraft] = useState("");
  const [sessions, set] = useState<Session[]>([]),
    [saved, save] = useState<Source[]>([]);
  const [version, reset] = useState(0);
  const [active, select] = useState(""),
    [ready, init] = useState(false),
    [online, health] = useState("Connecting");
  const [error, fail] = useState(""),
    [storage, warn] = useState(""),
    [busy, wait] = useState(false);
  const [collapsed, collapse] = useState(false),
    [open, menu] = useState(false);
  const job = sessions.find((j) => j.id === active);
  useEffect(() => {
    function load() {
      select(new URLSearchParams(location.search).get("id") || "");
      menu(false);
      fail("");
    }
    queueMicrotask(() => {
      load();
      try {
        set(JSON.parse(localStorage.getItem("rf.jobs") || "[]"));
        save(JSON.parse(localStorage.getItem("rf.saved") || "[]"));
      } catch {
        warn("Local history could not be read.");
      }
      init(true);
    });
    window.addEventListener("popstate", load);
    const check = () =>
      api
        .health()
        .then(() => health("API online"))
        .catch(() => health("API offline"));
    check();
    const timer = setInterval(check, 30000);
    return () => {
      clearInterval(timer);
      window.removeEventListener("popstate", load);
    };
  }, [localStorage]);
  useEffect(() => {
    if (ready)
      try {
        localStorage.setItem("rf.jobs", JSON.stringify(sessions));
        localStorage.setItem("rf.saved", JSON.stringify(saved));
      } catch {
        queueMicrotask(() =>
          warn("Storage full. New changes are available only in this tab."),
        );
      }
  }, [sessions, saved, ready, localStorage]);
  function go(to: string, id = "") {
    window.history.pushState(null, "", to + (id ? "?id=" + id : ""));
    select(id);
    fail("");
    menu(false);
    window.scrollTo(0, 0);
  }
  function update(id: string, patch: Partial<Session>) {
    set((old) => old.map((j) => (j.id === id ? { ...j, ...patch } : j)));
  }
  async function start(q: Inquiry) {
    wait(true);
    fail("");
    try {
      const j = await api.start(q);
      set((old) => [
        {
          answers: [],
          ...old.find((x) => x.id === j.id),
          ...j,
          time: Date.now(),
        },
        ...old.filter((x) => x.id !== j.id),
      ]);
      go("/workspace", j.id);
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  function bookmark(s: Source) {
    save((old) =>
      old.some((x) => x.url === s.url)
        ? old.filter((x) => x.url !== s.url)
        : [s, ...old],
    );
  }
  function remove(s: Session) {
    if (
      confirm("Remove this session and its saved outputs from your history?")
    ) {
      if (settings)
        localStorage.setItem(
          "rf.removed",
          JSON.stringify([
            ...JSON.parse(localStorage.getItem("rf.removed") || "[]"),
            s.id,
          ]),
        );
      set((old) => old.filter((x) => x.id !== s.id));
      if (active === s.id) go("/workspace");
    }
  }
  const props = { busy, start, error };
  if (path === "/") return <Home {...props} />;
  const history = sessions.map((s) => (
    <div className={"row " + (s.id === active ? "selected" : "")} key={s.id}>
      <button onClick={() => go("/workspace", s.id)}>
        <FileText />
        <span>
          {s.name || s.request.question}
          <small>
            {s.stage} · {new Date(s.time).toLocaleDateString()}
          </small>
        </span>
      </button>
      <button
        aria-label="Rename session"
        onClick={() => {
          const name = prompt(
            "Session name",
            s.name || s.request.question,
          )?.trim();
          if (name) update(s.id, { name });
        }}
      >
        <Pencil />
      </button>
      {!running(s) && (
        <button aria-label="Delete session" onClick={() => remove(s)}>
          <Trash2 />
        </button>
      )}
    </div>
  ));
  const overview = path === "/dashboard";
  return (
    <div
      className={
        "studio " + (collapsed ? "collapsed " : "") + (open ? "open" : "")
      }
    >
      {open && (
        <button
          className="scrim"
          aria-label="Close navigation"
          onClick={() => menu(false)}
        />
      )}
      <aside>
        <div className="flex justify-between">
          <Brand />
          <button
            className="mobile"
            onClick={() => menu(false)}
            aria-label="Close menu"
          >
            <X />
          </button>
        </div>
        <Button
          onClick={() => {
            setDraft("");
            reset((n) => n + 1);
            go("/workspace");
            requestAnimationFrame(() =>
              document.getElementById("question")?.focus(),
            );
          }}
        >
          <Plus />
          New research
        </Button>
        <nav>
          {(
            [
              ["/dashboard", "Overview", LayoutDashboard],
              ["/workspace", "Research Workspace", Library],
              ["/saved", "Saved sources", Bookmark],
              ...modules,
            ] as const
          ).map(([to, label, Icon]) => (
            <button
              key={to}
              className={path === to ? "selected" : ""}
              onClick={() => {
                setDraft("");
                go(
                  to,
                  to === "/workspace"
                    ? sessions[0]?.id
                    : modules.some(([url]) => url === to)
                      ? active
                      : "",
                );
              }}
            >
              <Icon />
              {label}
            </button>
          ))}
        </nav>
        {settings ? (
          <button onClick={settings}>
            <Settings />
            Settings
          </button>
        ) : (
          <>
            <h4>Coming soon</h4>
            {upcoming.map(([name, Icon]) => (
              <div className="future" key={name}>
                <Icon />
                {name}
              </div>
            ))}
          </>
        )}
        <h4>Research history</h4>
        {history.length ? history : <small>Sessions appear here.</small>}
      </aside>
      <div className="main">
        <div className="bar">
          <button
            aria-label="Toggle sidebar"
            className="desktop"
            onClick={() => collapse(!collapsed)}
          >
            <PanelLeft />
          </button>
          <button
            aria-label="Open menu"
            className="mobile"
            onClick={() => menu(true)}
          >
            <Menu />
          </button>
          {current
            ? current[1]
            : overview
              ? "Overview"
              : path === "/saved"
                ? "Saved sources"
                : "Research Workspace"}
          <small className="ml-auto">
            <i className={online === "API online" ? "ok" : ""} />
            {online}
          </small>
        </div>
        {storage && (
          <p role="alert" className="error">
            {storage}
          </p>
        )}
        {!ready ? (
          <div className="skeleton" />
        ) : path === "/graph" || path === "/reports" ? (
          <Output
            key={path}
            path={path}
            sessions={sessions}
            active={active}
            go={go}
            launch={(q) => {
              reset((n) => n + 1);
              setDraft(q);
              go("/workspace");
            }}
          />
        ) : current ? (
          <Intelligence
            key={path}
            path={path}
            title={current[1]}
            sessions={sessions}
            saved={saved}
            active={active}
            launch={(q) => {
              reset((n) => n + 1);
              setDraft(q);
              go("/workspace");
            }}
          />
        ) : path === "/workspace" && job ? (
          <Workspace
            key={job.id}
            job={job}
            saved={saved}
            bookmark={bookmark}
            update={(p: Partial<Session>) => update(job.id, p)}
            {...props}
          />
        ) : path === "/saved" ? (
          <section className="dash">
            <h1>Saved sources</h1>
            {!saved.length && (
              <p className="empty">
                Bookmark a source in the evidence inspector to keep it here.
              </p>
            )}
            {saved.map((s) => (
              <div className="row" key={s.url}>
                <a
                  target="_blank"
                  rel="noopener noreferrer"
                  href={safeUrl(s.url)?.href}
                >
                  {s.title || s.url}
                  <ArrowUpRight />
                </a>
                <button
                  aria-label="Remove bookmark"
                  onClick={() => bookmark(s)}
                >
                  <Bookmark fill="currentColor" />
                </button>
              </div>
            ))}
          </section>
        ) : (
          <section className="dash">
            <h1>{overview ? "Research overview" : "New research"}</h1>
            <p>Ask a question or choose a research template.</p>
            <Composer
              key={version}
              initial={
                draft && !overview
                  ? { question: draft, depth: "standard" }
                  : undefined
              }
              {...props}
            />
            {overview && (
              <div className="stats">
                {(
                  [
                    [History, "Sessions", sessions.length],
                    [
                      CheckCircle2,
                      "Completed",
                      sessions.filter((s) => s.stage === "completed").length,
                    ],
                    [BookOpen, "Saved sources", saved.length],
                  ] as const
                ).map(([Icon, label, n]) => (
                  <div key={label}>
                    <Icon />
                    <strong>{n}</strong>
                    {label}
                  </div>
                ))}
              </div>
            )}
            <h2>Recent sessions</h2>
            {history.length ? (
              history
            ) : (
              <p className="empty">
                No research sessions yet. Start with a question above.
              </p>
            )}
            <small>History and bookmarks are stored in this browser.</small>
          </section>
        )}
      </div>
    </div>
  );
}
