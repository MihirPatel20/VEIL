import { Dropdown } from "./Dropdown.jsx";
import { requestJson } from "../services/api.js";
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
import { useEffect, useState, useRef } from "react";

import "../styles/account-menu.css";

function request(action, data, signal) {
  return requestJson("/jf/veil/" + action, {
    method: data ? "POST" : "GET",
    data,
    signal,
    required: true,
  });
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
function PolicyEditor({ row, user, back }) {
  const [initial, wait] = useRequest(
    "permissions?id=" + encodeURIComponent(row.id),
  );
  const [draft, change] = useState(null),
    [saving, setSaving] = useState(false),
    [error, fail] = useState("");
  if (!initial) return wait;
  const d = draft || initial;
  async function save() {
    if (!confirm("Apply access changes to " + row.title + "?")) return;
    setSaving(true);
    try {
      await request("permissions", {
        account: user.Id,
        id: row.id,
        rev: d.rev,
        flags: d.flags,
        enabled: d.enabled,
      });
      back();
    } catch (e) {
      fail(e.message);
      setSaving(false);
    }
  }
  return (
    <>
      <h3>{row.title}</h3>
      {Object.keys(d.flags).map((k) => (
        <label className="setting" key={k}>
          {k.replace(/^Enable/, "").replace(/[A-Z]/g, (c) => " " + c)}
          <input
            type="checkbox"
            disabled={saving}
            checked={d.flags[k]}
            onChange={() =>
              change({ ...d, flags: { ...d.flags, [k]: !d.flags[k] } })
            }
          />
        </label>
      ))}
      {!d.flags.EnableAllFolders &&
        d.folders.map((f) => (
          <label className="setting" key={f.id}>
            {f.name}
            <input
              type="checkbox"
              disabled={saving}
              checked={d.enabled.includes(f.id)}
              onChange={(e) =>
                change({
                  ...d,
                  enabled: e.target.checked
                    ? [...d.enabled, f.id]
                    : d.enabled.filter((x) => x !== f.id),
                })
              }
            />
          </label>
        ))}
      {error && <p role="alert">{error}</p>}
      <div className="list-actions">
        <button disabled={saving || !draft} onClick={save}>
          Save permissions
        </button>
        <button disabled={saving} onClick={back}>
          Back
        </button>
      </div>
    </>
  );
}
function Inventory({ user }) {
  const [editor, edit] = useState(null),
    [msg, say] = useState(""),
    [saving, setSaving] = useState(false);
  async function submit(action, payload, question) {
    if (saving || !confirm(question)) return false;
    setSaving(true);
    say("");
    try {
      await request(action, { account: user.Id, ...payload });
      say(
        action === "library"
          ? "Library added. Run Scan Libraries to index the files."
          : "Saved.",
      );
      refresh();
      return true;
    } catch (e) {
      say(e.message);
      return false;
    } finally {
      setSaving(false);
    }
  }
  const [section, select] = useState("users");
  const [rows, wait, refresh] = useRequest("inventory?section=" + section);
  if (editor)
    return (
      <PolicyEditor
        row={editor}
        user={user}
        back={() => {
          edit(null);
          refresh();
        }}
      />
    );
  return (
    <details>
      <summary>Server inventory</summary>
      <div className="list-actions">
        <Dropdown
          aria-label="Server section"
          value={section}
          disabled={saving}
          onChange={(e) => {
            say("");
            select(e.target.value);
          }}
        >
          {["users", "devices", "libraries", "plugins", "activity", "logs"].map(
            (x) => (
              <option key={x} value={x}>
                {x}
              </option>
            ),
          )}
        </Dropdown>
        <button onClick={refresh}>Refresh section</button>
      </div>
      {["users", "libraries"].includes(section) && (
        <form
          key={section}
          onSubmit={(e) => {
            e.preventDefault();
            const form = e.currentTarget,
              fields = Object.fromEntries(new FormData(form));
            submit(
              section === "users" ? "create-user" : "library",
              fields,
              "Create " + fields.name + " on this server?",
            ).then((ok) => {
              if (ok) form.reset();
            });
          }}
        >
          <label>
            Name
            <input name="name" maxLength="100" required />
          </label>
          {section === "users" ? (
            <label>
              Initial password
              <input
                type="password"
                autoComplete="new-password"
                name="password"
                required
              />
            </label>
          ) : (
            <>
              <label>
                Library type
                <Dropdown name="kind" aria-label="Library type">
                  {[
                    "movies",
                    "tvshows",
                    "music",
                    "books",
                    "homevideos",
                    "musicvideos",
                  ].map((k) => (
                    <option key={k}>{k}</option>
                  ))}
                </Dropdown>
              </label>
              <label>
                Folder on the Jellyfin server
                <input name="path" required />
              </label>
            </>
          )}
          <button disabled={saving}>
            {section === "users" ? "Create user" : "Add library"}
          </button>
        </form>
      )}
      {msg && <p role="status">{msg}</p>}
      {!rows ? (
        wait
      ) : rows.length ? (
        rows.map((r, i) => (
          <div className="ae-row" key={i}>
            <div>
              {r.title}
              <br />
              <small>{r.detail}</small>
            </div>
            {section === "users" && r.id && (
              <button onClick={() => edit(r)}>Permissions</button>
            )}
            {section === "libraries" &&
              r.id &&
              typeof r.monitor === "boolean" && (
                <button
                  disabled={saving}
                  onClick={() =>
                    submit(
                      "library-options",
                      { id: r.id, name: r.title, monitor: !r.monitor },
                      "Change real-time monitoring for " + r.title + "?",
                    )
                  }
                >
                  {r.monitor ? "Disable monitoring" : "Enable monitoring"}
                </button>
              )}
          </div>
        ))
      ) : (
        <p>No records.</p>
      )}
    </details>
  );
}
function Dashboard({ web, user }) {
  const [data, wait, reload] = useRequest("dashboard");
  const [actionMsg, setActionMsg] = useState("");
  const [busyAction, setBusyAction] = useState("");
  const reloadTimer = useRef(null);
  useEffect(() => () => clearTimeout(reloadTimer.current), []);
  const [live, setLive] = useState(false);
  useEffect(() => {
    if (!live || !data || busyAction) return;
    const timer = setTimeout(() => {
      if (!document.hidden) reload();
      else setLive(false);
    }, 15000);
    return () => clearTimeout(timer);
  }, [live, data, busyAction]);
  if (!data) return wait;
  const playing = data.sessions.filter((s) => s.title).length;
  async function trigger(key, endpoint, payload, okText) {
    if (busyAction) return;
    setBusyAction(key);
    setActionMsg("Running…");
    try {
      await request(endpoint, { account: user.Id, ...payload });
      setActionMsg(okText);
      clearTimeout(reloadTimer.current);
      reloadTimer.current = setTimeout(reload, 1200);
    } catch (e) {
      setActionMsg(e.message || "Action failed.");
    } finally {
      setBusyAction("");
    }
  }
  return (
    <>
      <div className="ae-row">
        <div>
          <strong>{data.name}</strong>
          <br />
          <small>Jellyfin {data.version}</small>
        </div>
        <div className="ae-actions">
          <button
            disabled={!!busyAction}
            onClick={() => trigger("scan", "scan", {}, "Library scan started")}
          >
            {busyAction === "scan" ? "Starting…" : "Scan Libraries"}
          </button>
          <button disabled={!!busyAction} onClick={reload}>
            <RefreshCw />
            Refresh
          </button>
        </div>
      </div>
      {actionMsg && <p role="status">{actionMsg}</p>}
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
      <label className="setting">
        Refresh every 15 seconds
        <input type="checkbox" checked={live} onChange={() => setLive(!live)} />
      </label>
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
          {s.remote && s.id && s.owner && (
            <div className="list-actions">
              <button
                disabled={!!busyAction}
                onClick={() => {
                  const text = prompt(
                    "Message for " + s.user + " on " + s.device,
                  );
                  if (text?.trim())
                    trigger(
                      "message",
                      "session",
                      { command: "message", id: s.id, owner: s.owner, text },
                      "Message sent.",
                    );
                }}
              >
                Message
              </button>
              {s.item && (
                <button
                  disabled={!!busyAction}
                  onClick={() => {
                    if (
                      confirm(
                        "Stop " +
                          s.title +
                          " on " +
                          s.device +
                          " for " +
                          s.user +
                          "?",
                      )
                    )
                      trigger(
                        "stop",
                        "session",
                        {
                          command: "stop",
                          id: s.id,
                          owner: s.owner,
                          item: s.item,
                        },
                        "Stop requested.",
                      );
                  }}
                >
                  Stop
                </button>
              )}
            </div>
          )}
        </div>
      ))}
      <details>
        <summary>Scheduled tasks ({data.tasks.length})</summary>
        {data.tasks.map((t, i) => (
          <div className="ae-row" key={t.id || i}>
            <div>
              <span>{t.name}</span>
              <br />
              <small>
                {t.state}
                {t.progress != null
                  ? " · " + Math.round(t.progress) + "%"
                  : t.result
                    ? " · Last run " + t.result
                    : ""}
              </small>
            </div>
            {t.id && t.state !== "Running" && (
              <button
                disabled={!!busyAction}
                onClick={() =>
                  trigger(
                    "task:" + t.id,
                    "task",
                    { id: t.id },
                    "Started: " + t.name,
                  )
                }
              >
                {busyAction === "task:" + t.id ? "Starting…" : "Run"}
              </button>
            )}
          </div>
        ))}
      </details>
      <Inventory user={user} />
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
  const [item, wait, reload] = useRequest("item?id=" + encodeURIComponent(id));
  const [saved, save] = useState(null),
    [busy, setBusy] = useState(false),
    [error, fail] = useState(""),
    [notice, setNotice] = useState("");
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
      {back && <button disabled={busy} onClick={back}>
        <ArrowLeft />
        Search results
      </button>}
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
          ) : notice ? (
            <p role="status">{notice}</p>
          ) : (
            saved && <p role="status">Last save confirmed by Jellyfin.</p>
          )}
          <div className="ae-actions">
            <button disabled={busy} className="primary">
              {busy ? "Saving…" : "Save changes"}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                fail("");
                setNotice("");
                try {
                  await request("refresh-item", { id, account: user.Id });
                  setNotice("Metadata refresh requested in Jellyfin.");
                  reload();
                } catch (e) {
                  fail(e.message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              <RefreshCw />
              Refresh metadata
            </button>
          </div>
        </form>
      )}
      <WebLink url={web + "#/details?id=" + encodeURIComponent(id)}>
        Open item in Jellyfin Web
      </WebLink>
    </>
  );
}
export function ItemMetadataDialog({id, user, web, close}) {
  return (
    <Panel name="Edit metadata" close={close}>
      <Editor id={id} user={user} web={web} />
    </Panel>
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
            <Dashboard web={account.web} user={user} />
          ) : (
            <Metadata user={user} web={account.web} />
          )}
        </Panel>
      )}
    </>
  );
}
