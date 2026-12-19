import { createRoot } from "react-dom/client";
import "./styles/style.css";
import { TooltipLayer } from "./components/Tooltip.jsx";
import App from "./App.jsx";

createRoot(document.getElementById("root")).render(
  <>
    <App />
    <TooltipLayer />
  </>,
);

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  });
}
