"use client";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { ApiError, call, type Session } from "@/lib/api";
import "./account.css";
import { Button } from "./ui/button";

type Workspace = {
  id: string;
  email: string;
  revision: number;
  sessions: Session[];
  preferences: Record<string, string>;
};
type Store = Pick<Storage, "getItem" | "setItem">;
const local: Store = {
  getItem: (k) => localStorage.getItem(k),
  setItem: (k, v) => localStorage.setItem(k, v),
};
const Memory = createContext<Store>(local);
export const useWorkspace = () => useContext(Memory);

const labels = {
  login: "Sign in",
  register: "Create account",
  recovery: "Send reset link",
  resend: "Resend verification",
  password: "Set new password",
};
type Mode = keyof typeof labels;
const SettingsPanel = createContext<(() => void) | null>(null);
export const useSettings = () => useContext(SettingsPanel);
export default function Account({
  children,
  google,
}: {
  children: ReactNode;
  google: boolean;
}) {
  const [data, load] = useState<Workspace>(),
    [busy, working] = useState(true),
    [mode, choose] = useState<Mode>("login"),
    [error, fail] = useState(""),
    [notice, tell] = useState("");
  async function refresh() {
    try {
      const query = new URLSearchParams(location.search);
      const code = query.get("code");
      if (code || query.has("error")) {
        window.history.replaceState(null, "", location.pathname);
        if (!code) throw new Error("Verification failed. Request a new email.");
        const result = await call<{ recovery: boolean }>("account/exchange", {
          code,
        });
        if (result.recovery) {
          choose("password");
          return;
        }
      }
      load(await call<Workspace>("account"));
    } catch (e) {
      if (!(e instanceof ApiError && e.code === "sign_in_required"))
        fail((e as Error).message);
    } finally {
      working(false);
    }
  }
  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active) void refresh();
    });
    return () => {
      active = false;
    };
  }, []);
  if (data) return <Library initial={data}>{children}</Library>;
  const secret = ["login", "register", "password"].includes(mode);
  return (
    <main className="access">
      <section>
        <div className="rf-mark">ResearchForge</div>
        <small>PRIVATE RESEARCH WORKSPACE</small>
        <h1>{mode === "login" ? "Welcome back" : labels[mode]}</h1>
        <p>
          {mode === "login"
            ? "Continue with your saved sources, research and reports."
            : mode === "register"
              ? "Verify your email to activate your workspace."
              : "Open the email link in this browser."}
        </p>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const fields = Object.fromEntries(new FormData(e.currentTarget));
            working(true);
            fail("");
            tell("");
            try {
              await call("account/" + mode, fields);
              if (mode === "login" || mode === "password") await refresh();
              else {
                tell(
                  "If eligible, you’ll receive a link by email. Open it in this browser.",
                );
                choose("login");
              }
            } catch (e) {
              fail((e as Error).message);
            } finally {
              working(false);
            }
          }}
        >
          {mode !== "password" && (
            <label>
              Email
              <input
                name="email"
                type="email"
                required
                autoComplete="username"
                placeholder="you@university.edu"
              />
            </label>
          )}
          {secret && (
            <label>
              Password
              <input
                name="password"
                type="password"
                required
                minLength={mode === "login" ? 1 : 12}
                maxLength={128}
                placeholder={
                  mode === "login" ? "Enter password" : "At least 12 characters"
                }
                autoComplete={
                  mode === "login" ? "current-password" : "new-password"
                }
              />
            </label>
          )}
          {error && <p role="alert">{error}</p>}
          {notice && <p role="status">{notice}</p>}
          <Button disabled={busy} type="submit">
            {busy ? "Connecting…" : labels[mode]}
          </Button>
        </form>
        {google && mode === "login" && (
          <button
            disabled={busy}
            onClick={async () => {
              try {
                const r = await call<{ url: string }>("account/google", {});
                location.assign(r.url);
              } catch (e) {
                fail((e as Error).message);
              }
            }}
          >
            Continue with Google
          </button>
        )}
        <div className="account-links">
          {(mode === "login"
            ? (["register", "recovery", "resend"] as const)
            : (["login"] as const)
          ).map((k) => (
            <button
              key={k}
              disabled={busy}
              onClick={() => {
                choose(k);
                fail("");
                tell("");
              }}
            >
              {k === "recovery" ? "Forgot password?" : labels[k]}
            </button>
          ))}
        </div>
      </section>
    </main>
  );
}

