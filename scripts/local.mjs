import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
const local = process.argv.includes("--offline");
const env = {
  ...process.env,
  ...(local ? { RESEARCHFORGE_AUTH_MODE: "local" } : {}),
  RESEARCHFORGE_LOCAL_TOKEN: randomBytes(32).toString("hex"),
  YOU_PAID_ENABLED: "false",
  API_BASE_URL: "http://127.0.0.1:8000",
  NEXT_TELEMETRY_DISABLED: "1",
};
const root = fileURLToPath(new URL("../", import.meta.url));
const children = [];
function run(program, args, dir, vars) {
  const child = spawn(program, args, {
    cwd: root + dir,
    stdio: "inherit",
    env: vars,
    windowsHide: true,
  });
  children.push(child);
  child.once("exit", () =>
    children.forEach((p) => {
      if (p !== child) p.kill();
    }),
  );
}
run(
  root +
    "backend/.venv/" +
    (process.platform === "win32" ? "Scripts/python.exe" : "bin/python"),
  ["-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "8000"],
  "backend",
  env,
);
const web = { ...env };
delete web.YOU_API_KEY;
delete web.RF_WORKER_KEY;
run(
  process.execPath,
  ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", "3000"],
  "frontend",
  web,
);
process.on("SIGINT", () => children.forEach((p) => p.kill()));
