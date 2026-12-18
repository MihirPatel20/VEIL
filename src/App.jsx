import { useEffect, useState } from "react";
import { LoaderCircle } from "lucide-react";
import { api } from "./services/api.js";
import { Login } from "./pages/Login.jsx";
import { Shell } from "./app/Shell.jsx";
import { useRemoteNavigation } from "./hooks/useRemoteNavigation.js";

function App() {
  useRemoteNavigation();
  const [user, set] = useState(undefined),
    [message, say] = useState("");
  useEffect(() => {
    api("/Users/Me")
      .then(set)
      .catch(() => set(null));
    const expired = () => {
      set(null);
    };
    addEventListener("expired", expired);
    return () => removeEventListener("expired", expired);
  }, []);
  async function logout() {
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
    <Shell user={user} logout={logout} />
  ) : (
    <Login message={message} onLogin={set} />
  );
}
export default App;
