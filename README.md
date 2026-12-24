# McCrystal

**English** | [简体中文](README.zh-CN.md)

Run your own Legend of Mir 2 (1.76) server on a Mac and play it in the browser.

![Playing in the browser: a wizard and a summoned beast in Border Village](docs/images/web-client.jpg)

McCrystal is built on the open-source [Crystal](https://github.com/Suprcode/Crystal) server and has three parts:

- **The game server** runs natively on macOS. No Windows or virtual machine needed.
- **The web client** runs in your browser, with nothing else to install.
- **The 1.76 content pack**, `mir-176`: 386 maps, 388 kinds of monster, 352 items and 172 NPCs. Item, monster and NPC names are in Chinese, and so is most of the web interface.

The server and the web page listen on your own machine only, so this suits playing by yourself on one Mac.

## Install

You need a Mac with [Homebrew](https://brew.sh) and about 12 GB of free disk space. Tested on Apple Silicon. Paste this into Terminal:

```sh
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/chansigit/McCrystal/main/install.sh)"
```

It installs the server and the web client into `~/McCrystal`:

1. installs .NET 8 and Node.js with Homebrew, if you don't have them
2. downloads the code
3. imports the 1.76 maps from [Mir2-GeeM2](https://github.com/cjlaaa/Mir2-GeeM2)
4. builds everything
5. downloads the art and sounds, about 8 GB, from the Crystal project's patch server

If it is interrupted, run the same command again: finished steps are skipped and the download resumes. To use another folder, run `export MCCRYSTAL_DIR=/your/folder` first. If you already have a clone, run `./install.sh` inside it.

## Start and stop

```sh
cd ~/McCrystal
./Client.Web/play-176.sh
```

When you see `Open http://127.0.0.1:5080`, open <http://127.0.0.1:5080> in your browser, register an account, create a character and enter the game.

- **Stop:** press Ctrl+C in the terminal. The server saves before it exits.
- **Update:** stop, run `git pull`, start again, then press Cmd+Shift+R in the browser to force a refresh.
- **Saves:** accounts and characters are in `Build/Server/state-dev`; back up that folder. To keep them elsewhere, set the environment variable `MCCRYSTAL_STATE` before starting.

## Controls

| Action | Input |
| --- | --- |
| Walk | Left-click the ground, or the arrow keys |
| Run | Right-click the ground; hold to keep running |
| Attack | Click a monster next to you, or press Space |
| Sail | Talk to the boatman (船夫); left-click to steer, right-click for full speed, left-click the shore to land |
| Mine | Wear a pickaxe (鹤嘴锄), then left-click the rock wall next to you; keeps digging until you move or click |
| Attack in place | Shift + left-click |
| Cast a skill | Point at the target and press the skill's key; hold to keep casting |
| Bag and equipment | I |
| Skills | K; click a skill, then press a letter or digit to bind it |
| Full map | M |
| Use a belt item | 1 to 6 |
| Chat | Enter; press Enter again on an empty line to leave |

Attack skills lock on to their target, so you don't have to keep pointing at it. Esc releases the lock. More in [Client.Web/README.md](Client.Web/README.md).

## GM commands

Type `@LOGIN` in chat, then enter the GM password. It is `GMPassword` in `Packs/mir-176/Configs/Setup.ini`.

| Command | What it does |
| --- | --- |
| `@LEVEL 45` | Set your level |
| `@MAKE 屠龙` | Make an item; add a number for more than one |
| `@MOB 祖玛教主 1` | Spawn monsters next to you |
| `@MAPMOVE 0 289 618` | Go to a map and position; without a position you land at random |
| `@GIVESKILL ThunderBolt 3` | Learn a skill by its English name, up to level 3 |
| `@LIGHT Day` | Fix the time of day: `Day`, `Night`, `Dawn`, `Evening`, or `Normal` to follow the clock |
| `@SUPERMAN` | Turn invincibility on or off |
| `@WEATHER Rain Big` | Set the weather: `Rain` or `Snow` with `Small`, `Medium` or `Big`; `Fog`; `Clear`; `Auto` to let it change by itself |
| `@GAMEMASTER` | Turn GM mode on or off; while it is on, monsters won't attack you first |

Item and monster names must be typed in Chinese, as they appear in the game.

There is also a GM console in the browser at <http://127.0.0.1:5082>. Its password is `Password` under `[Admin]` in the same file.

## Settings

Settings are in `Packs/mir-176/Configs/Setup.ini`. Restart the server after changing them.

| Setting | Meaning | Current value |
| --- | --- | --- |
| `ExpRate` | Experience multiplier | 100 |
| `DropRate` | Drop rate multiplier | 10 |
| `InstantRun` | Run at once, without a walking step first | True |
| `AutoPickupGold` | Pick up gold by walking over it | True |
| `Sailing` | Boats: the boatman (船夫) in 盟重, 苍月岛 and 白日门 takes you to sea; `Envir/SeaRoutes.txt` holds the routes | True |
| `Weather` | Rain, snow and fog that come and go outdoors; `Envir/Weather.txt` lists the maps and the odds | True |
| `FixedLight` | Time of day to keep; `Normal` lets day and night change | Day |

> The two multipliers are set high for quick solo play. Set both to 1 for the original pace.

Drop tables are in `Packs/mir-176/Envir/Drops`, one text file per monster.

## Troubleshooting

| Problem | Fix |
| --- | --- |
| `Install the .NET 8 SDK first.` | Run `./install.sh` again |
| `No game art yet.` | The art is missing; run `./install.sh` again |
| `Port ... is in use` | The game is already running, or another program is using port 7100 or 5080 |
| The server does not start | Look in `Build/Server/state-dev/console.log` |
| Nothing changed after an update | Press Cmd+Shift+R in the browser |
| No sound | Click the page once; browsers only allow sound after you interact with a page |

## Security

- The web gateway only accepts connections from your own machine. Don't open it to the internet; it is not built to be a public service.
- The GM and admin passwords in this repository are public. Change both before anyone else can reach your server.

## Not done yet

- Sabuk sieges and guild alliances don't work in the web client.
- Potions that raise a stat for a while, such as 攻击神水 and 魔力神水, have no effect.
- The 命运之刃 (Blade of Destiny) quest is not connected.

Other known issues are in [docs/mir-176-open-items.md](docs/mir-176-open-items.md).

## Project layout

| Path | What is there |
| --- | --- |
| `Server/`, `Server.Console/` | The game server |
| `Client.Web/` | The web client and its gateway |
| `Server.Admin/` | The GM console |
| `Packs/mir-176/` | Database, scripts and settings for 1.76 ([notes](Packs/mir-176/README.md)) |
| `Tools/Mir176Import/` | Builds `mir-176` from the original data |
| `Tests/` | Automated tests |

The browser talks to the gateway over a WebSocket, and the gateway translates to Crystal's existing protocol for the server. Movement, combat and drops are all decided by the server.

To run the tests:

```sh
dotnet run --project Tests/Regression
cd Client.Web && npm test
```

The repository also holds two separate things you don't need for playing: the [native macOS client](docs/native-client.md) and a [headless simulation for AI agents](docs/ai-simulation.md).

## Licence and game data

- This repository has no licence file of its own yet. Upstream Crystal publishes its server under GPL-3.0-only, and its client and `Shared` code under MIT. Until that is settled here, treat this fork as under the same terms.
- The `mir-176` data comes from [Mir2-GeeM2](https://github.com/cjlaaa/Mir2-GeeM2) and originally from Legend of Mir 2 (ActozSoft / Wemade). Maps, art and sounds are not in this repository, except for the screenshot above, whose artwork belongs to the original game. Check that you have the right to use any of this before you publish it or run a public server.

## Credits

[Crystal](https://github.com/Suprcode/Crystal) and its [contributors](https://github.com/Suprcode/Crystal/graphs/contributors), and the [LOMCN](https://www.lomcn.net/) community.
