import {
  createIcons,
  Eye,
  EyeOff,
  LogOut,
  DoorOpen,
  Send,
  X,
  Shirt,
  Backpack,
  MessagesSquare,
  WandSparkles,
  Volume2,
  Map as MapIcon,
  ChevronUp,
  Blend,
  Users,
  Handshake,
  Search,
  HeartHandshake,
  Leaf,
  Shield,
} from "lucide";
import { weatherName } from "./weather.js";
import { Helm, nearBridge, seaTime, strideTime, windAt, windForce, windName } from "./helm.js";
import { World, directions, directionTo } from "./world.js";
import { movementLength, beginMotion, resetMotion, MOVE_INTERVAL, blockedTurn } from "./movement.js";
import { meleeTarget } from "./combat.js";
import { addInventoryItem } from "./inventory.js";
import { InventoryUI } from "./inventory-ui.js";
import { Skills, slotForKey } from "./skills.js";
import { uiScale } from "./ui-scale.js";
import { makeDraggable } from "./drag.js";
import { GameAudio } from "./audio.js";
import { castSounds, swingSound } from "./spell-sounds.js";
import { mineInterval, holdsAxe, holdsPickaxe, mineHitEffect, MINE_EFFECT, MINE_SOUND } from "./mining.js";
import { chatCommand, ChatHistory } from "./chat.js";
import { NPCDialog } from "./npc.js";
import { Shop } from "./shop.js";
import { CraftPanel, CRAFT_PANEL } from "./craft.js";
import { SwordArts } from "./sword-arts.js";
import { InspectPanel } from "./inspect.js";
import { NPCTrade } from "./npc-trade.js";
import { PlayerTrade } from "./player-trade.js";
import { GroupPanel } from "./group.js";
import { GuildPanel } from "./guild.js";
import { RelationPanel } from "./relations.js";
import { HerbalPanel } from "./herbal.js";
import { ApothecaryPanel } from "./apothecary.js";
import { BuffBar } from "./buffs.js";
import { RefinePanel } from "./refine.js";
import { StorageUI } from "./storage.js";
import { ReviveOverlay } from "./revive.js";
import { CharacterScreen, CLASS_NAMES } from "./characters.js";
import { actorSound, audible, monsterAttackSounds, weaponHitSound } from "./sound-events.js";
import { Vitals } from "./vitals.js";
import { ExperienceBar } from "./experience.js";
import { WeightBar } from "./weight.js";
import { CharacterStats } from "./stats.js";
import { itemUseSound, itemGainSound } from "./item-sounds.js";
import { INTRO_MUSIC, SELECT_MUSIC, LOGIN_EFFECT, registrationData, playDoor, preloadDoor } from "./classic-login.js";
import { goldImage, beginAttackAnimation } from "./entity-presentation.js";
import { attackAction, rangeAttackAction, stonedAtSpawn, playerAttackAction } from "./entity-action.js";
import { RoastBar } from "./roast.js";
import { close as closeQuestion } from "./ask.js";
import { Footwork, STRIDE, STRIDE_TIME, aim, airtime, height } from "./footwork.js";
import { FirePanel } from "./fire-panel.js";
import { MEAL_BUFF, MealPanel } from "./meal.js";
import { spellObject, SPELL_OBJECT_SOUNDS } from "./spell-object.js";
const spellObjectSound = (spell) => SPELL_OBJECT_SOUNDS[spell] ?? spellObject(spell)?.sound ?? null;

const $ = (id) => document.getElementById(id);
const icons = {
  Eye,
  EyeOff,
  LogOut,
  DoorOpen,
  Send,
  X,
  Shirt,
  Backpack,
  MessagesSquare,
  WandSparkles,
  Volume2,
  Map: MapIcon,
  ChevronUp,
  Blend,
  Users,
  Handshake,
  Search,
  HeartHandshake,
  Leaf,
  Shield,
};
createIcons({ icons });
const gameAudio = new GameAudio();
function setWeather(setting, arrived = false) {
  world.sky.set(Number(setting) || 0, arrived, performance.now());
  $("weather").textContent = weatherName(world.sky.setting);
}
setInterval(() => { if (world.sky) gameAudio.setWeather(world.sky.rain, world.sky.snow); }, 250);
gameAudio.setMusic(INTRO_MUSIC);
const doorFrames = preloadDoor((index) => `/assets/frame?library=ChrSel&index=${index}`);
const vitals = new Vitals($("vitals-orb"));
const experience = new ExperienceBar($("experience-bar"), $("experience-fill"), $("experience-label"));
const weight = new WeightBar($("weight-bar"), $("weight-fill"), $("weight-label"), $("space-label"));
const state = {
  socket: null,
  ready: false,
  user: null,
  path: [],
  pending: false,
  nextMove: 0,
  items: new Map(),
  // Every recipe in the world arrives once, at login: PlayerObject.GetRecipeInfo sends the
  // whole Envir.RecipeInfoList before the player has met a single crafting NPC. The craft
  // window is the only thing that reads them, keyed by the recipe id the server also puts
  // on the product it offers.
  recipes: new Map(),
  inWorld: false,
  characters: [],
  mapReady: false,
};
// Diagnostic: server packet types with no case in the receive() switch below,
// tracked so each type is only logged once per session instead of once per packet.
const unhandledPackets = new Set();
// SoundList.Revive in the native client (Client/MirSounds/SoundList.cs).
const REVIVE_SOUND = 20791;
window.__unhandledPackets = unhandledPackets;
const inventory = new InventoryUI(() => state.user, (index) => state.items.get(index), send,
  () => characterStats.current());
const npc = new NPCDialog(send);
const shop = new Shop(() => state.user, (index) => state.items.get(index), send);
const craft = new CraftPanel(() => state.user, (index) => state.items.get(index),
  (id) => state.recipes.get(String(id)), send);
const trade = new NPCTrade(() => state.user, (index) => state.items.get(index), send);
// The server sends no player stats at all, so this panel derives them the way the native
// client does; see src/stats.js.
const characterStats = new CharacterStats(() => state.user, () => state.items);
// Player-to-player trading, parties and the refine workshop. Each keeps the grid the server
// keeps for it, because none of them is described in S.UserInformation: the server clears all
// three on logout (PlayerObject.Despawn calls LeaveGroup, TradeCancel and RefineCancel), so
// starting empty is starting correct.
const playerTrade = new PlayerTrade(() => state.user, (index) => state.items.get(index), send);
const group = new GroupPanel(() => state.user, send);
const herbBar = new RoastBar(() => { if (state.digging != null) send("CallNPC", { ObjectID: state.digging, Key: "[@PICK]" }); },
  $("herb-bar"), undefined, "herb", { raw: "还早…", done: "可以了", perfect: "就是现在，起！", burnt: "过头了" });
const brewBar = new RoastBar(() => apothecary.ask("OFF"), $("brew-bar"), undefined, "brew", { raw: "还没到火候…", done: "药香出来了", perfect: "火候正好！", burnt: "煎干了" });
const apothecary = new ApothecaryPanel({ getUser: () => state.user, getInfo: (index) => state.items.get(index), getEntity: (id) => world.entities.get(id), send, bar: brewBar });
const herbalPanel = new HerbalPanel({ send, getUser: () => state.user });
const relations = new RelationPanel(() => state.user, send);
const guild = new GuildPanel(() => state.user, (index) => state.items.get(index), send,
  (message) => send("Chat", { Message: message, LinkedItems: [] }), () => updateInventory());
