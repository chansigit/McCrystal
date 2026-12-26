# mir-176 open items

What is left, what is deliberately not being built, and what is broken in 1.76's own
data and should stay broken. Companion to `Packs/mir-176/README.md`, which covers how
each content class was imported, and `docs/project-status.md`, which covers the whole
project. Update this file rather than starting a new list.

As of 2026-09-15, `main` at `46e54a0e` plus the craft window.

## Blocked on a human

The account owner has now played the pack, and that one session found three things no
test had: a worn torch that gave no light (1.76 records none, fixed in `7b2eb9cc`), 牛魔法师
casting with no visible effect, and 屠龙殿 spawning eighty monsters that do not exist
(`46e54a0e`). Two of those were in the data; none were reachable from this side.

Still checked only by tests and validators, because they need someone playing: the four
newer panels (trade, party, refine, special repair) and now the craft window, the doors,
whether the minimap art lines up on the maps whose geometry differs from classic's, and
牛魔法师's missing spell effect -- which is a *client* gap and ours to fill if we choose,
since Crystal's AI 26 broadcasts nothing but `S.ObjectRangeAttack`.

## Built since this list was written

**Hunting and roasting are ours as well.** Firewood (`柴火`, from the butchers) lights a `Campfire`: five
sticks at a time, a minute each. A second click on one's own fire puts it out and gives back the whole
sticks left; a click on a fire opens a window (`fire-panel.js`) where meat is put on and taken off and wood is fed. The
client asks with `C.CallNPC` and keys such as `[@FIRE ROAST 12 40]` (`Server/MirObjects/Cook.cs`), and the
server tells the heat and the time left with `S.SetTimer`. The native client has no such window.
`Envir/Cooking.txt` has the recipes and times, `CookBook` the stages, which `Client.Web/src/roast.js` repeats
and a test compares. The meat stays in the bag until it is done; burnt, it and the spice are gone. A roast's
durability is its quality, that of the raw meat, less when it was not done to a turn; what it does and how
long are its share of the best, which the item records. It is a potion of Shape 6 and lasts as the
`WonderDrug` buff, shown on the character's 状态 page. Meals add up: 200 minutes is full, about twenty ordinary
roasts, and what they do is averaged by time. Hunger costs nothing.

Heat makes quality: 柴火 80%, 硬木 90%, 果木 100%, and 60% for the hearth (长明灶) that every butcher has
(`Envir/Hearths.txt`). Only the hearth takes spices, which make up for its heat and strengthen the effect. Wood put on a
hearth gives it the heat of that wood while it lasts, rain or not; then it is back at 60%.
Common wood and spices are sold; the good ones come from trees (`Woods.cs`, a 伐木斧 or 青铜斧 in hand) and from
monsters. `Woods.cs` and `trees.js` find the trunks the same way, and a test compares them.

**疾跑 and 轻功** (`Server/MirObjects/Footwork.cs`, `footwork.js`) belong to every class. A sprint is three cells
in 300 ms and costs 1% of all health a second, half a point more each second, down to a tenth of it. A leap goes
over anything for up to 20 cells to the first good landing, for 2% and 1% more a cell cleared; not on maps without
teleport, nor where a siege is on. There is no picture of a runner with the hands behind the back, so
the client leans the classic one, hides the weapon and leaves shadows behind it.

**Cat tools.** 多钩猫 and 钉耙猫 give up a 钩 or 钉耙 when dug at (`Envir/Carried.txt`, `Carried.cs`; 60% are whole), for the
farming that is to come; weapon shops buy them. Whatever is dug, mined or cut goes through `HumanObject.GainFound`,
which says "X 已获得"; the web client shows that line in green and over the player.

**Pets.** A pet more than 10 cells from its master is brought to their side (14 while it fights), and so is one that
stays more than 4 cells behind for 3 seconds (`MonsterObject.CatchUp`). Pet modes that do not follow are left alone.

**Bag.** `BagSize` in Setup.ini is 126 here, six of them the belt; the native client shows only the first 80 or so.
`FreeDress` in Setup.ini lets anyone wear any armour. `RequiredGender` is then only its cut, and whoever wears the other
gender's is drawn with that body: the looks sent have `Globals.OtherCut` added to the shape. The hair stays the wearer's own, moved by `Tools/HairArt/shift.py`'s table to where
the head is on that body. Tailors recut what one wears for a tenth of its price (`Tailor.cs`). The web client asks with `ask.js`, never with the browser's own boxes, which stop the game.

