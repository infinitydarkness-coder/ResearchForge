"use client";
import { useRef, useEffect } from "react";
export default function Landscape() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!,
      ctx = canvas.getContext("2d")!;
    function paint() {
      const w = canvas.clientWidth,
        h = canvas.clientHeight,
        d = Math.min(devicePixelRatio, 2);
      canvas.width = w * d;
      canvas.height = h * d;
      ctx.scale(d, d);
      let seed = 197;
      const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      for (let i = 0; i < w * 0.95; i++) {
        const x = rand() * w,
          y = rand() * h,
          r = rand();
        ctx.fillStyle = "rgba(181,194,255," + r * r * 0.64 + ")";
        ctx.fillRect(x, y, r * 1.7, r * 1.7);
      }
      ctx.globalCompositeOperation = "lighter";
      for (let j = 0; j < 132; j++) {
        const z = j / 132;
        const points = [];
        for (let i = -2; i <= w / 3 + 2; i++) {
          const x = i * 3,
            t = x / w;
          const ridge =
            Math.sin(t * 10 + z * 3.6 - 0.9) * 0.064 +
            Math.sin(t * 17 - z * 4 + 1.7) * 0.052;
          const side = Math.pow(Math.abs(2 * t - 1), 1.3);
          const y =
            h *
            (0.73 +
              z * 0.245 -
              side * (0.38 + 0.14 * Math.sin(7 * z + t * 2)) +
              ridge +
              Math.cos(t * 6 + z * 3) * 0.063);
          points.push([x, y]);
        }
        const grad = ctx.createLinearGradient(0, 0, w, 0);
        grad.addColorStop(0, "#358aff");
        grad.addColorStop(0.18, "#566aff");
        grad.addColorStop(0.49, "#514cc4");
        grad.addColorStop(0.76, "#8451ff");
        grad.addColorStop(1, "#b664ff");
        ctx.strokeStyle = grad;
        ctx.fillStyle = grad;
        ctx.globalAlpha = 0.07 * (1 - z * 0.58);
        ctx.lineWidth = 0.65;
        ctx.beginPath();
        points.forEach(([x, y]) => ctx.lineTo(x, y));
        ctx.stroke();
        for (let i = j % 2; i < points.length; i += 2) {
          const [x, y] = points[i],
            r = rand();
          ctx.globalAlpha = (0.14 + r * r * 0.63) * (1 - z * 0.65);
          ctx.fillRect(x, y, r * 1.25 + 0.45, r * 1.25 + 0.45);
          if (r > 0.965) {
            ctx.globalAlpha = 0.55;
            ctx.fillRect(x, y - 60 * rand(), 1.8, 1.8);
          }
        }
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
    }
    const ro = new ResizeObserver(paint);
    ro.observe(canvas);
    return () => ro.disconnect();
  }, []);
  return <canvas ref={ref} aria-hidden className="landscape" />;
}
