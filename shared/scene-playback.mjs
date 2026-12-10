// A presentation clock. Timeline coordinates remain in the model's own units.
export function createScenePlayback(update, finish) {
  let request = null;

  function stop() {
    if (request !== null) cancelAnimationFrame(request);
    request = null;
  }

  function start(value, segments, rate) {
    stop();
    const timeline = segments.filter(({ to }) => to > value);
    let phase = 0;
    let origin = value;
    let elapsed = 0;
    let previous = performance.now();
    let readout = value;
    if (!timeline.length) return finish();

    function tick(now) {
      const segment = timeline[phase];
      const duration = segment.duration * (segment.to - origin) / (segment.to - segment.from);
      // A stalled tab should keep the cue visible when the viewer returns.
      elapsed += Math.min(64, Math.max(0, now - previous)) * rate();
      previous = now;
      const progress = Math.min(1, elapsed / duration);
      const blend = segment.ease ? progress * progress * (3 - 2 * progress) : progress;
      const next = progress === 1 ? segment.to : origin + (segment.to - origin) * blend;
      if (next !== readout) {
        readout = next;
        update(next);
      }
      if (elapsed >= duration + (segment.hold || 0)) {
        phase++;
        if (phase === timeline.length) {
          request = null;
          finish();
          return;
        }
        origin = segment.to;
        elapsed = 0;
      }
      request = requestAnimationFrame(tick);
    }
    request = requestAnimationFrame(tick);
  }

  return { start, stop, get active() { return request !== null; } };
}
