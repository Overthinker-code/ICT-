import { useEffect, useRef } from "react";
import { narrationAnchors } from "../shared/canvas-lesson.mjs";

export function useNarrationFollow(viewport, messageId, steps, enabled, focus, onStep) {
  const state = useRef({ enabled, focus, onStep });
  state.current = { enabled, focus, onStep };
  const scheduleUpdate = useRef(null);
  // A refreshed chat rehydrates the same lesson as new objects. Consume each
  // navigation request once or the old paragraph will pull a new turn offscreen.
  const lastLocate = useRef(null);
  useEffect(() => {
    const root = viewport.current;
    if (!root || !messageId || !steps?.length) return;
    let frame, current = null, highlighted, decorated = [], dirty = true, targets = [];
    let userScrolled = false;
    const startReading = () => { userScrolled = true; };
    const clearHighlight = () => {
      highlighted?.classList.remove("narration-current", "narration-unavailable");
      highlighted?.removeAttribute("data-narration-note");
      highlighted = undefined;
    };
    const update = () => {
      frame = undefined;
      const message = document.getElementById("message-" + messageId);
      if (dirty) {
        const blocks = Array.from(message?.querySelectorAll(".answer :is(h1,h2,h3,h4,p,li)") ?? [])
          .filter(block => !block.querySelector("p,li"));
        for (const block of decorated) {
          delete block.dataset.narrationIndex;
          delete block.dataset.narrationNumber;
        }
        targets = narrationAnchors(steps, blocks.map(block => block.textContent), blocks.map(block => block.dataset.narrationKey))
          .map(({ index, block }) => ({ index, element: blocks[block] }));
        decorated = targets.map(({ element, index }) => {
          element.dataset.narrationIndex = index;
          element.dataset.narrationNumber = String(index + 1);
          return element;
        });
        dirty = false;
      }

      const { enabled, focus, onStep } = state.current;
      const target = targets.find(({ index }) => index === focus?.index)?.element;
      if (highlighted !== target || focus?.status === "pending") clearHighlight();
      if (target && focus?.status !== "pending") {
        highlighted = target;
        target.classList.toggle("narration-current", focus.status === "current");
        target.classList.toggle("narration-unavailable", focus.status === "unavailable");
        if (focus.status === "unavailable") target.dataset.narrationNote = "原题参数下的过程";
        else target.removeAttribute("data-narration-note");
        const location = focus.locate ? [messageId,focus.id,focus.index,focus.ticket].join("/") : null;
        if (location && lastLocate.current !== location) {
          lastLocate.current = location;
          root.scrollTop += target.getBoundingClientRect().top - root.getBoundingClientRect().top - root.clientHeight * .23;
        }
      }

      if (!enabled) { current = null; return; }
      if (!targets.length || root.clientHeight === 0) return;
      const { top, bottom, right } = root.getBoundingClientRect();
      if (document.elementFromPoint(Math.max(0, right - 12), top + 12)?.closest(".canvas")) return;
      const visible = message?.getBoundingClientRect();
      if (!visible || visible.bottom < top || visible.top > bottom) return;
      const line = top + (bottom - top) * .32;
      const active = (!userScrolled && targets[0]?.element.getBoundingClientRect().bottom >= top ? targets[0] : null) ??
        targets.findLast(({ element }) => element.getBoundingClientRect().top <= line) ??
        targets.find(({ element }) => element.getBoundingClientRect().top < bottom);
      if (!active || active.index === current) return;
      current = active.index;
      onStep(active.index, true);
    };
    const schedule = () => { if (frame === undefined) frame = requestAnimationFrame(update); };
    const refresh = () => { dirty = true; schedule(); };
    const activate = event => {
      const target = event.target;
      if (!(target instanceof Element) || target.closest("a,button,input") || window.getSelection()?.toString()) return;
      const block = target.closest("[data-narration-index]");
      if (block && decorated.includes(block)) state.current.onStep(Number(block.dataset.narrationIndex), false);
    };
    const observer = new MutationObserver(refresh);
    observer.observe(root, { childList: true, characterData: true, subtree: true });
    const resize = new ResizeObserver(schedule);
    resize.observe(root);
    root.addEventListener("scroll", schedule, { passive: true });
    for (const name of ["wheel","touchmove","pointerdown","keydown"]) root.addEventListener(name, startReading, { passive:true });
    root.addEventListener("click", activate);
    scheduleUpdate.current = schedule;
    schedule();
    return () => {
      scheduleUpdate.current = null;
      observer.disconnect();
      resize.disconnect();
      root.removeEventListener("scroll", schedule);
      for (const name of ["wheel","touchmove","pointerdown","keydown"]) root.removeEventListener(name, startReading);
      root.removeEventListener("click", activate);
      cancelAnimationFrame(frame);
      clearHighlight();
      for (const block of decorated) {
        delete block.dataset.narrationIndex;
        delete block.dataset.narrationNumber;
      }
    };
  }, [viewport, messageId, steps]);
  useEffect(() => {
    if (!focus?.locate) lastLocate.current = null;
    scheduleUpdate.current?.();
  }, [enabled, focus]);
}