const buffBar = new BuffBar(() => state.user);
const meal = new MealPanel(() => buffBar.buffs.get(MEAL_BUFF), (index) => state.items.get(index)?.Name);
inventory.isGround = (target) => target === world.app?.canvas;
const roast = new RoastBar(() => firePanel.open ? firePanel.ask("OFF") : inventory.takeOffFire());
const refine = new RefinePanel(() => state.user, (index) => state.items.get(index), send);
refine.onError = (message) => addMessage(message, 2);
const storage = new StorageUI(() => state.user, (index) => state.items.get(index), send);
// 查看装备. The server answers C.Inspect with the whole of someone's equipment, which is
// the one thing about another player 1.76 lets you look at.
const inspect = new InspectPanel((index) => state.items.get(index), send);
const revive = new ReviveOverlay(send);
const characterScreen = new CharacterScreen(send);
npc.onChange = () => { shop.close(); craft.close(); trade.close(); storage.close(); refine.close(); };
const world = new World($("game"), (point, entity, running, forced, harvesting) => {
  if (!state.mapReady) return;
  const pointer = world.attackInput.pointer;
  if (harvesting) { harvest(directionTo(state.user.Location, point)); return; }
  if (forced) {
    skills.cancel(); cancelAttack();
    state.path = []; state.destination = null; state.pickupTarget = false;
    world.runPointer = null;
    attack(directionTo(state.user.Location, point));
    return;
  }
  skills.cancel();
  cancelAttack();
  if (!running && !world.afloat() && point.X === state.user.Location.X && point.Y === state.user.Location.Y) {
    state.pickupTarget = false; send("PickUp"); return;
  }
  if (!running && entity?.kind === "npc") {
    state.path = []; state.destination = null; state.pickupTarget = false;
    // A click on the car of the railway is for getting in.
    if (world.isCar(entity)) { send("CallNPC", { ObjectID: entity.ObjectID, Key: "[@RIDE]" }); return; }
    npc.open(entity);
    return;
  }
  if (!running && entity?.kind === "monster" && !entity.Dead) {
    state.attackTarget = entity.ObjectID;
    state.path = [];
    state.destination = null;
    state.running = false;
    state.pickupTarget = false;
    state.nextChase = 0;
    return;
  }
  // A click on a fire goes up to it, not into it, and opens its window.
  const fire = !running && !entity && world.fireAt(point);
  if (fire) {
    state.path = world.path(fire.Location).slice(0, -1);
    state.destination = state.path.at(-1) || null;
    state.pickupTarget = false; state.running = false;
    firePanel.show(fire.ObjectID);
    return;
  }
  // A click on a herb goes up to it and digs, and one more pulls it.
  const herb = !running && !entity && world.herbAt(point);
  if (herb) {
    if (herbBar.active && state.digging === herb.ObjectID) { herbBar.press(); return; }
    const way = besideHerb(herb) ? [] : world.path(herb.Location).slice(0, -1);
    state.path = way; state.destination = way.at(-1) || null;
    state.pickupTarget = false; state.running = false;
    state.herb = herb.ObjectID;
    return;
  }
  // With an axe in hand a click on a tree, or low in its crown, goes up to it and cuts.
  const trunk = !running && !entity && !world.afloat() && holdsAxe(state.user, weaponInfo()) && world.trunkAt(point, 3);
  const way = trunk && world.pathToTree(trunk);
  if (way) {
    state.path = way; state.destination = way.at(-1) || null;
    state.pickupTarget = false; state.running = false;
    state.felling = trunk;
    return;
  }
  if (world.afloat()) {
    // A click on the boat itself is for the anchor, any other sets the course.
    const { dx, dy, shore } = world.wayTo(pointer ?? world.hoverPointer);
    if (Math.hypot(dx, dy) < 1.3) { world.runPointer = null; anchor(); return; }
    helm.steer(dx, dy, shore && !running);
    if (!running) world.walkPointer = pointer;
    return;
  }
  if (!running && entity?.kind !== "item") {
    state.turnPoint = point;
    world.walkPointer = pointer;
    if (startMining(point)) { state.path = []; state.destination = null; state.pickupTarget = false; return; }
    state.path = world.walkPath(point);
    state.destination = state.path.at(-1) || null;
  } else {
    state.path = world.path(point);
    state.destination = point;
  }
  state.running = running;
  // Walking onto loot only positions the player. A second click on the occupied
  // cell performs the native PickUp action.
  state.pickupTarget = false;
});
const helm = new Helm();
/// <summary>Drops the anchor, or weighs it and goes on the way the boat is facing.</summary>
function anchor() {
  if (helm.sailing) helm.anchor();
  else { const [dx, dy] = directions[state.user.Direction]; helm.steer(dx, dy); }
}
$("anchor").onclick = () => { anchor(); $("anchor").blur(); };
/// <summary>One stride of the boat on its course. Holding a button steers after the pointer.</summary>
function sail(dx, dy) {
  state.path = []; state.destination = null; state.turnPoint = null;
  const pointer = world.runPointer || world.walkPointer;
  if (dx || dy) helm.steer(dx, dy);
  else if (pointer) { const way = world.wayTo(pointer); helm.steer(way.dx, way.dy, way.shore && !world.runPointer); }
  if (!helm.sailing || state.trapped) return;
  const move = helm.next(state.user.Location, (direction) => world.boatReach(direction));
  if (!move) { helm.anchor(); worldNote("前面没有水路，船停下了"); return; }
  const now = performance.now();
  if (move.land !== undefined) {
    helm.anchor(); world.walkPointer = null;
    send("Walk", { Direction: move.land }); // the server looks for somewhere to land (HumanObject.Land)
    state.nextMove = now + MOVE_INTERVAL;
    setTimeout(() => { if (state.mapReady && world.afloat() && !helm.sailing) worldNote("这里靠不了岸"); }, 800);
    return;
  }
  send(move.cells > 1 ? "Run" : "Walk", { Direction: move.direction });
  state.pending = true; state.pendingRun = false; state.pendingTarget = null; state.sailedAt = { ...state.user.Location };
  const token = state.moveToken = Symbol();
  setTimeout(() => { if (state.moveToken === token) state.pending = false; }, 1500);
  state.nextMove = now + strideTime(move.direction) * Math.max(1, move.cells / 3);
}
const worldNote = (text) => skills.status(text);
/// <summary>The wind and the boat's speed, under the small map.</summary>
function showWind() {
  const afloat = state.inWorld && state.mapReady && !!state.user && world.afloat();
  $("sailing").hidden = !afloat;
  if (!afloat) return;
  const wind = windAt(seaTime()), boat = world.boats.boats.get(state.user.ObjectID), turn = 180 / Math.PI;
  $("wind-arrow").setAttribute("transform", `rotate(${(wind.bearing * turn).toFixed(1)})`);
  $("boat-arrow").setAttribute("transform", `rotate(${((boat?.bearing ?? 0) * turn).toFixed(1)})`);
  $("wind-name").textContent = `${windName(wind)} ${windForce(wind)} 级`;
  $("boat-speed").textContent = helm.sailing || (boat && Math.hypot(boat.vx, boat.vy) > 0.3)
    ? `航速 ${(boat ? Math.hypot(boat.vx, boat.vy) * 2 : 0).toFixed(0)} 节` : "已抛锚";
  $("anchor").textContent = helm.sailing ? "抛锚" : "起航";
}
setInterval(showWind, 200);
const besideHerb = ({ Location: { X, Y } }) => Math.max(Math.abs(X - state.user.Location.X), Math.abs(Y - state.user.Location.Y)) <= 1;
const footwork = new Footwork(() => state.user, send);
const firePanel = new FirePanel({ getUser: () => state.user, getInfo: (index) => state.items.get(index), send, roast,
  getFire: (id) => world.spellObjects.get(id) });
const skills = new Skills(() => state.user, send, world, () => {
  // A button still held goes on walking or running once the cast is over.
  const walk = world.walkPointer;
  cancelAttack(); state.path = []; world.walkPointer = walk;
}, (delay) => { state.nextMove = Math.max(performance.now() + delay, state.landing || 0); state.nextAttack = state.nextMove; },
  () => buffBar.superman());
// 攻杀剑术, 刺杀剑术, 半月弯刀 and 烈火剑法. None of the four is a cast: they ride on the next
// swing, which is why they were the only 1.76 skills with no way into this client at all.
const swordArts = new SwordArts(() => state.user, send, world);
skills.swordArts = swordArts;
skills.footwork = footwork;
swordArts.onChange = () => skills.render();
world.onStep = (sound) => gameAudio.play(sound, 80);
// A missile's impact sound plays when the flight ends, not when it was fired.
world.onEffectSound = (sound) => gameAudio.play(sound);
// A live session can only be inspected from the browser console, so keep a read-only
// handle on the world and the session state there. __monsters() prints what the server
// actually said about every monster in view, which is the only way to tell a client
// rendering bug apart from a server state the client is reporting faithfully.
// Stamped by the build (package.json passes --define:__BUILD__). Today's longest
// wrong turn was a stale bundle in the browser, so make "which build is this?" a
// question the console can answer in one line.
// eslint-disable-next-line no-undef
window.__build = typeof __BUILD__ === "undefined" ? "dev" : __BUILD__;
window.__debug = { world, state, build: window.__build };
window.__monsters = () => [...world.entities.values()]
  .filter((e) => e.kind === "monster")
  .map((e) => ({ Name: e.Name, Image: e.Image, Extra: e.Extra, stoned: e.stoned }));
