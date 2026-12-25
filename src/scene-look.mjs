// Use only public palette ids in srcdoc. Experiments live in opaque-origin frames.
export const looks = { mist: "雾光", print: "精印", classic: "原版" };
export function sceneLook(value) {
  return typeof value === "string" && Object.hasOwn(looks, value) ? value : "mist";
}

// Serialized into the sandbox. A look change is paint-only, never a new
// learning:init, which would restore camera, measurements and playback.
export function listenForLook(initial) {
  const apply = value => {
    const root = document.documentElement;
    if (value === "classic") delete root.dataset.look;
    else root.dataset.look = value;
  };
  apply(initial);
  addEventListener("message", event => {
    if (event.source !== parent || event.data?.type !== "learning:look") return;
    const value = event.data.value;
    if (!["mist", "print", "classic"].includes(value)) return;
    if ((document.documentElement.dataset.look ?? "classic") === value) return;
    apply(value);
    dispatchEvent(new Event("huiyu:repaint"));
  });
}
