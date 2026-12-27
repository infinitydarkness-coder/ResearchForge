import dagre from "@dagrejs/dagre";
import { type Graph, type Kind } from "./publication";

export const modes = [
  "Overview",
  "Evidence path",
  "Contradictions",
  "Gap discovery",
] as const;
export type Mode = (typeof modes)[number];
const only: Record<Mode, Kind[]> = {
  Overview: [],
  "Evidence path": ["finding", "paper", "web"],
  Contradictions: ["contradiction", "paper", "web", "finding"],
  "Gap discovery": ["gap", "direction", "paper", "web", "finding"],
};
export function visible(
  graph: Graph,
  mode: Mode,
  hidden: Kind[],
  relation: string,
  query: string,
  limit: number,
  marks?: string[],
) {
  const lookup = new Map(graph.nodes.map((n) => [n.id, n]));
  let nodes = graph.nodes.filter(
    (n) =>
      (!only[mode].length || only[mode].includes(n.kind)) &&
      !hidden.includes(n.kind),
  );
  let edges = graph.edges.filter((e) => !relation || e.relation === relation);
  if (mode === "Contradictions" || mode === "Gap discovery") {
    const center = mode === "Contradictions" ? "contradiction" : "gap";
    const core = new Set(
      nodes.filter((n) => n.kind === center).map((n) => n.id),
    );
    const connected = new Set(core);
    for (const e of graph.edges)
      if (core.has(e.source) || core.has(e.target)) {
        connected.add(e.source);
        connected.add(e.target);
      }
    if (center === "contradiction")
      for (const e of graph.edges)
        if (connected.has(e.target) && lookup.get(e.target)?.kind === "finding")
          connected.add(e.source);
    nodes = nodes.filter((n) => connected.has(n.id));
  }
  if (relation) {
    const ids = new Set(edges.flatMap((e) => [e.source, e.target]));
    nodes = nodes.filter((n) => ids.has(n.id));
  }
  if (query || marks) {
    const hits = new Set(
      nodes
        .filter(
          (n) =>
            (!marks || marks.includes(n.id)) &&
            n.title.toLowerCase().includes(query.toLowerCase()),
        )
        .map((n) => n.id),
    );
    const near = new Set(
      edges
        .filter((e) => hits.has(e.source) || hits.has(e.target))
        .flatMap((e) => [e.source, e.target]),
    );
    nodes = [
      ...nodes.filter((n) => hits.has(n.id)),
      ...nodes.filter((n) => !hits.has(n.id) && near.has(n.id)),
    ];
  }
  const total = nodes.length;
  if (total > limit) {
    const kinds = new Set(nodes.map((n) => n.kind));
    const head = nodes.filter((n) => {
      if (!kinds.has(n.kind)) return false;
      kinds.delete(n.kind);
      return true;
    });
    nodes = [...head, ...nodes.filter((n) => !head.includes(n))].slice(
      0,
      limit,
    );
  }
  const ids = new Set(nodes.map((n) => n.id));
  edges = edges.filter((e) => ids.has(e.source) && ids.has(e.target));
  const sources = new Set(nodes.flatMap((n) => n.refs));
  return {
    total,
    graph: {
      ...graph,
      nodes,
      edges,
      references: graph.references.filter((r) => sources.has(r.number)),
    },
  };
}
export type Positions = Record<string, { x: number; y: number }>;
export function arrange(graph: Graph) {
  const g = new dagre.graphlib.Graph();
  g.setGraph({
    rankdir: "LR",
    nodesep: 32,
    ranksep: 84,
    marginx: 22,
    marginy: 22,
    ranker: "longest-path",
  });
  g.setDefaultEdgeLabel(() => ({}));
  graph.nodes.forEach((n) => g.setNode(n.id, { width: 204, height: 84 }));
  graph.edges.forEach((e) => g.setEdge(e.source, e.target));
  if (graph.nodes.length) dagre.layout(g);
  return Object.fromEntries(
    graph.nodes.map((n) => {
      const pos = g.node(n.id);
      return [n.id, { x: pos.x - 102, y: pos.y - 42 }];
    }),
  ) as Positions;
}