world.minimap.send = send;
world.doors.send = send;
await world.init();
world.sky.onThunder = (delay) => gameAudio.thunder(delay);
function send(type, data = {}) {
  if (state.socket?.readyState === WebSocket.OPEN) {
    state.socket.send(JSON.stringify({ type, data }));
    return true;
  }
  return false;
}
function status(message) {
  $("login-status").textContent = message;
}
function worldStatus(message) {
  $("world-status").textContent = message;
  $("world-status").hidden = !message;
}
function setBusy(busy) {
  state.loginBusy = busy;
  $("login").disabled = busy || !state.ready;
  $("login").textContent = busy ? "登录中…" : "登录";
}
function connect() {
  world.minimap.reset(true);
  // A new socket is a new server connection, and only a new connection resends the vault.
  storage.reset();
  state.ready = false;
  setBusy(false);
  $("connection").textContent = "正在连接";
  const socket = new WebSocket(`ws://${location.host}/game`);
  state.socket = socket;
  socket.onmessage = (e) => {
    state.retryDelay = 0;
    try {
      const p = JSON.parse(e.data);
      receive(p.type, p.data);
    } catch (error) {
      console.error("Packet handling failed", error);
      worldStatus("客户端状态异常，请重新登录");
    }
  };
  socket.onerror = () => status("无法连接，请检查服务端是否已启动");
  socket.onclose = () => {
    setWeather(0, true);
    if (state.socket !== socket) return;
    state.ready = false;
    state.path = [];
    state.pending = false;
    setBusy(false);
    $("connection").textContent = "连接已断开";
    status("连接已断开，正在重连…");
    // The registration form disables its button and waits for a reply that a dropped
    // connection will never bring, so the close has to release it here. status() writes to
    // the login form, which is hidden while the registration form is up.
    if ($("register").disabled) {
      $("register").disabled = false;
      $("register-status").textContent = "连接已断开，正在重连，请稍后重试";
    }
    if (state.inWorld) {
      leaveWorld();
    }
    gameAudio.setMusic(INTRO_MUSIC);
    // A fixed retry is what makes a server-side connection cap self-sustaining: the server
    // bans an address for opening too many connections at once, and a client that keeps
    // reopening one every 2.5s never lets the ban lapse. Backing off gives it room to.
    state.retryDelay = Math.min((state.retryDelay ?? 0) * 2 || 2500, 30000);
    setTimeout(() => {
      if (state.socket === socket) connect();
    }, state.retryDelay);
  };
}
// A mode the server keeps: the list shows what it last confirmed, and waits while a change is on its way.
function modeSelect(select, command) {
  let current = null, timer;
  const request = (mode) => {
    if (!state.inWorld || select.disabled || !(mode >= 0 && mode < select.options.length)) return;
    select.value = String(current ?? 0);
    if (!send(command, { Mode: mode })) return;
    select.disabled = true;
    timer = setTimeout(() => {
      select.disabled = !state.inWorld;
      addMessage(`${select.getAttribute("aria-label")}切换未确认，请重试`, 0);
    }, 5000);
  };
  // The keys belong to the game again once a mode is picked.
  select.onchange = () => { const mode = Number(select.value); select.blur(); request(mode); };
  return {
    receive(mode) {
      if (!Number.isInteger(mode) || mode < 0 || mode >= select.options.length) return;
      clearTimeout(timer);
      current = mode; select.value = String(mode); select.disabled = false;
    },
    reset() { clearTimeout(timer); current = null; select.disabled = true; },
    next() { if (current !== null) request((current + 1) % select.options.length); },
  };
}
const attackMode = modeSelect($("attack-mode"), "ChangeAMode"), petMode = modeSelect($("pet-mode"), "ChangePMode");
function leaveWorld() {
  gameAudio.clearEffects();
  gameAudio.setMusic(null);
  attackMode.reset();
  petMode.reset();
  world.minimap.reset();
  npc.close();
  skills.reset();
  $("skills-panel").hidden = true;
  $("equipment").hidden = true;
  // The growth table is per class, so the next character starts from its own S.BaseStatsInfo.
  characterStats.reset();
  playerTrade.reset();
  group.reset();
  guild.reset();
  relations.reset();
  buffBar.reset();
  refine.reset();
  experience.reset();
  showCharacterTab("equipment");
  inventory.reset();
  // The vault belongs to the account, not to the character, and the server sends it once
  // per connection (PlayerObject.SendStorage), so only close the window here: dropping the
  // copy would leave the vault blank for the rest of a session that logs back in.
  storage.close();
  cancelAttack();
  helm.anchor();
  world.runPointer = null;
  state.lastMovedAt = 0;
  state.inWorld = false;
  state.mapReady = false;
  state.user = null;
  revive.update(null);
  world.user = null;
  world.map = null;
  world.mapToken = null;
  world.entities.clear();
  world.clearNodes();
  roast.stop(); firePanel.reset(); herbBar.stop(); herbalPanel.reset(); brewBar.stop(); apothecary.reset(); state.herb = null; state.digging = null; closeQuestion();
  state.path = [];
  state.pending = false;
  for (const id of ["world-header", "hud", "chat-panel", "inventory", "equipment", "minimap"])
    $(id).hidden = true;
  $("account-screen").hidden = false;
  $("characters").hidden = true;
  $("login-form").hidden = false;
  worldStatus("");
}
function moveObject(object, data) {
  const now = performance.now(), before = object.Location;
  const cells = Math.max(Math.abs(data.Location.X - before.X), Math.abs(data.Location.Y - before.Y));
  // Nobody covers three cells on foot in one step but in a sprint; the player's own may end in one or two.
  const sprint = cells > 0 && (object === state.user ? state.sprinting
    : object.kind === "player" && cells === STRIDE && !object.RidingMount && !world.afloat(object));
  const rolling = world.isCar(object) || world.aboard(object);
  const afloat = cells > 0 && !rolling && (object === state.user || object.kind === "player") && world.afloat(object) && world.isWaterAt(data.Location.X, data.Location.Y);
  // More than a stride is the way under a bridge.
  if (afloat && cells > 1 && nearBridge(world.bridges, (before.X + data.Location.X) / 2, (before.Y + data.Location.Y) / 2) && world.crossesLand(before, data.Location))
    object.under = { ...data.Location, dx: Math.sign(data.Location.X - before.X), dy: Math.sign(data.Location.Y - before.Y) };
  beginMotion(object, data.Location, now, afloat ? strideTime(data.Direction) * Math.max(1, cells / 3) : rolling ? 400 : sprint ? STRIDE_TIME * cells / STRIDE : 0);
  if (cells) object.leap = 0;
  if (sprint && !rolling) object.sprintUntil = now + STRIDE_TIME + 90;
  object.Direction = data.Direction;
}
/// <summary>轻功. A 野蛮冲撞 comes a cell at a time; a dash of more than one is a leap.</summary>
function dash(object, data) {
  const cells = Math.max(Math.abs(data.Location.X - object.Location.X), Math.abs(data.Location.Y - object.Location.Y));
  if (cells < 2) { moveObject(object, data); return; }
  beginMotion(object, data.Location, performance.now(), airtime(cells));
  object.leap = height(cells); object.sprintUntil = 0;
  object.Direction = data.Direction;
  if (audible(object, state.user)) gameAudio.play(10110);
}
function playActorSound(actor, event) {
  const sound = actorSound(actor, event);
  if (sound !== null && audible(actor, state.user)) gameAudio.play(sound);
}
function playLater(sound, delay) {
  if (!delay) { gameAudio.play(sound); return; }
  const epoch = gameAudio.epoch;
  // Fetched ahead, so it is ready on time; dropped if the map changes first.
  if (gameAudio.context) gameAudio.load(sound);
  setTimeout(() => { if (gameAudio.epoch === epoch) gameAudio.play(sound); }, delay);
}
function playAttack(actor, type, ranged) {
  if (!audible(actor, state.user)) return;
  for (const { sound, delay } of monsterAttackSounds(actor, type, ranged)) playLater(sound, delay);
}
function playCastSounds(caster, p) {
  if (!caster?.Location) return;
  const distance = p.Target ? Math.max(Math.abs(p.Target.X - caster.Location.X), Math.abs(p.Target.Y - caster.Location.Y)) : 0;
  for (const { sound, delay } of castSounds(p.Spell, { gender: caster.Gender, cast: p.Cast, distance }))
    playLater(sound, delay);
}
function receive(type, p) {
  switch (type) {
    case "TeleportIn": gameAudio.play(10110); break;
    case "ObjectTeleportIn":
    case "ObjectTeleportOut": {
      const object = p.ObjectID === state.user?.ObjectID ? state.user : world.entities.get(p.ObjectID);
      if (audible(object, state.user) && !p.Type) gameAudio.play(10110);
      break;
    }
    case "PlaySound":
      if (Number.isInteger(p.Sound) && p.Sound > 0 && p.Sound <= 999999) gameAudio.play(p.Sound);
      break;
    // The day/night cycle, which only reaches a map whose own setting is Normal.
    case "TimeOfDay":
      world.worldLights = p.Lights;
      break;
    case "MapWeather": setWeather(p.Weather); break;
    case "WorldMapSetupInfo": world.minimap.setWorld(p.Setup); break;
    case "NewMapInfo": world.minimap.receive(p.MapIndex, p.Info); break;
    case "NPCUpdate": npc.objectID = p.NPCID; break;
    case "NPCResponse": if (npc.objectID) npc.page(p.Page); break;
    case "NPCRequestInput": if (npc.objectID === p.NPCID) npc.requestInput(p); break;
    case "NPCGoods":
      if (!npc.objectID) break;
      clearTimeout(npc.timer); $("npc-status").textContent = "";
      // One packet, three windows. PanelType.Craft is the 合成 page; Buy and BuySub are
      // the shop and its second-hand shelf.
      if (p.Type === CRAFT_PANEL) { shop.close(); craft.open(p); }
      else { craft.close(); shop.open(p); }
      break;
    case "NewRecipeInfo":
      if (p.Info?.Item) { state.recipes.set(String(p.Info.Item.UniqueID), p.Info); craft.refresh(); }
      break;
    case "CraftItem":
      craft.receive(type, p);
      break;
    case "ChangeAMode":
      attackMode.receive(p.Mode);
      break;
    case "ChangePMode":
      petMode.receive(p.Mode);
      break;
    case "NPCRefine":
    case "NPCCheckRefine":
    case "NPCCollectRefine":
    case "RefineItem":
    case "DepositRefineItem":
    case "RetrieveRefineItem":
      refine.receive(type, p);
      break;
    case "TradeRequest":
    case "TradeAccept":
    case "TradeGold":
    case "TradeItem":
    case "TradeConfirm":
    case "TradeCancel":
    case "DepositTradeItem":
    case "RetrieveTradeItem":
      playerTrade.receive(type, p);
      break;
    case "GroupInvite":
    case "AddMember":
    case "DeleteMember":
    case "DeleteGroup":
    case "SwitchGroup":
    case "GroupMembersMap":
    case "SendMemberLocation":
      group.receive(type, p);
      break;
    // The King asks on a page of his own that says nothing.
    case "GuildNameRequest":
    case "GuildRequestWar":
      npc.close();
      guild.receive(type, p);
      break;
    case "GuildInvite":
    case "GuildStatus":
    case "GuildExpGain":
    case "GuildNoticeChange":
    case "GuildMemberChange":
    case "GuildStorageGoldChange":
    case "GuildStorageList":
    case "GuildStorageItemChange":
      guild.receive(type, p);
      break;
    case "ObjectGuildNameChanged": {
      const member = world.entities.get(p.ObjectID);
      if (member) member.GuildName = p.GuildName;
      break;
    }
    case "NPCSell":
    case "NPCSRepair":
    case "NPCRepair":
      if (!npc.objectID) break;
      clearTimeout(npc.timer); $("npc-status").textContent = "";
      trade.open(type === "NPCSell" ? "sell" : type === "NPCSRepair" ? "srepair" : "repair", p.Rate);
      break;
    // AccountInfo.ExpandStorage doubles the vault and the server announces the new length
    // here, so a rental bought mid-session grows the grid instead of waiting for a reload.
    case "ResizeStorage":
      storage.resize(p);
      break;
    case "NPCStorage":
      if (!npc.objectID) break;
      clearTimeout(npc.timer); $("npc-status").textContent = "";
      storage.open();
      break;
    // The account vault only ever changes through these two acknowledgements, so the copy
    // the server sends once per connection stays correct without being resent.
    case "UserStorage":
    case "StoreItem":
    case "TakeBackItem":
      storage.receive(type, p);
      updateInventory();
      break;
    case "ClientVersion":
      state.ready = p.Result === 1;
      $("connection").textContent = state.ready
        ? "本地服务端已连接"
        : "客户端版本不匹配";
      status(state.ready ? "" : "客户端版本不匹配");
      setBusy(false);
      break;
    case "Login": {
      const errors = {
        0: "登录暂时关闭",
        1: "账号格式不正确",
        2: "密码格式不正确",
        3: "账号不存在",
        4: "密码不正确",
        5: "账号需要先修改密码",
      };
      status(errors[p.Result] || `登录失败 (${p.Result})`);
      setBusy(false);
      break;
    }
    case "LoginBanned":
      status(`账号被封禁：${p.Reason}`);
      setBusy(false);
      break;
    case "LoginSuccess":
      state.characters = p.Characters;
      gameAudio.play(LOGIN_EFFECT);
      $("account-screen").classList.add("opening");
      playDoor((index) => $("door-frame").src = `/assets/frame?library=ChrSel&index=${index}`, () => {
        $("account-screen").classList.remove("opening"); showCharacters();
      });
      break;
    case "NewAccount": {
      const errors = ["服务器已关闭注册", "账号格式不正确", "密码格式不正确", "邮箱格式不正确",
        "姓名格式不正确", "密保问题格式不正确", "密保答案格式不正确", "账号已经存在"];
      $("register").disabled = false;
      if (p.Result !== 8) {
        $("register-status").textContent = errors[p.Result] || `注册失败 (${p.Result})`;
        break;
      }
      // The success line used to be written to the registration form's own status and then
      // hidden along with that form on the same tick, so the one message the player was
      // waiting for was painted onto something nobody could see. It belongs on the screen
      // they are being sent to.
      $("register-status").textContent = "";
      $("register-form").hidden = true;
      $("login-form").hidden = false;
      status(`账号 ${state.registeredAccount} 创建成功，请输入密码登录`);
      $("account").value = state.registeredAccount ?? "";
      $("password").value = "";
      $("password").focus();
      break;
    }
    // The native client inserts a new character at the top of the list, so the
    // one just created is the first thing the player sees.
    case "NewCharacterSuccess":
      state.characters.unshift(p.CharInfo);
      showCharacters();
      characterScreen.message("您的角色已成功创建。");
      break;
    case "NewCharacter":
      characterScreen.createFailed(p.Result);
      break;
    case "DeleteCharacterSuccess":
      state.characters = state.characters.filter((c) => c.Index !== p.CharacterIndex);
      showCharacters();
      characterScreen.message("您的角色已成功删除。");
      break;
    case "DeleteCharacter":
      characterScreen.deleteFailed(p.Result);
      break;
    case "StartGame":
      if (p.Result !== 4) {
        status(`进入游戏失败 (${p.Result})`);
        $("character-list")
          .querySelectorAll("button")
          .forEach((b) => (b.disabled = false));
      }
      break;
    case "StartGameDelay":
      status("角色仍在退出中，请稍后重试");
      $("character-list")
        .querySelectorAll("button")
        .forEach((b) => (b.disabled = false));
      break;
    case "StartGameBanned":
      status(`角色被封禁：${p.Reason}`);
      break;
    // The server sends the open to the asker and broadcasts it, and Map.Process broadcasts
    // the close 5000ms later, so both directions arrive as this one packet.
    case "Opendoor":
      world.doors.receive(p);
      break;
    case "MapChanged":
    case "MapInformation":
      gameAudio.clearEffects();
      gameAudio.setMusic(p.Music);
      if (type === "MapChanged" && state.user) { state.landing = 0; resetMotion(state.user, p.Location, p.Direction); updateHud(); }
      world.minimap.setInfo(p);
      // 165 of this pack's maps declare themselves dark, and a map set to Normal follows
      // the server's own clock instead (GameScene.cs:10589).
      world.mapLights = p.Lights;
      world.mapDarkLight = p.MapDarkLight;
      setWeather(p.Weather ?? p.WeatherParticles, true); // the two packets name it differently
      npc.close();
      skills.cancel();
      cancelAttack();
      world.runPointer = null;
      helm.line = null; // the same course, on another chart
      state.lastMovedAt = 0;
      state.mapReady = false;
      state.path = [];
      state.pending = false;
      state.destination = null;
      state.pendingTarget = null;
      state.pickupTarget = false;
      state.moveToken = Symbol();
      state.runBlockedUntil = 0;
      state.nextMove = performance.now() + 400;
      $("map-title").textContent = p.Title;
      worldStatus("正在载入地图…");
      world
        .setMap(p.FileName)
        .then((loaded) => {
          if (!loaded) return;
          state.mapReady = true;
          worldStatus("");
        })
        .catch((error) => worldStatus(error.message));
      break;
    case "UserInformation":
      npc.close();
      skills.reset();
      inventory.reset();
      state.user = { ...p, kind: "player", Armour: 0 };
      skills.render();
      state.maxHP = 1;
      state.maxMP = 1;
      world.user = state.user;
      state.inWorld = true;
      experience.set(p.Experience, p.MaxExperience);
      $("account-screen").hidden = true;
      for (const id of ["world-header", "hud", "chat-panel", "minimap"])
        $(id).hidden = false;
      $("password").value = "";
      updateHud();
      updateInventory();
      break;
    case "UserLocation":
      if (!state.user) break;
      const old = state.user.Location;
      moveObject(state.user, p);
      if (state.pending && old.X === p.Location.X && old.Y === p.Location.Y) {
        if (state.pendingRun) {
          // HumanObject.CanRun: nobody runs with more in the bag than they can carry.
          const load = characterStats.summary();
          if (load && load.current > load.capacity) skills.status("背包超重，跑不动");
          // A server without InstantRun wants one walked step first; learn that and go on.
          if (state.runFromStill && !state.needsRunUp) state.needsRunUp = true;
          else state.runBlockedUntil = performance.now() + 2500;
          state.path = state.mapReady && state.destination ? world.path(state.destination) : [];
        } else state.path = [];
      } else if (old.X !== p.Location.X || old.Y !== p.Location.Y) {
        state.lastMovedAt = performance.now();
        if (state.mapReady && state.pending && state.destination && state.pendingTarget &&
            (state.pendingTarget.X !== p.Location.X || state.pendingTarget.Y !== p.Location.Y))
          state.path = world.path(state.destination);
      }
      // Refused twice where the chart says water: someone is in the way for good.
      if (state.pending && helm.sailing && state.sailedAt?.X === p.Location.X && state.sailedAt.Y === p.Location.Y) {
        if ((state.held = (state.held || 0) + 1) > 2) { helm.anchor(); worldNote("船过不去，停下了"); }
      } else state.held = 0;
      state.pending = false;
      updateHud();
      break;
    case "ObjectPlayer":
    case "ObjectMonster":
    case "ObjectNPC":
    case "ObjectItem":
      world.entities.set(p.ObjectID, {
        ...p,
        kind: {
          ObjectPlayer: "player",
          ObjectMonster: "monster",
          ObjectNPC: "npc",
          ObjectItem: "item",
        }[type],
        // A statue can already be stoned when it comes into view; the spawn packet
        // says so and native reads it before picking the first action.
        stoned: type === "ObjectMonster" && stonedAtSpawn(p),
        // S.ObjectNPC carries no light, and native gives every merchant the same one
        // (Client/MirObjects/NPCObject.cs:69) -- which is what makes a shop visible from
        // across a dark town.
        ...(type === "ObjectNPC" ? { Light: 10 } : {}),
      });
      world.preloadEntity(world.entities.get(p.ObjectID));
      break;
    case "ObjectGold":
      world.entities.set(p.ObjectID, { ...p, kind: "item", Name: `金币 (${p.Gold})`, Image: goldImage(p.Gold) });
      world.preloadEntity(world.entities.get(p.ObjectID));
      break;
    case "ObjectWalk":
    case "ObjectRun":
    case "ObjectTurn": {
      const o = world.entities.get(p.ObjectID);
      if (o) moveObject(o, p);
      break;
    }
    case "ObjectShow":
    case "ObjectHide": {
      // Every monster whose library declares the action, not just the Hydra: 27 have
      // Show and 21 have Hide. World.visibilityFrame drops the action again for the
      // ones that declare neither, the way native's SetAction does.
      const entity = world.entities.get(p.ObjectID);
      if (entity?.kind === "monster") {
        if (type === "ObjectShow") playActorSound(entity, "show");
        world.startVisibility(entity, type === "ObjectShow" ? "Show" : "Hide");
      }
      break;
    }
    case "ObjectHidden": {
      const entity = world.entities.get(p.ObjectID);
      if (entity) entity.Hidden = p.Hidden;
      break;
    }
    case "PlayerUpdate": {
      const player = p.ObjectID === state.user?.ObjectID ? state.user : world.entities.get(p.ObjectID);
      if (player) Object.assign(player, { Weapon: p.Weapon, WeaponEffect: p.WeaponEffect,
        Armour: p.Armour, WingEffect: p.WingEffect, Light: p.Light });
      break;
    }
    case "ObjectRemove":
      npc.remove(p.ObjectID);
      if (state.attackTarget === p.ObjectID) cancelAttack();
      world.entities.delete(p.ObjectID);
      world.removeSpellObject(p.ObjectID);
      world.herbs.delete(p.ObjectID);
      break;
    case "ObjectDeco": world.addHerb(p); break;
    case "SetTimer": case "ExpireTimer":
      if (herbBar.receive(type, p) || herbalPanel.receive(p)) break;
      if (brewBar.receive(type, p)) { apothecary.render(); break; }
      if (apothecary.receive(p, npc.objectID)) { if (npc.objectID) npc.close(); break; }
      if (roast.receive(type, p)) {
        // Meat put on straight from the bag brings the window up as well.
        const fire = type === "SetTimer" && !firePanel.open && world.fireNear(state.user.Location);
        if (fire) firePanel.show(fire.ObjectID);
        firePanel.tick();
      } else firePanel.receive(p);
      break;
    case "ObjectSpell":
      world.addSpellObject(p);
      if (spellObjectSound(p.Spell)) gameAudio.play(spellObjectSound(p.Spell));
      break;
    case "MapEffect":
      if (p.Effect === MINE_EFFECT) {
        world.addSpellEffect(mineHitEffect(p.Value), null, p.Location);
        gameAudio.play(MINE_SOUND);
      }
      break;
    case "ObjectEffect":
      for (const entry of world.addObjectEffect(p, state.user))
        if (entry.sound) gameAudio.play(entry.sound);
      break;
    case "ObjectProjectile": {
      const missile = world.addProjectile(p, state.user);
      if (missile?.sound) gameAudio.play(missile.sound);
      break;
    }
    case "ObjectDied": {
      if (p.ObjectID === state.user?.ObjectID) skills.cancel();
      if (state.attackTarget === p.ObjectID || p.ObjectID === state.user?.ObjectID) cancelAttack();
      const o =
        p.ObjectID === state.user?.ObjectID
          ? state.user
          : world.entities.get(p.ObjectID);
      if (o) {
        if (!o.Dead) {
          playActorSound(o, "die");
          o.diedAt = performance.now();
          o.deathPlaybackAt = null;
        }
        o.Dead = true;
        o.Location = p.Location || o.Location;
      }
      break;
    }
    case "Death": {
      skills.cancel();
      cancelAttack();
      if (state.user) {
        if (!state.user.Dead) {
          playActorSound(state.user, "die");
          state.user.diedAt = performance.now();
          state.user.deathPlaybackAt = null;
        }
        state.user.Dead = true;
        state.user.Location = p.Location || state.user.Location;
      }
      break;
    }
    case "Revived":
      if (state.user) { state.user.Dead = false; state.user.diedAt = null; state.user.deathPlaybackAt = null; }
      gameAudio.play(REVIVE_SOUND);
      break;
    case "ObjectRevived": {
      const o = p.ObjectID === state.user?.ObjectID ? state.user : world.entities.get(p.ObjectID);
      if (o) { o.Dead = false; o.diedAt = null; o.deathPlaybackAt = null;
        o.reviveStartedAt = performance.now(); }
      if (p.Effect && audible(o, state.user)) gameAudio.play(REVIVE_SOUND);
      break;
    }
    case "ObjectAttack": {
      const o = world.entities.get(p.ObjectID);
      if (o) {
        o.Direction = p.Direction;
        world.finishRousing(o);
        if (beginAttackAnimation(o, performance.now(), attackAction(o, p.Type))) {
          playAttack(o, p.Type, false);
          world.breatheFire(o);
          const art = o.kind === "player" && audible(o, state.user) ? swingSound(p.Spell, o.Gender) : null;
          if (art !== null) gameAudio.play(art);
        }
      }
      break;
    }
    // S.ObjectRangeAttack was dropped entirely; native queues AttackRange1..3 from its
    // own Type (Client/MirScenes/GameScene.cs:5143-5165).
    case "ObjectRangeAttack": {
      const o = world.entities.get(p.ObjectID);
      if (o) {
        o.Direction = p.Direction;
        if (beginAttackAnimation(o, performance.now(), rangeAttackAction(o, p.Type)))
          playAttack(o, p.Type, true);
        const missile = world.addMonsterProjectile(o, p.TargetID, state.user);
        if (missile?.sound && audible(o, state.user)) playLater(missile.sound, missile.delay);
      }
      break;
    }
    case "PlayerInspect":
      inspect.receive(p);
      break;
    // 1.76 says 红名 (PKPoints >= 200), 灰名 (BrownTime) and the sides of a guild war in the
    // colour of a name, and the colour can change while the player is standing there.
    case "ColourChanged":
      if (state.user) state.user.NameColour = p.NameColour;
      break;
    case "ObjectColourChanged": {
      const recoloured = world.entities.get(p.ObjectID);
      if (recoloured) recoloured.NameColour = p.NameColour;
      break;
    }
    case "ObjectName": {
      const renamed = world.entities.get(p.ObjectID);
      // The label is built once and cached by object id, so a new name needs the old label
      // thrown away rather than edited.
      if (renamed && typeof p.Name === "string") { renamed.Name = p.Name; world.forgetLabel(p.ObjectID); }
      break;
    }
    // Native plays Effect(Magic2, 1890, 10, ...) on the object that levelled
    // (GameScene.cs:5186); ours reuses the existing spell-effect layer.
    case "ObjectLeveled": {
      const levelled = p.ObjectID === state.user?.ObjectID ? state.user : world.entities.get(p.ObjectID);
      if (levelled?.Location) {
        world.addSpellEffect(["Magic2", 1180, 16, 2500], levelled.ObjectID, levelled.Location);
        gameAudio.play(10156); // SoundList.LevelUp
      }
      break;
    }
    // 困魔咒 (TrapHexagon). The server refuses to move a trapped player and says so only
    // through this packet, so without it the client looks broken rather than trapped.
    case "InTrapRock":
      state.trapped = !!p.Trapped;
      if (state.trapped) { state.path = []; state.destination = null; world.runPointer = null; }
      $("skill-status").textContent = state.trapped ? "被困魔咒困住了，先打破它" : "";
      break;
    // 公告. Settings.Notice is only sent when it changed since the last logout.
    case "UpdateNotice":
      if (p.Notice?.Message) addMessage(p.Notice.Message, 2);
      break;
    // The weapon that came back from 修炼 carries its new stats here, and nothing else
    // reports them: RefreshItem is not sent for it.
    case "ItemUpgraded":
      if (p.Item && state.user) {
        const slot = state.user.Inventory.findIndex((item) => item?.UniqueID === p.Item.UniqueID);
        if (slot >= 0) state.user.Inventory[slot] = p.Item;
        updateInventory();
      }
      break;
    // 攻杀剑术 armed by the server's own roll, and 烈火剑法 confirmed after it took the mana.
    case "SpellToggle":
      swordArts.receive(p, state.user?.ObjectID);
      break;
    // 野蛮冲撞. Without these the server moves the player and this client does not, which
    // is a desynchronised position rather than a missing animation.
    case "UserDash":
    case "UserDashFail":
      if (state.user && p.Location) {
        // The same slide every other move uses, so the dash reads as travel rather than a
        // jump -- the server sends one packet per cell crossed.
        dash(state.user, p);
        if (state.user.leap) { state.pending = false; state.nextMove = state.landing = performance.now() + state.user.moveDuration; }
        state.path = []; state.destination = null;
        world.runPointer = null;
        state.lastMovedAt = performance.now();
      }
      break;
    case "ObjectDash":
    case "ObjectDashFail": {
      const dashing = world.entities.get(p.ObjectID);
      if (dashing && p.Location) dash(dashing, p);
      break;
    }
    case "ObjectHarvest": {
      const object = p.ObjectID === state.user?.ObjectID ? state.user : world.entities.get(p.ObjectID);
      if (object) {
        object.Direction = p.Direction; object.Location = p.Location;
        object.harvestStartedAt = performance.now(); object.harvestUntil = object.harvestStartedAt + 600;
      }
      break;
    }
    case "ObjectHarvested": {
      const object = world.entities.get(p.ObjectID);
      if (object) { object.Harvested = true; object.Dead = true; object.Direction = p.Direction; object.Location = p.Location; }
      break;
    }
    // The server tells the victim with Struck and everyone else with ObjectStruck
    // (HumanObject.cs:7214), and Broadcast excludes the sender -- so without this case
    // your own character is the one actor in the world that never flinches.
    case "Struck":
    case "ObjectStruck": {
      const object = type === "Struck" ? state.user
        : p.ObjectID === state.user?.ObjectID ? state.user : world.entities.get(p.ObjectID);
      if (object) {
        object.struckUntil = performance.now() + 180;
        object.struckStartedAt = performance.now();
      }
      playActorSound(object, "struck");
      const attacker = p.AttackerID === state.user?.ObjectID ? state.user : world.entities.get(p.AttackerID);
      const hit = weaponHitSound(attacker);
      if (hit !== null && audible(object, state.user)) gameAudio.play(hit);
      break;
    }
    // Poison arrives the same way, one packet to the poisoned player and one to the
    // onlookers (HumanObject.cs:729). world.js already tints and draws the dots from
    // e.Poison; nothing was ever setting it.
    case "Poisoned":
      if (state.user) state.user.Poison = p.Poison;
      break;
    case "ObjectPoisoned": {
      const object = p.ObjectID === state.user?.ObjectID ? state.user : world.entities.get(p.ObjectID);
      if (object) object.Poison = p.Poison;
      break;
    }
    // A push is a position change the client did not ask for -- a shoulder dash, or a
    // monster shoving another out of its way (MonsterObject.cs:1068). Ignoring it leaves
    // the browser drawing the actor where it used to be, and for the local player that
    // means every later step is computed from the wrong cell.
    case "Pushed":
    case "ObjectPushed": {
      const object = type === "Pushed" ? state.user
        : p.ObjectID === state.user?.ObjectID ? state.user : world.entities.get(p.ObjectID);
      if (!object) break;
      moveObject(object, p);
      object.pushedUntil = performance.now() + (object.moveDuration || 0);
      if (object === state.user) {
        state.path = [];
        state.pending = false;
        updateHud();
      }
      break;
    }
    case "ObjectHealth": {
      const object = world.entities.get(p.ObjectID);
      if (object) { object.healthPercent = Math.max(0, Math.min(100, p.Percent)); object.healthUntil = performance.now() + p.Expire * 1000; }
      break;
    }
    case "DamageIndicator":
      world.addDamage(p);
      break;
    case "NewMagic":
    case "RemoveMagic":
    case "MagicLeveled":
    case "MagicDelay":
    case "MagicCast":
    case "Magic":
      skills.receive(type, p);
      if (type === "Magic") playCastSounds(state.user, p);
      break;
    case "ObjectMagic": {
      if (p.ObjectID === state.user?.ObjectID && !p.SelfBroadcast) break;
      const caster = p.ObjectID === state.user?.ObjectID ? state.user : world.entities.get(p.ObjectID);
      if (caster && p.Cast) { caster.castStartedAt = performance.now(); caster.castUntil = caster.castStartedAt + 600; }
      // S.Magic already sounded the player's own.
      if (caster && caster !== state.user && audible(caster, state.user)) playCastSounds(caster, p);
      if (p.Cast) { world.showCastSpell(p.Spell, caster); world.showSpell(p.Spell, p.TargetID, p.Target); }
      break;
    }
    case "HealthChanged":
      if (state.user) {
        state.user.HP = p.HP;
        state.user.MP = p.MP;
        updateHud();
      }
      break;
    // S.GainExperience is a delta and S.LevelChanged a whole new pair
    // (Client/MirScenes/GameScene.cs:3836-3856).
    case "GainExperience":
      experience.gain(p.Amount);
      break;
    case "LevelChanged":
      if (state.user) state.user.Level = p.Level;
      experience.set(p.Experience, p.MaxExperience);
      updateHud();
      break;
    // The growth table the stat panel starts from, and the buffs that move it afterwards.
    case "BaseStatsInfo":
    case "AddBuff":
    case "RemoveBuff":
      characterStats.receive(type, p);
      buffBar.receive(type, p);
      meal.render();
      break;
    // A paused buff keeps its stats (UserObject.RefreshBuffs), so only the strip cares.
    case "PauseBuff":
      buffBar.receive(type, p);
      break;
    case "MentorUpdate":
    case "MentorRequest":
    case "LoverUpdate":
    case "MarriageRequest":
    case "DivorceRequest":
      relations.receive(type, p);
      break;
    case "NewItemInfo":
      if (p.Info) {
        state.items.set(p.Info.Index, p.Info);
        updateInventory();
        shop.receive(type, p);
      }
      break;
    case "GainedItem":
      if (state.user && p.Item) {
        gainItem(p.Item);
        gameAudio.play(itemGainSound(state.items.get(p.Item.ItemIndex)));
        updateInventory();
      }
      shop.receive(type, p);
      break;
    case "DeleteItem":
    case "MoveItem":
    case "EquipItem":
    case "RemoveItem":
    case "UseItem":
    case "RefreshItem":
    case "DuraChanged":
    case "DropItem":
    case "SplitItem":
    case "SplitItem1":
    case "SellItem":
    case "ItemRepaired": {
      const used = type === "UseItem" ? state.user?.Inventory?.find((item) => item?.UniqueID === p.UniqueID) : null;
      const sound = used ? itemUseSound(p, state.items.get(used.ItemIndex)) : null;
      inventory.receive(type, p);
      trade.receive(type, p);
      firePanel.render();
      // HumanObject.ProcessItems empties an expired vault slot and announces it with nothing
      // but S.DeleteItem, so the vault copy has to see it too or it keeps offering an item
      // that no longer exists. The other packets here never touch the vault.
      storage.receive(type, p);
      if (sound !== null) gameAudio.play(sound);
      break;
    }
    // S.RepairItem only unlocks the request; S.ItemRepaired carries the restored durability.
    case "RepairItem": trade.receive(type, p); break;
    case "GainedGold":
      if (state.user) {
        state.user.Gold += p.Gold;
        if (p.Gold > 0) gameAudio.play(10106);
        updateInventory();
      }
      break;
    case "LoseGold":
      if (state.user) {
        state.user.Gold -= p.Gold;
        updateInventory();
      }
      // The receipt for a gold offer during a trade -- the server takes the gold out of the
      // account when the offer is made, and says nothing else about the offer's own total.
      playerTrade.receive(type, p);
      break;
    case "Chat":
      addMessage(p.Message, p.Type);
      if (p.Type === 3 && / 已获得$/.test(p.Message)) { // HumanObject.GainFound
        $("messages").lastChild.classList.add("found");
        world.addFound(p.Message);
      }
      if (p.Type === 3) { firePanel.hear(p.Message); apothecary.hear(p.Message); }
      $("chat-status").textContent = "";
      break;
    case "ObjectChat": {
      addMessage(p.Text, p.Type);
      const actor = p.ObjectID === state.user?.ObjectID ? state.user : world.entities.get(p.ObjectID);
      if (actor) { actor.chatText = p.Text; actor.chatUntil = performance.now() + 5000; }
      $("chat-status").textContent = "";
      break;
    }
    case "SendOutputMessage":
      addMessage(p.Message, 2);
      $("chat-status").textContent = "";
      break;
    case "KeepAlive":
      $("latency").textContent =
        `${Math.max(0, Date.now() - Number(p.Time))} ms`;
      break;
    case "LogOutSuccess":
      setWeather(0, true);
      state.characters = p.Characters || state.characters;
      leaveWorld();
      showCharacters();
      break;
    case "Disconnect":
      status("服务端断开了连接");
      break;
    default:
      if (!unhandledPackets.has(type)) {
        unhandledPackets.add(type);
        console.log(`[unhandled] ${type}`);
      }
      break;
  }
  revive.update(state.user);
}
function showCharacters() {
  gameAudio.setMusic(SELECT_MUSIC);
  $("register-form").hidden = true;
  $("login-form").hidden = true;
  $("characters").hidden = false;
  characterScreen.reset(state.characters.length);
  $("character-list").replaceChildren();
  for (const character of state.characters) {
    const row = document.createElement("div");
    row.className = "character-row";
    const button = document.createElement("button");
    button.type = "button";
    button.className = "character";
    const text = document.createElement("div"),
      name = document.createElement("strong"),
      detail = document.createElement("small");
    name.textContent = character.Name;
    detail.textContent = `${CLASS_NAMES[character.Class] || "角色"} · 等级 ${character.Level}`;
    text.append(name, detail);
    button.append(text);
    button.onclick = () => {
      $("character-list")
        .querySelectorAll("button")
        .forEach((b) => (b.disabled = true));
      send("StartGame", { CharacterIndex: character.Index });
    };
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "character-delete";
    remove.textContent = "删除";
    remove.title = `删除 ${character.Name}`;
    remove.onclick = () => characterScreen.openDelete(character);
    row.append(button, remove);
    $("character-list").append(row);
  }
  if (!state.characters.length) {
    const empty = document.createElement("p");
    empty.textContent = "该账号暂无角色";
    $("character-list").append(empty);
  }
}
function addMessage(message, type = 0) {
  const line = document.createElement("p");
  line.textContent = message;
  line.dataset.chatType = type;
  $("messages").append(line);
  while ($("messages").children.length > 100) $("messages").firstChild.remove();
  $("messages").scrollTop = $("messages").scrollHeight;
}
function updateHud() {
  const u = state.user;
  if (!u) return;
  characterStats.render();
  $("player-name").textContent = u.Name;
  $("player-level").textContent =
    `${CLASS_NAMES[u.Class] || ""} · ${u.Level}`;
  $("coordinates").textContent = `${u.Location.X}, ${u.Location.Y}`;
  state.maxHP = Math.max(state.maxHP || 1, u.HP);
  state.maxMP = Math.max(state.maxMP || 1, u.MP);
  vitals.update(u, state.maxHP, state.maxMP);
  updateWeight();
}
// Equipment carries BagWeight and every item carries weight, so the bar moves on stat
// changes and on inventory changes alike.
function updateWeight() {
  const summary = characterStats.summary();
  weight.update(summary);
  // The same pass that totals the bag also says how far the character lights the ground,
  // because both come from the equipment the server never re-describes to its own player.
  if (state.user && summary) state.user.Light = summary.light;
  $("hud-gold").textContent = Number(state.user?.Gold || 0).toLocaleString();
}
function gainItem(item) {
  addInventoryItem(state.user.Inventory, item, state.items.get(item.ItemIndex));
}
function updateInventory() {
  // Equipment carries most of a character's stats, and a broken or repaired item changes them
  // too, so every item packet that lands here has to reach the stat panel as well.
  characterStats.render();
  updateWeight();
  if (shop.goods) shop.details();
  craft.refresh();
  trade.refresh();
  playerTrade.render();
  refine.refresh();
  storage.refresh();
  guild.render();
  firePanel.render();
  inventory.render();
}
function cancelAttack() {
  state.turnPoint = null;
  world.walkPointer = null;
  world.attackInput.reset();
  if (state.attackTarget != null) state.path = [];
  state.attackTarget = null;
  state.queuedAttack = false;
  state.mining = null;
  state.felling = null; state.herb = null;
}
const weaponInfo = () => state.items.get(state.user?.Equipment?.[0]?.ItemIndex);
/// <summary>Whether what is in hand works on what is ahead: a pickaxe on rock, an axe on a tree.</summary>
function digs(direction) {
  return holdsPickaxe(state.user, weaponInfo()) ? world.wallAhead(direction) : holdsAxe(state.user, weaponInfo()) && world.treeAhead(direction);
}
// Remembers the wall being dug and the cell it is dug from, so being moved ends it.
// How many cells a run covers: HumanObject.Run.
function stride() {
  return world.afloat() || state.user.RidingMount || (state.user.Sprint && !state.user.Sneaking) ? 3 : 2;
}
function startMining(point) {
  const user = state.user, direction = directionTo(user.Location, point);
  const can = direction >= 0 && !world.afloat() && digs(direction);
  state.mining = can ? { direction, X: user.Location.X, Y: user.Location.Y } : null;
  return can;
}
function mine() {
  const user = state.user, { direction, X, Y } = state.mining;
  if (user.Location.X !== X || user.Location.Y !== Y || !digs(direction)) { state.mining = null; return; }
  const now = performance.now();
  if (now < (state.nextAttack || 0)) return;
  // Only a swing without a skill digs (HumanObject.Attack).
  send("Attack", { Direction: direction, Spell: 0 });
  gameAudio.play(10052);
  user.Direction = direction;
  user.attackStartedAt = now;
  user.attackAction = "Mine";
  state.nextAttack = now + mineInterval(user.Level);
  state.nextMove = now + 570;
}
/// <summary>One stride of a sprint, or a leap, towards the pointer or the arrow keys held.</summary>
function stepLightly() {
  const user = state.user, arrow = (plus, minus) => Number(keys.has(plus)) - Number(keys.has(minus));
  const dx = arrow("arrowright", "arrowleft"), dy = arrow("arrowdown", "arrowup");
  const { direction, cells } = aim(user, dx || dy ? { X: user.Location.X + dx * 6, Y: user.Location.Y + dy * 6 } : world.hoverCell());
  if (footwork.held.art === "leap") {
    footwork.release(); // one press, one leap
    footwork.leap(direction, cells);
    state.nextMove = performance.now() + 400;
    return;
  }
  if (cells < 2 && !dx && !dy) return; // there already
  // Round a corner rather than against it.
  let way = [], heading = direction;
  for (const side of [0, 1, 7]) {
    heading = (direction + side) % 8;
    way = world.straightPath(heading, side && cells <= STRIDE ? 1 : Math.min(STRIDE, cells));
    const shut = way.findIndex((cell) => !world.doors.check(cell.X, cell.Y));
    if (shut >= 0) way = way.slice(0, shut);
    if (way.length) break;
  }
  if (!way.length) return;
  footwork.sprint(heading, way.length);
  state.sprinting = true; state.pending = true; state.pendingRun = false;
  const token = Symbol();
  state.moveToken = token;
  setTimeout(() => { if (state.moveToken === token) state.pending = false; }, 1500);
  // The server spends a whole stride's time on a short one too.
  state.nextMove = performance.now() + STRIDE_TIME;
}
function queueAttack() {
  skills.cancel();
  state.queuedAttack = true;
  state.path = [];
  world.runPointer = null;
}
function harvest(direction) {
  if (!state.user || !state.mapReady || state.user.Dead || state.user.RidingMount || state.pending || performance.now() < state.nextMove) return;
  skills.cancel();
  state.path = []; state.destination = null; state.pickupTarget = false;
  state.attackTarget = null; state.queuedAttack = false;
  world.walkPointer = null; world.runPointer = null;
  const facing = direction >= 0 ? direction : state.user.Direction;
  if (!send("Harvest", { Direction: facing })) return;
  state.user.Direction = facing;
  state.user.attackStartedAt = null; state.user.castUntil = 0;
  state.user.harvestStartedAt = performance.now();
  state.user.harvestUntil = state.user.harvestStartedAt + 600;
  state.nextMove = state.user.harvestStartedAt + MOVE_INTERVAL;
}
function attack(direction = state.user?.Direction) {
  if (
    !state.user ||
    !state.mapReady ||
    state.user.Dead ||
    state.pending || performance.now() < state.nextMove ||
    performance.now() < (state.nextAttack || 0)
  )
    return;
  state.path = [];
  world.runPointer = null;
  const d = direction >= 0 ? direction : state.user.Direction;
  // HumanObject.Attack re-checks the skill and quietly degrades the swing when it will not
  // allow it, so a spell that does not apply costs nothing but the byte.
  const spell = swordArts.spellFor(d);
  send("Attack", { Direction: d, Spell: spell });
  if (spell) swordArts.spent(spell);
  gameAudio.play(state.user.Weapon >= 0 ? 10052 : 10056);
  const art = swingSound(spell, state.user.Gender);
  if (art !== null) gameAudio.play(art);
  state.user.Direction = d;
  state.user.attackStartedAt = performance.now();
  state.user.attackAction = playerAttackAction(world.attackInput.shift, state.attackTarget != null);
  state.nextAttack = performance.now() + 650;
  state.nextMove = performance.now() + 570;
  state.queuedAttack = false;
}
$("login-form").onsubmit = (e) => {
  e.preventDefault();
  if (!state.ready || state.loginBusy) return;
  setBusy(true);
  status("");
  send("Login", {
    AccountID: $("account").value.trim(),
    Password: $("password").value,
  });
};
$("open-register").onclick = () => { $("login-form").hidden = true; $("register-form").hidden = false; $("register-account").focus(); };
$("cancel-register").onclick = () => { $("register-form").hidden = true; $("login-form").hidden = false; };
$("register-form").onsubmit = (event) => {
  event.preventDefault();
  try {
    const data = registrationData({AccountID:$("register-account").value.trim(), Password:$("register-password").value,
      Confirm:$("register-confirm").value, EMailAddress:$("register-email").value.trim(), UserName:$("register-name").value.trim(),
      BirthDate:$("register-birth").value, SecretQuestion:$("register-question").value.trim(), SecretAnswer:$("register-answer").value.trim()});
    $("register-status").textContent = "正在创建账号…"; $("register").disabled = true;
    // Kept so the reply can name the account on the login screen; the reply carries a
    // result code and nothing else.
    state.registeredAccount = data.AccountID;
    if (!send("NewAccount", data)) throw new Error("连接已断开");
  } catch (error) { $("register").disabled = false; $("register-status").textContent = error.message; }
};
$("login-form").addEventListener("keydown", (e) => {
  if (e.key !== "Enter" || e.isComposing || e.keyCode === 229 || e.repeat) return;
  if (e.target !== $("account") && e.target !== $("password")) return;
  e.preventDefault();
  if (state.ready && !state.loginBusy) $("login-form").requestSubmit($("login"));
});
$("show-password").onclick = () => {
  const shown = $("password").type === "password";
  $("password").type = shown ? "text" : "password";
  $("show-password").setAttribute(
    "aria-label",
    shown ? "隐藏密码" : "显示密码",
  );
  $("show-password").title = shown ? "隐藏密码" : "显示密码";
  $("show-password").innerHTML =
    `<i data-lucide="${shown ? "eye-off" : "eye"}"></i>`;
  createIcons({ icons });
};
$("back-login").onclick = () => { $("door-frame").src = "/assets/frame?library=ChrSel&index=0"; gameAudio.setMusic(INTRO_MUSIC); state.socket.close(); };
$("logout").onclick = () => {
  cancelAttack();
  state.path = [];
  send("LogOut");
};
$("exit-account").onclick = () => { cancelAttack(); state.path=[]; state.socket.close(); };
$("open-inventory").onclick = () => {
  $("inventory").hidden = !$("inventory").hidden;
};
function showCharacterTab(name) {
  const stats = name !== "equipment";
  $("equipment-grid").hidden = stats;
  $("character-stats").hidden = !stats;
  for (const tab of ["equipment", "stats", "more"])
    $(`tab-${tab}`).setAttribute("aria-selected", String(tab === name));
  $("character-stats").classList.toggle("second", name === "more");
  $("character-stats").setAttribute("aria-labelledby", name === "more" ? "tab-more" : "tab-stats");
  characterStats.second = name === "more";
  if (stats) { characterStats.render(); meal.render(); } else inventory.render();
}
$("tab-equipment").onclick = () => showCharacterTab("equipment");
$("tab-stats").onclick = () => showCharacterTab("stats");
$("tab-more").onclick = () => showCharacterTab("more");
// The skills are a window of their own, on the same frame: going from page to page swaps one for the other.
$("tab-skills").onclick = () => {
  $("equipment").hidden = true;
  $("skills-panel").hidden = false;
  skills.render();
};
for (const tab of document.querySelectorAll("#skills-panel [data-tab]"))
  tab.onclick = () => {
    $("skills-panel").hidden = true;
    $("equipment").hidden = false;
    showCharacterTab(tab.dataset.tab);
  };