A fire burns who steps into it for a twentieth of their health, never to death, and throws them back out.
Monsters walk round it. It cannot be lit indoors (no sky, and at most 55 cells a side: houses, not caves), in
narrow places or by a way to another map, so that nobody can wall people in. Rain burns the wood 3, 6 or 15
times as fast and snow twice; in heavy rain no fire can be lit. On the wire a campfire is a fire wall with
`Param` set, so the native client shows a fire wall's flame.

`白鹿` is a `Deer` with Effect 1: it always runs. Three live on map 0 and come back in two to four hours. The
items, the deer and the shop lines come from `Tools/Mir176Import/Extras.cs`, last, so that no imported index
moves; `Tools/IconArt` draws the pictures of these and of all our other items. Meat no longer stacks: a stack kept one piece's quality.

**Weather is ours too.** `Weather` in Setup.ini; `Envir/Weather.txt` names the maps under each sky
and the odds, and a map not in it is indoors. `Climate` moves it on, `S.MapWeather` tells players;
`WeatherSetting.Light` and `.Heavy` are the strength, which the native client ignores. In the web
client `src/weather.js` draws it: one pass on the ground, one in the air, and snow on each piece of
scenery by itself, since those stand among the players. It changes nothing but how things look.

**航海 (sailing) is ours, not 1.76's.** `Sailing` in Setup.ini turns it on. The maps mark water
only by its ground tile, so `Map.IsWaterTile` and `src/sailing.js` both know the ten tiles;
standing on water is what being in a boat means, and nothing else records it. Six 船夫, added
by `NpcStage.cs` and `Extras.cs`, put a player on the water with the script command `SAIL map x y fare`, and
`Envir/SeaRoutes.txt` joins the sides of maps; 毒蛇山谷 has a sea in its south-west (`valley.py`), joined to
沃玛森林 east of it, and 沃玛森林 is joined to 盟重 and, from its south side, to the river of 比奇省. That river is cut
in five by bridges, whose cells people walk on; the `桥` lines of the same file say where boats go under
(`SeaRoutes.Under`, `helm.js` `under`: in one move, and only where the water does not simply go round). The south end
of the river and the sea in the south-west of map 0 lead nowhere yet. Steering is after 《海之乐章》 (`src/helm.js`): a
click sets a course that the boat keeps to, Space anchors, a click on land goes ashore. The wind is reckoned from the
clock, so all see the same, and the server holds every boat to it (`SeaWind.Stride`). A pet has nowhere to stand at sea: who logs in afloat gets theirs back ashore (`RestorePets`). The boat is a Blender
model (`Tools/BoatArt/boat.py`, then `pack.py`), 32 headings on a sheet, drawn by `src/boats.js`: it
runs on and comes round slowly on screen only (`glide`), the server's steps are as ever. Wakes and
reflections are painted into two pictures that the water filter reads. Still empty: sea monsters,
treasure and fishing.

**The railway is ours, not 1.76's.** `Envir/Railway.txt` holds its line: 边界村 to 银杏山谷 along the
bottom of map 0, wholly over cells nobody could walk on. Two cars start from both ends at once, pass
each other in the middle and wait 15 s at each stop; a ride takes some 42 s and is free
(`Server/MirEnvir/Railway.cs`, `RailCart.cs`). One gets in by a click on the car, or through the
轨道车夫 (`NpcStage.cs`), who also puts one on the list for the next car. Standing on a track cell is
what being in a car means; whoever logs in there is put at the nearer stop. The web client reads the
line from `/assets/railway` and draws the track, the double track in the middle, the bridge and the
cars (`src/railway.js`, `src/rail-art.js`; pictures by `Tools/RailArt/rail.py`, then `pack.py`). The
native client moves the riders but draws neither track nor car.

