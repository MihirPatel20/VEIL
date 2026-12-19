import { Tooltip } from "../components/Tooltip.jsx";
import { useState, useRef, useEffect } from "react";
import { Eye, EyeOff, ArrowRight } from "lucide-react";
import { api, requestJson } from "../services/api.js";
import { Brand } from "../components/Brand.jsx";

function Login({ onLogin, message }) {
  const [busy, set] = useState(false),
    [error, fail] = useState(message),
    [reveal, toggle] = useState(false);
  const form = useRef(null);
  const [attempt, setAttempt] = useState(null);
  let known = [];
  try {
    const saved = JSON.parse(localStorage.veilServers || "[]");
    if (Array.isArray(saved))
      known = saved.filter((x) => typeof x === "string");
  } catch {}
  function enter(server, user) {
    localStorage.server = server;
    localStorage.veilServers = JSON.stringify(
      [...new Set([server, ...known])].slice(0, 10),
    );
    onLogin(user);
  }
  async function start() {
    const field = form.current.elements.server;
    if (!field.reportValidity()) return;
    const server = field.value.trim().replace(/\/+$/, "");
    set(true);
    fail("");
    try {
      const device =
        localStorage.device || (localStorage.device = crypto.randomUUID());
      const info = await requestJson("/quick/start", {
        method: "POST",
        local: true,
        data: { server, device },
      });
      setAttempt({ ...info, server });
    } catch (e) {
      fail(e.message);
    } finally {
      set(false);
    }
  }
  useEffect(() => {
    if (!attempt) return;
    const controller = new AbortController();
    let timer;
    async function poll() {
      try {
        const data = await requestJson("/quick/poll", {
          method: "POST",
          data: { handle: attempt.handle },
          local: true,
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        if (data.pending) timer = setTimeout(poll, 2000);
        else enter(attempt.server, data);
      } catch (e) {
        if (!controller.signal.aborted) {
          fail(e.message);
          setAttempt(null);
        }
      }
    }
    timer = setTimeout(poll, 2000);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [attempt]);
  async function submit(e) {
    e.preventDefault();
    if (busy || attempt) return;
    const input = Object.fromEntries(new FormData(e.currentTarget));
    input.server = input.server.trim().replace(/\/+$/, "");
    input.username = input.username.trim();
    set(true);
    fail("");
    try {
      const device =
        localStorage.device ||
        (localStorage.device =
          crypto.randomUUID?.() ??
          "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
            const r = (Math.random() * 16) | 0;
            return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
          }));
      const user = await api("/login", {}, "POST", { ...input, device });
      enter(input.server, user);
    } catch (e) {
      fail(e.message);
    } finally {
      set(false);
    }
  }
  return (
    <div className="login">
      <Brand />
      <form ref={form} onSubmit={submit}>
        <h1>Welcome back</h1>
        <p>Sign in to your Jellyfin server.</p>
        {attempt ? (
          <>
            <p>Approve this code in Quick Connect on a signed-in device.</p>
            <strong role="status" className="quick-code">
              {attempt.code}
            </strong>
            <button
              type="button"
              onClick={() => {
                requestJson("/quick/poll", {
                  method: "POST",
                  local: true,
                  data: { handle: attempt.handle, cancel: true },
                }).catch(() => {});
                setAttempt(null);
              }}
            >
              Cancel
            </button>
          </>
        ) : (
          <>
            <datalist id="known-servers">
              {known.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
            <label>
              Server URL
              <input
                name="server"
                list="known-servers"
                type="url"
                defaultValue={localStorage.server || "http://localhost:8096"}
                required
                placeholder="http://localhost:8096"
              />
            </label>
            <label>
              Username
              <input required name="username" autoComplete="username" />
            </label>
            <label>
              Password
              <div className="password">
                <input
                  type={reveal ? "text" : "password"}
                  name="password"
                  autoComplete="current-password"
                />
                <Tooltip
                  type="button"
                  title={reveal ? "Hide password" : "Show password"}
                  onClick={() => toggle(!reveal)}
                >
                  {reveal ? <EyeOff /> : <Eye />}
                </Tooltip>
              </div>
            </label>
            {error && <p role="alert">{error}</p>}
            <button className="primary" disabled={busy}>
              {busy ? "Connecting…" : "Sign in"}
              <ArrowRight />
            </button>
            <button
              type="button"
              className="quick-login"
              disabled={busy}
              onClick={start}
            >
              Use Quick Connect
            </button>
          </>
        )}
      </form>
    </div>
  );
}

export { Login };
