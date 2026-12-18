import { useState } from "react";
import { Eye, EyeOff, ArrowRight } from "lucide-react";
import { api } from "../services/api.js";
import { Brand } from "../components/Brand.jsx";

function Login({ onLogin, message }) {
  const [busy, set] = useState(false),
    [error, fail] = useState(message),
    [reveal, toggle] = useState(false);
  async function submit(e) {
    e.preventDefault();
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
      localStorage.server = input.server;
      onLogin(user);
    } catch (e) {
      fail(e.message);
    } finally {
      set(false);
    }
  }
  return (
    <div className="login">
      <Brand />
      <form onSubmit={submit}>
        <h1>Welcome back</h1>
        <p>Sign in to your Jellyfin server.</p>
        <label>
          Server URL
          <input
            name="server"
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
            <button
              type="button"
              title={reveal ? "Hide password" : "Show password"}
              onClick={() => toggle(!reveal)}
            >
              {reveal ? <EyeOff /> : <Eye />}
            </button>
          </div>
        </label>
        {error && <p role="alert">{error}</p>}
        <button className="primary" disabled={busy}>
          {busy ? "Connecting…" : "Sign in"}
          <ArrowRight />
        </button>
      </form>
    </div>
  );
}

export { Login };
