import { createContext, useContext } from "react";

const SessionContext = createContext(),
  useSession = () => useContext(SessionContext);
function loadStored(key, fallback) {
  try {
    return JSON.parse(localStorage[key]) ?? fallback;
  } catch {
    return fallback;
  }
}

export { SessionContext, useSession, loadStored };
