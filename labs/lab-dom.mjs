export const palette = ["#157b70","#365d9c","#a36434","#9c4669"];
export function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}
export function canvasView(root, draw) {
  const canvas = element("canvas");
  canvas.setAttribute("role","img");
  canvas.setAttribute("aria-label",root.getAttribute("aria-label"));
  root.dataset.canvas = "";
  root.append(canvas);
  let width = 0, height = 0, ratio = 0;
  return state => {
    const nextWidth = canvas.clientWidth, nextHeight = canvas.clientHeight;
    // A newly attached or hidden iframe can have no layout box. Keep the last
    // bitmap until the host's resize handler redraws with the current state.
    if (nextWidth <= 0 || nextHeight <= 0) return;
    const nextRatio = Math.min(devicePixelRatio || 1, 2);
    if (nextWidth !== width || nextHeight !== height || ratio !== nextRatio) {
      width = nextWidth; height = nextHeight; ratio = nextRatio;
      canvas.width = Math.round(width * ratio); canvas.height = Math.round(height * ratio);
    }
    const context=canvas.getContext("2d");
    context.setTransform(ratio,0,0,ratio,0,0);
    context.clearRect(0,0,width,height);
    draw(context,width,height,state);
  };
}
