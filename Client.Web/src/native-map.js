const $ = (id) => document.getElementById(id);
export function radarRect(image, map, location) {
  // The native radar shows 120 x 108 pixels of a picture with 1.5 x 1 to a cell; other pictures
  // are finer, so it is the 80 x 108 cells that count.
  const width = Math.min(image.width, 80 * image.width / map.width), height = Math.min(image.height, 108 * image.height / map.height);
  return { x: Math.max(0, Math.min(image.width - width, location.X * image.width / map.width - width / 2)),
    y: Math.max(0, Math.min(image.height - height, location.Y * image.height / map.height - height / 2)), width, height };
}
export function fitMap(image, width, height) {
  const scale = Math.min(width / image.width, height / image.height);
  return { x: (width - image.width * scale) / 2, y: (height - image.height * scale) / 2,
    width: image.width * scale, height: image.height * scale, scale };
}
/// <summary>One entry per exit: neighbouring cells that lead to the same map are one way out.</summary>
export function exitGroups(movements, reach = 12) {
  const groups = [];
  for (const { Destination, Title, Location } of movements || []) {
    const near = groups.filter((g) => g.destination === Destination && g.cells.some((c) =>
      Math.max(Math.abs(c.X - Location.X), Math.abs(c.Y - Location.Y)) <= reach));
    const group = near.shift() || { destination: Destination, title: Title, cells: [] };
    if (!groups.includes(group)) groups.push(group);
    group.cells.push(Location);
    // A cell between two groups joins them.
    for (const other of near) { group.cells.push(...other.cells); groups.splice(groups.indexOf(other), 1); }
  }
  for (const g of groups) {
    const X = g.cells.reduce((sum, c) => sum + c.X, 0) / g.cells.length, Y = g.cells.reduce((sum, c) => sum + c.Y, 0) / g.cells.length;
    // On one of the cells, not between the two sides of a wide gate.
    g.location = g.cells.reduce((a, b) => Math.hypot(b.X - X, b.Y - Y) < Math.hypot(a.X - X, a.Y - Y) ? b : a);
  }
  return groups;
}
/// <summary>Puts each label in the nearest spot clear of the other labels and of every exit's mark: `labels` are {x, y, width}, and get left and top.</summary>
export function placeLabels(labels, bounds, height) {
  const placed = [];
  const clear = (left, top, width) => left >= 0 && top >= 0 && left + width <= bounds.width && top + height <= bounds.height &&
    labels.every((o) => left >= o.x + 4 || left + width <= o.x - 4 || top >= o.y + 4 || top + height <= o.y - 4) &&
    placed.every((o) => left >= o.left + o.width || left + width <= o.left || top >= o.top + height || top + height <= o.top);
  for (const label of labels) {
    const { x, y, width } = label, spots = [[x + 6, y - height / 2], [x - 6 - width, y - height / 2]];
    for (let r = height; r <= 200; r += height / 2)
      for (let i = 0; i < 16; i++) {
        const a = i * Math.PI / 8;
        spots.push([x + Math.sin(a) * r * 1.5 - width / 2, y - Math.cos(a) * r - height / 2]);
      }
    const spot = spots.find(([left, top]) => clear(left, top, width)) ||
      [Math.max(0, Math.min(bounds.width - width, x + 6)), Math.max(0, Math.min(bounds.height - height, y - height / 2))];
    [label.left, label.top] = spot;
    placed.push(label);
  }
  return labels;
}
const EXIT_FONT = '12px "PingFang SC", "Microsoft YaHei", sans-serif', EXIT_HEIGHT = 15;
// Backing pixels per canvas unit: both maps are drawn in the units they were laid out in and
// shown larger than that on any Retina screen.
const SHARP = 3;
function surface(canvas) {
  const ctx = canvas.getContext("2d");
  ctx.setTransform(SHARP, 0, 0, SHARP, 0, 0);
  return { ctx, width: canvas.width / SHARP, height: canvas.height / SHARP };
}
export class Minimap {
  constructor(canvas) {
    this.canvas = canvas; this.lastDraw = 0; this.images = new Map(); this.names = new Map(); this.records = new Map();
    this.panel = $("map-panel"); this.large = $("large-map");
    for (const each of [canvas, this.large]) { each.width *= SHARP; each.height *= SHARP; }
    this.alpha = 1; this.mode = "area";
    $("open-map").onclick = () => this.toggle();
    $("close-map").onclick = () => { this.panel.hidden = true; };
    $("map-area").onclick = () => this.select(this.info?.MapIndex);
    $("map-world").onclick = () => { this.mode = "world"; this.updateTabs(); };
    $("map-opacity").oninput = (event) => { this.alpha = Number(event.target.value) / 100; };
    $("radar-toggle").onclick = () => {
      this.canvas.hidden = !this.canvas.hidden;
      $("radar-toggle").setAttribute("aria-expanded", String(!this.canvas.hidden));
    };
    $("radar-opacity").onclick = () => {
      this.radarAlpha = this.radarAlpha === .55 ? 1 : .55;
      $("radar-opacity").setAttribute("aria-pressed", String(this.radarAlpha === .55));
    };
    this.large.addEventListener("pointermove", (event) => this.hover(event));
    this.large.addEventListener("pointerleave", () => { this.hovered = null; $("map-location").textContent = ""; });
    this.large.addEventListener("click", () => { if (this.hovered?.MapIndex != null) this.select(this.hovered.MapIndex); });
  }
  reset(newConnection = false) {
    this.panel.hidden = true; this.info = null;
    if (newConnection) { this.records.clear(); this.names.clear(); this.setup = null; $("map-world").disabled = true; }
    this.selected = null; this.hovered = null; this.requested = null; clearTimeout(this.requestTimer);
  }
  setInfo(info) {
    this.info = info; this.selected = info.MapIndex; this.mode = "area";
    this.names.set(info.MapIndex, info.FileName);
    this.picture(info.MapIndex, info.MiniMap);
    $("radar-title").textContent = info.Title; this.updateTabs();
    if (!this.panel.hidden) this.select(info.MapIndex);
  }
  setWorld(setup) {
    this.setup = setup; $("map-world").disabled = !setup?.Enabled;
    if (setup?.Enabled) {
      this.image("Prguse2", 1360);
      fetch("/assets/library?library=MapLinkIcon").then((r) => r.ok ? r.json() : null)
        .then((data) => { this.linkFrames = data?.frames; }).catch(() => {});
    }
  }
  receive(index, info) {
    this.records.set(index, info);
    if (this.requested === index) { clearTimeout(this.requestTimer); this.requested = null; }
    if (this.selected === index) { $("map-error").textContent = ""; this.updateTabs(); }
    this.picture(index, info.BigMap);
  }
  select(index) {
    if (index == null) return;
    this.mode = "area"; this.selected = index; this.hovered = null; this.updateTabs();
    $("map-error").textContent = "";
    if (!this.records.has(index) && this.requested !== index) {
      this.requested = index;
      if (!this.send?.("RequestMapInfo", { MapIndex: index })) { this.requested = null; $("map-error").textContent = "连接已断开"; return; }
      clearTimeout(this.requestTimer);
      this.requestTimer = setTimeout(() => {
        this.requested = null;
        if (this.selected === index && !this.records.has(index)) $("map-error").textContent = "地图信息未返回，请重试";
      }, 5000);
    }
  }
  toggle() {
    if (!this.info) return;
    this.panel.hidden = !this.panel.hidden;
    if (!this.panel.hidden) this.select(this.info.MapIndex);
  }
  updateTabs() {
    this.layout = null;
    $("map-area").setAttribute("aria-selected", String(this.mode === "area"));
    $("map-world").setAttribute("aria-selected", String(this.mode === "world"));
    $("large-map-title").textContent = this.mode === "world" ? "世界地图" : this.records.get(this.selected)?.Title || this.info?.Title || "地图";
    $("map-location").textContent = "";
  }
  /// <summary>A map's picture: the pack's own if it has one, or else the client's.</summary>
  picture(map, index) {
    const name = this.names.get(map);
    const own = name && this.load(`map:${name}`, `/assets/mapart?name=${encodeURIComponent(name)}`);
    return own && !own.failed ? own : this.image("MMap", index);
  }
  image(library, index) {
    return index > 0 ? this.load(`${library}:${index}`, `/assets/frame?library=${library}&index=${index}`) : null;
  }
  load(key, url) {
    if (!this.images.has(key)) {
      const image = new Image(); image.failed = false;
      image.onerror = () => { image.failed = true; };
      image.src = url;
      this.images.set(key, image);
    }
    return this.images.get(key);
  }
  paint(ctx, image, source, destination, alpha) {
    const width = ctx.canvas.width / SHARP, height = ctx.canvas.height / SHARP;
    ctx.clearRect(0, 0, width, height);
    if (!image?.naturalWidth) {
      ctx.fillStyle = "#e5e9de"; ctx.font = "14px sans-serif"; ctx.textAlign = "center";
      ctx.fillText(!image || image.failed ? "暂无地图资源" : "载入地图…", width / 2, height / 2);
      return false;
    }
    ctx.globalAlpha = alpha; ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
    ctx.drawImage(image, source.x, source.y, source.width, source.height, destination.x, destination.y, destination.width, destination.height);
    ctx.globalAlpha = 1; return true;
  }
  markers(ctx, objects, transform, user) {
    for (const e of objects) {
      if (!e.Location || e.Hidden || e.Dead || e.Sneaking || e.kind === "item") continue;
      const p = transform(e.Location);
      if (p.x < 0 || p.y < 0 || p.x > ctx.canvas.width / SHARP || p.y > ctx.canvas.height / SHARP) continue;
      ctx.fillStyle = e === user ? "#ffe066" : e.kind === "npc" ? "#67d9ff" : e.kind === "monster" ? "#ef7774" : "#f3f4ef";
      ctx.fillRect(p.x - 2, p.y - 2, 4, 4);
      if (e === user) {
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate((user.Direction || 0) * Math.PI / 4);
        ctx.beginPath(); ctx.moveTo(0, -7); ctx.lineTo(4, 4); ctx.lineTo(-4, 4); ctx.closePath(); ctx.fill(); ctx.restore();
      }
    }
  }
  /// <summary>The railway: a line with sleepers, and a mark at each stop.</summary>
  railway(ctx, transform, names) {
    if (!this.rail) return;
    const { bends, stops } = this.rail;
    ctx.save(); ctx.lineJoin = "round";
    for (const [colour, width, dash] of [["#1b130dcc", 4, []], ["#e9b872", 1.6, []], ["#e9b872", 4, [1, 3.5]]]) {
      ctx.strokeStyle = colour; ctx.lineWidth = width; ctx.setLineDash(dash);
      ctx.beginPath();
      for (const at of bends) { const p = transform(at); ctx.lineTo(p.x, p.y); }
      ctx.stroke();
    }
    ctx.setLineDash([]); ctx.lineWidth = 1.5;
    ctx.font = EXIT_FONT; ctx.textBaseline = "middle"; ctx.textAlign = "center";
    for (const stop of stops) {
      const p = transform(stop);
      ctx.beginPath(); ctx.arc(p.x, p.y, 3.5, 0, Math.PI * 2);
      ctx.fillStyle = "#c8372d"; ctx.fill(); ctx.strokeStyle = "#ffe2a8"; ctx.stroke();
      if (!names) continue;
      ctx.lineWidth = 3; ctx.strokeStyle = "#1b130d"; ctx.strokeText("轨道车", p.x, p.y + 11);
      ctx.fillStyle = "#ffd98f"; ctx.fillText("轨道车", p.x, p.y + 11); ctx.lineWidth = 1.5;
    }
    ctx.restore();
  }
  draw(map, user, entities, viewport, now) {
    if (!this.info || now - this.lastDraw < 100) return;
    this.lastDraw = now;
    const image = this.picture(this.info.MapIndex, this.info.MiniMap);
    if (!this.canvas.hidden) {
      const dimensions = { width: image?.naturalWidth || 120, height: image?.naturalHeight || 108 };
      const source = radarRect(dimensions, map, user.Location);
      const { ctx, width, height } = surface(this.canvas);
      const target = { x: 0, y: 0, width, height };
      if (this.paint(ctx, image, source, target, this.radarAlpha || 1)) {
        const transform = (p) => ({ x: (p.X * dimensions.width / map.width - source.x) * target.width / source.width,
          y: (p.Y * dimensions.height / map.height - source.y) * target.height / source.height });
        this.railway(ctx, transform, true);
        this.markers(ctx, [...entities.values(), user], transform, user);
      }
    }
    if (this.panel.hidden) return;
    const { ctx, width, height } = surface(this.large);
    if (this.mode === "world") {
      const image = this.image("Prguse2", 1360);
      const dimensions = { width: image?.naturalWidth || 740, height: image?.naturalHeight || 500 };
      const fit = fitMap(dimensions, width, height);
      this.layout = { fit, dimensions };
      this.paint(ctx, image, { x: 0, y: 0, ...dimensions }, fit, this.alpha);
      if (this.hovered) {
        const frame = this.linkFrames?.[this.hovered.ImageIndex];
        if (frame) { ctx.strokeStyle = "#ffe066"; ctx.lineWidth = 2; ctx.strokeRect(fit.x + frame.x * fit.scale, fit.y + frame.y * fit.scale, frame.width * fit.scale, frame.height * fit.scale); }
      }
      return;
    }
    const record = this.records.get(this.selected) || (this.selected === this.info.MapIndex
      ? { Width: map.width, Height: map.height, BigMap: this.info.BigMap } : null);
    const imageLarge = record && this.picture(this.selected, record.BigMap);
    // A map with no picture still shows where its exits are, in its own proportions.
    const blank = record && (!imageLarge || imageLarge.failed);
    const dimensions = blank ? { width: record.Width, height: record.Height }
      : { width: imageLarge?.naturalWidth || 740, height: imageLarge?.naturalHeight || 500 };
    const fit = fitMap(dimensions, width, height);
    this.layout = { fit, record };
    if (!this.paint(ctx, imageLarge, { x: 0, y: 0, ...dimensions }, fit, this.alpha) && !blank || !record) return;
    const transform = (p) => ({ x: fit.x + p.X / record.Width * fit.width, y: fit.y + p.Y / record.Height * fit.height });
    this.markers(ctx, (record.NPCs || []).filter((e) => e.ShowOnBigMap).map((e) => ({ ...e, kind: "npc" })), transform, user);
    if (this.selected === this.info.MapIndex) {
      this.railway(ctx, transform, false);
      this.markers(ctx, [...entities.values(), user], transform, user);
      const p = transform({ X: viewport.x / 48, Y: viewport.y / 32 });
      ctx.strokeStyle = "#ffffff88";
      ctx.strokeRect(p.x, p.y, viewport.width / 48 / record.Width * fit.width, viewport.height / 32 / record.Height * fit.height);
    }
    this.exits(ctx, record, transform, { width, height });
  }
  exits(ctx, record, transform, bounds) {
    ctx.font = EXIT_FONT; ctx.textAlign = "left"; ctx.textBaseline = "middle";
    const key = `${bounds.width}x${bounds.height}:${this.layout.fit.width}x${this.layout.fit.height}`;
    const rail = this.selected === this.info.MapIndex ? this.rail : null;
    if (this.exitLabels?.record !== record || this.exitLabels.key !== key || this.exitLabels.rail !== rail) {
      const labels = exitGroups(record.Movements).map((group) => ({ ...transform(group.location), title: group.title,
        width: ctx.measureText(group.title).width + 6 }));
      for (const stop of rail?.stops || []) {
        const title = `轨道车 · ${stop.name}站`;
        labels.push({ ...transform(stop), title, stop: true, width: ctx.measureText(title).width + 6 });
      }
      this.exitLabels = { record, key, rail, labels: placeLabels(labels, bounds, EXIT_HEIGHT) };
    }
    const { labels } = this.exitLabels;
    ctx.lineWidth = 1;
    for (const { x, y, left, top, width } of labels) {
      const X = Math.max(left, Math.min(left + width, x)), Y = Math.max(top, Math.min(top + EXIT_HEIGHT, y));
      if (Math.hypot(X - x, Y - y) > 7) { ctx.strokeStyle = "#e7b4f1aa"; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(X, Y); ctx.stroke(); }
    }
    for (const { x, y, left, top, width, title, stop } of labels) {
      ctx.strokeStyle = "#e7b4f1"; if (!stop) ctx.strokeRect(x - 3, y - 3, 6, 6);
      ctx.fillStyle = "#10160fcc"; ctx.fillRect(left, top, width, EXIT_HEIGHT);
      ctx.fillStyle = stop ? "#ffd98f" : "#ffd9ff"; ctx.fillText(title, left + 3, top + EXIT_HEIGHT / 2 + 0.5);
    }
    ctx.textBaseline = "alphabetic";
  }
  hover(event) {
    if (!this.layout) return;
    const bounds = this.large.getBoundingClientRect(), { fit, record } = this.layout;
    const x = (event.clientX - bounds.left) / bounds.width * this.large.width / SHARP;
    const y = (event.clientY - bounds.top) / bounds.height * this.large.height / SHARP;
    this.hovered = null;
    if (this.mode === "world") {
      this.hovered = (this.setup?.Icons || []).find((icon) => {
        const frame = this.linkFrames?.[icon.ImageIndex];
        return frame && x >= fit.x + frame.x * fit.scale && x < fit.x + (frame.x + frame.width) * fit.scale &&
          y >= fit.y + frame.y * fit.scale && y < fit.y + (frame.y + frame.height) * fit.scale;
      });
      $("map-location").textContent = this.hovered?.Title || "";
    } else if (record && x >= fit.x && x < fit.x + fit.width && y >= fit.y && y < fit.y + fit.height) {
      const X = Math.floor((x - fit.x) / fit.width * record.Width), Y = Math.floor((y - fit.y) / fit.height * record.Height);
      const npc = (record.NPCs || []).find((e) => e.ShowOnBigMap && Math.abs(e.Location.X - X) < 5 && Math.abs(e.Location.Y - Y) < 5);
      const exit = (record.Movements || []).find((e) => Math.abs(e.Location.X - X) < 5 && Math.abs(e.Location.Y - Y) < 5);
      $("map-location").textContent = `${npc?.Name || (exit ? `通往 ${exit.Title}` : "")} ${X}, ${Y}`;
    } else $("map-location").textContent = "";
    this.large.style.cursor = this.hovered ? "pointer" : "crosshair";
  }
}
