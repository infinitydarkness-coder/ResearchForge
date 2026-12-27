import { useEffect, useState, useMemo, useRef } from "react";
import {
  ReactFlow,
  Controls,
  MiniMap,
  Background,
  Handle,
  Position,
  MarkerType,
  type ReactFlowInstance,
  type NodeProps,
  type Node,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  BookOpen,
  Globe2,
  Users,
  ScanSearch,
  Lightbulb,
  ArrowUpRight,
  GitFork,
  FlaskConical,
  CheckCircle2,
  Maximize2,
  Minimize2,
  RotateCcw,
  X,
  Bookmark,
  Focus,
  Download,
} from "lucide-react";
import {
  type Input,
  type Graph,
  type Vertex,
  type Kind,
  categories,
  scoped,
} from "@/lib/publication";
import {
  arrange,
  visible,
  modes,
  type Mode,
  type Positions,
} from "@/lib/layout";
import { safeUrl } from "@/lib/api";
import { Button } from "./ui/button";
import { useWorkspace } from "./account";

const icons = {
  topic: ScanSearch,
  paper: BookOpen,
  web: Globe2,
  author: Users,
  finding: CheckCircle2,
  contradiction: GitFork,
  gap: Lightbulb,
  direction: FlaskConical,
};
type CardNode = Node<{ v: Vertex }, "card">;
function Card({ data: { v } }: NodeProps<CardNode>) {
  const Icon = icons[v.kind],
    color = categories[v.kind][1];
  return (
    <div
      className="vertex"
      style={{ borderColor: color + "88" }}
      title={v.title}
    >
      <Handle isConnectable={false} type="target" position={Position.Left} />
      <div style={{ color }}>
        <Icon />
        {categories[v.kind][0]}
      </div>
      <strong>{v.title}</strong>
      <Handle isConnectable={false} type="source" position={Position.Right} />
    </div>
  );
}
const types = { card: Card };
type Actions = {
  job: Input;
  go: (path: string, id?: string) => void;
  launch: (q: string) => void;
};
export default function Knowledge(props: Actions) {
  const { job } = props;
  const [data, set] = useState<Graph>(),
    [error, fail] = useState(""),
    [retry, reset] = useState(0);
  useEffect(() => {
    let stale = false;
    scoped<Graph>(job)
      .then((d) => {
        if (!stale) set(d);
      })
      .catch((e) => {
        if (!stale) fail(e.message);
      });
    return () => {
      stale = true;
    };
  }, [job, retry]);
  if (error)
    return (
      <div role="alert" className="error">
        {error}{" "}
        <button
          onClick={() => {
            fail("");
            reset(retry + 1);
          }}
        >
          Retry
        </button>
      </div>
    );
  if (!data) return <div className="skeleton" />;
  return <Canvas {...props} graph={data} />;
}
function Canvas({ graph, job, go, launch }: Actions & { graph: Graph }) {
  const localStorage = useWorkspace();
  const [mode, switchTo] = useState<Mode>("Overview"),
    [relation, relate] = useState(""),
    [query, search] = useState("");
  const [hidden, hide] = useState<Kind[]>([]),
    [id, select] = useState(""),
    [limit, more] = useState(36);
  const [moved, move] = useState<Positions>({}),
    [full, expand] = useState(false),
    [version, reset] = useState(0);
  const key = "rf.nodes." + job.id;
  const [saved, mark] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(key) || "[]");
    } catch {
      return [];
    }
  });
  const [only, bookmarks] = useState(false),
    [error, fail] = useState("");
  const ref = useRef<ReactFlowInstance<CardNode> | null>(null);
  const { graph: g, total } = useMemo(
    () =>
      visible(
        graph,
        mode,
        hidden,
        relation,
        query,
        limit,
        only ? saved : undefined,
      ),
    [graph, mode, hidden, relation, query, limit, only, saved],
  );
  const pos = useMemo(() => arrange(g), [g]);
  const picked = graph.nodes.find((n) => n.id === id);
  const links = graph.edges.filter((e) => [e.source, e.target].includes(id));
  const related = new Set(links.flatMap((e) => [e.source, e.target]));
  const nodes: CardNode[] = g.nodes.map((v) => ({
    id: v.id,
    type: "card",
    width: 204,
    height: 84,
    measured: { width: 204, height: 84 },
    position: moved[v.id] || pos[v.id],
    data: { v },
    ariaLabel: categories[v.kind][0] + " " + v.title,
    selected: v.id === id,
    style: { opacity: id && !related.has(v.id) && v.id !== id ? 0.23 : 1 },
  }));
  const edges = g.edges.map((e) => {
    const focus = e.source === id || e.target === id;
    const color =
      e.relation === "Contradicts"
        ? "#fa7187"
        : e.relation === "Supports"
          ? "#53c99a"
          : focus
            ? "#b49bff"
            : "#646b98";
    return {
      ...e,
      label: focus ? e.relation : undefined,
      style: {
        stroke: color,
        strokeWidth: focus ? 2.3 : 1.6,
        opacity: id && !focus ? 0.22 : 1,
      },
      labelStyle: { fill: "#fff", fontSize: 11 },
      labelBgStyle: { fill: "#171c35" },
      markerEnd: { type: MarkerType.ArrowClosed, color },
      ariaLabel: e.relation,
    };
  });
  function restart() {
    select("");
    move({});
    reset((n) => n + 1);
  }
  function all() {
    switchTo("Overview");
    relate("");
    hide([]);
    bookmarks(false);
    search("");
    more(36);
    restart();
  }
  function focus(nodeId: string) {
    const p = moved[nodeId] || pos[nodeId];
    if (p) ref.current?.setCenter(p.x + 102, p.y + 42, { zoom: 1 });
  }
  function pick(nodeId: string) {
    select(nodeId);
    if (nodeId && !pos[nodeId]) {
      all();
      search(graph.nodes.find((n) => n.id === nodeId)?.title || "");
      select(nodeId);
    }
  }
  useEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        select("");
        expand(false);
      }
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, []);
  return (
    <div className={"atlas " + (full ? "wide" : "")}>
      <div className="modes">
        {modes.map((m) => (
          <button
            aria-pressed={mode === m}
            key={m}
            onClick={() => {
              all();
              switchTo(m);
            }}
          >
            {m}
          </button>
        ))}
      </div>
      <div className="tools">
        <input
          type="search"
          placeholder="Search node titles"
          aria-label="Search node titles"
          value={query}
          onChange={(e) => {
            search(e.target.value);
            restart();
          }}
        />
        <select
          aria-label="Inspect a node"
          className="jumpNode"
          value={id}
          onChange={(e) => {
            pick(e.target.value);
            focus(e.target.value);
          }}
        >
          <option value="">Inspect a node</option>
          {g.nodes.map((n) => (
            <option key={n.id} value={n.id}>
              {n.title}
            </option>
          ))}
        </select>
        <select
          aria-label="Relationship"
          value={relation}
          onChange={(e) => {
            relate(e.target.value);
            restart();
          }}
        >
          <option value="">All relationships</option>
          {Array.from(new Set(graph.edges.map((e) => e.relation))).map((r) => (
            <option key={r}>{r}</option>
          ))}
        </select>
        <button
          title="Bookmarks only"
          aria-label="Bookmarks only"
          aria-pressed={only}
          onClick={() => {
            bookmarks(!only);
            restart();
          }}
        >
          <Bookmark />
        </button>
        <button title="Reset layout" aria-label="Reset layout" onClick={all}>
          <RotateCcw />
        </button>
        <button
          title="Fullscreen"
          aria-label="Fullscreen"
          aria-pressed={full}
          onClick={() => {
            expand(!full);
            reset((v) => v + 1);
          }}
        >
          {full ? <Minimize2 /> : <Maximize2 />}
        </button>
        <details className="graphDownloads">
          <summary>
            <Download />
            Export
          </summary>
          <div>
            {["Complete", "Filtered"].map((scope) => (
              <div key={scope}>
                {scope}
                {["JSON", "SVG", "PNG"].map((format) => (
                  <button
                    key={format}
                    onClick={async () => {
                      try {
                        fail("");
                        const { exportGraph } =
                          await import("@/lib/graph-export");
                        await exportGraph(
                          scope === "Complete" ? graph : g,
                          format,
                          scope === "Filtered"
                            ? { ...pos, ...moved }
                            : undefined,
                        );
                      } catch {
                        fail(
                          "Export failed. Reduce the visible graph or download JSON.",
                        );
                      }
                    }}
                  >
                    {format}
                  </button>
                ))}
              </div>
            ))}
          </div>
        </details>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="graphBody">
        <div className="net">
          <ReactFlow<CardNode>
            key={version}
            nodes={nodes}
            edges={edges}
            nodeTypes={types}
            onInit={(f) => {
              ref.current = f;
            }}
            colorMode="dark"
            minZoom={0.04}
            maxZoom={2}
            nodesConnectable={false}
            fitView
            fitViewOptions={{ padding: 0.14, maxZoom: 1.2 }}
            onlyRenderVisibleElements={nodes.length > 60}
            onNodesChange={(changes) => {
              for (const c of changes) {
                if (c.type === "position" && c.position)
                  move((old) => ({ ...old, [c.id]: c.position! }));
                if (c.type === "select" && c.selected) select(c.id);
              }
            }}
            onNodeClick={(_, n) => select(n.id)}
            onPaneClick={() => select("")}
            deleteKeyCode={null}
          >
            <Background gap={22} size={1.2} color="#343953" />
            <Controls
              showInteractive={false}
              fitViewOptions={{ padding: 0.14 }}
            />
            <MiniMap
              pannable
              zoomable
              nodeColor={(n) => categories[(n.data as { v: Vertex }).v.kind][1]}
            />
          </ReactFlow>
          {!nodes.length && (
            <button className="emptyGraph" onClick={all}>
              No matching nodes · Reset filters
            </button>
          )}
          <div className="nodeCount">
            {nodes.length} of {total} nodes{" "}
            {nodes.length < total && (
              <button
                onClick={() => {
                  more(limit + 36);
                  restart();
                }}
              >
                Show more
              </button>
            )}
          </div>
        </div>
        {picked && (
          <section className="graphInspector">
            <div className="panelTitle">
              <span style={{ color: categories[picked.kind][1] }}>
                {categories[picked.kind][0]}
              </span>
              <button aria-label="Close inspector" onClick={() => select("")}>
                <X />
              </button>
            </div>
            <h3>{picked.title}</h3>
            <small>{picked.status}</small>
            <p>{picked.description}</p>
            <div className="actions">
              <button
                aria-label="Bookmark node"
                aria-pressed={saved.includes(id)}
                onClick={() => {
                  const ids = saved.includes(id)
                    ? saved.filter((x) => x !== id)
                    : [...saved, id];
                  mark(ids);
                  try {
                    localStorage.setItem(key, JSON.stringify(ids));
                  } catch {
                    fail("Bookmark is only available in this view.");
                  }
                }}
              >
                <Bookmark />
                Save
              </button>
              <button onClick={() => focus(id)}>
                <Focus />
                Focus
              </button>
              {job.id !== "demo" && (
                <button onClick={() => go("/workspace", job.id)}>
                  Session
                  <ArrowUpRight />
                </button>
              )}
            </div>
            {picked.question && (
              <Button onClick={() => launch(picked.question.slice(0, 1000))}>
                Draft research question
              </Button>
            )}
            {picked.refs
              .map((n) => graph.references.find((r) => r.number === n)!)
              .map((r) => (
                <div className="graphRef" key={r.number}>
                  <strong>
                    [{r.number}] {r.title}
                  </strong>
                  <small>
                    {[
                      r.authors,
                      r.published,
                      r.method,
                      r.dataset,
                      r.population,
                      r.metric,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </small>
                  {r.urls.map((u) => (
                    <a
                      href={safeUrl(u)?.href}
                      target="_blank"
                      rel="noreferrer"
                      key={u}
                    >
                      Open source · {safeUrl(u)?.hostname}
                      <ArrowUpRight />
                    </a>
                  ))}
                </div>
              ))}
            {picked.evidence.length > 0 && (
              <details open>
                <summary>Inspect evidence · {picked.evidence.length}</summary>
                {picked.evidence.map((t, i) => (
                  <blockquote key={i}>
                    <small>
                      [{t.number}] {t.relation} · {t.origin}
                    </small>
                    {t.text}
                    <small>{t.reason}</small>
                  </blockquote>
                ))}
              </details>
            )}
            <h4>Connected nodes</h4>
            {links.map((e) => {
              const node = graph.nodes.find(
                (n) => n.id === (e.source === id ? e.target : e.source),
              )!;
              return (
                <button
                  key={e.id}
                  className="neighbor"
                  onClick={() => pick(node.id)}
                >
                  <small>
                    {e.source === id ? "→" : "←"} {e.relation}
                  </small>
                  {node.title}
                </button>
              );
            })}
          </section>
        )}
      </div>
      <div className="legend">
        {(Object.keys(categories) as Kind[]).map((k) => (
          <button
            key={k}
            aria-pressed={!hidden.includes(k)}
            onClick={() => {
              hide(
                hidden.includes(k)
                  ? hidden.filter((x) => x !== k)
                  : [...hidden, k],
              );
              restart();
            }}
          >
            <i style={{ background: categories[k][1] }} />
            {categories[k][0]}
          </button>
        ))}
      </div>
      <small>
        {graph.origin} · Select a category to collapse or expand its nodes.
      </small>
    </div>
  );
}
