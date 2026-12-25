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

**Weather is ours too.** `Weather` in Setup.ini; `Envir/Weather.txt` names the maps under each sky
and the odds, and a map not in it is indoors. `Climate` moves it on, `S.MapWeather` tells players;
`WeatherSetting.Light` and `.Heavy` are the strength, which the native client ignores. In the web
client `src/weather.js` draws it: one pass on the ground, one in the air, and snow on each piece of
scenery by itself, since those stand among the players. It changes nothing but how things look.

**航海 (sailing) is ours, not 1.76's.** `Sailing` in Setup.ini turns it on. The maps mark water
only by its ground tile, so `Map.IsWaterTile` and `src/sailing.js` both know the ten tiles;
standing on water is what being in a boat means, and nothing else records it. Three 船夫, added
by `NpcStage.cs`, put a player on the water with the script command `SAIL map x y fare`, and
`Envir/SeaRoutes.txt` joins the sides of maps. The boat is a Blender
model (`Tools/BoatArt/boat.py`, then `pack.py`), 32 headings on a sheet, drawn by `src/boats.js`: it
runs on and comes round slowly on screen only (`glide`), the server's steps are as ever. Wakes and
reflections are painted into two pictures that the water filter reads. Still empty: sea monsters,
treasure and fishing.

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
handling, not through this packet.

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
- **Start points**: `StartPoint.txt` includes every town, so a new character may start in
  白日门. Left as it is until decided.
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

## Optional polish

- **Sprite upscaling** covers monsters 0-99 (23,653 frames, 616 MB). All monsters would
  be 188,013 frames, about 13 minutes and 5.3 GB; the whole corpus about 2 hours and
  50 GB. `docs/sprite-upscaling-research.md` has the evidence and the landmines.
- **`classic` reports 75 errors and 106 warnings** against mir-176's 0 and 19. They are
  upstream Crystal data, chiefly the eleven guild-territory teleporters offering `7` and
  `peunmok_village`, which that pack's own map table does not contain.
