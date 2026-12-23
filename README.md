# McCrystal

在 Mac 上自己开一个传奇 1.76 服务器，用浏览器就能玩。

*A Legend of Mir 2 (1.76) server that runs on macOS, with a client that runs in the browser.*

![在浏览器里玩：边界村，法师带着神兽](docs/images/web-client.jpg)

McCrystal 基于开源的 [Crystal](https://github.com/Suprcode/Crystal) 服务端，由三部分组成：

- **游戏服务器**：在 macOS 上原生运行，不需要 Windows 或虚拟机。
- **网页版客户端**：打开浏览器就能玩，不用装客户端。
- **1.76 数据包** `mir-176`：386 张地图、388 种怪物、352 件物品、172 个 NPC，物品、怪物和 NPC 都是中文名。

服务器和网页都只监听本机，适合自己在一台 Mac 上玩。

## 安装

在 Apple 芯片的 Mac 上测试过。需要约 10 GB 硬盘空间，大部分是游戏素材。

**1. 装依赖**

```sh
brew install dotnet@8 node
export PATH="/opt/homebrew/opt/dotnet@8/bin:$PATH"
```

Homebrew 不会自动把 `dotnet@8` 加进 PATH，所以要有第二行。Node.js 需要 20 或更高版本。

**2. 下载代码**

```sh
git clone https://github.com/chansigit/McCrystal.git
cd McCrystal
```

**3. 下载图像和声音**（约 8 GB）

```sh
python3 Client.Web/get-assets.py
```

素材来自 Crystal 官方的更新服务器。中途断了，再运行一次会接着下载。

**4. 导入地图**

仓库里有数据库和脚本，但没有地图文件，要从原始的 1.76 数据里导入：

```sh
mkdir -p ThirdParty/legend-176/repos ThirdParty/legend-176/snapshots/geem2-official-176
git clone --filter=blob:none --no-checkout https://github.com/cjlaaa/Mir2-GeeM2 ThirdParty/legend-176/repos/mir2-geem2
git -C ThirdParty/legend-176/repos/mir2-geem2 archive 48bfebd | tar -x -C ThirdParty/legend-176/snapshots/geem2-official-176
dotnet run --project Tools/Mir176Import -- --source ThirdParty/legend-176/snapshots/geem2-official-176 \
    --pack Packs/mir-176/pack.yaml --report docs/reports/mir-176-import.md --write
```

以上只需要做一次。

## 启动和停止

```sh
./Client.Web/play-176.sh
```

第一次会先编译，要多等一会儿。看到 `Open http://127.0.0.1:5080` 后，在浏览器打开 <http://127.0.0.1:5080>，注册账号、创建角色，就可以进游戏了。

- **停止**：在终端按 Ctrl+C，服务器会先存档再退出。
- **更新**：停止后 `git pull`，重新启动，再在浏览器按 Cmd+Shift+R 强制刷新。
- **存档**：账号和角色在 `Build/Server/state-dev`，备份这个目录就行。想换位置，启动前设置环境变量 `MCCRYSTAL_STATE`。

## 操作

| 操作 | 按键 |
| --- | --- |
| 走路 | 左键点地面，或方向键 |
| 跑步 | 右键点地面，按住可以一直跑 |
| 攻击 | 点身边的怪物，或按空格 |
| 原地攻击 | Shift + 左键 |
| 放技能 | 鼠标指着目标按快捷键，按住可以连续放 |
| 背包和装备 | I |
| 技能 | K，点一个技能再按字母或数字键，就能绑定快捷键 |
| 大地图 | M |
| 使用腰带物品 | 1 到 6 |
| 聊天 | 回车；空着再按回车就退出 |

攻击型技能会锁定目标，之后不用一直指着它，按 Esc 取消锁定。更完整的说明见 [Client.Web/README.md](Client.Web/README.md)（英文）。

## GM 命令

在聊天框输入 `@LOGIN`，再输入 GM 密码。密码是 `Packs/mir-176/Configs/Setup.ini` 里的 `GMPassword`。

| 命令 | 作用 |
| --- | --- |
| `@LEVEL 45` | 调整自己的等级 |
| `@MAKE 屠龙` | 造一件物品，后面可以加数量 |
| `@MOB 祖玛教主 1` | 在身边刷怪 |
| `@MAPMOVE 0 289 618` | 传送到指定地图和坐标，不写坐标就随机落点 |
| `@GIVESKILL ThunderBolt 3` | 学技能，技能名用英文，最高 3 级 |
| `@SUPERMAN` | 无敌模式开关 |
| `@GAMEMASTER` | GM 模式开关；开着的时候怪物不会主动打你 |

浏览器里还有一个 GM 管理后台：<http://127.0.0.1:5082>，密码是同一个文件 `[Admin]` 下的 `Password`。

## 修改设置

设置都在 `Packs/mir-176/Configs/Setup.ini`，改完重启服务器生效。

| 设置 | 含义 | 现在的值 |
| --- | --- | --- |
| `ExpRate` | 经验倍数 | 100 |
| `DropRate` | 爆率倍数 | 10 |
| `InstantRun` | 不用助跑，直接跑 | True |

> 这两个倍数是为了自己玩得快调高的，想体验原版节奏就都改成 1。

怪物的爆率表在 `Packs/mir-176/Envir/Drops`，每只怪一个文本文件。

## 常见问题

| 问题 | 解决办法 |
| --- | --- |
| `Install the .NET 8 SDK first.` | 重新执行安装第 1 步，确认 `dotnet --version` 显示 8.0 |
| `No game art yet.` | 素材还没下载，执行安装第 3 步 |
| `Port ... is in use` | 游戏已经在运行，或者 7100、5080 端口被别的程序占用 |
| 服务器启动失败 | 看 `Build/Server/state-dev/console.log` |
| 更新后画面没变化 | 在浏览器按 Cmd+Shift+R |
| 没有声音 | 先在页面上点一下，浏览器要有操作后才允许播放 |

## 安全

- 网页网关只接受本机访问，请不要直接改成对外网开放，它不是按公网服务设计的。
- 仓库里的 GM 密码和后台密码是公开的。只要有别人能连到你的服务器，就先改掉它们。

## 还没做的

- 沙巴克攻城和行会联盟在网页版里还不能用。
- 攻击神水、魔力神水这类临时加属性的药水还没有效果。
- 命运之刃任务还没接上。

其他已知问题见 [docs/mir-176-open-items.md](docs/mir-176-open-items.md)（英文）。

## 项目结构

| 目录 | 内容 |
| --- | --- |
| `Server/`、`Server.Console/` | 游戏服务器 |
| `Client.Web/` | 网页版客户端和网关 |
| `Server.Admin/` | GM 管理后台 |
| `Packs/mir-176/` | 1.76 的数据库、脚本和设置，[说明](Packs/mir-176/README.md) |
| `Tools/Mir176Import/` | 从原始数据生成 `mir-176` 的导入工具 |
| `Tests/` | 自动测试 |

浏览器通过 WebSocket 连接网关，网关再把消息转成 Crystal 原有的协议发给服务器。移动、战斗、掉落都由服务器计算。

跑测试：

```sh
dotnet run --project Tests/Regression
cd Client.Web && npm test
```

仓库里还有两块独立的内容，玩游戏用不到：[macOS 桌面客户端](docs/native-client.md)和[给 AI 用的无界面模拟](docs/ai-simulation.md)（都是英文）。

## 授权和素材

- 本仓库还没有自己的许可证文件。上游 Crystal 的服务端使用 GPL-3.0-only，客户端和 `Shared` 使用 MIT，在这里确定之前，请按同样的条款对待。
- `mir-176` 的数据来自 [Mir2-GeeM2](https://github.com/cjlaaa/Mir2-GeeM2)，源头是《传奇》原作（ActozSoft / Wemade）。地图、图像和声音不在本仓库里，上面的截图除外，其中的美术素材同样属于原作。公开发布或对外运营之前，请先确认你有权使用它们。

## 致谢

[Crystal](https://github.com/Suprcode/Crystal) 和它的[贡献者](https://github.com/Suprcode/Crystal/graphs/contributors)，以及 [LOMCN](https://www.lomcn.net/) 社区。
