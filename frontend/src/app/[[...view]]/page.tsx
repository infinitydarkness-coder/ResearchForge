import { notFound } from "next/navigation";
export default async function Page({
  params,
}: {
  params: Promise<{ view?: string[] }>;
}) {
  const { view } = await params;
  if (
    view &&
    (view.length !== 1 ||
      ![
        "dashboard",
        "workspace",
        "saved",
        "verification",
        "gaps",
        "compare",
        "matrix",
        "coverage",
        "timeline",
        "graph",
        "reports",
      ].includes(view[0]))
  )
    notFound();
  return null;
}
