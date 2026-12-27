import { categories, save, type Graph } from "./publication";
import { arrange, type Positions } from "./layout";

const esc = (s: string) =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
function wrap(s: string, width: number) {
  const chunks: string[] = [];
  let line = "";
  for (const word of s.split(/\s+/)) {
    if (line && line.length + 1 + word.length > width) {
      chunks.push(line);
      line = "";
    }
    for (const c of word) {
      if (line.length === width) {
        chunks.push(line);
        line = "";
      }
      line += c;
    }
    line += " ";
  }
  return [...chunks, line.trim()];
}
export function diagram(g: Graph, positions?: Positions) {
  const pos = positions || arrange(g),
    points = g.nodes.map((n) => pos[n.id]);
  const left = Math.min(0, ...points.map((p) => p.x)),
    top = Math.min(0, ...points.map((p) => p.y));
  const title = wrap(g.title, 58),
    offset = 160 + title.length * 30;
  const w = Math.max(960, ...points.map((p) => p.x - left + 280)),
    h = Math.max(320, ...points.map((p) => p.y - top + offset + 140));
  const label = (
    x: number,
    y: number,
    t: string,
    color = "#eff2ff",
    size = 14,
  ) =>
    '<text x="' +
    x +
    '" y="' +
    y +
    '" font-size="' +
    size +
    '" fill="' +
    color +
    '">' +
    esc(t) +
    "</text>";
  let raw =
    '<svg xmlns="http://www.w3.org/2000/svg" width="' +
    w +
    '" height="' +
    h +
    '" viewBox="0 0 ' +
    w +
    " " +
    h +
    '" font-family="Arial,sans-serif"><rect width="100%" height="100%" fill="#090d1c"/><defs><marker id="a" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8" fill="#c1c9e3"/></marker></defs>';
  raw += label(32, 28, "ResearchForge   /   " + g.origin, "#b8abff");
  title.forEach((t, i) => (raw += label(32, 62 + i * 30, t, "white", 24)));
  Object.values(categories).forEach(
    ([text, color], i) =>
      (raw += label(
        32 + (i % 4) * 219,
        offset - 68 + Math.floor(i / 4) * 24,
        "● " + text,
        color,
      )),
  );
  const point = (id: string) => ({
    x: pos[id].x - left + 32,
    y: pos[id].y - top + offset,
  });
  for (const e of g.edges) {
    const a = point(e.source),
      b = point(e.target),
      x = a.x + 204,
      y = a.y + 42,
      m = (x + b.x) / 2;
    raw +=
      '<path d="M' +
      x +
      "," +
      y +
      " C" +
      m +
      "," +
      y +
      " " +
      m +
      "," +
      (b.y + 42) +
      " " +
      b.x +
      "," +
      (b.y + 42) +
      '" stroke="' +
      (e.relation === "Contradicts"
        ? "#ff808a"
        : e.relation === "Supports"
          ? "#69db9b"
          : "#7f88b2") +
      '" stroke-width="1.7" fill="none" marker-end="url(#a)"><title>' +
      esc(e.relation) +
      "</title></path>";
  }
  for (const v of g.nodes) {
    const { x, y } = point(v.id),
      [type, color] = categories[v.kind];
    raw +=
      '<rect x="' +
      x +
      '" y="' +
      y +
      '" width="204" height="84" rx="12" stroke="' +
      color +
      '" fill="#151a30"/>' +
      label(x + 12, y + 20, type, color, 12);
    const lines = wrap(v.title, 22);
    lines
      .slice(0, 3)
      .forEach(
        (s, i) =>
          (raw += label(
            x + 12,
            y + 39 + i * 16,
            s + (i === 2 && lines.length > 3 ? "…" : ""),
            "white",
            13,
          )),
      );
  }
  return { svg: raw + "</svg>", w, h };
}
export async function exportGraph(
  g: Graph,
  format: string,
  positions?: Positions,
) {
  if (format === "JSON")
    return save(
      new Blob([JSON.stringify({ ...g, legend: categories }, null, 2)], {
        type: "application/json",
      }),
      "ResearchForge-graph.json",
    );
  const { svg, w, h } = diagram(g, positions);
  const blob = new Blob([svg], { type: "image/svg+xml" });
  if (format === "SVG") return save(blob, "ResearchForge-graph.svg");
  const scale = Math.min(
    2,
    15500 / Math.max(w, h),
    Math.sqrt(44000000 / w / h),
  );
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(w * scale);
  canvas.height = Math.ceil(h * scale);
  const img = new Image();
  img.src = URL.createObjectURL(blob);
  try {
    await img.decode();
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
    const png = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve),
    );
    if (!png) throw Error();
    save(png, "ResearchForge-graph.png");
  } finally {
    URL.revokeObjectURL(img.src);
  }
}