**挖矿 (mining) works.** Nothing ever came out of the rock: `Configs/Mines.ini` named the
ores in English (`GoldOre`), which matched no item here, and the browser client had no way
to dig. The table now has the official five ores (铜矿 was missing) under their own names,
ore no longer stacks (a merged stack kept only the first piece's purity), and
`src/mining.js` digs when a player with a 鹤嘴锄 clicks the wall beside them. `RefineSystem.ini`
had the same English name for 黑铁矿石, so weapon refining never counted it.

**合成 (crafting) is reachable.** `src/craft.js` opens on `PanelType.Craft` -- the same
S.NPCGoods a shop arrives as -- lists what the NPC makes, picks one bag slot per material
and sends `C.CraftItem`. The seven NPCs are 沓水店老板 (`0109` 4,8), 药房小老板 (`0119`
14,14), 药店老板 (`0153` 7,14), 药剂师 (`1006` 9,10 and 苍月岛 161,316), 恶魔炼药师
(`B343` 14,10) and 合成师 (`R001` 桃源之门 53,115), between them the 13 recipes.

Three things the window has to do because the server does them:

- **One slot per material, no more.** `NPCScript.Craft` counts the slots it consumed
  against `Tools.Count + Ingredients.Count` and refuses a mismatch, so a second slot
  holding the same herb is not a bigger pile -- it is a refusal.
- **A material must be met from one slot.** Two stacks of three leaves are six leaves the
  player can see and cannot spend; the window says so rather than letting the server
  answer with a bare `false`.
- **Success is not success.** `S.CraftItem { Success }` means the attempt was processed.
  Where the recipe's chance is under 100 the materials are taken either way and the
  failure arrives as a chat line, which is what the window's hint warns about.

`NPCScript.Craft` also dereferenced a recipe it had not found -- a page left open while
the player walked to another craftsman is enough to reach it -- so it now answers the way
every other refusal in that method does.

**Five of 1.76's 33 skills had no way into this client**, and a systematic packet-by-packet
comparison found them: 瞬息移动 and 野蛮冲撞 were missing from the aiming table, and 刺杀剑术,
半月弯刀 and 烈火剑法 are not casts at all -- they ride on the attack packet, which the
gateway refused to let carry a spell. The same sweep found that every colour the server
sends was arriving as an empty object, which is where 红名 and 灰名 live.
`docs/mir-176-client-gap-audit.md` has the method, the full findings and what is correctly
absent.

**Buff icons, 师徒 and 结婚** (2026-12-22). `src/buffs.js` is native's `BuffDialog`: newest
first, time left, pausing, and a blink in the last five seconds. `src/relations.js` is
`MentorDialog` and `RelationshipDialog` in one panel. Binding a newly learned spell was also
listed as missing here, but the skill list already had it (`Skills.assignKey`).

The same work found that on a desktop-width window the party, trade and inspect buttons had no
position in the native-skinned HUD and lay transparent on top of each other at its left edge.

## Still to build, and 1.76 needs it

Ordered by what blocks play.

### The NPC side of 师徒 and 结婚

The browser now has both systems as a panel (`src/relations.js`, checked end to end against a
real server on 2026-12-22), but the 1.76 NPCs that should lead into them still do nothing:

- `9helper-0` 拜师 and `9marryman` 求婚 both use the `@@guildwar` input page, which reaches
  nothing. The panel does the same job without them.
- **`9marryman` 离婚 takes the 金条 and does not divorce anyone.** Its `@yes` page ends at
  `TAKEITEM`; Crystal has a `FORCEDIVORCE` action that the import could emit there.
- Crystal's rules are not the ones the dialogue describes: a 10-level gap and the same class
  instead of 18/28, no automatic graduation at 28, no 声望, and no 求婚戒指 needed.

### 神水 (done)

The six 神水 were imported as lottery tickets: `StdMode 3 / Shape 12` is Crystal's scroll 12.
They are now Potions of Shape 3 with 1.76's own numbers (`IsTonic` in ItemStage). Characters can
now raise their stats with them, so simulation baselines from before need running again.

### 沙巴克 (deprioritised by the user, not cancelled)

Guilds work: the King on `0122` founds one for 100万 gold and a 沃玛号角 and declares guild
wars, and the web client has a guild window (notice, members, ranks, vault). Guild buffs
are left out because 1.76 has none, and there is no way to make an alliance.

Still open: sieges, the castle official's script on `0150`, the 17 castle shop surcharges
the import bound to Sabuk, and seeing the refine window end to end. They need a guild that
owns the castle.

## Deliberately not building

All of it postdates 1.76, or has nothing in the pack that can reach it: mail, the
auction house / trust merchant, the game shop, rankings, heroes and companions,
intelligent creatures (pets), awakening, socketing, fishing, item rental, mounts as a
usable system, inspecting another player, `ObjectSitDown`, `MergeItem`/`CombineItem`,
and script timers.

### What `Roll` is, and why it is on this list

`S.Roll { Type, Page, Result, AutoRoll }` is a dice dialog. The server sends it only
from two script actions:

- `ROLLDIE <page> <autoRoll>` -- `Type = 0`, a six-sided die.
- `ROLLYUT <page> <autoRoll>` -- `Type = 1`, the four sticks of the Korean board game
  *yut*, which is where Mir's dice mini-games come from.

Both roll `Envir.Random.Next(1, 7)`, store the result in `NPCData["NPCRollResult"]` so a
following page can branch on `<$ROLLRESULT>`, and jump to `Page`. The client's job is to
animate the throw and show the number.

**Neither action appears anywhere in the mir-176 pack**, so nothing in 1.76 can make the
server send it. An earlier note in this project described `Roll` as the Mongchon lottery
clerk; that was wrong. The lottery NPCs (`9Blo` in Bichon, `9Mlo` in Mongchon) sell
彩票 through an ordinary `[TRADE]` block and print the prize table as plain text --
1 等 1,000,000 金币 down to 6 等 500 -- and the scratching happens in M2's own item
handling, not through this packet. Here `Lottery.cs` does it with the odds of 1.76's own `!setup.txt`; a ticket costs
600 and is worth 533 on average.

## Faults in 1.76's own data, kept as they are

Every one of these fails the same way on the original engine, so the pack is a faithful
copy with them in it. `--validate-pack` reproduces the geometry ones on demand.

| What | Count | Note |
| --- | ---: | --- |
| Movement sources on cells nobody can stand on | 8 | e.g. Bichon 399,225 is `back = 0x8000`, a hole |
| Spawn boxes with no walkable cell | 9 | `D501`, `D713`, `D714` |
| Movement discarded for an undeclared source map | 1 | `20122` should be `0122`; guessing was refused |
| Drop lines naming items that never existed | 17 | 11 distinct names absent from `StdItems` |
| Spawn lines naming monsters that never existed | 3 | `楔蛾0`, `剧毒蜘蛛0`; the fourth was corrected, below |
| Script links pointing at pages that do not exist | 13 | broken in the source, or M2 subsystems Crystal lacks |
| Item names that resolve to two different items | 2 | `魔法头盔`, `小手镯` -- one of each is unreachable |
| Skills in the table with no book to learn them | 76 | `Envir.FillMagicInfoList()` tops the list up to 109 |
| Columns for how far a light source reaches | 0 | `StdItems` has none; M2 decides it in the client |

### Light had to come from somewhere else

1.76's `StdItems` has 24 columns and not one of them is light: M2's client decides a
torch's glow from the item category, so the number never existed in the data. Crystal
puts it on the item (`ItemInfo.Light`; both engines then do
`if (real.Light > light) light = real.Light`), so the first import gave all 352 items a
light of 0 and a worn torch was indistinguishable from no torch -- the player stayed at
the client-side floor of 3 that native gives the local player and nobody else.

The values now come from Crystal's own classic database, an independent witness the same
way it was for the minimaps: its Candle and Torch match 蜡烛 and 火把 on weight, image
and durability, all three. The byte is packed -- `light % 15` indexes
`DXManager.LightSizes` and `light / 15` is the brightness -- so the ladder reads 蜡烛 38
(8 wide at 2), 火把 41 (11 at 2), 火炬 74 (14 at 4). The 23 荣誉勋章 and 参赛证 share
the same `Stdmode 30` slot and are left dark: nothing in either source says what they
should give, and a medal is not a lamp.

### The one place the pack departs from the source

`mongen.txt` asks 屠龙殿 for **牛头侍卫8**, eighty of them, and no such monster exists in
1.76's `Monster` table -- nor does 牛头侍卫 -- while the same spawn block names 牛魔侍卫8
twice more and that one is real (Race 81 / Appr 176). It is a typo with one obvious
reading, so on the user's instruction `SpawnStage.MisspelledMonsters` corrects it and the
import report lists what it changed. 屠龙殿 now holds 180 牛魔侍卫8 rather than 100 plus
eighty empty slots.

`楔蛾0` (2 lines) and `剧毒蜘蛛0` (1) are left alone. The `0` suffix is a real variant
family elsewhere in the table, so which monster was meant there is a guess rather than a
typo that reads only one way.

### Found by playing it

- **Town guards** are in `GuardList.txt`, not `mongen.txt`, and the importer never read it. The
  51 it lists are now respawns, facing the way the file says.
- **Held weapons** were numbered by 1.76's `Shape`, which is not the order of Crystal's
  `CWeapon`. `ItemStage.HeldArt` maps them by bag icon, checked against `classic`.
- **Level-40 suits** showed a robe, a scroll or a flame in the bag and on the character panel:
  Crystal keeps their icons at 590-592 and 600-602, not 85-90 (`ItemStage.MovedIcons`). The
  other 244 item icons were looked over and are right.
- **Monster sounds** in the web client were only appear, attack, flinch and death. It now also
  plays the swing (+4), the second to fifth attacks (+6 to +9), the ranged attacks and popups
  with a sound of their own, and the hit of the attacker's weapon. The bats sounded wrong
  because of their old sprite. Still missing: footfalls and death thuds of a few monsters, and
  the zombies' rising sound, which is not in the client's sound folder.
- **Doors** never opened: the server read a 12-byte cell's door from byte 8 instead of 6.
- **`DropRate`** was 0.5 in the pack's `Setup.ini`, which halved every chance in the drop
  tables, certain ones included: half of all carcasses held nothing. It is 1 now.
- **Casting range** is 13 cells for every spell instead of Crystal's 9, at the user's request.
- **Settings edited while the server ran** were written over on shutdown, which is how `DropRate`
  went back to 0.5 once. `Server.Console` now leaves an edited `Setup.ini` alone.
- **Start points**: decided. `StartPoint.txt` includes every town, but only 边界村 and 银杏山谷 are
  start points in the pack (`MapStage.cs`); a new character gets one of them at random. The other
  towns are still safe zones.
- **Amulets** carried 1.76's Shape 5 and `GetAmulet` looks for 0, so every spell that burns one
  failed. `ItemStage` writes 0 now.
- **Summoned monsters** go by the names in `Setup.ini`, which were Crystal's English ones, so
  召唤骷髅, 召唤神兽 and 祖玛教主's guards never came. They are the names in 1.76's own
  `!setup.txt` now; it lists four guards, so `Zuma5`-`Zuma7` repeat the first three.
  `BombSpiderName` (爆裂蜘蛛, released by 幻影蜘蛛) had the same fault.
- **A wizard's summoned pets** turned wild at the next login, given a charm's time limit.
  Charmed ones still do after a server restart: `PetInfo` does not save the time left.

### Maps nothing can reach

332 of 386 maps are reachable from the towns players start in. The other 54 are
accounted for in `docs/project-status.md`; `Tools/Mir176Import/map-audit.py` re-runs the
check. The two that are content rather than bookkeeping:

- **新手训练营 (`D12`)** -- 1,830 monsters, two guards, minimap 104, and no entrance in
  any of the ten archived 1.76 sources. The intended route is visible in the data:
  `D12` is `NORECONNECT(0131)`, `0131` is 密室, reachable from Bichon at 272,621 -- and
  `merchant.txt` places nobody in that room. The missing piece is the last hop, and
  putting an NPC there would be inventing content.
- **The quest maps (`Q011`-`Q016`)** -- the chain hangs off `Q011`, which nothing
  reaches, because 1.76's `MapQuest_def/` had nothing to import.

### Client art the archive cannot supply

`Map/WemadeMir3/snow/Object1c` is not among the client's map libraries and Bichon
Province references it on 16 cells, which stay empty. The 1.76 archive carries no map
art at all (four `.wil` files: Items, Mon1, mmap, StateItem), so it cannot be filled in
from there.

Related, and only checkable in game: **1.76's maps are not classic's maps.** Bichon
Province is 700x700 here against a different file entirely in `classic`, and Moonglow
Isle likewise. 1.76's Bichon has the lotus pond people farm 重装衣服 at; classic's does
not. The client's minimap art (`mmap.Lib`) is of a later edition's maps, so the pack
carries its own: `MapArt/*.webp`, one picture for each of 385 maps, drawn from the map
files by `Tools/MapArt/render.py`. Run it again when a map changes. The web client uses
them and falls back on `mmap.Lib`; the native client still shows the old ones. `T118`
is in a format the tool does not read.

### New scenery in the web client

The 景物 switch in the top bar goes back to the classic art at any time.

- **Trees.** The seven big leafy trees (17,800 copies) are redrawn, four or five of each:
  `Tools/TreeArt/grow.py` grows and renders them in Blender, `pack.py` puts them in
  `Client.Web/wwwroot/trees`, and `trees.js` finds the classic strips on the map and draws
  a whole tree in their place. Dead trees, bushes and the rest are still the classic art.
  They do not move: warping the picture, by mesh or by noise in a shader, was tried and
  looks like water. Each kind has a crown and a leaf of its own, and `varied` makes its trees
  unlike each other; with one leaf shape and only the seed changed, a wood looked all alike. About 400 strips belong to scraps of trees and stay as they were.
- **Ground.** `ground.js` draws over the classic tiles as `water.js` does over water. Grass, sand
  and earth (`OPEN`, 1,133 tiles picked by colour and evenness, and all of `Smtiles`) keep their broad
  colour and get new blades and grains; paving and rock keep the old picture, cleaned and with
  the grain of stone. The pictures come from `Tools/GroundArt`: the grass is rendered in Blender, the rest
  are CC0 photographs from polyhaven.com. The result is painted once into a picture larger than
  the screen and moved about (`paintGround`); filtering every frame cost 17 fps in a large window. The edge of a
  lawn is drawn anew, and grass is short in small patches and along edges, tall only inside a large meadow. River banks
  (`isBank`) go through the same filter: from the old pieces it takes only roughly where water and
  land lie, and draws the water's edge anew. Pieces that also hold a cliff or a bridge are still the old ones.
- **Water.** `water.js` is one filter over the ground: what is blue there is water. Shore
  pieces have water painted in, so they are drawn with the ground; `shore-art.js` lists
  them, written by `Tools/WaterArt/shore.py`. Waves and
  averages are worked out on small pictures (`WaterFilter.apply`): at full size a large window
  over open sea ran at 31 fps.
- **Changing maps.** The old scene stays up until `World.loadView` has the first sight of the new one, on the graphics
  card too, and the shaders are ready. The last two maps are kept.
- **Rough ground** (`isRoughGround`: cracks, rubble, bones) keeps its tiles, which run out into the new ground.
- **Old ground at the feet of cliffs and houses** is cut out of their pictures (`footing.js`), where the same kind of
  ground lies under them. `Tools/GroundArt/footing.py` finds it and writes `footing-art.js`; run it again when the map
  art or `OPEN` changes. The stone tombs (D7xx) are left out: their floor cannot be told from the rubble on it. Where a
  cliff has other ground painted in than lies under it (the brown pit at 2:441,556) the old picture stays.
- **Speed.** Noise is looked up in a picture (`noise.js`), not worked out, except in `air`, where looking it up was
  slower. Wide blurs read a shrunk copy (`shrink`). Repainting the ground must fit in one frame, for it happens every
  two cells of a run: 11 ms at 5120x2660, from 21. `warm.js` builds the shaders at the login screen; a new filter has to be
  added to `World.warmUp`, or the game stands still for a second or more when it is first drawn. Measure with
  `gl.readPixels` after many frames; frame rates without vsync are too noisy.

### Herbs and the valley

- **The book.** `Envir/Herbal.txt` is the grass volumes of 《本草纲目》, 460 herbs with class, warmth, tastes, poison and a line
  of text, read by `Tools/Herbal/read.py` from the pages of zh.wikisource (punctuation CC BY-SA, named in the panel).
  **A herb's number never changes:** a character's finds are `Info.Flags[1000 + number]`. Flags below 1000 belong to
  scripts and quests. The list of names without a text (有名未用) is not in it.
- **What grows.** `Envir/Herbs.txt`: 47 herbs: 38 only in 毒蛇山谷 (map 2), five on map 0 as well, and four teas. To open more, add lines, a drawing in
  `Tools/HerbArt/herbs.py`, and run the importer, which makes the items (last in the table, so no number moves).
- **Picking** (`Herbs.cs`, `HerbPlant.cs`, `Herbalist.cs`; `herbs.js`, `herbal.js`): plants are `ObjectDeco` packets with an
  Image from 10000 up, asked for with `[@PICK]` and `[@HERBAL]`, so there is no new packet. The native client cannot draw or pick them.
  A herb without poison is a spice at a hearth; a poisonous one (Shape 42) is treated first and is then Shape 43.
- **Medicines** (`Medicines.cs`, `Apothecary.cs`; `apothecary.js`): made at the old herbalist's stove from `Envir/Medicines.txt`, which
  the importer reads as well. Players get riddles, and hints when they come near; a recipe goes to the client only once it is found out
  (`Info.Flags[1600 + number]`, so those numbers never change either). A medicine is a potion of Shape 7: the stronger takes the place of the weaker,
  the same draws it out to an hour at most. The old 神水 (Shape 3) do not keep to that: one drunk after a strong medicine still draws it out.
- **The tops of Bichon's walls** can be walked on. `Tools/MapArt/ramparts.py` opens the cells the art always had cobbles
  for, up the ramps in the west, north and east corners, and shuts what touches them; `MapArt/0.ground` holds the changes.
  `Envir/Ramparts.txt`, which it writes, has the doors through towers and gatehouses (the importer makes them movements
  within map 0) and the row each piece of wall stands on, so the web client draws people before it. The native client does
  not: there a wall hides whoever is on top.
- **A door taken too soon** after the last one (two seconds) opens as soon as it may to whoever still stands in it. In 祖玛阁
  one often comes out a step from the next door. The nine maps of 祖玛阁 are the same on purpose; from 五层 the shortest way to
  七层大厅 is by the doors upper left, lower right, lower left, upper right, lower right.
- **Skills while sprinting or leaping.** A cast comes between two strides of 疾跑, which then goes on; a skill key held down takes
  turns with the strides. In the middle of 轻功 every spell can be cast but those that move the caster (`CastsInAir`), and a cast
  does not bring the landing forward.
- **Pets** grow by the sums of 1.76 (`MonsterObject.PetGrowth`) and carry their level in their name. 神兽 strikes every 1.5 s less 0.1 s for each level of the spell, as there. `GuardsStrikePets` has 大刀卫士 go for every pet in reach, as there, and `GuardsFightBack` lets players and pets strike them: they strike back for 30 s, have 9999 HP and can die. 狼 is skinned for its meat.
- **One fault costs one player**, not the server (`Envir.Fault`): the connection is dropped, a monster that keeps failing is
  removed, the log says why. The gateway slows a client that floods (`Pace`), and the server never bans loopback, which is
  everybody. A simulation still stops at the first error.
- **The ground of map 2** is ours: `Tools/MapArt/valley.py` lays turf and digs pools in the original and checks that no way is cut.
  Maps are not in the repository, so `MapArt/2.ground` holds only the changes and `install.sh` lays them (`ground.py`). The importer
  leaves a map with a `.ground` that is there alone. In the web client `herbs.js` adds flowers, reeds and lotus, and `pondEdge` gives the pools a soft
  shore; the native client shows the pools with square edges.
- **The heights.** Ten patches of snow on top of the cliffs of map 2 (`PEAKS` in `valley.py`), which no path leads to: each is within a
  leap of 20 cells of ground one can walk to. 雪莲, 冬虫夏草 and 灵芝 (place 峰, numbers 461-463, not from the book) grow only there.
  Tiles 4450-4554 mark the snow for the server and the native client; the web client draws earth there and drifts over it (`herbs.js`).
- **Tea** (numbers 464-467, class 茶, after 陆羽《茶经》): 蒙顶 on map 3, 阳羡 on 1, 紫笋 on 4, 仙茗 on 5, each in a circle `x,y,radius` in
  `Herbs.txt`. No picking in rain or snow, one leaf more in fog. The leaves (Shape 44) are roasted at a fire like meat (`Cook.cs`), better the
  gentler the fire and without spice, to a tea (potion, Shape 8). One tea works at a time, and none is drunk in the first half of the last.
  A picked bush is gone and comes up elsewhere in the grove. `Weather.txt` gives those maps more fog.

## Tools

- **`Tools/LibTool`** reads and writes `.Lib` files, on the command line and in a browser; `LibraryEditor` needs Windows.
  All 1,440 libraries of the client come back byte for byte. The web client prefers `Data/HD`, so the tool puts the HD
  pictures of changed frames aside.

## Optional polish

- **Sprite upscaling** covers monsters 0-99 (23,653 frames, 616 MB). All monsters would
  be 188,013 frames, about 13 minutes and 5.3 GB; the whole corpus about 2 hours and
  50 GB. `docs/sprite-upscaling-research.md` has the evidence and the landmines.
- **`classic` reports 75 errors and 106 warnings** against mir-176's 0 and 19. They are
  upstream Crystal data, chiefly the eleven guild-territory teleporters offering `7` and
  `peunmok_village`, which that pack's own map table does not contain.
