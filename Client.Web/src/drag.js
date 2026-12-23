// Moves a panel by its header. Offsets are kept in the panel's own (zoomed) pixels and
// always leave the header on screen, so a panel cannot be lost behind an edge.
export function clampPanel(left, top, panel, view, grip = 40) {
  return {
    left: Math.max(grip - panel.width, Math.min(view.width - grip, left)),
    top: Math.max(0, Math.min(view.height - grip, top)),
  };
}
export function makeDraggable(panel, storage = globalThis.localStorage) {
  const handle = panel.querySelector("header");
  if (!handle) return;
  const key = `crystal-panel-${panel.id}`;
  const zoom = () => Number(getComputedStyle(panel).zoom) || 1;
  const place = (left, top) => {
    const z = zoom(), rect = panel.getBoundingClientRect();
    const at = clampPanel(left, top, rect, { width: innerWidth, height: innerHeight });
    Object.assign(panel.style, { left: `${at.left / z}px`, top: `${at.top / z}px`, right: "auto", bottom: "auto", transform: "none" });
    return at;
  };
  const reset = () => {
    for (const name of ["left", "top", "right", "bottom", "transform"]) panel.style[name] = "";
    storage?.removeItem(key);
  };
  const restore = () => {
    let saved = null;
    try { saved = JSON.parse(storage?.getItem(key)); } catch { /* an unreadable place is no place */ }
    if (innerWidth <= 650) for (const name of ["left", "top", "right", "bottom", "transform"]) panel.style[name] = "";
    else if (saved && !panel.hidden && Number.isFinite(saved.left) && Number.isFinite(saved.top)) place(saved.left, saved.top);
  };
  handle.classList.add("drag-handle");
  handle.title ||= "拖动可移动，双击复位";
  handle.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || innerWidth <= 650 || event.target.closest("button, input, select, a")) return;
    event.preventDefault();
    const rect = panel.getBoundingClientRect(), dx = event.clientX - rect.left, dy = event.clientY - rect.top;
    let at = null;
    const move = (e) => { at = place(e.clientX - dx, e.clientY - dy); };
    const stop = () => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", stop); handle.removeEventListener("pointercancel", stop);
      if (at) storage?.setItem(key, JSON.stringify(at));
    };
    handle.setPointerCapture(event.pointerId);
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", stop); handle.addEventListener("pointercancel", stop);
  });
  handle.addEventListener("dblclick", (event) => { if (!event.target.closest("button")) reset(); });
  new MutationObserver(restore).observe(panel, { attributes: true, attributeFilter: ["hidden"] });
  window.addEventListener("resize", restore);
}
