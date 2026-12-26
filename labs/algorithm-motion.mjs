// Keep the reduced-motion preference inside the sandbox. OS changes are
// handled by CSS media queries and by matchMedia for imperative animations.
export function motionSetting(stage) {
  const os = matchMedia("(prefers-reduced-motion: reduce)");
  window.addEventListener("message", (event) => {
    if (event.source === parent && event.data?.type === "learning:init")
      stage.toggleAttribute("data-still", !!event.data.reduceMotion);
  });
  return () => !stage.hasAttribute("data-still") && !os.matches;
}

// Long decimal keys and repeat markers share a narrow slot in split view.
// Measure only when the label or available width changes. The slot and
// button hit area stay fixed while the outer key animates between positions.
export function keyLabels(stage) {
  let pending = 0;
  function fit() {
    pending = 0;
    const metrics = [...stage.querySelectorAll("[data-key-text]")].map((span) => {
      const available = span.parentNode.clientWidth;
      return [span, available && span.offsetWidth ? Math.min(1, (available - 2) / span.offsetWidth) : 1];
    });
    for (const [span, scale] of metrics)
      span.style.transform = scale < 1 ? "translateX(-50%) scaleX(" + scale + ")" : "translateX(-50%)";
  }
  function schedule() {
    if (!pending) pending = requestAnimationFrame(fit);
  }
  const observer = new ResizeObserver(schedule);
  observer.observe(stage);
  return (button, text) => {
    let span = button.firstElementChild;
    if (span && span.textContent === text) return;
    if (!span) {
      span = document.createElement("span");
      span.dataset.keyText = "";
      span.style.cssText =
        "display:block;position:relative;left:50%;width:max-content;white-space:pre;transform:translateX(-50%);pointer-events:none";
      button.replaceChildren(span);
      observer.observe(button);
    }
    span.textContent = text;
    schedule();
  };
}