$("open-equipment").onclick = () => {
  $("equipment").hidden = !$("equipment").hidden;
  inventory.render();
  characterStats.render();
  meal.render();
};
// The mark of a meal opens the page that says more about it.
$("buff-bar").onclick = (event) => {
  if (!event.target.closest(".meal")) return;
  $("equipment").hidden = false;
  showCharacterTab("stats");
};
$("open-skills").onclick = () => {
  $("skills-panel").hidden = !$("skills-panel").hidden;
  skills.render();
};
$("close-skills").onclick = () => { $("skills-panel").hidden = true; };
// The two panels share a place on screen, so opening one closes the other.
$("open-guild").onclick = () => guild.toggle();
$("open-group").onclick = () => { relations.close(); group.toggle(); };
$("open-herbal").onclick = () => herbalPanel.toggle();
$("open-relations").onclick = () => { $("group-panel").hidden = true; relations.toggle(); };
$("relation-close").onclick = () => relations.close();
$("mentor-add").onclick = () => relations.addMentor($("mentor-name").value);
$("mentor-name").addEventListener("keydown", (event) => {
  if (event.key === "Enter") { event.preventDefault(); relations.addMentor($("mentor-name").value); }
});
$("mentor-cancel").onclick = () => relations.cancelMentor();
$("mentor-allow").onclick = () => relations.toggleMentor();
$("marry").onclick = () => relations.propose();
$("divorce").onclick = () => relations.divorce();
$("marriage-allow").onclick = () => relations.toggleMarriage();
$("relation-accept").onclick = () => relations.answer(true);
$("relation-decline").onclick = () => relations.answer(false);
$("group-close").onclick = () => { $("group-panel").hidden = true; };
$("group-add").onclick = () => group.invite($("group-name").value);
$("group-name").addEventListener("keydown", (event) => {
  if (event.key === "Enter") { event.preventDefault(); group.invite($("group-name").value); }
});
$("group-allow").onclick = () => group.setAllow(!group.allow);
$("group-accept").onclick = () => group.answer(true);
$("group-decline").onclick = () => group.answer(false);
// C.TradeRequest names nobody: the server trades with whoever is standing on the cell the
// player faces, so this is "ask the person in front of me".
$("start-trade").onclick = () => playerTrade.invite();
// C.Inspect does name its target, so this picks the player on the cell the character faces --
// the same "the person in front of me" the trade button means, made explicit.
$("inspect-player").onclick = () => {
  const user = state.user;
  if (!user?.Location) return;
  const [dx, dy] = directions[user.Direction] || [0, 0];
  const ahead = { X: user.Location.X + dx, Y: user.Location.Y + dy };
  const who = [...world.entities.values()].find((e) => e.kind === "player" && !e.Dead &&
    e.Location?.X === ahead.X && e.Location?.Y === ahead.Y);
  if (!who) { $("chat-status").textContent = "面前没有人"; return; }
  inspect.request(who.ObjectID);
};
$("trade-accept").onclick = () => playerTrade.answer(true);
$("trade-decline").onclick = () => playerTrade.answer(false);
$("trade-add-gold").onclick = () => playerTrade.addGold($("trade-gold").value);
$("trade-lock").onclick = () => (playerTrade.locked ? playerTrade.unlock() : playerTrade.lock());
$("trade-cancel").onclick = () => playerTrade.cancel();
$("trade-close").onclick = () => playerTrade.cancel();
$("refine-close").onclick = () => refine.close();
$("close-inventory").onclick = () => {
  $("inventory").hidden = true;
  if ($("equipment").hidden) inventory.hideDetails();
};
$("close-equipment").onclick = () => {
  $("equipment").hidden = true;
  if ($("inventory").hidden) inventory.hideDetails();
};
$("toggle-chat").onclick = () => {
  $("chat-panel").hidden = !$("chat-panel").hidden;
  if (!$("chat-panel").hidden) $("chat").focus();
};
const nameToggle = $("name-toggle");
nameToggle.setAttribute("aria-pressed", String(world.nameView));
nameToggle.onclick = () => {
  world.nameView = !world.nameView;
  localStorage.setItem("crystal-name-view", String(world.nameView));
  nameToggle.setAttribute("aria-pressed", String(world.nameView));
};
const chatHistory = new ChatHistory();
$("chat-form").onsubmit = (e) => {
  e.preventDefault();
  // Enter on an empty line goes back to the game, as it came from there.
  if (!$("chat").value.trim()) { $("chat").value = ""; $("chat").blur(); return; }
  try {
    const command = chatCommand($("chat").value, state.inWorld && state.ready && state.socket?.readyState === WebSocket.OPEN);
    if (!command) return;
    if (!send("Chat", command)) throw new Error("连接已断开，消息未发送");
    chatHistory.add($("chat").value);
    $("chat").value = "";
    $("chat").blur(); // one line, then back to the game
    $("chat-status").textContent = "已提交";
  } catch (error) { $("chat-status").textContent = error.message; }
};
$("chat").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.isComposing && e.keyCode !== 229) {
    e.preventDefault(); e.stopPropagation();
    if (!e.repeat) $("chat-form").requestSubmit();
  }
  if (e.key === "Escape") { e.preventDefault(); $("chat").blur(); }
  // While an input method is composing, the arrows belong to its list of candidates.
  if ((e.key === "ArrowUp" || e.key === "ArrowDown") && !e.isComposing && e.keyCode !== 229) {
    e.preventDefault();
    const line = chatHistory.move(e.key === "ArrowUp" ? -1 : 1, $("chat").value);
    if (line !== null) { $("chat").value = line; $("chat").setSelectionRange(line.length, line.length); }
  }
});
const sceneryStyle = $("scenery-style");
sceneryStyle.value = localStorage.getItem("crystal-scenery") === "classic" ? "classic" : "new";
world.classicScenery = sceneryStyle.value === "classic";
sceneryStyle.onchange = () => { localStorage.setItem("crystal-scenery", sceneryStyle.value); sceneryStyle.blur(); world.classicScenery = sceneryStyle.value === "classic"; };
const uiSize = $("ui-size");
uiSize.value = localStorage.getItem("crystal-ui-size") || "0";
if (!uiSize.value) uiSize.value = "0";
function applyUiScale() {
  const ui = uiScale(innerWidth, innerHeight, Number(uiSize.value));
  document.documentElement.style.setProperty("--ui", String(ui));
  world.setUiScale(ui);
}
uiSize.onchange = () => { localStorage.setItem("crystal-ui-size", uiSize.value); uiSize.blur(); applyUiScale(); };
window.addEventListener("resize", applyUiScale);
applyUiScale();
for (const id of ["skills-panel", "inventory", "equipment", "map-panel", "npc-panel", "trade-window", "refine-panel",
  "group-panel", "relation-panel", "guild-panel", "inspect-panel", "fire-panel", "herbal-panel", "brew-panel"]) makeDraggable($(id));
