import React, { useEffect, useState, useRef } from "react";
import {
  CircleUserRound,
  Settings,
  SlidersHorizontal,
  LayoutDashboard,
  Pencil,
  Smartphone,
  LogOut,
  History,
  X,
  RefreshCw,
  ExternalLink,
  Search,
  ArrowLeft,
} from "lucide-react";
import "../styles/account-menu.css";

async function request(action, data, signal) {
  const r = await fetch("/jf/aether/" + action, {
    method: data ? "POST" : "GET",
    signal,
    headers: { "X-Aether": "1", "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  const value = await r.json().catch(() => null);
  if (r.status === 401) window.dispatchEvent(new Event("expired"));
  if (!r.ok || value == null)
    throw Error(
      value?.error ||
        "Account tools unavailable. Check the VEIL proxy and restart it.",
    );
  return value;
}
function useRequest(action, delay = 0) {
  const [count, reload] = useState(0),
    [state, set] = useState({});
  useEffect(() => {
    if (!action) return;
    const c = new AbortController();
    const t = setTimeout(
      () =>
        request(action, undefined, c.signal)
          .then((value) => {
            if (!c.signal.aborted) set({ action, count, value });
          })
          .catch((e) => {
            if (!c.signal.aborted) set({ action, count, error: e.message });
          }),
      delay,
    );
    return () => {
      clearTimeout(t);
      c.abort();
    };
  }, [action, count, delay]);
  const current = state.action === action && state.count === count;
  return [
    current ? state.value : null,
    current && state.error ? (
      <div role="alert">
        {state.error}{" "}
        <button onClick={() => reload((x) => x + 1)}>Retry</button>
      </div>
    ) : (
      <p role="status">Loading…</p>
    ),
    () => reload((x) => x + 1),
  ];
}
function WebLink({ url, children }) {
  return (
    <a href={url} target="_blank" rel="noopener noreferrer">
      {children}
      <ExternalLink />
    </a>
  );
}
function Dashboard({ web }) {
  const [data, wait, reload] = useRequest("dashboard");
  if (!data) return wait;
  const playing = data.sessions.filter((s) => s.title).length;
  return (
    <>
      <div className="ae-row">
        <div>
          <strong>{data.name}</strong>
          <br />
          <small>Jellyfin {data.version}</small>
        </div>
        <button onClick={reload}>
          <RefreshCw />
          Refresh
        </button>
      </div>
      <div className="ae-stats">
        {[
          [data.users, "Users"],
          [data.sessions.length, "Sessions"],
          [playing, "Now playing"],
        ].map(([n, label]) => (
          <div key={label}>
            <strong>{n}</strong>
            {label}
          </div>
        ))}
      </div>
      <h3>Sessions</h3>
      {data.sessions.length === 0 && <p>No connected users.</p>}
      {data.sessions.map((s, i) => (
        <div className="ae-row" key={i}>
          <div>
            {s.user}
            <br />
            <small>
              {s.device} · {s.client}
            </small>
          </div>
          <span>
            {s.title
              ? (s.paused ? "Paused · " : "Playing · ") + s.title
              : "Idle"}
          </span>
        </div>
      ))}
      <details>
        <summary>Scheduled tasks ({data.tasks.length})</summary>
        {data.tasks.map((t, i) => (
          <div className="ae-row" key={i}>
            <span>{t.name}</span>
            <small>
              {t.state}
              {t.progress != null
                ? " · " + Math.round(t.progress) + "%"
                : t.result
                  ? " · Last run " + t.result
                  : ""}
            </small>
          </div>
        ))}
      </details>
      <WebLink url={web + "#/dashboard"}>
        Full dashboard in Jellyfin Web
      </WebLink>
    </>
  );
}
function Quick({ user }) {
  const [data, wait] = useRequest("quick"),
    [code, set] = useState(""),
    [status, update] = useState(""),
    [error, fail] = useState("");
  if (!data) return wait;
  if (!data.enabled) return <p>Quick Connect is disabled on this server.</p>;
  if (status === "done")
    return (
      <p role="status">
        Device authorized. Complete sign-in on your other device.
      </p>
    );
  async function approve(e) {
    e.preventDefault();
    if (status === "sending" || code.length !== 6) return;
    update("sending");
    fail("");
    try {
      await request("quick", { code, account: user.Id });
      update("done");
    } catch (e) {
      fail(e.message);
      update("");
    }
  }
  return (
    <form onSubmit={approve}>
      <p>
        Choose Quick Connect on the device you want to sign in. Only enter a
        code from your own device. It will receive access as <b>{user.Name}</b>.
      </p>
      <label>
        Six-digit code
        <input
          className="ae-code"
          inputMode="numeric"
          autoComplete="off"
          value={code}
          onChange={(e) => set(e.target.value.replace(/\D/g, "").slice(0, 6))}
          placeholder="000000"
          required
        />
      </label>
      {error && <p role="alert">{error}</p>}
      <button
        disabled={status === "sending" || code.length !== 6}
        className="primary"
      >
        {status === "sending" ? "Authorizing…" : "Authorize device"}
      </button>
    </form>
  );
}
function Editor({ id, user, back, web }) {
  const [item, wait] = useRequest("item?id=" + encodeURIComponent(id));
  const [saved, save] = useState(null),
    [busy, setBusy] = useState(false),
    [error, fail] = useState("");
  const entry = saved || item;
  async function submit(e) {
    e.preventDefault();
    const fields = Object.fromEntries(new FormData(e.currentTarget));
    if (
      busy ||
      !window.confirm(
        "Save changes to “" +
          entry.name +
          "” for every user of this Jellyfin server?",
      )
    )
      return;
    setBusy(true);
    fail("");
    try {
      save(
        await request("item", {
          ...fields,
          id,
          account: user.Id,
          revision: entry.revision,
        }),
      );
    } catch (e) {
      fail(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button disabled={busy} onClick={back}>
        <ArrowLeft />
        Search results
      </button>
      {!entry ? (
        wait
      ) : (
        <form key={entry.revision} onSubmit={submit}>
          <p>
            {entry.type} · {entry.year || "Year unavailable"}
          </p>
          <fieldset disabled={busy}>
            <label>
              Title
              <input
                name="name"
                defaultValue={entry.name}
                required
                maxLength="512"
              />
            </label>
            <label>
              Content rating
              <input name="rating" defaultValue={entry.rating} maxLength="64" />
            </label>
            <label>
              Overview
              <textarea
                name="overview"
                defaultValue={entry.overview}
                rows="6"
                maxLength="30000"
              />
            </label>
          </fieldset>
          {error ? (
            <p role="alert">{error}</p>
          ) : (
            saved && <p role="status">Last save confirmed by Jellyfin.</p>
          )}
          <button disabled={busy} className="primary">
            {busy ? "Saving…" : "Save changes"}
          </button>
        </form>
      )}
      <WebLink url={web + "#/details?id=" + encodeURIComponent(id)}>
        Open item in Jellyfin Web
      </WebLink>
    </>
  );
}
function Metadata({ user, web }) {
  const [q, set] = useState(""),
    [id, open] = useState("");
  const [items, wait, reload] = useRequest(
    q.trim() ? "search?q=" + encodeURIComponent(q.trim()) : null,
    250,
  );
  if (id)
    return (
      <Editor
        id={id}
        user={user}
        web={web}
        back={() => {
          open("");
          reload();
        }}
      />
    );
  return (
    <>
      <label className="ae-search">
        <Search />
        <input
          type="search"
          placeholder="Search movies, series, episodes or collections"
          value={q}
          onChange={(e) => set(e.target.value)}
          maxLength="180"
        />
      </label>
      {!q.trim() ? (
        <p>Find a title to edit its shared library metadata.</p>
      ) : !items ? (
        wait
      ) : items.length === 0 ? (
        <p>No matching titles.</p>
      ) : (
        items.map((i) => (
          <button className="ae-result" key={i.id} onClick={() => open(i.id)}>
            <span>
              {i.series && i.series + " · "}
              {i.name}
              <br />
              <small>{[i.type, i.year].filter(Boolean).join(" · ")}</small>
            </span>
            <Pencil />
          </button>
        ))
      )}
      {items?.length === 40 && (
        <p>
          Showing the first 40 matches. Narrow your search for more specific
          results.
        </p>
      )}
    </>
  );
}
function Panel({ name, close, children }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      className="ae-panel"
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      aria-labelledby="ae-heading"
    >
      <header>
        <h2 id="ae-heading">{name}</h2>
        <button aria-label="Close panel" onClick={close}>
          <X />
        </button>
      </header>
      <div className="ae-body">{children}</div>
    </dialog>
  );
}
export default function AccountMenu({ user, logout, close }) {
  const [account, wait] = useRequest("account");
  const [panel, show] = useState("");
  useEffect(() => {
    function key(e) {
      if (!panel && e.key === "Escape") close();
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [panel, close]);
  function go(route) {
    location.hash = route;
    close();
  }
  const row = (Icon, label, fn = () => show(label)) => (
    <button type="button" onClick={fn}>
      <Icon />
      {label}
    </button>
  );
  return (
    <>
      <div className="menu ae-account" aria-label="Account actions">
        {row(CircleUserRound, "Profile", () => go("profile"))}
        {row(Settings, "Settings", () => go("settings"))}
        {row(History, "Watch history", () => go("history"))}
        {row(SlidersHorizontal, "Jellyfin Enhanced")}
        {!account ? (
          <div className="ae-check">{wait}</div>
        ) : (
          account.admin && (
            <>
              <hr />
              {row(LayoutDashboard, "Dashboard")}
              {row(Pencil, "Metadata Manager")}
            </>
          )
        )}
        <hr />
        {row(Smartphone, "Quick Connect")}
        {row(LogOut, "Sign Out", logout)}
      </div>
      {panel && (
        <Panel name={panel} close={() => show("")}>
          {!account ? (
            wait
          ) : panel === "Quick Connect" ? (
            <Quick user={user} />
          ) : panel === "Jellyfin Enhanced" ? (
            <>
              <p>
                Open Jellyfin Web and choose Jellyfin Enhanced from your profile
                menu, or press the backtick key there. This requires the
                Jellyfin Enhanced plugin on your server.
              </p>
              <p>Jellyfin Web may ask you to sign in separately.</p>
              <WebLink url={account.web}>Open Jellyfin Web</WebLink>
            </>
          ) : !account.admin ? (
            <p>Administrator access required.</p>
          ) : panel === "Dashboard" ? (
            <Dashboard web={account.web} />
          ) : (
            <Metadata user={user} web={account.web} />
          )}
        </Panel>
      )}
    </>
  );
}
