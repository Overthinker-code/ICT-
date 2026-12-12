import { useEffect, useRef, useState } from "react";

// A single hovered or keyboard-focused example owns the clock. The rest of
// the catalog is static, including every thumbnail in the learner's history.
let stopPreview = null;
const clamp = (x) => Math.max(0, Math.min(1, x));

export function useDiagramMotion({ duration = 3600, step = 0.1, scrub = false } = {}) {
  const ref = useRef(null);
  const [phase, setPhase] = useState(0);
  useEffect(() => {
    const target = ref.current?.closest("button");
    if (!target) return;
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const quiet = () => media.matches || document.documentElement.dataset.reduceMotion === "true";
    let frame = 0,
      start = 0,
      drawn = 0,
      current = 0,
      entryX = null,
      until = 0,
      scrubX = null;
    function stop() {
      if (stopPreview !== stop) return;
      cancelAnimationFrame(frame);
      document.removeEventListener("visibilitychange", stop);
      window.removeEventListener("blur", stop);
      stopPreview = null;
      frame = 0;
      current = 0;
      entryX = null;
      until = 0;
      scrubX = null;
      setPhase(0);
    }
    function take() {
      if (stopPreview === stop) return;
      stopPreview?.();
      stopPreview = stop;
      document.addEventListener("visibilitychange", stop);
      window.addEventListener("blur", stop);
    }
    function draw(now) {
      frame = 0;
      if (quiet() || target.disabled || target.closest("[inert]")) {
        stop();
        return;
      }
      if (scrubX !== null) {
        const rect = target.getBoundingClientRect();
        current = clamp((scrubX - rect.left) / Math.max(1, rect.width));
        scrubX = null;
        until = now + 320;
        start = until - current * duration;
        setPhase(current);
      } else if (now >= until && now - drawn >= 1000 / 64) {
        drawn = now;
        current = clamp((now - start) / duration);
        setPhase(current);
        if (current >= 1) return;
      }
      frame = requestAnimationFrame(draw);
    }
    function begin(e) {
      if (target.disabled || quiet() || e.pointerType === "touch") return;
      if (e.type === "focus" && !target.matches(":focus-visible")) return;
      if (e.type === "pointerenter") entryX = e.clientX;
      if (stopPreview === stop) return;
      take();
      start = performance.now();
      frame = requestAnimationFrame(draw);
    }
    function move(e) {
      if (entryX === null || stopPreview !== stop || quiet()) return;
      if (!until && performance.now() - start < 200) {
        entryX = e.clientX;
        return;
      }
      if (!until && Math.abs(e.clientX - entryX) < 8) return;
      scrubX = e.clientX;
      if (!frame) frame = requestAnimationFrame(draw);
    }
    function key(e) {
      if (e.key === "Escape") {
        stop();
        return;
      }
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      e.preventDefault();
      take();
      cancelAnimationFrame(frame);
      frame = 0;
      scrubX = null;
      if (e.key === "ArrowLeft") current = current <= 0.001 ? 1 - step : clamp(current - step);
      else current = current >= 0.999 ? step : clamp(current + step);
      setPhase(current);
    }
    const listeners = {
      pointerenter: begin,
      focus: begin,
      pointerleave: stop,
      pointercancel: stop,
      blur: stop,
      click: stop,
      keydown: key,
      ...(scrub && { pointermove: move }),
    };
    for (const [event, handler] of Object.entries(listeners)) target.addEventListener(event, handler);
    if (target.matches(":hover")) begin({ type: "hover" });
    return () => {
      stop();
      for (const [event, handler] of Object.entries(listeners)) target.removeEventListener(event, handler);
    };
  }, [duration, scrub, step]);
  return [ref, phase];
}
