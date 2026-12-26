import { lean, lift } from "./footwork.js";
import { HEARTH, fireStones } from "./campfire.js";
import { AlphaFilter, Application, ColorMatrixFilter, Container, Sprite, Text, Assets, Graphics, Rectangle, RenderTexture, Texture } from "pixi.js";
import PF from "pathfinding";
import { motionPosition, worldScale, canPath, walkingPath, singleDetourStep, directionTo } from "./movement.js";
import { textureBytes, textureEvictions } from "./texture-budget.js";
import { hitSprite, tileDistance, deathFrame } from "./combat.js";
import { bodyLibrary, cutOf, hairLayer, weaponLayer, wingLayer, transformLayer, transformAction } from "./appearance.js";
import { SceneIndex, groundFrame } from "./scene-index.js";
import { Minimap } from "./native-map.js";
import { AttackInput } from "./attack-input.js";
import { Footsteps } from "./footsteps.js";
import { Doors } from "./doors.js";
import { glintStyle, glintPhase } from "./item-glint.js";
import { mapAnimation, mapEffectFrame, mapPlacement, tileAnimationFrame } from "./map-effects.js";
import { worldTextScale } from "./ui-scale.js";
import { TEXT_SIZE, PLAYER_NAME_SIZE, ITEM_NAME_SIZE, showName, nameText, nameTop, nameColour, frameIndex, transitionFrame, hydraOverlay, npcIdleAction, entityDepth, itemDepth, assetScale } from "./entity-presentation.js";
import { spellObject, spellObjectFrame, spellObjectEffects, SPELL_OBJECT_SOUNDS } from "./spell-object.js";
import { objectEffects } from "./object-effect.js";
import { monsterOverlays } from "./monster-overlay.js";
import { poisonTint, poisonDots } from "./poison.js";
import { findTrees, plantTree, putBehind, treeStrip, trunkOf } from "./trees.js";
import { raised, readRamparts } from "./ramparts.js";
import { isShore, isWetTile, WaterFilter } from "./water.js";
import { footing, withoutFoot } from "./footing.js";
import { goesWithOpenGround, isBank, isRoughGround, loadGround } from "./ground.js";
import { warm } from "./warm.js";
import { Air, GroundWeather, paintPatches, Sky, SnowOnThings, wetTint } from "./weather.js";
import { waterCells, headingOf } from "./sailing.js";
import { nearBridge, readBridges, setClock, under } from "./helm.js";
import { Boats } from "./boats.js";
import { CAR, SEATS } from "./railway.js";
import { DRESSED, STANDS, dress, herbOf, herbSprite, herbTexture, herbal, pondEdge, underSnow } from "./herbs.js";
import { FLOOR, carDepth, layRailway, loadRailArt, railwayOn, showCar } from "./rail-art.js";
import { effectiveSetting, needsDarkness, darknessColour, lightsFor, LIGHT_STOPS,
  LIGHT_SETTING } from "./lighting.js";
import { createMissile, createMonsterMissile } from "./missile.js";
import { resolveFrames, hasDeclaredAction, animationStep, actionLength, advanceAction,
  liveAction, manualDrawOffset, MOVING_ACTIONS, MOUNT_ACTIONS, REMOVED_ON_HIDE, SHINSU, SHINSU_ROUSED, STONED_ON_HIDE } from "./entity-action.js";

// DXManager.CreateLights paints one radial gradient and reuses it at every size, so this
// builds it once at a generous resolution and lets the sprite scale it.
let LIGHT_TEXTURE = null;
function lightTexture() {
  if (LIGHT_TEXTURE) return LIGHT_TEXTURE;
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const context = canvas.getContext("2d");
  const gradient = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [stop, level, alpha] of LIGHT_STOPS)
    gradient.addColorStop(stop, `rgba(${level},${level},${level},${alpha / 255})`);
  context.fillStyle = gradient;
  context.fillRect(0, 0, size, size);
  LIGHT_TEXTURE = Texture.from(canvas);
  return LIGHT_TEXTURE;
}

// How deep a boat under a bridge is drawn: below all that stands about.
const UNDER = -2000;
export const directions = [
  [0, -1],
  [1, -1],
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [-1, -1],
];
export { directionTo };