function Preferences({ email, close }: { email: string; close: () => void }) {
  const store = useWorkspace();
  const [stats, update] = useState<{
      requests: number;
      mills: number;
      jobs: number;
      reports: number;
    }>(),
    [message, tell] = useState("");
  const [list, show] = useState<{ id: string; payload: { title: string } }[]>(
    [],
  );
  useEffect(() => {
    call<NonNullable<typeof stats>>("account/stats")
      .then(update)
      .catch((e) => tell(e.message));
  }, []);
  return (
    <div
      className="prefs access"
      onKeyDown={(e) => {
        if (e.key === "Escape") close();
      }}
    >
      <section role="dialog" aria-modal="true" aria-label="Settings">
        <button autoFocus className="float-right" onClick={close}>
          Close
        </button>
        <h1>Settings</h1>
        <p>{email}</p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const fields = new FormData(e.currentTarget);
            for (const [k, v] of fields) store.setItem("rf." + k, String(v));
            document.documentElement.dataset.theme = String(
              fields.get("theme"),
            );
            tell("Preferences updated. New drafts use your selected depth.");
          }}
        >
          <label>
            Display name
            <input
              name="name"
              defaultValue={store.getItem("rf.name") || ""}
              maxLength={80}
            />
          </label>
          <label>
            Default research depth
            <select
              name="depth"
              defaultValue={store.getItem("rf.depth") || "standard"}
            >
              {["lite", "standard", "deep", "exhaustive"].map((d) => (
                <option key={d}>{d}</option>
              ))}
            </select>
          </label>
          <label>
            Theme
            <select
              name="theme"
              defaultValue={store.getItem("rf.theme") || "navy"}
            >
              <option value="navy">Midnight navy</option>
              <option value="contrast">High contrast</option>
            </select>
          </label>
          <Button>Apply preferences</Button>
        </form>
        {stats && (
          <p>
            {stats.jobs} jobs · {stats.reports} reports · {stats.requests}{" "}
            reserved calls · ${(stats.mills / 1000).toFixed(3)} estimated
          </p>
        )}
        <button
          onClick={async () => {
            try {
              const r = await call<{ reports: typeof list }>("account/library");
              show(r.reports);
              tell(
                r.reports.length
                  ? "Download recent reports as JSON"
                  : "No saved reports yet.",
              );
            } catch (e) {
              tell((e as Error).message);
            }
          }}
        >
          View recent reports
        </button>
        <button
          onClick={async () => {
            try {
              await call("account/recovery", { email });
              tell("Check your email for a password reset link.");
            } catch (e) {
              tell((e as Error).message);
            }
          }}
        >
          Reset password
        </button>
        <p role="status">{message}</p>
        {list.map((row) => (
          <button
            key={row.id}
            onClick={() => {
              const link = document.createElement("a");
              link.href = URL.createObjectURL(
                new Blob([JSON.stringify(row.payload, null, 2)], {
                  type: "application/json",
                }),
              );
              link.download = "ResearchForge-" + row.id + ".json";
              link.click();
              setTimeout(() => URL.revokeObjectURL(link.href), 30000);
            }}
          >
            {row.payload.title}
          </button>
        ))}
      </section>
    </div>
  );
}

function Library({
  initial,
  children,
}: {
  initial: Workspace;
  children: ReactNode;
}) {
  const [dirty, change] = useState(false),
    [busy, working] = useState(false),
    [error, fail] = useState("");
  const [settings, open] = useState(false);
  const [tick, invalidate] = useState(0);
  const [revision, advance] = useState(initial.revision);
  const [memory] = useState(() => {
    const values = new Map(Object.entries(initial.preferences));
    if (!values.has("rf.saved")) values.set("rf.saved", "[]");
    values.set("rf.jobs", JSON.stringify(initial.sessions));
    let version = 0;
    return {
      getItem: (key: string) => values.get(key) ?? null,
      setItem(key: string, value: string) {
        if (values.get(key) !== value) {
          values.set(key, value);
          version++;
          change(true);
          invalidate(version);
        }
      },
      snapshot() {
        const preferences = Object.fromEntries(values);
        delete preferences["rf.jobs"];
        return {
          preferences,
          sessions: JSON.parse(values.get("rf.jobs")!),
          version,
        };
      },
    };
  });
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  useEffect(() => {
    document.documentElement.dataset.theme =
      memory.getItem("rf.theme") || "navy";
  }, [memory]);
  useEffect(() => {
    if (!dirty || busy || error) return;
    const timer = setTimeout(() => void save(), 600);
    return () => clearTimeout(timer);
  });
  async function save() {
    working(true);
    fail("");
    try {
      const { version, ...payload } = memory.snapshot();
      const next = await call<{ revision: number }>("account/save", {
        id: initial.id,
        revision,
        ...payload,
      });
      advance(next.revision);
      change(memory.snapshot().version !== version);
    } catch (e) {
      fail((e as Error).message);
    } finally {
      working(false);
    }
  }
  return (
    <Memory.Provider value={memory}>
      <SettingsPanel.Provider value={() => open(true)}>
        {settings && (
          <Preferences email={initial.email} close={() => open(false)} />
        )}
        <div
          data-version={tick}
          className="flex flex-wrap items-center justify-end gap-4 border-b border-white/10 bg-indigo-950 px-5 py-2 text-xs"
        >
          <button onClick={() => open(true)}>Settings</button>
          {error && <span role="alert">{error}</span>}
          <button disabled={busy || !dirty} onClick={save}>
            {busy
              ? "Connecting…"
              : dirty
                ? "Save workspace"
                : "Workspace saved"}
          </button>
          <button
            disabled={busy}
            onClick={async () => {
              if (dirty && !confirm("Discard unsaved changes and sign out?"))
                return;
              working(true);
              try {
                await call("account/logout", {});
                change(false);
                setTimeout(() => location.reload(), 100);
              } catch (e) {
                fail((e as Error).message);
                working(false);
              }
            }}
          >
            Sign out
          </button>
        </div>
        {children}
      </SettingsPanel.Provider>
    </Memory.Provider>
  );
}
