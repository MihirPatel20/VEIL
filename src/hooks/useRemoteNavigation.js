import { useEffect } from "react";
export function remoteKey(e) {
  if (
    ["GoBack", "BrowserBack", "Back", "Backspace"].includes(e.key) ||
    [10009, 461].includes(e.keyCode)
  )
    return "Escape";
  return ["OK", "Select"].includes(e.key) ? "Enter" : e.key;
}
export function focusRemote(node) {
  if (!node) return;
  node.focus({ preventScroll: true });
  node.scrollIntoView({
    block: "nearest",
    inline: "nearest",
    behavior: "instant",
  });
}
export function moveFocus(scope, key, initial) {
  const active = document.activeElement;
  const nodes = [
    ...scope.querySelectorAll("button,a[href],input,select,textarea,summary"),
  ].filter(
    (n) =>
      !n.matches(":disabled,.slide") &&
      !n.closest("[inert]") &&
      n.getClientRects().length &&
      getComputedStyle(n).visibility !== "hidden",
  );
  if (!nodes.includes(active)) {
    focusRemote(nodes.includes(initial) ? initial : nodes[0]);
    return;
  }
  const horizontal = ["ArrowLeft", "ArrowRight"].includes(key);
  const sign = ["ArrowRight", "ArrowDown"].includes(key) ? 1 : -1;
  const origin = active.getBoundingClientRect(),
    rail = active.closest(".track");
  let best,
    score = Infinity;
  for (const node of nodes) {
    if (node === active) continue;
    // Leave range controls accessible via Tab without trapping horizontal D-pad movement.
    if (horizontal && node.matches(".bar input[type=range]")) continue;
    if (horizontal && rail && !rail.contains(node) && !node.closest("aside"))
      continue;
    const r = node.getBoundingClientRect();
    const dx = r.left + r.width / 2 - origin.left - origin.width / 2,
      dy = r.top + r.height / 2 - origin.top - origin.height / 2;
    const along = sign * (horizontal ? dx : dy),
      across = Math.abs(horizontal ? dy : dx);
    if (along < 4) continue;
    if (
      horizontal &&
      across > Math.max(25, origin.height / 2, r.height / 2) &&
      !node.closest("aside") &&
      !active.closest("aside")
    )
      continue;
    // Favor controls in the same row or column.
    const distance = along + 3 * across;
    if (distance < score) {
      score = distance;
      best = node;
    }
  }
  focusRemote(best);
}
export function useRemoteNavigation() {
  useEffect(() => {
    function handle(e) {
      if (
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        e.defaultPrevented ||
        e.isComposing ||
        document.querySelector(".player")
      )
        return;
      const key = remoteKey(e),
        active = document.activeElement;
      const dialog = [...document.querySelectorAll("dialog[open]")].at(-1);
      const menu = document.querySelector("aside .ae-account");
      const modal = dialog || menu;
      const editing = active.matches(
        "input:not([type=checkbox]),textarea,[contenteditable=true]",
      );
      if (
        editing &&
        (e.key === "Backspace" ||
          key === "ArrowLeft" ||
          key === "ArrowRight" ||
          active.matches("textarea"))
      )
        return;
      if (key === "Escape") {
        if (dialog) {
          if (e.key !== "Escape") {
            e.preventDefault();
            dialog.dispatchEvent(new Event("cancel", { cancelable: true }));
          }
          return;
        }
        if (menu) {
          e.preventDefault();
          const user = document.querySelector("aside .user");
          user.click();
          focusRemote(user);
          return;
        }
        if (editing) {
          active.blur();
          return;
        }
        if (location.hash && location.hash !== "#home") {
          e.preventDefault();
          if (!e.repeat) {
            if (history.state?.veil) history.back();
            else location.hash = "home";
          }
        }
        return;
      }
      if (key === "Enter") {
        if (active === document.body || (modal && !modal.contains(active))) {
          e.preventDefault();
          moveFocus(
            modal || document.body,
            "ArrowDown",
            document.querySelector(".hero .play"),
          );
          return;
        }
        if (
          active.matches("input[type=checkbox]") ||
          (e.key !== "Enter" && active.matches("a,button,summary"))
        ) {
          e.preventDefault();
          if (!e.repeat) active.click();
        }
        return;
      }
      if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(key))
        return;
      const vertical = key === "ArrowUp" || key === "ArrowDown";
      if (vertical && active.matches("select")) return;
      e.preventDefault();
      document.documentElement.classList.add("remote");
      if (!modal && active.closest("aside") && key === "ArrowRight") {
        focusRemote(
          document.querySelector("main .hero .play") ||
            document.querySelector("main input,main a,main button"),
        );
        return;
      }
      const area =
        modal || (vertical && active.closest("aside,main")) || document.body;
      moveFocus(
        area,
        key,
        area.querySelector(
          "aside [aria-current],.mobile-tabs [aria-current],.hero .play",
        ),
      );
    }
    const clear = () => document.documentElement.classList.remove("remote");
    window.addEventListener("keydown", handle);
    window.addEventListener("pointerdown", clear);
    return () => {
      window.removeEventListener("keydown", handle);
      window.removeEventListener("pointerdown", clear);
      clear();
    };
  }, []);
}
