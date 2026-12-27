import { expect, test } from "vitest";
import { visible, arrange } from "./layout";
import { diagram } from "./graph-export";
import { type Graph, type Kind } from "./publication";
const graph: Graph = {
  title: "Synthetic <script>",
  origin: "Synthetic demo",
  references: [],
  nodes: (
    ["topic", "web", "finding", "gap", "direction", "contradiction"] as Kind[]
  ).map((kind, i) => ({
    id: String(i),
    title: kind,
    kind,
    refs: [],
    status: "",
    description: "",
    question: "",
    evidence: [],
  })),
  edges: [
    [0, 1],
    [1, 2],
    [2, 3],
    [3, 4],
    [5, 2],
  ].map(([a, b], i) => ({
    id: String(i),
    source: String(a),
    target: String(b),
    relation: i === 1 ? "Supports" : "Contains",
  })),
};
test("one-hop search and relationship filters", () => {
  expect(
    visible(graph, "Overview", [], "Supports", "", 36).graph.nodes,
  ).toHaveLength(2);
  expect(
    visible(graph, "Overview", [], "", "web", 36).graph.nodes,
  ).toHaveLength(3);
  expect(
    visible(graph, "Contradictions", [], "", "", 36).graph.nodes.map(
      (n) => n.id,
    ),
  ).toContain("1");
  expect(
    visible(graph, "Gap discovery", ["direction"], "", "", 36).graph.nodes.map(
      (n) => n.id,
    ),
  ).not.toContain("4");
});
test("layout is stable and SVG escapes untrusted titles", () => {
  const p = arrange(graph);
  expect(p).toEqual(arrange(graph));
  expect(new Set(Object.values(p).map((v) => JSON.stringify(v))).size).toBe(6);
  const svg = diagram(graph).svg;
  expect(svg).toContain("&lt;script&gt;");
  expect(svg).not.toContain("<script>");
});
test("large graphs render progressively", () => {
  const big = {
    ...graph,
    nodes: Array.from({ length: 180 }, (_, i) => ({
      ...graph.nodes[1],
      id: String(i),
    })),
  };
  expect(visible(big, "Overview", [], "", "", 36).graph.nodes).toHaveLength(36);
});
