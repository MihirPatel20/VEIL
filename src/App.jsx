import { useEffect, useState } from "react";
import { LoaderCircle } from "lucide-react";
import { api } from "./services/api.js";
import { Login } from "./pages/Login.jsx";
import { Shell } from "./app/Shell.jsx";
import { useRemoteNavigation } from "./hooks/useRemoteNavigation.js";
import { OfflineProvider, DownloadsPage } from "./pages/Downloads.jsx";
import { rememberOfflineProfile, offlineProfile, forgetOfflineProfile } from "./services/offlineStore.js";

function App() {
  useRemoteNavigation();
  const [user, set] = useState(undefined),
    [message, say] = useState(""), [offline, setOffline] = useState(false);
  function signedIn(account) {
    rememberOfflineProfile(account);
    setOffline(false); set(account);
  }
  async function reconnect() {
    try {
      if (!navigator.onLine) throw new Error("Device offline");
      const response = await fetch("/jf/Users/Me", { headers: { "X-Veil": "1" }, cache: "no-store", signal: AbortSignal.timeout(6000) });
      if (response.status === 401 || response.status === 403) {
        forgetOfflineProfile(); setOffline(false); set(null); return;
      }
      if (!response.ok) throw new Error("Jellyfin unavailable");
      const account = await response.json();
      if (!account?.Id) throw new Error("Invalid Jellyfin response");
      signedIn(account);
    } catch {
      const saved = offlineProfile();
      setOffline(!!saved); set(saved);
    }
  }
  useEffect(() => {
    reconnect();
    const expired = () => {
      forgetOfflineProfile(); setOffline(false); set(null);
    };
    addEventListener("expired", expired);
    return () => removeEventListener("expired", expired);
  }, []);
  useEffect(() => {
    if (!offline) return;
    window.addEventListener("online", reconnect);
    const timer = setInterval(() => { if (navigator.onLine) reconnect(); }, 20000);
    return () => { window.removeEventListener("online", reconnect); clearInterval(timer); };
  }, [offline]);
  async function logout() {
    forgetOfflineProfile(); setOffline(false);
    set(undefined);
    const done = await api("/logout", {}, "POST").catch(() => null);
    say(
      done?.revoked
        ? ""
        : "Local session ended. Could not confirm server logout.",
    );
    location.hash = "home";
    set(null);
  }
  return user === undefined ? (
    <div className="busy">
      <LoaderCircle className="spin" />
    </div>
  ) : user ? (
    <OfflineProvider key={user.Id + ":" + localStorage.server} user={user} online={!offline}>
      {offline ? <DownloadsPage offline reconnect={reconnect} /> : <Shell user={user} logout={logout} />}
    </OfflineProvider>
  ) : (
    <Login message={message} onLogin={signedIn} />
  );
}
export default App;