const FONT = '"PingFang SC", "Microsoft YaHei", system-ui, Arial, sans-serif';
function whitening() {
  const filter = new ColorMatrixFilter();
  filter.desaturate();
  filter.brightness(1.9, true);
  return filter;
}
export class World {
  constructor(host, onClick) {
    this.host = host;
    this.onClick = onClick;
    this.entities = new Map();
    this.nameView = localStorage.getItem("crystal-name-view") !== "false";
    this.manifests = new Map();
    this.manifestLoads = new Map();
    this.textures = new Map();
    this.failedTextures = new Set();
    this.nodes = new Map();
    this.labels = new Map();
    this.queue = [];
    this.active = 0;
    this.map = null;
    this.user = null;
    this.damageEvents = [];
    this.spellEffects = [];
    this.spellObjects = new Map();
    this.herbs = new Map(); // those that grow in sight
    this.missiles = [];
    this.effectID = 0;
    this.attackInput = new AttackInput();
    this.footsteps = new Footsteps();
    // Given its sender by main.js once the socket exists; a door is asked for by the client.
    this.doors = new Doors(null);
    this.minimap = new Minimap(document.getElementById("minimap-canvas"));
  }
  textScale = worldTextScale(1);
  async init() {
    this.app = new Application();
    await this.app.init({
      resizeTo: this.host,
      background: "#000",
      resolution: Math.min(devicePixelRatio, 2),
      autoDensity: true,
      antialias: false,
      roundPixels: true,
    });
    this.host.append(this.app.canvas);
    this.itemTooltip = document.createElement("div");
    this.itemTooltip.className = "ground-item-tooltip";
    this.itemTooltip.hidden = true;
    this.host.append(this.itemTooltip);
    this.floor = new Container();
    // Paving and rock, then grass, sand and earth, then the pieces laid on both.
    this.paving = new Container();
    this.openGround = new Container();
    this.openTiles = new Container();
    this.bankTiles = new Container();
    this.banks = new Container(); // river banks lie over the tiles
    this.banks.sortableChildren = true;
    this.roughTiles = new Container();
    this.openGround.addChild(this.openTiles, this.roughTiles, this.bankTiles, this.banks);
    this.laid = new Container();
    this.rails = new Container(); // the track of the railway
    this.flora = new Container(); // wild flowers and grass, part of the ground
    this.flora.sortableChildren = true;
    this.floor.addChild(this.paving, this.openGround, this.laid, this.rails, this.flora);
    this.paving.filterArea = this.openGround.filterArea = new Rectangle(); // what is on screen, in the world's pixels
    // New ground costs too much to draw every frame, and it lies still: it is painted into a picture
    // a little larger than the screen, and that is moved about until it no longer covers it.
    this.floorScene = new Container();
    this.painted = new Sprite();
    this.painted.visible = false;
    this.moving = new Container(); // tiles that change by themselves
    const groundReady = loadGround().then((filters) => { this.groundFilters = filters; })
      .catch((error) => console.warn("The old ground stays:", error));
    this.objects = new Container();
    this.objects.sortableChildren = true;
    // The ground and the shore pieces that have water painted in go through one filter.
    this.shore = new Container();
    this.shore.sortableChildren = true;
    this.ground = new Container();
    this.ground.addChild(this.floor, this.painted, this.moving, this.shore);
    this.ground.filterArea = this.app.screen;
    this.boats = new Boats();
    this.waterFilter = new WaterFilter(this.boats);
    this.sky = new Sky();
    const patches = paintPatches(this.app.renderer);
    this.groundWeather = new GroundWeather(patches);
    this.snowOnThings = new SnowOnThings(patches);
    this.air = new Air();
    this.air.visible = false;
    this.warmed = groundReady.then(() => this.warmUp()).catch((error) => console.warn("Shaders not readied:", error));
    // Tree shadows are faded together, not one by one, or a wood would be black where they meet.
    this.shade = new Container();
    this.shadeFilter = new AlphaFilter({ alpha: 0.5 });
    this.shade.filters = [this.shadeFilter];
    // Darkness is a multiply pass over the finished scene, so it renders into a texture
    // of its own first: the lights inside it are additive against the dark ground, not
    // against the screen.
    this.lightScene = new Container();
    this.lightDark = new Graphics();
    this.lightScene.addChild(this.lightDark);
    this.lightLayer = new Sprite();
    this.lightLayer.blendMode = "multiply";
    this.lightLayer.visible = false;
    // Names, chat, damage and health sit above the night, or they darken with the ground.
    this.overlay = new Container();
    this.overlay.sortableChildren = true;
    this.app.stage.addChild(this.ground, this.shade, this.objects, this.air, this.lightLayer, this.overlay);
    this.app.canvas.addEventListener("contextmenu", (e) => e.preventDefault());
    this.app.canvas.addEventListener("pointermove", (e) => {
      this.hoverPointer = { clientX: e.clientX, clientY: e.clientY };
      this.attackInput.update(e);
      if (this.runPointer && (e.buttons & 2))
        this.runPointer = { clientX: e.clientX, clientY: e.clientY };
      if (this.walkPointer && (e.buttons & 1))
        this.walkPointer = { clientX: e.clientX, clientY: e.clientY };
    });
    const releasePointer = () => { this.walkPointer = null; this.runPointer = null; this.attackInput.reset(); };
    window.addEventListener("pointerup", releasePointer);
    window.addEventListener("pointercancel", releasePointer);
    window.addEventListener("blur", releasePointer);
    this.app.canvas.addEventListener("pointerleave", releasePointer);
    this.app.canvas.addEventListener("pointerleave", () => { this.hoverPointer = null; this.itemTooltip.hidden = true; });
    window.addEventListener("blur", () => { this.hoverPointer = null; this.itemTooltip.hidden = true; });
    this.app.canvas.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 && e.button !== 2) return;
      if (!this.user || !this.map) return;
      e.preventDefault();
      this.attackInput.update(e);
      this.walkPointer = null;
      this.runPointer = e.button === 2
        ? { clientX: e.clientX, clientY: e.clientY } : null;
      const point = this.pointerCell(e);
      const r = this.app.canvas.getBoundingClientRect();
      const worldPoint = {
        X: (e.clientX - r.left - this.objects.x) / this.objects.scale.x,
        Y: (e.clientY - r.top - this.objects.y) / this.objects.scale.y,
      };
      const candidates = [];
      for (const entity of this.entities.values()) {
        const sprite = this.nodes.get(`entity:${entity.ObjectID}`);
        if (!["monster", "npc"].includes(entity.kind) || entity.Dead || entity.Hidden || !sprite?.visible) continue;
        candidates.push({ entity, z: sprite.zIndex, bounds: {
          x: sprite.x, y: sprite.y, width: sprite.width, height: sprite.height,
        } });
      }
      const entity = hitSprite(worldPoint, candidates) || [...this.entities.values()].find(
        (o) =>
          o.Location?.X === point.X &&
          o.Location?.Y === point.Y &&
          o.ObjectID !== this.user.ObjectID,
      );
      this.onClick(point, entity, e.button === 2, e.button === 0 && e.shiftKey, e.button === 0 && e.altKey);
      this.attackInput.update(e);
    });
    this.app.ticker.add(() => this.draw());
  }
  /// <summary>Has the shaders built before the player is in the world, where it would be seen.</summary>
  warmUp() {
    const filters = [{ filter: this.waterFilter, parts: this.waterFilter.small.map((part) => part.filter) }];
    this.waterFilter.move(0, 0, 1, 0);
    if (this.groundFilters) {
      const { open, paving } = this.groundFilters;
      for (const filter of [open, paving]) filter.move(0, 0, 1);
      Object.assign(open.resources.groundUniforms.uniforms, { uBanks: 1, uRoughs: 1 }); // so that all of it is drawn with
      filters.unshift({ filter: open, parts: open.parts }, { filter: paving, parts: [] });
    }
    filters.push({ filter: this.groundWeather, parts: [] }, { filter: this.shadeFilter, parts: [] });
    const snowy = this.snowOnThings.twin(new Sprite(Texture.WHITE)), air = new Air();
    return warm(this.app.renderer, filters, [snowy, air]).then(() => { snowy.destroy(); air.destroy(); });
  }
  /// <summary>The campfire on a cell, or the one whose flame stands before it.</summary>
  addHerb({ ObjectID, Location, Image }) {
    const herb = herbOf(Image);
    if (herb) this.herbs.set(ObjectID, { ObjectID, Location, ...herb, since: performance.now() });
  }
  /// <summary>The herb at a cell, or that rises in front of it.</summary>
  herbAt({ X, Y }) {
    const herbs = [...this.herbs.values()].filter((o) => o.Location.X === X);
    return herbs.find((o) => o.Location.Y === Y) || herbs.find((o) => o.Location.Y === Y + 1) || null;
  }
  /// <summary>The plants, with a glint over the rarer ones, and the name of the one under the pointer.</summary>
  drawHerbs(now, scale) {
    const cell = this.hoverCell(), hovered = cell && this.herbAt(cell);
    for (const herb of this.herbs.values()) {
      const key = `entity:herb:${herb.ObjectID}`, x = herb.Location.X * 48 + 24, y = herb.Location.Y * 32 + 18;
      let node = this.nodes.get(key);
      if (!node) {
        const texture = herbTexture(herb.number);
        if (!texture) continue;
        node = herbSprite(texture, x, y, 1.2);
        node.zIndex = herb.Location.Y * 32 + 31.5;
        this.objects.addChild(node); this.nodes.set(key, node);
      }
      node.alpha = Math.min(1, (now - herb.since) / 600);
      node.tint = herb === hovered ? 0xffffff : 0xe9ece2;
      node.seen = this.tick;
      if (herb.rare > 1) {
        let glint = this.nodes.get(`entity:glint:${herb.ObjectID}`);
        if (!glint) {
          glint = new Graphics().moveTo(0, -7).quadraticCurveTo(0.8, -0.8, 7, 0).quadraticCurveTo(0.8, 0.8, 0, 7).quadraticCurveTo(-0.8, 0.8, -7, 0)
            .quadraticCurveTo(-0.8, -0.8, 0, -7).fill(herb.rare > 2 ? 0xffe27a : 0xd8f4ff);
          glint.blendMode = "add"; glint.zIndex = node.zIndex + 0.1;
          this.objects.addChild(glint); this.nodes.set(`entity:glint:${herb.ObjectID}`, glint);
        }
        const turn = now / (herb.rare > 2 ? 900 : 1600) + herb.ObjectID, beat = Math.floor(turn), part = turn - beat;
        glint.position.set(x + ((beat * 37) % 31) - 15, y - 12 - ((beat * 23) % 27));
        glint.scale.set(Math.sin(part * Math.PI) * (herb.rare > 2 ? 1.1 : 0.8));
        glint.seen = this.tick;
      }
      if (herb !== hovered) continue;
      const labelKey = `herb:${herb.ObjectID}`;
      let label = this.labels.get(labelKey);
      if (!label) {
        label = new Text({ text: "", style: { fontFamily: FONT, fontSize: TEXT_SIZE * this.textScale, align: "center",
          fill: ["#e4f0d0", "#bfe6ff", "#ffe27a"][herb.rare - 1], stroke: { color: "#000000", width: 2 } }, resolution: 2 });
        label.anchor.set(0.5, 0); this.overlay.addChild(label); this.labels.set(labelKey, label);
      }
      const text = herbal.found.has(herb.number) ? herbal.byNumber.get(herb.number)?.name : "没见过的草药";
      if (label.text !== text) label.text = text || "草药";
      label.scale.set(1 / scale); label.position.set(x, y + 8); label.zIndex = y + 100;
      label.seen = this.tick;
    }
  }
  drawFlora(viewport) {
    if (!this.wild || this.classicScenery) return;
    for (const plant of this.wild.query({ x: viewport.x - 96, y: viewport.y - 96, width: viewport.width + 192, height: viewport.height + 192 })) {
      let node = this.nodes.get(plant.key);
      if (!node) {
        const texture = herbTexture(`d-${plant.plant}`);
        if (!texture) continue;
        node = herbSprite(texture, plant.x, plant.y, plant.size, plant.flip);
        node.zIndex = plant.y;
        node.tint = plant.plant === "snow" ? 0xffffff : plant.plant === "fern" ? 0xe6dc9c : 0xdce0cc;
        const layer = STANDS.has(plant.plant) ? this.objects : this.flora;
        if (layer === this.objects) node.zIndex += 13;
        layer.addChild(node); this.nodes.set(plant.key, node);
        this.groundChanged(layer, plant.bounds.x, plant.bounds.y, plant.bounds.height);
      }
      node.seen = this.tick;
    }
  }
  fireAt({ X, Y }) {
    const fires = [...this.spellObjects.values()].filter((o) => o.definition.campfire && o.Location.X === X);
    return fires.find((o) => o.Location.Y === Y) || fires.find((o) => o.Location.Y === Y + 1) || null;
  }
  fireNear({ X, Y }, reach = 2) {
    return [...this.spellObjects.values()].find((o) => o.definition.campfire &&
      Math.max(Math.abs(o.Location.X - X), Math.abs(o.Location.Y - Y)) <= reach) || null;
  }
  hoverCell() { return this.hoverPointer && this.floor ? this.pointerCell(this.hoverPointer) : null; }
  /// <summary>The living monster or player under the pointer, by sprite and then by cell.</summary>
  hoverTarget() {
    const cell = this.hoverCell();
    if (!cell) return null;
    const r = this.app.canvas.getBoundingClientRect(), scale = this.objects.scale.x;
    const point = { X: (this.hoverPointer.clientX - r.left - this.objects.x) / scale,
      Y: (this.hoverPointer.clientY - r.top - this.objects.y) / scale };
    const actors = [...this.entities.values()].filter((e) => ["monster", "player"].includes(e.kind) &&
      !e.Dead && !e.Hidden && e.ObjectID !== this.user?.ObjectID);
    const candidates = [];
    for (const entity of actors) {
      const sprite = this.nodes.get(`entity:${entity.ObjectID}`);
      if (sprite?.visible) candidates.push({ entity, z: sprite.zIndex,
        bounds: { x: sprite.x, y: sprite.y, width: sprite.width, height: sprite.height } });
    }
    return hitSprite(point, candidates) || actors.find((e) => e.Location?.X === cell.X && e.Location?.Y === cell.Y) || null;
  }
  pointerCell(pointer) {
    const r = this.app.canvas.getBoundingClientRect();
    return {
      X: Math.floor((pointer.clientX - r.left - this.floor.x) / this.floor.scale.x / 48),
      Y: Math.floor((pointer.clientY - r.top - this.floor.y) / this.floor.scale.y / 32),
    };
  }
  async setMap(name) {
    this.map = null;
    this.rail = null;
    this.grid = this.landGrid = this.seaGrid = this.water = null;
    this.entities.clear();
    // What was on screen stays there, still, until the new map can be drawn whole.
    this.clearEffects();
    const token = Symbol();
    this.mapToken = token;
    let data = this.mapsHeld.get(name);
    if (!data) {
      const response = await fetch(
        `/assets/map?name=${encodeURIComponent(name)}`,
      );
      if (this.mapToken !== token) return false;
      if (!response.ok) throw new Error("地图资源未找到");
      data = await response.json();
      if (this.mapToken !== token) return false;
    }
    // This one and the one before it: the way back through a door is the likeliest.
    this.mapsHeld.delete(name);
    this.mapsHeld.set(name, data);
    while (this.mapsHeld.size > 2) this.mapsHeld.delete(this.mapsHeld.keys().next().value);
    const libraries = new Set();
    for (const cell of data.cells) for (const layer of [0, 1, 2])
      if (cell[layer * 2 + 1] >= 0 && data.libraries[cell[layer * 2]]) libraries.add(data.libraries[cell[layer * 2]]);
    if (data.cells.some((cell) => cell[11] > 0 && cell[13] > 0) && data.libraries[190])
      libraries.add(data.libraries[190]);
    for (const library of libraries) this.manifest(library);
    await Promise.all([...libraries].map((library) => this.manifestLoads.get(library)));
    if (this.mapToken !== token) return false;
    this.scenery = new SceneIndex();
    // Before the scenery loop, which asks each cell whether it carries a door.
    this.doors.load(data.doors, data.width);
    const strips = [];
    const trunks = new Set();
    this.banked = false;
    for (let y = 0; y < data.height; y++) for (let x = 0; x < data.width; x++) {
      const cell = data.cells[y * data.width + x];
      for (const layer of [1, 2]) {
        const library = data.libraries[cell[layer * 2]], index = cell[layer * 2 + 1];
        const frame = this.manifests.get(library)?.frames[index];
        const animation = mapAnimation(cell, layer);
        if (!frame || (groundFrame(frame) && !animation.count && !animation.blend) || frame.width <= 0 || frame.height <= 0) continue;
        const bounds = mapPlacement(cell, layer, index, frame, x, y);
        for (let i = 1; i < animation.count; i++) {
          const next = this.manifests.get(library)?.frames[index + i];
          if (!next) continue;
          const b = mapPlacement(cell, layer, index + i, next, x, y);
          const right = Math.max(bounds.x + bounds.width, b.x + b.width), bottom = Math.max(bounds.y + bounds.height, b.y + b.height);
          bounds.x = Math.min(bounds.x, b.x); bounds.y = Math.min(bounds.y, b.y);
          bounds.width = right - bounds.x; bounds.height = bottom - bounds.y;
        }
        const object = { key: `${layer}:${x},${y}`, library, index, x, y, cell, layer, animation,
          z: y * 32 + 31, bounds, shore: layer === 2 && isShore(library, index), bank: isBank(library, index), door: layer === 2 ? this.doors.at(x, y) : null };
        if (layer === 2 && !object.door && !object.shore && !object.bank && !animation.count && !animation.blend)
          object.foot = footing(data, library, index, x, y, frame.height);
        const trunk = layer === 2 && trunkOf(library, index, x, y);
        if (trunk) trunks.add(`${trunk.X},${trunk.Y}`);
        this.scenery.add(object);
        this.banked ||= object.shore && object.bank;
        if (layer === 2 && treeStrip(library, index)) strips.push(object);
      }
    }
    this.trunks = trunks;
    if (strips.length) await this.loadTrees(strips);
    if (this.mapToken !== token) return false;
    for (const found of this.treeArt ? findTrees(strips) : []) {
      const tree = plantTree(found), art = this.treeArt[tree.art];
      if (!art || !this.treeTextures.has(tree.art)) continue;
      for (const strip of found.strips) strip.classic = true;
      const place = ([x, y, width, height]) => ({ x: tree.x + x * tree.size, y: tree.y + y * tree.size,
        width: width * tree.size, height: height * tree.size });
      tree.crown = place(art.tree);
      tree.shadow = place(art.shadow);
      putBehind(tree, found.strips, this.scenery.query(tree.crown));
      const left = Math.min(tree.crown.x, tree.shadow.x), top = Math.min(tree.crown.y, tree.shadow.y);
      this.scenery.add({ key: `tree:${found.kind.name}:${found.x},${found.y}`, tree, z: tree.y, bounds: { x: left, y: top,
        width: Math.max(tree.crown.x + tree.crown.width, tree.shadow.x + tree.shadow.width) - left,
        height: Math.max(tree.crown.y + tree.crown.height, tree.shadow.y + tree.shadow.height) - top } });
    }
    // Drawing with a shader that is still being built would stop everything until it is.
    const rail = await railwayOn(name);
    const bridges = (await (this.allBridges ??= fetch("/assets/searoutes", { cache: "no-store" }).then(async (r) => {
      setClock(Date.parse(r.headers.get("date")));
      return r.ok ? readBridges(await r.text()) : new Map();
    })
      .catch(() => { this.allBridges = null; return new Map(); }))).get(name);
    const tops = (await (this.allTops ??= fetch("/assets/ramparts", { cache: "no-store" })
      .then(async (r) => r.ok ? readRamparts(await r.text()) : new Map())
      .catch(() => { this.allTops = null; return new Map(); }))).get(name);
    await Promise.all([this.loadView(data), Promise.race([this.warmed, new Promise((done) => setTimeout(done, 6000))])]);
    if (this.mapToken !== token) return false;
    this.destroyNodes();
    this.map = data;
    this.grid = new PF.Grid(data.width, data.height);
    for (let y = 0; y < data.height; y++)
      for (let x = 0; x < data.width; x++)
        if (data.cells[y * data.width + x][6])
          this.grid.setWalkableAt(x, y, false);
    this.landGrid = this.grid;
    this.water = waterCells(data);
    this.boats.boats.clear();
    this.setRailway(rail);
    this.bridges = bridges;
    this.tops = tops;
    this.wild = this.pondEdge = null;
    if (DRESSED.has(name)) {
      this.pondEdge = pondEdge(data, this.water);
      this.banked ||= this.pondEdge.size > 0;
      this.wild = new SceneIndex();
      for (const plant of dress(data, this.water, (x, y) => this.landGrid.isWalkableAt(x, y))) this.wild.add(plant);
    }
    if (this.water) {
      this.boats.load();
      this.seaGrid = new PF.Grid(data.width, data.height);
      for (let i = 0; i < this.water.length; i++)
        if (!this.water[i]) this.seaGrid.setWalkableAt(i % data.width, Math.floor(i / data.width), false);
    }
    return true;
  }
  /// <summary>Lays the railway of a map. Nobody walks on the track, and where it crosses water no boat goes.</summary>
  setRailway(rail) {
    this.rail = this.minimap.rail = rail;
    this.rails.removeChildren().forEach((part) => part.destroy());
    this.railBridge?.destroy({ children: true });
    this.railBridge = null;
    if (!rail) return;
    for (const { X, Y } of rail.cells) {
      this.landGrid.setWalkableAt(X, Y, false);
      if (this.water) this.water[Y * this.map.width + X] = 0;
    }
    loadRailArt().then((art) => {
      if (!art || this.rail !== rail) return;
      const { bed, over } = layRailway(rail, art);
      this.railArt = art;
      this.rails.addChild(bed);
      this.railBridge = this.objects.addChild(over);
      this.paintedAt = null;
    });
  }
  isCar(entity) { return !!this.rail && entity?.kind === "npc" && entity.Name === CAR; }
  /// <summary>Whether someone is on the track, and so in a car of the railway.</summary>
  aboard(entity = this.user) { return !!this.rail && this.rail.on(entity?.Location); }
  /// <summary>Someone in a car goes with it, and stands where there is room.</summary>
  inCar(entity, now) {
    const { X, Y } = entity.Location;
    let car = null, near = 7;
    for (const e of this.entities.values()) {
      if (!this.isCar(e)) continue;
      const far = Math.max(Math.abs(e.Location.X - X), Math.abs(e.Location.Y - Y));
      if (far < near) { near = far; car = e; }
    }
    if (!car) return null;
    const { x, y, dx, dy, high } = this.rail.roll(car, now);
    const others = [...this.entities.values(), this.user].filter((e) => e !== entity && (e.kind === "player" || e === this.user) &&
      e.ObjectID < entity.ObjectID && e.Location.X === X && e.Location.Y === Y).length;
    const [along, across] = SEATS[others % SEATS.length];
    return { X: x + dx * along - dy * across - 0.5, Y: y + dy * along + dx * across - 0.5, moving: false, car: { x, y, high } };
  }
  isWaterAt(X, Y) { return !!this.water && X >= 0 && Y >= 0 && X < this.map.width && Y < this.map.height && this.water[Y * this.map.width + X] === 1; }
  crossesLand(from, to) {
    const cells = Math.max(Math.abs(to.X - from.X), Math.abs(to.Y - from.Y));
    for (let i = 1; i < cells; i++)
      if (!this.isWaterAt(from.X + Math.sign(to.X - from.X) * i, from.Y + Math.sign(to.Y - from.Y) * i)) return true;
    return false;
  }
  /// <summary>How far a boat gets one way in a stride: up to three cells of water, or however many it takes under a bridge.</summary>
  boatReach(direction) {
    const open = this.straightPath(direction, 3).length;
    return open === 3 ? 3 : under(this.bridges, this.user.Location, direction, 3, (x, y) => this.isWaterAt(x, y)) || Math.min(open, 1);
  }
  /// <summary>The way in cells from where the player's boat is seen to the pointer, and whether that is a shore to land on.</summary>
  wayTo(pointer) {
    const { X, Y } = this.pointerCell(pointer), place = this.placeOf(this.user, performance.now());
    return { dx: X - place.X, dy: Y - place.Y, shore: this.landGrid.isInside(X, Y) && !this.isWaterAt(X, Y) };
  }
  /// <summary>Whether someone is on water, and so in a boat.</summary>
  afloat(entity = this.user) {
    const at = entity?.Location;
    return !!at && !!this.water && at.X >= 0 && at.X < this.map.width && this.water[at.Y * this.map.width + at.X] === 1;
  }
  /// <summary>Where someone is on screen, in cells. A boat runs on and comes round slowly.</summary>
  placeOf(entity, now) {
    if (this.isCar(entity)) {
      const car = this.rail.roll(entity, now);
      return { X: car.x - 0.5, Y: car.y - 0.5, moving: false, car };
    }
    if ((entity === this.user || entity.kind === "player") && this.aboard(entity)) {
      const place = this.inCar(entity, now);
      if (place) return place;
    }
    const position = motionPosition(entity, now);
    if ((entity !== this.user && entity.kind !== "player") || !this.afloat(entity)) return position;
    const boat = this.boats.sail(entity.ObjectID, position, entity.Direction || 0, now);
    // Under a bridge from the stroke that takes it there until it is seen on the other side.
    if (entity.under) {
      const { X, Y, dx, dy } = entity.under, past = ((boat.x - X) * dx + (boat.y - Y) * dy) / (dx * dx + dy * dy);
      if (past > 1.5 || (past > -0.3 && Math.hypot(boat.vx, boat.vy) < 0.3) || !nearBridge(this.bridges, X, Y, 4)) entity.under = null;
    }
    return { X: boat.x, Y: boat.y, moving: position.moving, boat };
  }
  // A boat goes where walkers cannot, and the other way round.
  chart() { this.grid = this.afloat() ? this.seaGrid : this.landGrid; }
  path(to) {
    this.chart();
    // Looking for a way to the shore would search the whole sea first.
    if (this.afloat() && !(this.grid.isInside(to.X, to.Y) && this.grid.isWalkableAt(to.X, to.Y))) return [];
    if (
      !this.map ||
      !this.user ||
      !canPath(this.grid, this.user.Location, to) ||
      to.X < 0 ||
      to.Y < 0 ||
      to.X >= this.map.width ||
      to.Y >= this.map.height
    )
      return [];
    const grid = this.grid.clone();
    for (const e of this.entities.values())
      if (
        e.kind !== "item" &&
        !e.Dead && !e.Hidden && e.visibilityAction !== "Hide" &&
        e.ObjectID !== this.user.ObjectID &&
        grid.isInside(e.Location.X, e.Location.Y)
      )
        grid.setWalkableAt(e.Location.X, e.Location.Y, false);
    // Round a campfire, unless it is the fire that was clicked.
    for (const { definition, Location: { X, Y } } of this.spellObjects.values())
      if (definition.campfire && grid.isInside(X, Y) && !(X === to.X && Y === to.Y)) grid.setWalkableAt(X, Y, false);
    grid.setWalkableAt(this.user.Location.X, this.user.Location.Y, true);
    return new PF.AStarFinder({ allowDiagonal: true, dontCrossCorners: false })
      .findPath(this.user.Location.X, this.user.Location.Y, to.X, to.Y, grid)
      .slice(1)
      .map(([X, Y]) => ({ X, Y }));
  }
  straightPath(direction, distance) {
    if (!this.map || !this.user || direction < 0) return [];
    this.chart();
    const [dx, dy] = directions[direction];
    const path = [];
    for (let step = 1; step <= distance; step++) {
      const point = { X: this.user.Location.X + dx * step, Y: this.user.Location.Y + dy * step };
      if (!this.grid.isInside(point.X, point.Y) || !this.grid.isWalkableAt(point.X, point.Y)) break;
      if ([...this.spellObjects.values()].some((o) => o.definition.hearth && o.Location.X === point.X && o.Location.Y === point.Y)) break;
      if ([...this.entities.values()].some((e) => e.kind !== "item" && !e.Dead && !e.Hidden && e.visibilityAction !== "Hide" &&
          e.ObjectID !== this.user.ObjectID && e.Location?.X === point.X && e.Location?.Y === point.Y)) break;
      path.push(point);
    }
    return path;
  }
  // Rock, a building or the edge of the map; someone standing there is not a wall.
  wallAhead(direction) {
    if (!this.map || !this.user || !directions[direction]) return false;
    this.chart();
    const [dx, dy] = directions[direction], X = this.user.Location.X + dx, Y = this.user.Location.Y + dy;
    return !this.grid.isInside(X, Y) || !this.grid.isWalkableAt(X, Y);
  }
  /// <summary>The trunk at a cell or right beside it, as the server's Woods.At, or the one whose crown hangs a little above.</summary>
  trunkAt({ X, Y }, above = 0) {
    const reach = [0, 1, -1];
    for (let up = 0; up <= above; up++)
      for (const y of reach) for (const x of reach) if (this.trunks?.has(`${X + x},${Y + y + up}`)) return { X: X + x, Y: Y + y + up };
    return null;
  }
  treeAhead(direction) {
    if (!this.wallAhead(direction)) return false;
    const [dx, dy] = directions[direction];
    return !!this.trunkAt({ X: this.user.Location.X + dx, Y: this.user.Location.Y + dy });
  }
  /// <summary>The way to a cell next to a tree from where the axe reaches it; null when there is none.</summary>
  pathToTree(trunk) {
    this.chart();
    const { Location } = this.user, near = (p) => tileDistance(p, Location);
    const stands = [];
    for (let x = -2; x <= 2; x++)
      for (let y = -2; y <= 2; y++) {
        const p = { X: trunk.X + x, Y: trunk.Y + y };
        if (!this.grid.isInside(p.X, p.Y) || !this.grid.isWalkableAt(p.X, p.Y)) continue;
        const dx = Math.sign(-x), dy = Math.sign(-y);
        if (!this.grid.isWalkableAt(p.X + dx, p.Y + dy)) stands.push(p); // faces something solid, a cell or less from the trunk
      }
    for (const p of stands.sort((a, b) => near(a) - near(b)).slice(0, 6)) {
      if (!near(p)) return [];
      const path = this.path(p);
      if (path.length) return path;
    }
    return null;
  }
  walkPath(point) {
    if (!this.user) return [];
    // At the shore a boat lands rather than slides along it.
    if (this.wallAhead(directionTo(this.user.Location, point)) && this.afloat()) return [];
    const direct = walkingPath(directionTo(this.user.Location, point), direction => this.straightPath(direction, 1));
    return singleDetourStep(direct, direct.length ? [] : this.path(point));
  }
  pathToMelee(target) {
    this.chart();
    if (!this.map || !this.user || !canPath(this.grid, this.user.Location, target)) return [];
    const goals = directions.map(([dx, dy]) => ({ X: target.X + dx, Y: target.Y + dy }))
      .filter((point) => this.grid.isInside(point.X, point.Y) && this.grid.isWalkableAt(point.X, point.Y))
      .sort((a, b) => tileDistance(a, this.user.Location) - tileDistance(b, this.user.Location));
    for (const goal of goals) {
      const path = this.path(goal);
      if (path.length) return path;
    }
    return [];
  }
  mapsHeld = new Map(); // by name
  /// <summary>Gets the pictures for the first sight of a map, so that it does not come up black, in patches.</summary>
  async loadView(data) {
    if (!this.user?.Location || !this.app) return;
    const { X, Y } = this.user.Location, { width, height } = this.app.screen, scale = worldScale(width, height);
    const across = Math.ceil(width / scale / 96) + 2, down = Math.ceil(height / scale / 64) + 2;
    const wanted = new Set(), trees = new Set(), feet = [];
    const want = (library, index) => {
      if (this.manifests.get(library)?.frames[index]) { this.texture(library, index); wanted.add(`${library}:${index}`); }
    };
    for (let y = Math.max(0, Y - down); y < Math.min(data.height, Y + down); y++)
      for (let x = Math.max(0, X - across); x < Math.min(data.width, X + across); x++) {
        const cell = data.cells[y * data.width + x];
        if (x % 2 === 0 && y % 2 === 0) want(data.libraries[cell[0]], cell[1]);
        for (const layer of [1, 2])
          if (groundFrame(this.manifests.get(data.libraries[cell[layer * 2]])?.frames[cell[layer * 2 + 1]]))
{
            const library = data.libraries[cell[layer * 2]], index = cell[layer * 2 + 1];
            want(library, index);
            const foot = layer === 2 && !this.classicScenery && this.floorFoot(data, x, y);
            if (foot) feet.push({ library, index, foot });
          }
      }
    for (const object of this.scenery.query({ x: (X - across) * 48, y: (Y - down) * 32, width: across * 96, height: down * 64 }))
      if (object.tree) for (const name of [object.tree.art, `${object.tree.art}-shadow`]) trees.add(this.treeTextures.get(name));
      else if (!object.classic || this.classicScenery) {
        want(object.library, object.index);
        if (object.foot && !this.classicScenery) feet.push(object);
      }
    // A server that is slow to answer must not keep the player from a place where things may be hitting them.
    const until = performance.now() + 2500;
    const rest = () => new Promise((done) => setTimeout(done, 5));
    while (performance.now() < until && [...wanted].some((key) => !this.textures.get(key) && !this.failedTextures.has(key)))
      await rest();
    // All of them handed to the graphics card in the first frame would hold it up for a second.
    let turn = performance.now();
    const pictures = [...[...trees].map((tree) => () => tree), ...[...wanted].map((key) => () => this.textures.get(key)),
      ...feet.map(({ library, index, foot }) => () => this.footless(library, index, foot))];
    for (const picture of pictures) {
      const texture = picture();
      if (!texture?.source || texture.destroyed) continue;
      this.app.renderer.texture.initSource(texture.source);
      if (performance.now() - turn < 8) continue;
      await rest();
      if (performance.now() > until) return;
      turn = performance.now();
    }
  }
  clearEffects() {
    this.damageEvents = [];
    this.spellEffects = [];
    this.spellObjects.clear();
    this.herbs.clear();
    this.missiles = [];
  }
  clearNodes() { this.clearEffects(); this.destroyNodes(); }
  destroyNodes() {
    for (const n of this.nodes.values()) n.destroy();
    for (const n of this.labels.values()) n.destroy();
    this.nodes.clear();
    this.labels.clear();
  }
  addDamage(packet) {
    const entity = packet.ObjectID === this.user?.ObjectID ? this.user : this.entities.get(packet.ObjectID);
    if (!entity) return;
    this.damageEvents.push({ ...packet, id: ++this.effectID, location: { ...entity.Location }, started: performance.now() });
    if (this.damageEvents.length > 64) this.damageEvents.shift();
  }
  spellEffect(spell) {
    // Impact frames match PlayerObject's native completed-cast rendering.
    return ({ 31: ["Magic", 170, 10, 600], 33: ["Magic", 1570, 10, 1000],
      34: ["Magic", 570, 10, 600], 36: ["Magic2", 10, 5, 400],
      38: ["Magic", 1660, 10, 1000], 41: ["Magic2", 570, 8, 600],
      44: ["Magic", 3930, 15, 1000], 45: ["Magic2", 1060, 20, 1000],
      46: ["Magic", 3850, 20, 1300], 47: ["Magic2", 140, 10, 600],
      61: ["Magic", 370, 10, 800], 63: ["Magic", 770, 10, 1000],
      64: ["Magic", 1360, 10, 600], 70: ["Magic", 3990, 10, 1000],
      74: ["Magic2", 620, 10, 800], 75: ["Magic", 1800, 10, 1000],
      76: ["Magic2", 1110, 10, 1000], 86: ["Magic3", 620, 10, 1200] })[spell];
  }
  castSpellEffects(spell) {
    // Effects attached to the caster when MirAction.Spell begins.
    const effect = ({ 7:["Magic2",990,10,600], 9:["Magic2",710,20,1200],
      12:["Magic2",1520,10,600], 13:["Magic2",1510,10,600],
      16:["Magic3",187,10,1000], 17:["Magic3",550,17,1600],
      31:["Magic",0,10,600], 32:["Magic",900,6,600], 33:["Magic",1560,10,600],
      34:["Magic",400,10,600], 35:["Magic",920,10,600], 36:["Magic2",20,3,300],
      37:["Magic",1590,10,600], 38:["Magic",1650,10,600], 39:["Magic",1620,10,600],
      41:["Magic2",400,10,600], 42:["Magic",1680,10,600], 43:["Magic",3880,10,600],
      44:["Magic",3920,10,600], 45:["Magic2",1040,7,600], 46:["Magic",3840,10,600],
      47:["Magic2",130,6,600], 48:["Magic2",650,10,600], 49:["Magic2",910,23,1800],
      50:["Magic2",1540,8,600], 51:["Magic3",80,9,900], 52:["Magic2",1590,10,600],
      55:["Magic3",590,10,600], 61:["Magic",200,10,600], 63:["Magic",600,10,600],
      65:["Magic",1500,10,600], 67:["Magic",1520,10,600], 70:["Magic",3960,20,1200],
      72:["Magic2",190,6,600], 73:["Magic",1380,10,600], 75:["Magic",1790,10,600],
      77:["Magic2",160,15,1000], 78:["Magic2",0,10,600], 86:["Magic3",620,10,600]
    })[spell];
    return effect ? [effect] : [];
  }
  preloadSpell(spell) {
    const effects = [...this.castSpellEffects(spell), this.spellEffect(spell)].filter(Boolean);
    for (const [library, start, count] of effects) {
      this.manifest(library);
      this.manifestLoads.get(library)?.then(() => {
        for (let i = 0; i < count; i++) if (this.manifests.get(library)?.frames[start + i]) this.texture(library, start + i, true);
      });
    }
  }
  // S.ObjectSpell: a standing effect on a cell -- the fire wall, the poison cloud, a
  // trap. Native makes a SpellObject and keeps it until an ObjectRemove
  // (Client/MirObjects/SpellObject.cs:29-289).
  addSpellObject(packet) {
    const definition = spellObject(packet.Spell, packet.Direction || 0, !!packet.Param);
    for (const effect of spellObjectEffects(packet.Spell))
      this.addSpellEffect(effect, null, packet.Location);
    if (!definition || !packet.Location) return;
    this.spellObjects.set(packet.ObjectID, { ...packet, definition, started: performance.now() });
    this.manifest(definition.library);
    this.manifestLoads.get(definition.library)?.then(() => {
      for (let i = 0; i < definition.count; i++)
        if (this.manifests.get(definition.library)?.frames[definition.start + i])
          this.texture(definition.library, definition.start + i, true);
    });
  }
  /// <summary>The wood of a campfire and the ring of stones around it, the near half of which stands before the flame.</summary>
  drawHearth(objectID, { X, Y }) {
    const key = `entity:hearth:${objectID}`;
    let part = this.nodes.get(key);
    if (!part) {
      if (!this.hearthArt) { // asked for once, and drawn when it is there
        this.hearthArt = { texture: null };
        Assets.load(HEARTH.file).then((texture) => { this.hearthArt.texture = texture; }, (error) => console.warn("hearth", error));
      }
      if (!this.hearthArt.texture) return;
      part = new Sprite(this.hearthArt.texture);
      part.width = HEARTH.width; part.height = HEARTH.height;
      this.objects.addChild(part);
      this.nodes.set(key, part);
    }
    part.position.set(X * 48 + 24 + HEARTH.x, Y * 32 + 16 + HEARTH.y);
    part.zIndex = Y * 32 + 32.04;
    part.seen = this.tick;
  }
  drawLogs(objectID, { X, Y }) {
    for (const near of [false, true]) {
      const key = `entity:logs:${objectID}:${near}`;
      let part = this.nodes.get(key);
      if (!part) {
        part = new Graphics();
        if (!near) part.ellipse(0, 1, 24, 13).fill({ color: 0x120b06, alpha: 0.5 }).ellipse(0, 0, 16, 8).fill({ color: 0x1a0f08, alpha: 0.8 });
        for (const stone of fireStones(near)) {
          part.ellipse(stone.x + 2, stone.y + 2, stone.size, stone.size * 0.5).fill({ color: 0x000000, alpha: 0.35 })
            .poly(stone.outline).fill(stone.colour).stroke({ width: 0.6, color: 0x2e2822, alpha: 0.7 })
            .poly(stone.top).fill(stone.light)
            .poly(stone.inner).fill({ color: 0xff8a30, alpha: 0.28 }); // lit from the fire's side
        }
        if (!near) {
          for (const [x1, y1, x2, y2] of [[-12, 4, 9, -5], [12, 4, -9, -5], [-13, -1, 13, 1], [0, 6, 1, -8]])
            part.moveTo(x1, y1).lineTo(x2, y2).stroke({ width: 4.5, color: 0x2b1a0e, cap: "round" })
              .moveTo(x1, y1 - 0.8).lineTo(x2, y2 - 0.8).stroke({ width: 2.4, color: 0x6a4323, cap: "round" });
          part.ellipse(0, 0, 6, 3).fill({ color: 0xff7a1a, alpha: 0.8 });
        }
        this.objects.addChild(part);
        this.nodes.set(key, part);
      }
      part.position.set(X * 48 + 24, Y * 32 + 17);
      part.zIndex = Y * 32 + (near ? 32.06 : 32.04);
      part.seen = this.tick;
    }
  }
  // A label is built once and cached by object id, so a renamed object (S.ObjectName, which
  // is how a tamed monster and a title change announce themselves) needs the old one gone.
  forgetLabel(objectID) {
    const label = this.labels.get(objectID);
    if (!label) return;
    label.destroy();
    this.labels.delete(objectID);
  }
  removeSpellObject(objectID) {
    this.spellObjects.delete(objectID);
  }
  // MagicShieldDown and ElementalBarrierDown remove the effect their Up twin left running
  // (GameScene.cs:4780-4800), which is the only reason an effect carries a key.
  clearObjectEffect(objectID, key) {
    this.spellEffects = this.spellEffects.filter((e) => !(e.key === key && e.targetID === objectID));
  }
  // S.ObjectEffect: an effect attached to an object, which is why it follows the object
  // rather than a cell (Client/MirScenes/GameScene.cs:4719-4924).
  addObjectEffect(packet, user) {
    const source = packet.ObjectID === user?.ObjectID ? user : this.entities.get(packet.ObjectID);
    if (!source?.Location) return [];
    const entries = objectEffects(packet, source);
    for (const entry of entries) {
      if (entry.clear) { this.clearObjectEffect(source.ObjectID, entry.clear); continue; }
      const owner = entry.on === "other"
        ? (packet.EffectType === user?.ObjectID ? user : this.entities.get(packet.EffectType))
        : source;
      if (entry.on === "other" && !owner?.Location) continue;
      if (entry.detach) this.addSpellEffect(entry.effect, null, owner.Location, entry);
      else this.addSpellEffect(entry.effect, owner.ObjectID, owner.Location, entry);
    }
    return entries;
  }
  // Only one projectile exists natively: FireBounce (GameScene.cs:4689-4717).
  addProjectile(packet, user) {
    const source = packet.Source === user?.ObjectID ? user : this.entities.get(packet.Source);
    const target = packet.Destination === user?.ObjectID ? user : this.entities.get(packet.Destination);
    return this.launch(createMissile(packet.Spell, source, target));
  }
  addMonsterProjectile(source, targetID, user) {
    return this.launch(createMonsterMissile(source, targetID === user?.ObjectID ? user : this.entities.get(targetID)));
  }
  launch(missile) {
    if (!missile) return null;
    this.missiles.push({ id: ++this.effectID, started: performance.now() + (missile.delay || 0), ...missile });
    this.manifest(missile.library);
    return missile;
  }
  // Native's Effect carries a delayed start, a blend flag, and a repeat that runs until a
  // deadline rather than for one pass (Client/MirObjects/Effect.cs:23-110). options is how
  // an ObjectEffect asks for those; a plain cast or impact effect needs none of them.
  addSpellEffect(effect, targetID, location, options = {}) {
    if (!effect || !location) return;
    const { blend = true, delay = 0, until = 0, behind = false, key = null } = options;
    this.spellEffects.push({ id: ++this.effectID, effect, targetID, location,
      started: performance.now(), blend, delay, until, behind, key });
    if (this.spellEffects.length > 64) this.spellEffects.shift();
  }
  // An effect ends when its one pass is over, or -- when it repeats -- at its deadline.
  spellEffectLive(effect, now) {
    const elapsed = now - effect.started - effect.delay;
    if (elapsed < 0) return true;
    if (effect.until > 0) return effect.started + effect.delay + (effect.until - effect.started) > now;
    return elapsed < effect.effect[3];
  }
  showCastSpell(spell, caster) {
    if (!caster?.Location) return;
    this.preloadSpell(spell);
    for (const effect of this.castSpellEffects(spell)) this.addSpellEffect(effect, caster.ObjectID, caster.Location);
  }
  showSpell(spell, targetID, location) {
    const effect = this.spellEffect(spell); if (!effect || !location) return;
    this.preloadSpell(spell);
    this.addSpellEffect(effect, targetID, location);
  }
  manifest(library) {
    if (!library) return null;
    if (!this.manifests.has(library)) {
      this.manifests.set(library, null);
      this.manifestLoads.set(library, fetch(`/assets/library?library=${encodeURIComponent(library)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((m) => this.manifests.set(library, m))
        .catch(() => {}));
    }
    return this.manifests.get(library);
  }
  preloadEntity(entity) {
    if (!["monster", "npc"].includes(entity.kind)) return;
    if (entity.kind === "monster" && entity.Image === SHINSU) {
      this.preloadFrames("Monster/079", ["Standing", "Show"], 8);
      this.preloadFrames("Monster/080", ["Standing", "Walking", "Attack1"], 8);
      return;
    }
    const library = entity.kind === "npc"
      ? `NPC/${String(entity.Image).padStart(2, "0")}`
      : `Monster/${String(entity.Image).padStart(3, "0")}`;
    if (entity.kind === "npc") this.preloadFrames(library, ["Standing", "Harvest"], 3);
    else this.preloadFrames(library, ["Standing"], 8);
  }
  preloadFrames(library, actions, directions) {
    this.manifest(library);
    this.manifestLoads.get(library)?.then(() => {
      const manifest = this.manifests.get(library);
      if (!manifest) return;
      for (const action of actions) {
        const frame = manifest.animations[action];
        if (!frame) continue;
        for (let direction = 0; direction < directions; direction++)
          for (let step = 0; step < frame.count; step++) {
            const index = frameIndex(frame, direction, step);
            if (manifest.frames[index]) this.texture(library, index, true);
          }
      }
    });
  }
  texture(library, index, priority = false) {
    const key = `${library}:${index}`;
    if (!this.textures.has(key)) {
      this.textures.set(key, null);
      this.queue[priority ? "unshift" : "push"]({
        key,
        frame: [library, index],
        url: `/assets/frame?library=${encodeURIComponent(library)}&index=${index}`,
      });
      this.pump();
    } else if (priority && !this.textures.get(key)) {
      const queued = this.queue.findIndex((request) => request.key === key);
      if (queued > 0) this.queue.unshift(...this.queue.splice(queued, 1));
    }
    const texture = this.textures.get(key);
    if (texture) texture.lastUsed = this.tick;
    return texture;
  }
  /// <summary>The old ground in a floor piece of the front layer, found once for each cell.</summary>
  floorFoot(map, x, y) {
    if (this.floorFeet?.map !== map) this.floorFeet = { map, found: new Map() };
    const at = y * map.width + x, { found } = this.floorFeet;
    if (!found.has(at)) {
      const cell = map.cells[at], library = map.libraries[cell[4]];
      found.set(at, isBank(library, cell[5]) || isShore(library, cell[5]) || this.doors.at(x, y) ? null
        : footing(map, library, cell[5], x, y, this.manifests.get(library)?.frames[cell[5]]?.height));
    }
    return found.get(at);
  }
  /// <summary>A strip's picture without the old ground at its foot.</summary>
  footless(library, index, foot) {
    const key = `${library}:${index}:${foot}`;
    let texture = this.textures.get(key);
    if (!texture) {
      const whole = this.texture(library, index);
      if (!whole) return whole;
      this.textures.set(key, texture = withoutFoot(whole, foot, assetScale(whole, this.manifests.get(library)?.frames[index])));
    }
    texture.lastUsed = this.tick;
    return texture;
  }
  pump() {
    while (this.active < 12 && this.queue.length) {
      const item = this.queue.shift();
      this.active++;
      Assets.load({ src: item.url, loadParser: "loadTextures" })
        .then((texture) => {
          // An HD frame has pixels to spare, so it is filtered; the original art is not,
          // because filtering it only trades blocks for blur.
          const [library, index] = item.frame;
          texture.source.scaleMode = assetScale(texture, this.manifests.get(library)?.frames[index]) < 1 ? "linear" : "nearest";
          this.textures.set(item.key, texture);
        })
        .catch(() => { this.failedTextures.add(item.key); })
        .finally(() => {
          this.active--;
          this.pump();
        });
    }
  }
  /// <summary>Notes that a tile came or changed, if it lies on the painted ground.</summary>
  groundChanged(layer, x, y, height = 64) {
    const at = this.paintedAt;
    if (at && (layer.parent === this.floor || layer.parent === this.openGround) &&
        x < at.right && x + 96 > at.left && y < at.bottom && y + Math.max(64, height) > at.top)
      at.stale = true;
  }
  paintGround(scale, now) {
    const { width, height } = this.app.screen, { x, y } = this.floor, dpr = this.app.renderer.resolution;
    const margin = Math.round(96 * scale * dpr) / dpr;
    const wide = width + margin * 2, high = height + margin * 2;
    const at = this.paintedAt;
    // While tiles are still arriving, a few at a time.
    if (!at || at.map !== this.map || at.scale !== scale || at.wide !== wide || at.high !== high ||
      Math.abs(x - at.x) > margin || Math.abs(y - at.y) > margin || (at.stale && now - at.time > 80)) {
      if (this.groundPicture?.width !== wide || this.groundPicture?.height !== high) {
        this.groundPicture?.destroy(true);
        this.groundPicture = RenderTexture.create({ width: wide, height: high, resolution: dpr });
        this.painted.texture = this.groundPicture;
      }
      const left = -(x + margin) / scale, top = -(y + margin) / scale;
      Object.assign(this.paving.filterArea, { x: left, y: top, width: wide / scale, height: high / scale });
      for (const filter of Object.values(this.groundFilters)) filter.move(x + margin, y + margin, scale);
      this.groundFilters.open.mark(this.app.renderer, this.banked && this.banks,
        this.roughTiles.children.length > 0 && this.roughTiles, x + margin, y + margin, scale, wide, high);
      this.floor.position.set(x + margin, y + margin);
      this.app.renderer.render({ container: this.floorScene, target: this.groundPicture, clearColor: [0, 0, 0, 0] });
      this.floor.position.set(x, y);
      this.paintedAt = { map: this.map, scale, wide, high, x, y, time: now, stale: false,
        left, top, right: left + wide / scale, bottom: top + high / scale };
    }
    this.painted.position.set(x - this.paintedAt.x - margin, y - this.paintedAt.y - margin);
  }
  sprite(key, library, index, x, y, z, layer, offset = false, up = false, foot = null) {
    const manifest = this.manifest(library);
    let frame = manifest?.frames[index];
    if (!frame) return;
    const texture = foot ? this.footless(library, index, foot) : this.texture(library, index, key.startsWith("entity:"));
    let sprite = this.nodes.get(key);
    if (!texture && !sprite) return;
    if (!sprite) {
      sprite = new Sprite(texture);
      layer.addChild(sprite);
      this.nodes.set(key, sprite);
      this.groundChanged(layer, x, y, frame.height);
    }
    if (texture) {
      if (sprite.texture !== texture) this.groundChanged(layer, x, y, frame.height);
      sprite.texture = texture;
      sprite.assetFrame = frame;
      sprite.assetIndex = index;
      sprite.assetScale = assetScale(texture, frame);
      sprite.scale.set(sprite.assetScale);
    } else frame = sprite.assetFrame;
    // Actors move between world pixels, and a world pixel is several screen pixels wide: they
    // snap to the screen's grid. Scenery stays on whole world pixels so tiles keep meeting.
    const grid = key.startsWith("entity:") ? this.pixelGrid || 1 : 1;
    sprite.x = Math.round((x + (offset ? frame.x : 0)) * grid) / grid;
    sprite.y = Math.round((y + (offset ? frame.y : 0) - (up ? frame.height : 0)) * grid) / grid;
    sprite.zIndex = z;
    sprite.visible = true;
    sprite.seen = this.tick;
    return sprite;
  }
  /// <summary>Gets the new pictures of the kinds of tree among these strips. A kind without them is drawn as ever.</summary>
  async loadTrees(strips) {
    try {
      this.treeArt ??= await (await fetch("trees/trees.json")).json();
      this.treeTextures ??= new Map();
      const kinds = new Set(strips.map(({ library, index }) => treeStrip(library, index).kind.name));
      await Promise.all(Object.keys(this.treeArt).filter((name) => kinds.has(name.split("-")[0]) && !this.treeTextures.has(name))
        .map(async (name) => {
          // Mipmaps keep a small tree from shimmering. Blending two of them would soften a large one.
          const [crown, shadow] = await Promise.all([name, `${name}-shadow`].map((file) =>
            Assets.load({ src: `trees/${file}.webp`, data: { autoGenerateMipmaps: true, mipmapFilter: "nearest" } })));
          this.treeTextures.set(`${name}-shadow`, shadow);
          this.treeTextures.set(name, crown);
        }));
    } catch (error) {
      console.warn("trees", error); // tried again on the next map
    }
  }
  /// <summary>Leans a sprinter or a leaper the way they go, about their feet, and leaves fading pictures of them behind.</summary>
  drawHaste(e, body, library, x, y, depth, now) {
    const turn = lean(e, now), fast = e.leap || now < (e.sprintUntil || 0);
    if (turn || e.leaning) {
      const cos = Math.cos(turn), sin = Math.sin(turn), fx = x + 24, fy = y + 20;
      for (const [key, node] of this.nodes) {
        if (node.seen !== this.tick || !node.assetFrame) continue;
        if (key !== `entity:${e.ObjectID}` && !["hair", "wing", "weapon", "weapon-effect"].some((part) => key.startsWith(`entity:${part}:${e.ObjectID}:`))) continue;
        const dx = node.x - fx, dy = node.y - fy;
        node.rotation = turn;
        node.position.set(fx + dx * cos - dy * sin, fy + dx * sin + dy * cos);
      }
      e.leaning = !!turn;
    }
    if (!fast && !e.trail?.length) return;
    e.trail = (e.trail || []).filter((ghost) => now - ghost.at < 220);
    if (fast && !(now - (e.trail.at(-1)?.at ?? 0) < 45)) e.trail.push({ at: now, x, y, index: body.assetIndex, turn, id: this.ghosts = (this.ghosts || 0) % 1000 + 1 });
    for (const ghost of e.trail) {
      const age = now - ghost.at;
      if (age < 30) continue;
      const node = this.sprite(`entity:ghost:${e.ObjectID}:${ghost.id}`, library, ghost.index, ghost.x, ghost.y, depth - 0.4, this.objects, true);
      if (node) { node.alpha = 0.34 * (1 - age / 220); node.tint = 0x9fc4ff; }
    }
  }
  /// <summary>Green words that rise over the player: what they dug up. Several at once follow each other.</summary>
  addFound(text) {
    const now = performance.now(), last = this.found?.at(-1);
    (this.found ||= []).push({ id: ++this.effectID, text, started: Math.max(now, (last?.started ?? -Infinity) + 700), location: { ...this.user.Location } });
  }
  drawTree({ key, tree, z }) {
    let shadow = this.nodes.get(`${key}:shadow`);
    if (!shadow) {
      shadow = new Sprite(this.treeTextures.get(`${tree.art}-shadow`));
      shadow.position.set(tree.shadow.x, tree.shadow.y);
      shadow.setSize(tree.shadow.width, tree.shadow.height);
      this.shade.addChild(shadow);
      this.nodes.set(`${key}:shadow`, shadow);
    }
    shadow.seen = this.tick;
    let crown = this.nodes.get(key);
    if (!crown) {
      crown = new Sprite(this.treeTextures.get(tree.art));
      crown.position.set(tree.crown.x, tree.crown.y);
      crown.setSize(tree.crown.width, tree.crown.height);
      crown.tint = tree.tint;
      crown.zIndex = z;
      this.objects.addChild(crown);
      this.nodes.set(key, crown);
    }
    crown.visible = true;
    crown.seen = this.tick;
  }
  /// <summary>Draws a piece of scenery with snow on it instead of as it is.</summary>
  snowOn(key) {
    const sprite = this.nodes.get(key), name = `snow:${key}`;
    if (!sprite?.texture) return;
    const before = this.nodes.get(name), mesh = this.snowOnThings.twin(sprite, before);
    if (!before) { this.objects.addChild(mesh); this.nodes.set(name, mesh); }
    mesh.seen = this.tick;
    sprite.visible = false;
  }
  animationDefinition(library, action) {
    const manifest = this.manifest(library);
    if (!manifest) return null;
    return resolveFrames(manifest.animations, library, action);
  }
  // True when the library itself declares the action, so Struck and Revive are never
  // faked out of the generic default frame table for a library that omits them.
  declaresAction(library, action) {
    const manifest = this.manifest(library);
    return !!manifest && hasDeclaredAction(manifest.animations, library, action);
  }
  actionLength(library, action) {
    const f = this.animationDefinition(library, action);
    return f ? actionLength(f) : 600;
  }
  frameAt(library, action, direction, step, offset = 0) {
    const f = this.animationDefinition(library, action);
    if (!f) return -1;
    return offset + frameIndex(f, direction, step);
  }
  // Which action an actor is in right now, and when that action started. Native reads
  // this off ActionFeed and CurrentAction (MonsterObject.cs:471); the browser keeps
  // one timestamp per action instead of a queue.
  drawCar(entity, car, now) {
    if (!this.railArt) return;
    // The whole car answers to the pointer as its body would.
    for (const [key, side, lift] of [[`entity:${entity.ObjectID}`, "cart", -0.5], [`entity:front:${entity.ObjectID}`, "front", 0.5],
      [`entity:wheels:${entity.ObjectID}`, "wheels", 0.6]]) {
      let g = this.nodes.get(key);
      if (!g) { g = new Sprite(); this.objects.addChild(g); this.nodes.set(key, g); }
      showCar(g, car, side, this.railArt, now);
      g.zIndex = carDepth(car) + lift;
      g.visible = true;
      g.seen = this.tick;
    }
  }
  // The far side goes under whoever is aboard and the near side over their legs.
  drawBoat(entity, boat, depth) {
    if (!this.boats.art) return;
    for (const [side, lift] of [["back", -0.4], ["front", 0.4]]) {
      const key = `entity:boat-${side}:${entity.ObjectID}`;
      let g = this.nodes.get(key);
      if (!g) { g = new Sprite(); this.objects.addChild(g); this.nodes.set(key, g); }
      this.boats.show(g, boat, side);
      g.zIndex = depth + lift;
      g.visible = true;
      g.seen = this.tick;
    }
  }
  resolveAction(entity, library, position, now) {
    if (entity.kind === "npc")
      return { action: npcIdleAction(entity, this.manifest(library)?.animations, now),
        startedAt: entity.npcIdleStartedAt };
    return liveAction(entity, position, now, {
      length: (action) => this.actionLength(library, action),
      declares: (action) => this.declaresAction(library, action),
    });
  }
  visibilityFrame(entity, library, now) {
    const manifest = this.manifest(library);
    if (!manifest) return -1;
    const f = manifest.animations[entity.visibilityAction];
    if (!f) {
      // Native drops the queued action when the library has no frames for it
      // (MonsterObject.SetAction returns false), leaving the monster as it was.
      entity.visibilityAction = null;
      return -1;
    }
    let ready = true;
    for (let i = 0; i < f.count; i++) {
      const index = frameIndex(f, entity.Direction || 0, i);
      const frames = entity.Image === 371 ? [index, hydraOverlay(index)] : [index];
      for (const n of frames) {
        if (n == null || !manifest.frames[n]) continue;
        if (!this.texture(library, n, true) && !this.failedTextures.has(`${library}:${n}`)) ready = false;
      }
    }
    const {step, done} = transitionFrame(entity, f, now, ready);
    entity.frameStep = step;
    if (done) this.finishVisibility(entity);
    return frameIndex(f, entity.Direction || 0, step);
  }
  // The end of MirAction.Hide in native (MonsterObject.cs:1423-1461): the burrowers
  // leave the map, the statue family freezes into its Stoned pose, and the rest simply
  // stand back up. Show releases the statues again (MonsterObject.cs:1363-1400).
  finishVisibility(entity) {
    if (entity.visibilityAction === "Hide") {
      if (REMOVED_ON_HIDE.has(entity.Image)) this.entities.delete(entity.ObjectID);
      else if (STONED_ON_HIDE.has(entity.Image)) entity.stoned = true;
    } else if (entity.visibilityAction === "Show" && STONED_ON_HIDE.has(entity.Image))
      entity.stoned = false;
    else if (entity.visibilityAction === "Show" && entity.Image === SHINSU) entity.Image = SHINSU_ROUSED;
    entity.visibilityAction = null;
  }
  startVisibility(entity, action) {
    if (action === "Hide" && entity.Image === SHINSU_ROUSED) entity.Image = SHINSU;
    entity.Hidden = false;
    entity.visibilityAction = action;
    entity.visibilityStartedAt = null;
  }
  // A blow can arrive before the last frames of the change are drawn; it belongs to the new body.
  finishRousing(entity) {
    if (entity.visibilityAction === "Show" && entity.Image === SHINSU) this.finishVisibility(entity);
  }
  // The roused beast's fire starts with the fourth frame of its attack and outlasts it, so it
  // is an effect of its own and not a layer on the body (MonsterObject.cs:1611).
  breatheFire(entity) {
    if (entity.kind !== "monster" || entity.Image !== SHINSU_ROUSED) return;
    this.addSpellEffect(["Monster/080", 224 + (entity.Direction || 0) * 6, 6, 600], entity.ObjectID, entity.Location, { delay: 300 });
  }
  dyingFrame(entity, library, offset, now) {
    const f = this.animationDefinition(library, "Die");
    if (!f) return -1;
    const start = offset + f.start + (entity.Direction || 0) * (f.count + f.skip);
    let ready = true;
    for (let i = 0; i < f.count; i++) {
      const index = start + i;
      if (!this.manifests.get(library).frames[index]) continue;
      if (!this.texture(library, index, true) && !this.failedTextures.has(`${library}:${index}`)) ready = false;
    }
    if (!ready) { entity.frameStep = 0; entity.dyingAction = "Die"; return start; }
    entity.deathPlaybackAt ??= now;
    const elapsed = now - entity.deathPlaybackAt;
    // Native leaves MirAction.Die for MirAction.Dead once the animation is over
    // (MonsterObject.SetAction), which is what stops the death overlay. Reporting the
    // action, not only the frame, is what keeps a Scarecrow's fire from burning forever.
    if (elapsed >= actionLength(f)) {
      entity.frameStep = 0;
      // The divine beast leaves no body (MonsterObject.cs:614).
      if (entity.kind === "monster" && (entity.Image === SHINSU || entity.Image === SHINSU_ROUSED)) {
        this.entities.delete(entity.ObjectID);
        return -1;
      }
      entity.dyingAction = "Dead";
      return this.frameAt(library, "Dead", entity.Direction || 0, 0, offset);
    }
    entity.frameStep = deathFrame(elapsed, f.count, f.interval);
    entity.dyingAction = "Die";
    return this.frameAt(library, "Die", entity.Direction || 0, entity.frameStep, offset);
  }
  draw() {
    if (!this.map || !this.user || !this.app) return;
    const now = performance.now();
    this.tick = (this.tick || 0) + 1;
    const u = this.user;
    const { X: ux, Y: uy } = this.placeOf(u, now);
    const scale = worldScale(this.app.screen.width, this.app.screen.height);
    this.floor.scale.set(scale);
    this.objects.scale.set(scale);
    // Whole device pixels, not CSS pixels: on a Retina screen the latter made every walk
    // alternate between steps of 6 and 8.
    const dpr = this.app.renderer.resolution;
    this.pixelGrid = scale * dpr;
    this.floor.position.set(
      Math.round((this.app.screen.width / 2 - (ux * 48 + 24) * scale) * dpr) / dpr,
      Math.round((this.app.screen.height / 2 - (uy * 32 + 16) * scale) * dpr) / dpr,
    );
    this.objects.position.copyFrom(this.floor.position);
    this.shade.scale.set(scale);
    this.shore.scale.set(scale);
    this.shore.position.copyFrom(this.floor.position);
    this.moving.scale.set(scale);
    this.moving.position.copyFrom(this.floor.position);
    let wet = false;
    this.shade.position.copyFrom(this.floor.position);
    this.overlay.scale.set(scale);
    this.overlay.position.copyFrom(this.floor.position);
    const rect = this.app.canvas.getBoundingClientRect();
    const pointer = this.hoverPointer && { X: (this.hoverPointer.clientX - rect.left - this.objects.x) / scale,
      Y: (this.hoverPointer.clientY - rect.top - this.objects.y) / scale };
    const hoverCandidates = [], corpses = [];
    for (const entity of [...this.entities.values(), u]) {
      const body = this.nodes.get(`entity:${entity.ObjectID}`);
      if (body?.visible && entity.Dead && !entity.Hidden)
        corpses.push({ x: body.x, y: body.y, width: body.width, height: body.height, z: body.zIndex });
      if (!body || entity.Hidden || entity.Dead) continue;
      hoverCandidates.push({entity, z: body.zIndex, bounds: {x: body.x, y: body.y, width: body.width, height: body.height}});
    }
    const hoveredID = pointer ? hitSprite(pointer, hoverCandidates)?.ObjectID : null;
    const hoveredItem = hoveredID == null ? null : this.entities.get(hoveredID);
    if (hoveredItem?.kind === "item" && this.hoverPointer) {
      this.itemTooltip.textContent = hoveredItem.Name || "物品";
      this.itemTooltip.style.left = `${Math.min(window.innerWidth - 12, this.hoverPointer.clientX + 12)}px`;
      this.itemTooltip.style.top = `${Math.max(8, this.hoverPointer.clientY - 32)}px`;
      this.itemTooltip.hidden = false;
    } else this.itemTooltip.hidden = true;
    const viewport = { x: -this.floor.x / scale, y: -this.floor.y / scale,
      width: this.app.screen.width / scale, height: this.app.screen.height / scale };
    this.minimap.draw(this.map, u, this.entities, viewport, now);
    const rx = Math.ceil(this.app.screen.width / scale / 96) + 4,
      ry = Math.ceil(this.app.screen.height / scale / 64) + 8;
    // Around the camera: whoever rides or leaps is cells away from where the server has them.
    const cx = Math.round(ux), cy = Math.round(uy);
    const bridged = !!this.bridges && [...this.entities.values(), u].some((entity) => entity.under);
    for (
      let y = Math.max(0, cy - ry);
      y < Math.min(this.map.height, cy + ry);
      y++
    )
      for (
        let x = Math.max(0, cx - rx);
        x < Math.min(this.map.width, cx + rx);
        x++
      ) {
        const c = this.map.cells[y * this.map.width + x],
          px = x * 48,
          py = y * 32;
        if (x % 2 === 0 && y % 2 === 0) {
          wet ||= isWetTile(this.map.libraries[c[0]], c[1]);
          this.sprite(
            `b${x},${y}`,
            this.map.libraries[c[0]],
            underSnow(c[1], x, y),
            px,
            py,
            0,
            isRoughGround(this.map.libraries[c[0]], c[1]) ? this.roughTiles
              : goesWithOpenGround(this.map.libraries[c[0]], underSnow(c[1], x, y)) ? this.openTiles : this.paving,
          );
          if (this.dressed && this.pondEdge?.has(y * this.map.width + x))
            this.sprite(`pond:${x},${y}`, this.map.libraries[c[0]], c[1], px, py, 0, this.banks);
        }
        const tileIndex = tileAnimationFrame(c, now);
        if (tileIndex >= 0) {
          const library = this.map.libraries[190];
          this.sprite(`tile-animation:${x},${y}`, library, tileIndex, px, py + 32,
            py + 30, this.moving, false, true);
        }
        for (let layer = 1; layer <= 2; layer++) {
          const lib = this.map.libraries[c[layer * 2]],
            index = c[layer * 2 + 1],
            f = this.manifest(lib)?.frames[index];
          const animation = mapAnimation(c, layer);
          if (!groundFrame(f) || animation.count || animation.blend) continue;
          const ground =
            (f.width === 48 && f.height === 32) ||
            (f.width === 96 && f.height === 64);
          this.sprite(
            `${layer}:${x},${y}`,
            lib,
            index,
            px,
            ground ? py : py + 32,
            py + 31,
            !ground ? this.objects : isBank(lib, index) ? this.bankTiles : goesWithOpenGround(lib, index) ? this.openTiles : this.laid,
            false,
            !ground,
            layer === 2 && this.dressed ? this.floorFoot(this.map, x, y) : null,
          );
          // The deck of a bridge lies on the ground. While a boat is under it, it lies over the boat as well.
          if (bridged && ground && nearBridge(this.bridges, x, y, 3))
            this.sprite(`deck:${layer}:${x},${y}`, lib, index, px, py, UNDER + 500 + layer, this.objects);
        }
      }
    const snowy = this.sky.cover > 0.005;
    if (snowy) this.snowOnThings.move(this.sky.cover, this.floor.x, this.floor.y, scale);
    for (const object of this.scenery.query({ x: viewport.x - 96, y: viewport.y - 96,
      width: viewport.width + 192, height: viewport.height + 192 })) {
      if (object.tree) {
        if (!this.classicScenery) { this.drawTree(object); if (snowy) this.snowOn(object.key); }
        continue;
      }
      if (object.classic && !this.classicScenery) continue;
      // An open door is the same cell with its front image shifted along by DoorOffset.
      const index = mapEffectFrame(object.index, object.animation, now) + this.doors.shift(object.door, now);
      const frame = this.manifests.get(object.library)?.frames[index];
      if (!frame) continue;
      const position = mapPlacement(object.cell, object.layer, index, frame, object.x, object.y);
      const bank = object.bank && this.dressed;
      const shore = (object.shore || object.bank) && !this.classicScenery;
      wet ||= shore;
      const layer = bank ? this.banks : shore ? this.shore : this.objects;
      this.sprite(object.key, object.library, index, position.x, position.y, object.z, layer, false, false,
        this.dressed ? object.foot : null);
      const sprite = this.nodes.get(object.key);
      if (sprite && sprite.parent !== layer) { // the player changed the scenery's style
        layer.addChild(sprite);
        this.groundChanged(layer, position.x, position.y, frame.height);
      }
      if (sprite) sprite.blendMode = object.animation.blend ? "add" : "normal";
      if (snowy && !shore && !object.animation.blend) this.snowOn(object.key);
    }
    this.drawFlora(viewport);
    const dressed = !!this.groundFilters && !this.classicScenery;
    if (dressed !== this.dressed) {
      this.dressed = dressed;
      (dressed ? this.floorScene : this.ground).addChildAt(this.floor, 0);
      this.painted.visible = dressed;
      this.paintedAt = null;
      this.paving.filters = dressed ? [this.groundFilters.paving] : [];
      this.openGround.filters = dressed ? [this.groundFilters.open] : [];
    }
    if (dressed) this.paintGround(scale, now);
    const flowing = wet && !this.classicScenery;
    if (flowing) {
      this.waterFilter.move(this.floor.x, this.floor.y, scale, now);
      this.waterFilter.boats(this.app.screen, this.boats.paint(this.app.renderer, this.app.screen, this.floor.x, this.floor.y, scale, now));
    }
    this.sky.step(now);
    const { onGround, inAir } = this.sky;
    if (onGround) this.groundWeather.move(this.sky, this.floor.x, this.floor.y, scale, now);
    this.objects.tint = wetTint(this.sky.wet);
    this.air.visible = inAir;
    if (inAir) this.air.move(this.sky, this.app.screen, this.floor.x, this.floor.y, scale, now);
    // Setting the filters anew every frame would build them anew.
    const passes = (flowing ? 1 : 0) | (onGround ? 2 : 0);
    if (passes !== this.passes) {
      this.passes = passes;
      this.ground.filters = [flowing && this.waterFilter, onGround && this.groundWeather].filter(Boolean);
    }
    for (const e of [...this.entities.values(), u]) {
      if (
        !e.Location ||
        Math.abs(e.Location.X - u.Location.X) > rx ||
        Math.abs(e.Location.Y - u.Location.Y) > ry ||
        e.Hidden
      )
        continue;
      const position = this.placeOf(e, now);
      const manual = manualDrawOffset(e);
      const px = position.X * 48, py = position.Y * 32;
      const { boat, car } = position, afloat = !!boat;
      if (car && this.isCar(e)) { this.drawCar(e, car, now); continue; }
      const up = e.leap && !afloat ? lift(e, now) : 0;
      const x = px + manual.x, y = py + manual.y + (afloat ? Boats.lift(boat) : 0) - (car ? FLOOR : 0) - up;
      const high = afloat || car ? 0 : raised(this.tops, position.X, position.Y);
      let depth = entityDepth(py, e) + high + (up > 24 ? 100000 : 0); // over the roofs
      if (afloat && e.under) depth = UNDER + position.Y * 0.01;
      if (car) depth = carDepth(car) + (position.Y - car.y) * 0.1;
      if (e.kind === "item") depth = itemDepth(depth, { x: x + 24, y: y + 16 }, corpses);
      const direction = afloat ? headingOf(boat.bearing, 8) : e.Direction || 0;
      // A transformed player is a different body entirely, with no gender offset of its
      // own (PlayerObject.cs:310-358).
      const transform = transformLayer(e);
      const offset = transform ? transform.offset : e.kind === "player" && cutOf(e) === 1 ? 808 : 0;
      const library = e.kind === "item" ? "DNItems"
        : e.kind === "npc" ? `NPC/${String(e.Image).padStart(2, "0")}`
        : e.kind === "monster" ? `Monster/${String(e.Image).padStart(3, "0")}`
        : transform ? transform.library
        : bodyLibrary(e);
      let action = null, index = -1;
      if (e.kind === "item") index = e.Image;
      else if (e.visibilityAction && e.kind === "monster") {
        action = e.visibilityAction;
        index = this.visibilityFrame(e, library, now);
        if (!this.entities.has(e.ObjectID) || index < 0) continue;
      } else if ((e.Harvested || e.Skeleton) && e.kind === "monster") {
        action = this.manifest(library)?.animations.Skeleton ? "Skeleton" : "Dead";
        e.frameStep = 0;
        index = this.frameAt(library, action, direction, 0);
      } else if (e.Dead && e.diedAt != null) {
        index = this.dyingFrame(e, library, offset, now);
        if (index < 0) continue;
        action = e.dyingAction;
      } else if (e.Dead) {
        action = "Dead";
        e.frameStep = 0;
        index = this.frameAt(library, "Dead", direction, 0, offset);
      } else {
        // One frame cursor for every actor: the action decides the frame table, and the
        // phase is measured from that action's own start rather than from a wall clock.
        let resolved = this.resolveAction(e, library, position, now);
        // The boat does the moving.
        if ((afloat || car) && MOVING_ACTIONS.has(resolved.action)) resolved = { action: "Standing" };
        action = e.RidingMount ? (MOUNT_ACTIONS[resolved.action] || resolved.action) : resolved.action;
        if (transform) action = transformAction(action);
        const elapsed = advanceAction(e, resolved, now);
        const f = this.animationDefinition(library, action);
        if (f) {
          const step = animationStep(f, action, elapsed, resolved.duration);
          if (e === u && position.moving && MOVING_ACTIONS.has(action) &&
              (e.from?.X !== e.Location.X || e.from?.Y !== e.Location.Y)) {
            const sound = this.footsteps.sample(e.movedAt, step, e.running);
            if (sound !== null) this.onStep?.(sound);
          }
          e.frameStep = up ? Math.min(2, f.count - 1) : step; // held in mid-stride
          index = offset + frameIndex(f, direction, e.frameStep);
        }
      }
      // MonsterObject.Draw picks DrawBlend over Draw when the action's own Blend byte is
      // set (Client/MirObjects/MonsterObject.cs:4306); the gateway now carries that byte.
      const blend = action != null && e.kind !== "item" &&
        !!this.animationDefinition(library, action)?.blend;
      // PlayerObject.Draw calls DrawMount before the body and the weapon
      // (PlayerObject.cs:4884, 5084-5090); the mount's own frames start where the player
      // table's MountStanding does, so the body frame carries straight across.
      if (e.kind === "player" && !transform && e.RidingMount && e.MountType >= 0 && index >= 0) {
        const mount = this.sprite(`entity:mount:${e.ObjectID}`,
          `Mount/${String(e.MountType).padStart(2, "0")}`, index - offset - 416,
          x, y, depth - 0.3, this.objects, true);
        if (mount) mount.tint = poisonTint(e.Poison);
      }
      if (afloat) this.drawBoat(e, boat, depth);
      if (e.kind === "player" && !e.Dead && !afloat && !car) {
        const key = `shadow:${e.ObjectID}`;
        let shadow = this.nodes.get(key);
        if (!shadow) {
          shadow = new Graphics().ellipse(0, 0, 15, 5).fill({ color: 0x000000, alpha: 0.12 })
            .ellipse(0, 0, 10, 3).fill({ color: 0x000000, alpha: 0.17 });
          this.objects.addChild(shadow);
          this.nodes.set(key, shadow);
        }
        shadow.position.set(x + 24, y + up + 16);
        shadow.zIndex = y + up + high + 31.5;
        shadow.seen = this.tick;
      }
      this.sprite(
        `entity:${e.ObjectID}`,
        library,
        index,
        x,
        y,
        depth,
        this.objects,
        true,
      );
      const body = this.nodes.get(`entity:${e.ObjectID}`);
      if (body && e.kind === "item") {
        body.scale.set(0.6 * (body.assetScale ?? 1));
        body.position.set(Math.round(x + 24 - body.width / 2), Math.round(y + 16 - body.height / 2));
        const key = `item-glint:${e.ObjectID}`;
        let glint = this.nodes.get(key);
        if (!glint) {
          glint = new Graphics();
          this.objects.addChild(glint);
          this.nodes.set(key, glint);
        }
        const star = glintStyle(e.grade, glintPhase(now, e.ObjectID));
        // The icon itself lights up with the star, by drawing it again additively.
        const flash = this.sprite(`entity:flash:${e.ObjectID}`, library, index, x, y, depth + 0.005, this.objects, true);
        if (flash) {
          flash.scale.copyFrom(body.scale); flash.position.copyFrom(body.position);
          flash.blendMode = "add"; flash.alpha = star.alpha;
        }
        glint.clear();
        if (star.halo)
          glint.circle(0, 0, star.halo).fill({ color: star.colour, alpha: 0.22 });
        glint.rect(-star.arm, -0.5, star.arm * 2, 1).fill(star.colour)
          .rect(-0.5, -star.arm, 1, star.arm * 2).fill(star.colour)
          .rect(-star.arm * 0.5, -1.5, star.arm, 3).fill({ color: star.colour, alpha: 0.5 })
          .rect(-1.5, -star.arm * 0.5, 3, star.arm).fill({ color: star.colour, alpha: 0.5 })
          .circle(0, 0, star.core).fill({ color: 0xffffff, alpha: 0.85 });
        glint.position.set(x + 24, y + 8);
        glint.alpha = star.alpha;
        glint.blendMode = "add";
        glint.zIndex = depth + 0.01;
        glint.seen = this.tick;
      }
      if (body) {
        // The pink flash is kept only where the real Struck animation is not playing:
        // NPCs, and the monster libraries that declare no Struck frames. Where the
        // animation does play it is the hit feedback on its own, and tinting as well
        // would double-signal something native never tints.
        // A poisoned actor is tinted by its poison, which is what DrawColour carries; the
        // pink flash only stands in where nothing else is colouring the body.
        const poison = poisonTint(e.Poison);
        body.tint = poison !== 0xffffff ? poison
          : action !== "Struck" && now < (e.struckUntil || 0) ? 0xffa39a : 0xffffff;
        body.blendMode = blend ? "add" : "normal";
        // The white deer has the picture of the common one.
        if (e.kind === "monster" && e.Name === "白鹿") body.filters ??= [this.whiten ??= whitening()];
      }
      if (body && !e.Dead && ["monster", "npc"].includes(e.kind) &&
          (e.ObjectID === hoveredID || e.ObjectID === this.selectedID)) {
        const key = `entity:highlight:${e.ObjectID}`;
        this.sprite(key, library, body.assetIndex, x, y, depth + 0.02, this.objects, true);
        const highlight = this.nodes.get(key);
        if (highlight) { highlight.blendMode = "add"; highlight.alpha = 0.3; highlight.tint = body.tint; }
      }
      // MonsterObject.DrawEffects: the additive layer over the body, 275 draw calls over
      // 85 monsters, sharing the body's own frame cursor
      // (Client/MirObjects/MonsterObject.cs:4338-5595).
      if (e.kind === "monster" && action && body) {
        const table = this.animationDefinition(library, action);
        const overlays = monsterOverlays(e, action, e.frameStep || 0, direction, table?.start || 0);
        overlays.forEach((overlay, i) => {
          const sprite = this.sprite(`entity:overlay:${e.ObjectID}:${i}`,
            `Monster/${String(overlay.image).padStart(3, "0")}`, overlay.index,
            x, y, depth + 0.01 + i / 1000, this.objects, true);
          if (!sprite) return;
          sprite.blendMode = overlay.blend ? "add" : "normal";
          sprite.tint = overlay.gray ? 0x808080 : body.tint;
        });
      }
      if (e.kind === "player" && body) {
        // PlayerObject.Draw puts the head straight after the body and before the front
        // weapon pass in all eight directions; the direction test around DrawHead only
        // orders it against the wings, which are not drawn here.
        const hair = hairLayer(e, body.assetIndex);
        if (hair) {
          const key = `entity:hair:${e.ObjectID}:${e.Hair}`;
          this.sprite(key, hair.library, hair.index, x + (hair.x || 0), y + (hair.y || 0), depth + 0.1, this.objects, true);
          const sprite = this.nodes.get(key);
          if (sprite) sprite.tint = body.tint;
        }
        // DrawWings runs off the action's own effect strip, and native draws it blended
        // (PlayerObject.cs:5074-5081).
        const wing = wingLayer(e, this.animationDefinition(library, action), direction, e.frameStep || 0);
        if (wing) {
          const sprite = this.sprite(`entity:wing:${e.ObjectID}:${e.WingEffect}`,
            wing.library, wing.index, x, y, depth + 0.05, this.objects, true);
          if (sprite) { sprite.blendMode = "add"; sprite.tint = body.tint; }
        }
        // Both hands are free in a sprint.
        const weapon = now < (e.sprintUntil || 0) ? null : weaponLayer(action === "Harvest" ? { ...e, Weapon: 1, WeaponEffect: 0 } : e, body.assetIndex);
        if (weapon) {
          const key = `entity:weapon:${e.ObjectID}:${e.Weapon}`;
          const z = depth + (weapon.behind ? -0.25 : 0.25);
          this.sprite(key, weapon.library, weapon.index, x, y, z, this.objects, true);
          const sprite = this.nodes.get(key);
          if (sprite) sprite.tint = body.tint;
          if (weapon.effectLibrary) {
            const effectKey = `entity:weapon-effect:${e.ObjectID}:${e.WeaponEffect}`;
            this.sprite(effectKey, weapon.effectLibrary, weapon.index, x, y, z + 0.01, this.objects, true);
            const effect = this.nodes.get(effectKey);
            if (effect) { effect.alpha = 0.4; effect.blendMode = "add"; }
          }
        }
      }
      if (e.kind === "player" && body) this.drawHaste(e, body, library, x, y, depth, now);
      if (e.kind === "monster" && !e.Dead && now < (e.healthUntil || 0)) {
        const key = `health:${e.ObjectID}`;
        let bar = this.nodes.get(key);
        if (!bar) { bar = new Graphics(); this.overlay.addChild(bar); this.nodes.set(key, bar); }
        bar.clear().rect(-21, 0, 42, 5).fill(0x172018)
          .rect(-20, 1, 40 * e.healthPercent / 100, 3).fill(0xc46c60);
        bar.position.set(x + 24, y - 58); bar.zIndex = y + 101; bar.seen = this.tick;
      }
      const locked = e.ObjectID === this.lockedID && !e.Dead;
      if (locked) {
        const key = `lock:${e.ObjectID}`;
        let ring = this.nodes.get(key);
        if (!ring) {
          ring = new Graphics().ellipse(0, 0, 26, 12).stroke({ color: 0x000000, width: 4, alpha: 0.5 })
            .ellipse(0, 0, 26, 12).stroke({ color: 0xff4a3a, width: 2 });
          this.objects.addChild(ring); this.nodes.set(key, ring);
        }
        ring.position.set(x + 24, y + 16); ring.zIndex = depth - 0.05; ring.seen = this.tick;
      }
      const hovered = e.ObjectID === hoveredID || locked;
      const standing = this.frameAt(library, "Standing", direction, 0, offset);
      const top = this.manifests.get(library)?.frames[standing]?.y;
      let actorTop = Math.min(y - 40, y + (top ?? -40));
      if (showName(e, this.nameView, hovered)) {
        let label = this.labels.get(e.ObjectID);
        if (!label) {
          label = new Text({text:nameText(e),
            style:{fontFamily:FONT,fontSize:(e.kind === "player" ? PLAYER_NAME_SIZE : e.kind === "item" ? ITEM_NAME_SIZE : TEXT_SIZE) * this.textScale,align:"center",
              fill:nameColour(e),
              stroke:{color:"#000000",width:2}},resolution:2});
          label.anchor.set(0.5,0); this.overlay.addChild(label); this.labels.set(e.ObjectID,label);
        }
        // S.ObjectColourChanged arrives long after the label was made -- a player crosses
        // 200 PK points and goes red where they stand -- so the fill is re-read every frame
        // rather than frozen at creation.
        const colour = nameColour(e), text = nameText(e);
        // A guild is joined and left while the player stands there, too.
        if (label.text !== text) label.text = text;
        if (label.style.fill !== colour) label.style.fill = colour;
        label.scale.set(1 / scale);
        label.position.set(x + 25, e.kind === "item" ? y + 26 :
          nameTop(y, top, label.height, scale, e.kind === "player" ? -2 : 4));
        label.zIndex = y + 100; label.visible = true; label.seen = this.tick;
        actorTop = label.y;
      }
      // MapObject.DrawPoison: a row of 4x4 dots on a 6x6 black ground, five pixels apart,
      // just above the actor (Client/MirObjects/MapObject.cs:508-568).
      const dots = poisonDots(e.Poison);
      if (dots.length) {
        const key = `poison:${e.ObjectID}`;
        let marks = this.nodes.get(key);
        if (!marks) { marks = new Graphics(); this.overlay.addChild(marks); this.nodes.set(key, marks); }
        marks.clear();
        dots.forEach((colour, i) => {
          marks.rect(i * 5, 0, 6, 6).fill(0x000000);
          marks.rect(i * 5 + 1, 1, 4, 4).fill(colour);
        });
        marks.position.set(x + 25 - dots.length * 2.5, actorTop - 10);
        marks.scale.set(1 / scale);
        marks.zIndex = y + 101;
        marks.seen = this.tick;
      }
      if (e.chatText && now < (e.chatUntil || 0)) {
        const key = `chat:${e.ObjectID}`;
        let chat = this.nodes.get(key);
        if (!chat) {
          chat = new Text({text:e.chatText, style:{fontFamily:FONT,fontSize:TEXT_SIZE * this.textScale,
            fill:"#ffffff",stroke:{color:"#000000",width:2},wordWrap:true,wordWrapWidth:200 * this.textScale,align:"center"},resolution:2});
          chat.anchor.set(0.5,1); this.overlay.addChild(chat); this.nodes.set(key,chat);
        }
        if (chat.text !== e.chatText) chat.text = e.chatText;
        chat.scale.set(1 / scale); chat.position.set(x + 24, actorTop - 20 / scale);
        chat.zIndex = y + 102; chat.visible = true; chat.seen = this.tick;
      }
    }
    // Ground spells draw below everything else standing on the same row, and additively
    // where SpellObject sets Blend, at native's 0.8 (SpellObject.cs:328-348).
    for (const [objectID, object] of this.spellObjects) {
      const { definition } = object;
      const index = spellObjectFrame(definition, now - object.started);
      if (index == null) continue;
      const offset = definition.offset || { x: 0, y: 0 };
      const sprite = this.sprite(`entity:spell:${objectID}`, definition.library, index,
        object.Location.X * 48 + offset.x, object.Location.Y * 32 + offset.y,
        object.Location.Y * 32 + raised(this.tops, object.Location.X, object.Location.Y) + 32.05, this.objects, true);
      if (sprite) {
        sprite.blendMode = definition.blend ? "add" : "normal";
        sprite.alpha = definition.blend ? 0.8 : 1;
      }
      if (definition.campfire) {
        const { hearth } = definition;
        if (hearth) this.drawHearth(objectID, object.Location); else this.drawLogs(objectID, object.Location);
        if (sprite) { // a flame smaller than a fire wall's, on the wood
          const size = hearth ? 0.4 : 0.6, foot = { x: object.Location.X * 48 + 24, y: object.Location.Y * 32 + 16 }, sink = hearth ? HEARTH.pit + 9 : 9;
          sprite.scale.set(sprite.assetScale * size);
          sprite.position.set(foot.x + (sprite.x - foot.x) * size, foot.y + (sprite.y - foot.y) * size + sink);
        }
      }
    }
    this.drawHerbs(now, scale);
    this.spellEffects = this.spellEffects.filter((effect) => this.spellEffectLive(effect, now));
    for (const effect of this.spellEffects) {
      const [library, start, count, duration] = effect.effect;
      const elapsed = now - effect.started - effect.delay;
      if (elapsed < 0) continue; // Effect.Draw returns while CMain.Time < Start
      const target = effect.targetID === u.ObjectID ? u : this.entities.get(effect.targetID);
      const point = target ? this.placeOf(target, now) : effect.location;
      const step = Math.floor(elapsed / (duration / count));
      const index = start + (effect.until > 0 ? step % count : Math.min(count - 1, step));
      // Effect.Blend defaults to true and Effect.Draw calls DrawBlend
      // (Client/MirObjects/Effect.cs:23, 129-132), so a spell effect is additive. Drawn
      // normally the black background of an effect frame reads as a box over the ground.
      const sprite = this.sprite(`entity:effect:${effect.id}`, library, index, point.X * 48, point.Y * 32,
        point.Y * 32 + raised(this.tops, point.X, point.Y) + (effect.behind ? -1 : 102), this.objects, true);
      if (sprite) sprite.blendMode = effect.blend ? "add" : "normal";
    }
    // Missiles fly from where they were fired to wherever their target is now
    // (Client/MirObjects/Effect.cs:172-215).
    this.missiles = this.missiles.filter((missile) => {
      if (now - missile.started < missile.duration) return true;
      // Missile.Complete: the impact lands on the target, unless it died in flight.
      const target = this.entities.get(missile.targetID);
      if (missile.impact && target && !target.Dead) {
        this.addSpellEffect(missile.impact.effect, missile.targetID, target.Location);
        if (missile.impact.sound) this.onEffectSound?.(missile.impact.sound);
      }
      return false;
    });
    for (const missile of this.missiles) {
      if (now < missile.started) continue;
      const target = missile.targetID === u.ObjectID ? u : this.entities.get(missile.targetID);
      const destination = target ? this.placeOf(target, now) : missile.destination;
      const progress = Math.min(1, (now - missile.started) / missile.duration);
      const x = (missile.source.X + (destination.X - missile.source.X) * progress) * 48;
      const y = (missile.source.Y + (destination.Y - missile.source.Y) * progress) * 32;
      const step = Math.floor((now - missile.started) / missile.interval);
      const index = missile.start + (step % missile.count) +
        missile.direction * (missile.skip + missile.count);
      const sprite = this.sprite(`entity:missile:${missile.id}`, missile.library, index,
        x, y, y + raised(this.tops, x / 48, y / 32) + 102, this.objects, true);
      if (sprite) sprite.blendMode = missile.blend ? "add" : "normal";
    }
    this.found = (this.found || []).filter((line) => now - line.started < 2200);
    for (const line of this.found) {
      const key = `found:${line.id}`, elapsed = now - line.started;
      let text = this.nodes.get(key);
      if (!text) {
        text = new Text({ text: line.text, style: { fontFamily: FONT, fontSize: TEXT_SIZE * 1.15 * this.textScale, fontWeight: "bold",
          fill: "#6fe86f", stroke: { color: "#000000", width: 3 } }, resolution: 2 });
        text.anchor.set(0.5, 1); this.overlay.addChild(text); this.nodes.set(key, text);
      }
      text.scale.set(1 / scale);
      text.position.set(line.location.X * 48 + 24, line.location.Y * 32 - 84 - elapsed / 70);
      text.alpha = Math.min(1, Math.max(0, elapsed) / 100, (2200 - elapsed) / 500); text.zIndex = 1000001; text.seen = this.tick;
    }
    this.damageEvents = this.damageEvents.filter((event) => now - event.started < 900);
    for (const event of this.damageEvents) {
      const key = `damage:${event.id}`;
      let text = this.nodes.get(key);
      if (!text) {
        text = new Text({ text: event.Type === 1 ? "MISS" : String(Math.abs(event.Damage)),
          style: { fontFamily: FONT, fontSize: TEXT_SIZE * 1.25 * this.textScale,
            fontWeight: "bold", fill: event.Type === 2 ? "#ffe09b" : event.ObjectID === u.ObjectID ? "#ff9187" : "#fff1d5",
            stroke: { color: "#000000", width: 2 } }, resolution: 2 });
        text.anchor.set(0.5, 1); this.overlay.addChild(text); this.nodes.set(key, text);
      }
      const elapsed = now - event.started;
      text.scale.set(1 / scale);
      text.position.set(event.location.X * 48 + 15, event.location.Y * 32 - 75 - elapsed * (50 / 900));
      text.alpha = Math.min(1, (900 - elapsed) / 300); text.zIndex = 1000000; text.seen = this.tick;
    }
    const fires = [...this.spellObjects.values()].filter((o) => o.definition.campfire)
      .map(({ Location, definition }) => ({ kind: "fire", Location, Light: definition.hearth ? 4 : 5 }));
    this.drawLighting([...this.entities.values(), u, ...fires], u, scale, now);
    for (const [key, node] of this.nodes)
      if (node.seen !== this.tick) {
        node.destroy();
        this.nodes.delete(key);
      }
    for (const [key, node] of this.labels)
      if (node.seen !== this.tick) {
        node.destroy();
        this.labels.delete(key);
      }
    // Twice a second is plenty: this walks every texture held.
    if (this.tick % 30 === 0) this.trimTextures();
  }
  setUiScale(ui) {
    this.textScale = worldTextScale(ui);
    for (const label of this.labels?.values() || []) label.destroy();
    this.labels?.clear();
  }
  /// <summary>The night, and the holes the actors' own lights burn in it.</summary>
  // Native clears a full-screen target to the ambient colour, blends one soft ellipse per
  // lit actor, and multiplies the scene by the result (GameScene.DrawLights). This does
  // the same with a RenderTexture, which is why the sprites inside lightScene can be
  // additive without lighting up the page behind the canvas.
  drawLighting(actors, user, scale, now) {
    const setting = effectiveSetting(this.mapLights ?? LIGHT_SETTING.Day,
      this.worldLights ?? LIGHT_SETTING.Day);
    if (!needsDarkness(setting)) {
      this.lightLayer.visible = false;
      return;
    }
    const width = this.app.screen.width, height = this.app.screen.height;
    if (this.lightTexture?.width !== width || this.lightTexture?.height !== height) {
      this.lightTexture?.destroy(true);
      this.lightTexture = RenderTexture.create({ width, height });
      this.lightLayer.texture = this.lightTexture;
    }
    this.lightDark.clear();
    this.lightDark.rect(0, 0, width, height).fill(darknessColour(setting, this.mapDarkLight));
    let used = 0;
    for (const { entity, size, colour } of lightsFor(actors, user)) {
      const position = this.placeOf(entity, now);
      const key = used++;
      let sprite = this.lightNodes?.[key];
      if (!sprite) {
        sprite = new Sprite(lightTexture());
        sprite.anchor.set(0.5);
        sprite.blendMode = "add";
        this.lightScene.addChild(sprite);
        (this.lightNodes ||= [])[key] = sprite;
      }
      // The ellipse is placed in screen space, on the actor's feet rather than its
      // sprite origin, and scales with the world so a torch lights the same number of
      // cells however the window is sized.
      sprite.visible = true;
      sprite.tint = colour;
      sprite.width = size[0] * scale;
      sprite.height = size[1] * scale;
      sprite.position.set(
        this.objects.x + (position.X * 48 + 24) * scale,
        this.objects.y + (position.Y * 32 + 16) * scale,
      );
    }
    for (let i = used; i < (this.lightNodes?.length || 0); i++) this.lightNodes[i].visible = false;
    this.app.renderer.render({ container: this.lightScene, target: this.lightTexture });
    this.lightLayer.visible = true;
  }

  // Runs after the nodes are reaped, so anything still on screen has been stamped
  // this tick and anything holding a texture is pinned.
  trimTextures() {
    const held = new Set();
    for (const node of this.nodes.values()) if (node.texture) held.add(node.texture);
    const entries = [];
    for (const [key, texture] of this.textures)
      if (texture) entries.push({ key, bytes: textureBytes(texture),
        lastUsed: texture.lastUsed || 0, pinned: held.has(texture) });
    for (const key of textureEvictions(entries)) {
      this.textures.get(key)?.destroy(true);
      this.textures.delete(key);
    }
  }
}
