import { useRef, useEffect, useEffectEvent, useState } from "react";
export function usePlayerGestures({
  video,
  root,
  volume,
  loud,
  wake,
  toggle,
  jump,
  settings,
  menu,
}) {
  const [zoom, setZoom] = useState(1);
  const [brightness, setBrightness] = useState(1);
  const [locked, setLocked] = useState(false);
  const [boost, setBoost] = useState(false);
  const fingers = useRef(new Map()),
    pinch = useRef(null);
  function feedback(text, delay = 700) {
    clearTimeout(hintTimer.current);
    setHint(text);
    hintTimer.current = setTimeout(() => setHint(""), delay);
  }
  function distance() {
    const [a, b] = fingers.current.values();
    return Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
  }
  const [meter, setMeter] = useState(null);
  const meterTimer = useRef();
  function applyLevel(a) {
    if (a.left) {
      setBrightness(a.light);
      setMeter("Brightness");
      return;
    }
    const media = a.media;
    try {
      if (media.volume !== a.volume) media.volume = a.volume;
      if (Math.abs(media.volume - a.volume) > 0.01)
        throw new Error("Device volume only");
      if (media.muted !== (a.volume === 0)) media.muted = a.volume === 0;
      loud(media.muted ? 0 : media.volume);
      setMeter("Volume");
    } catch {
      setMeter(null);
      feedback("Use device volume buttons", 2000);
    }
  }

  function beginSlider(e) {
    if (press.current || e.button !== 0) return;
    const node = e.currentTarget;
    if (!e.nativeTouch) node.setPointerCapture(e.pointerId);
    clearTimeout(meterTimer.current);
    lastTap.current = null;
    const a = (press.current = {
      id: e.pointerId,
      media: video.current,
      left: meter === "Brightness",
      light: brightness,
      volume,
      swipe: true,
      lastY: e.clientY,
      slider: true,
    });
    fingers.current.set(a.id, { x: e.clientX, y: e.clientY });
  }
  function sliderKey(e) {
    const values = {
      ArrowUp: level + 0.01,
      ArrowDown: level - 0.01,
      Home: 0,
      End: 1,
    };
    if (!Object.hasOwn(values, e.key)) return;
    e.preventDefault();
    e.stopPropagation();
    const value = Math.min(1, Math.max(0, values[e.key]));
    applyLevel({
      media: video.current,
      left: meter === "Brightness",
      light: value,
      volume: value,
    });
    clearTimeout(meterTimer.current);
    meterTimer.current = setTimeout(() => setMeter(null), 1800);
  }
  function touchMove(e) {
    if (!fingers.current.has(e.pointerId)) return;
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch.current && fingers.current.size === 2) {
      const scale = Math.min(
        2,
        Math.max(1, (pinch.current.scale * distance()) / pinch.current.start),
      );
      setZoom(scale);
      feedback("Zoom " + Math.round(scale * 100) + "%");
      return;
    }
    const a = press.current;
    if (!a || a.id !== e.pointerId) return;
    const dx = e.clientX - a.x,
      dy = e.clientY - a.y;
    if (!a.swipe) {
      if (performance.now() - (a.start || 0) < (a.left ? 400 : 180)) return;
      if (Math.hypot(dx, dy) < 18) return;
      clearTimeout(a.timer);
      lastTap.current = null;
      if (Math.abs(dy) < 18 || Math.abs(dy) < Math.abs(dx) * 1.25) {
        a.moved = true;
        return;
      }
      if (a.boost) {
        a.media.playbackRate = a.rate;
        a.boost = false;
        setBoost(false);
      }
      clearTimeout(meterTimer.current);
      a.swipe = true;
      a.lastY = e.clientY;
      setMeter(a.left ? "Brightness" : "Volume");
      return;
    }
    // Integrate each movement so reversing at either limit responds immediately.
    // Smooth sensitivity: 3.2 CSS pixels per percent.
    const delta = (a.lastY - e.clientY) / 320;
    if (delta === 0) return;
    a.lastY = e.clientY;
    const key = a.left ? "light" : "volume";
    a[key] = Math.max(0, Math.min(1, a[key] + delta));
    applyLevel(a);
  }
  function resetTouches() {
    fingers.current.clear();
    pinch.current = null;
    suppressMouse.current = performance.now() + 700;
    cancelPress();
    lastTap.current = null;
  }

  const [hint, setHint] = useState("");
  const press = useRef(null),
    lastTap = useRef(null),
    hintTimer = useRef(),
    suppressMouse = useRef(0);

  function cancelPress() {
    const active = press.current;
    if (!active) return;
    clearTimeout(active.timer);
    if (active.swipe || active.levelHold) {
      meterTimer.current = setTimeout(() => setMeter(null), 1500);
    }
    if (active.boost) {
      active.media.playbackRate = active.rate;
      setBoost(false);
    }
    press.current = null;
  }
  useEffect(() => {
    function reset() {
      resetTouches();
    }
    window.addEventListener("blur", reset);
    document.addEventListener("visibilitychange", reset);
    return () => {
      reset();
      clearTimeout(meterTimer.current);
      clearTimeout(hintTimer.current);
      window.removeEventListener("blur", reset);
      document.removeEventListener("visibilitychange", reset);
    };
  }, []);
  // Follow the original finger across overlays and React renders. Mobile browsers
  // may drop pointer capture on video elements while the touch is still active.
  const routeTouch = useEffectEvent((event) => {
    const start = event.type === "touchstart";
    const target = event.target.closest?.("video,.level-meter");
    if (start && (!target || !root.current?.contains(target))) return;
    for (const touch of event.changedTouches) {
      const id = "touch-" + touch.identifier;
      if (!start && !fingers.current.has(id)) continue;
      if (event.cancelable) event.preventDefault();
      const point = {
        nativeTouch: true,
        pointerType: "touch",
        pointerId: id,
        button: 0,
        clientX: touch.clientX,
        clientY: touch.clientY,
        currentTarget: video.current,
      };
      if (start) {
        wake();
        if (target.matches(".level-meter") && !fingers.current.size)
          beginSlider({ ...point, currentTarget: target });
        else touchStart(point);
      } else if (event.type === "touchmove") touchMove(point);
      else if (event.type === "touchend") touchEnd(point);
      else resetTouches();
    }
  });
  useEffect(() => {
    const listener = (event) => routeTouch(event);
    const types = ["touchstart", "touchmove", "touchend", "touchcancel"];
    for (const type of types)
      window.addEventListener(type, listener, {
        capture: true,
        passive: false,
      });
    return () => {
      for (const type of types)
        window.removeEventListener(type, listener, true);
    };
  }, []);
  function touchStart(e) {
    if (e.pointerType !== "touch") return;
    suppressMouse.current = Infinity;
    cancelPress();
    if (locked || settings) {
      menu(false);
      lastTap.current = null;
      return;
    }
    const media = e.currentTarget;
    if (!e.nativeTouch) media.setPointerCapture(e.pointerId);
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (fingers.current.size > 1) {
      lastTap.current = null;
      setMeter(null);
      if (fingers.current.size === 2)
        pinch.current = { start: distance(), scale: zoom };
      return;
    }
    const bounds = media.parentElement.getBoundingClientRect();
    const fraction = (e.clientX - bounds.left) / bounds.width;
    const active = {
      fraction,
      left: fraction < 0.5,
      light: brightness,
      volume: media.muted ? 0 : media.volume,
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      media,
      start: performance.now(),
    };
    press.current = active;
    clearTimeout(meterTimer.current);
    if (fraction < 0.15 || fraction > 0.85) return;
    active.timer = setTimeout(() => {
      lastTap.current = null;
      if (media.paused) return;
      setMeter(null);
      active.rate = media.playbackRate;
      active.boost = true;
      media.playbackRate = 2;
      clearTimeout(hintTimer.current);
      setHint("");
      setBoost(true);
    }, 450);
  }
  function touchEnd(e) {
    if (e.pointerType !== "touch" && !press.current?.slider) return;
    suppressMouse.current = performance.now() + 700;
    if (press.current?.id === e.pointerId && !press.current.boost) touchMove(e);
    fingers.current.delete(e.pointerId);
    pinch.current = null;
    const active = press.current;
    if (!active || active.id !== e.pointerId) return;
    cancelPress();
    const now = performance.now();
    if (
      active.moved ||
      active.swipe ||
      active.boost ||
      now - active.start > 350
    )
      return;
    setMeter(null);
    const fraction = active.fraction;
    const side = fraction < 0.4 ? -1 : fraction > 0.6 ? 1 : 0;
    const last = lastTap.current;
    if (last?.side === side && now - last.at < 330) {
      lastTap.current = null;
      if (!side) {
        toggle();
        return;
      }
      jump(video.current.currentTime + side * 10);
      feedback(side > 0 ? "+10s" : "-10s");
    } else lastTap.current = { side, at: now };
  }
  const level = meter === "Brightness" ? brightness : volume;
  const percent = Math.round(level * 100);

  function cancelSlider(e) {
    if (press.current?.id === e.pointerId) resetTouches();
  }
  function stopBoost() {
    if (press.current?.boost) cancelPress();
  }
  const sliderHandlers = {
    onKeyDown: sliderKey,
    onPointerDown(e) {
      if (e.pointerType !== "touch") beginSlider(e);
    },
    onPointerMove: touchMove,
    onPointerUp: touchEnd,
    onPointerCancel: cancelSlider,
    onLostPointerCapture: cancelSlider,
    onContextMenu: (e) => e.preventDefault(),
  };
  return {
    zoom,
    setZoom,
    brightness,
    locked,
    setLocked,
    boost,
    hint,
    feedback,
    meter,
    level,
    percent,
    resetTouches,
    suppressMouse,
    sliderHandlers,
    stopBoost,
  };
}