const keys = new Set();
// The skill key being held, by its physical key: letting go of Shift first changes e.key.
let heldSkill = null;
window.addEventListener("keydown", (e) => {
  if (["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName) || !state.inWorld)
    return;
  const key = e.key.toLowerCase();
  // Ctrl+H and Ctrl+A, as in the native client.
  if ((key === "h" || key === "a") && e.ctrlKey && !e.altKey && !e.metaKey) {
    e.preventDefault();
    if (!e.repeat) (key === "h" ? attackMode : petMode).next();
    return;
  }
  if (["shift", "alt"].includes(key) && !e.repeat) {
    e.preventDefault();
    const pointer = world.attackInput.pointer, held = world.attackInput.held;
    const shift = key === "shift" || world.attackInput.shift, alt = key === "alt" || world.attackInput.alt;
    cancelAttack(); skills.cancel();
    state.path = []; state.destination = null; state.pickupTarget = false;
    world.attackInput.pointer = pointer; world.attackInput.held = held; world.attackInput.shift = shift; world.attackInput.alt = alt;
  }
  const slot = slotForKey(e);
  const art = footwork.on(slot);
  if (art) {
    e.preventDefault();
    if (!e.repeat) { cancelAttack(); skills.cancel(); state.path = []; state.destination = null; footwork.held = { art, code: e.code }; }
    return;
  }
  // A skill put on I, C, K, M or a digit takes that key over from the panel or the belt.
  if (slot && (e.repeat ? heldSkill?.code === e.code : skills.hotkey(slot))) {
    e.preventDefault();
    if (!e.repeat) heldSkill = { code: e.code, slot };
    return;
  }
  if (
    [
      "arrowup",
      "arrowdown",
      "arrowleft",
      "arrowright",
      "shift",
      " ",
    ].includes(key)
  ) {
    e.preventDefault();
    keys.add(key);
  }
  if (["arrowup", "arrowdown", "arrowleft", "arrowright"].includes(key)) { cancelAttack(); skills.cancel(); }
  if (key === " " && world.afloat()) { if (!e.repeat) anchor(); return; }
  if (key === " " && !(e.repeat ? roast.active || herbBar.active || brewBar.active : roast.press() || herbBar.press() || brewBar.press())) queueAttack();
  if (key === "i") $("open-inventory").click();
  if (key === "c") $("open-equipment").click();
  if (key === "k") $("open-skills").click();
  if (key === "m" && !e.repeat) world.minimap.toggle();
  if (key === "tab") { e.preventDefault(); if (!e.repeat) $("radar-toggle").click(); }
  if (/^[1-6]$/.test(key) && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
    e.preventDefault(); inventory.activate({ grid: "bag", index: Number(key) - 1 });
  }
  if (key === "enter") {
    e.preventDefault();
    $("chat-panel").hidden = false;
    $("chat").focus();
  }
  if (key === "escape") {
    world.minimap.panel.hidden = true;
    npc.close();
    skills.cancel(); skills.unlock(); $("skills-panel").hidden = true;
    cancelAttack();
    world.runPointer = null;
    state.path = [];
    $("inventory").hidden = true;
    $("equipment").hidden = true;
    relations.close(); herbalPanel.close(); apothecary.close();
    inventory.hideDetails();
  }
});
window.addEventListener("keyup", (e) => {
  keys.delete(e.key.toLowerCase());
  // macOS sends no keyup for a letter released while Cmd is down.
  if (e.code === heldSkill?.code || e.key === "Meta") heldSkill = null;
  if (footwork.held?.art === "sprint" && (e.code === footwork.held.code || e.key === "Meta")) footwork.release(); // a leap waits for the step before it
  if (e.key === "Shift") world.attackInput.shift = false;
  if (e.key === "Alt") world.attackInput.alt = false;
});
window.addEventListener("focusin", (e) => {
  if (["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName)) {
    skills.cancel();
    cancelAttack();
    keys.clear(); heldSkill = null; footwork.release();
    state.path = [];
    world.runPointer = null;
  }
});
window.addEventListener("blur", () => {
  skills.cancel();
  cancelAttack();
  keys.clear(); heldSkill = null; footwork.release();
  state.path = [];
});
setInterval(() => {
  if (state.ready) send("KeepAlive", { Time: Date.now() });
}, 5000);
setInterval(() => {
  const interlocutor = world.entities.get(npc.objectID);
  world.selectedID = state.attackTarget;
  npc.checkRange(state.user, interlocutor);
  if (state.inWorld && state.mapReady && !state.user.Dead && performance.now() < (state.landing || 0)) {
    if (heldSkill) skills.repeat(heldSkill.slot);
    if (skills.due(true)) skills.process();
    return;
  }
  if (
    !state.inWorld ||
    !state.mapReady ||
    state.pending ||
    performance.now() < state.nextMove ||
    state.user.Dead
  )
    return;
  if (world.aboard()) { state.path = []; state.destination = null; return; }
  state.sprinting = false;
  if (footwork.held && !state.trapped) {
    // A skill comes between two strides. One held down takes turns with them, or nobody would get anywhere.
    if (heldSkill && !state.castLast) skills.repeat(heldSkill.slot);
    state.castLast = skills.due();
    if (state.castLast) skills.process(); else stepLightly();
    return;
  }
  let dx =
      Number(keys.has("arrowright")) -
      Number(keys.has("arrowleft")),
    dy =
      Number(keys.has("arrowdown")) -
      Number(keys.has("arrowup"));
  let target;
  let running = state.running;
  if (world.attackInput.harvestTarget) {
    harvest(directionTo(state.user.Location, world.pointerCell(world.attackInput.harvestTarget)));
    return;
  }
  if (world.attackInput.target) {
    const point = world.pointerCell(world.attackInput.target);
    state.path = []; state.destination = null; state.pickupTarget = false;
    state.attackTarget = null; state.queuedAttack = false; world.runPointer = null;
    skills.cancel();
    attack(directionTo(state.user.Location, point));
    return;
  }
  if (heldSkill) skills.repeat(heldSkill.slot);
  if (skills.process()) return;
  if (state.attackTarget != null) {
    const enemy = world.entities.get(state.attackTarget);
    const intent = meleeTarget(state.user, enemy);
    if (intent === "cancel") { cancelAttack(); return; }
    if (intent === "attack") {
      state.path = [];
      attack(directionTo(state.user.Location, enemy.Location));
      return;
    }
    const changed = state.chaseLocation?.X !== enemy.Location.X || state.chaseLocation?.Y !== enemy.Location.Y;
    if ((changed || !state.path.length) && performance.now() >= (state.nextChase || 0)) {
      state.path = world.pathToMelee(enemy.Location);
      state.destination = state.path.at(-1);
      state.chaseLocation = { ...enemy.Location };
      state.nextChase = performance.now() + 500;
    }
    running = false;
  } else if (state.queuedAttack) {
    attack();
    return;
  }
  if (world.afloat() && state.attackTarget == null) { sail(dx, dy); return; }
  if (helm.sailing) helm.anchor();
  if (dx || dy || world.runPointer) state.mining = null;
  else if (world.walkPointer) startMining(world.pointerCell(world.walkPointer));
  if (dx || dy || world.runPointer || world.walkPointer) state.herb = null;
  else if (state.herb != null && !state.path.length) {
    const herb = world.herbs.get(state.herb);
    state.herb = null;
    if (herb && besideHerb(herb)) {
      state.digging = herb.ObjectID; state.turnPoint = herb.Location;
      send("CallNPC", { ObjectID: herb.ObjectID, Key: "[@PICK]" });
    }
  }
  if (dx || dy || world.runPointer || world.walkPointer) state.felling = null;
  else if (state.felling && !state.path.length) { startMining(state.felling); state.felling = null; }
  if (state.mining) { state.path = []; state.turnPoint = null; mine(); return; }
  if (dx || dy) {
    world.runPointer = null;
    state.path = [];
    state.destination = null;
    target = { X: state.user.Location.X + dx, Y: state.user.Location.Y + dy };
    state.turnPoint = target;
    running = false;
    const distance = stride();
    state.path = world.straightPath(directionTo(state.user.Location, target), distance);
    target = state.path[0];
  } else {
    if (world.runPointer) {
      state.destination = world.pointerCell(world.runPointer);
      state.turnPoint = state.destination;
      const distance = stride();
      const remaining = Math.max(Math.abs(state.destination.X - state.user.Location.X),
        Math.abs(state.destination.Y - state.user.Location.Y));
      const heading = directionTo(state.user.Location, state.destination);
      state.path = world.straightPath(heading, Math.min(distance, remaining));
      // A boat under way slips past a reef instead of stopping at it.
      if (world.afloat() && heading >= 0 && remaining > 2)
        for (const side of [1, 7, 2, 6])
          if (!state.path.length) state.path = world.straightPath((heading + side) % 8, distance);
      running = true;
    } else if (world.walkPointer) {
      const point = world.pointerCell(world.walkPointer);
      state.turnPoint = point;
      state.path = world.walkPath(point);
      state.destination = state.path.at(-1) || null;
      running = false;
    }
    target = state.path[0];
  }
  if (!target) {
    // Steering a boat at the shore: the server looks for somewhere to land (HumanObject.Land).
    if (world.afloat() && state.turnPoint && !world.runPointer) {
      const shore = directionTo(state.user.Location, state.turnPoint);
      if (shore >= 0 && world.wallAhead(shore)) {
        state.turnPoint = null; state.path = [];
        send("Walk", { Direction: shore });
        state.nextMove = performance.now() + MOVE_INTERVAL;
        return;
      }
    }
    const turn = state.turnPoint && blockedTurn(directionTo(state.user.Location, state.turnPoint),
      state.user.Direction, state.path);
    state.turnPoint = null;
    if (turn != null && !state.attackTarget && !state.pickupTarget && send("Turn", { Direction: turn })) {
      state.user.Direction = turn;
      state.nextMove = performance.now() + MOVE_INTERVAL;
    }
    if (state.pickupTarget) {
      send("PickUp");
      state.pickupTarget = false;
    }
    return;
  }
  const direction = directionTo(state.user.Location, target);
  state.turnPoint = null;
  if (direction < 0) return;
  // 困魔咒: HumanObject refuses every move while the hexagon holds and says so only through
  // S.InTrapRock, so a client that keeps asking looks broken rather than trapped.
  if (state.trapped) { state.path = []; state.destination = null; return; }
  const now = performance.now();
  const still = !(state.lastMovedAt > 0 && now - state.lastMovedAt < 700);
  const canRun = running && !(still && state.needsRunUp) &&
    now >= (state.runBlockedUntil || 0) && state.user.HP >= 10;
  let steps = movementLength(state.user.Location, state.path, canRun,
    stride());
  // Every cell of the step is checked, the way GameScene checks a run cell by cell. A closed
  // door is asked to open and the step stops short of it; the server refuses the move anyway
  // (Map.CheckDoorOpen), so without this the player stops with no explanation and no request.
  const shortened = state.path.slice(0, steps).findIndex((cell) => !world.doors.check(cell.X, cell.Y));
  if (shortened === 0) { state.path = []; return; }
  if (shortened > 0) steps = shortened;
  state.pendingTarget = state.path[steps - 1];
  state.path.splice(0, steps);
  if (dx || dy) state.path = [];
  state.pendingRun = steps > 1;
  state.runFromStill = still;
  send(state.pendingRun ? "Run" : "Walk", { Direction: direction });
  state.pending = true;
  const moveToken = Symbol();
  state.moveToken = moveToken;
  state.nextMove = performance.now() + MOVE_INTERVAL;
  setTimeout(() => {
    if (state.moveToken === moveToken) state.pending = false;
  }, 1500);
}, 16);
connect();
