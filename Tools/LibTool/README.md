# Lib 图库读写器

读、改、写传奇的 `.Lib` 图库（版本 2 和 3），也能把 PNG、JPG 等图片做成 `.Lib`。需要 Python 3 和
`pip3 install pillow numpy`。

## 浏览器界面

    python3 Tools/LibTool/lib.py

左边选图库，中间看每一帧，右边换图、改偏移、播放动作。图片可以直接拖到某一帧上。改完点"保存到图库"。
"图片转 Lib"把选中的图片做成一个新的 `new.Lib` 下载下来。

## 命令行

    python3 Tools/LibTool/lib.py info   CArmour/00
    python3 Tools/LibTool/lib.py export CArmour/00 导出目录
    python3 Tools/LibTool/lib.py pack   图片目录 新图库.Lib
    python3 Tools/LibTool/lib.py set    CArmour/00 816 新图.png
    python3 Tools/LibTool/lib.py check  CArmour/00

- 文件名全是数字（`00816.png`）就放到那一帧，中间缺的留空；否则按名字顺序排。
- `library.json` 记着偏移、阴影和动作，导出后别删，`pack` 会用它。
- JPG 没有透明色。`--key auto` 去掉和四角同色的背景，也可以写 `black`、`white` 或 `#rrggbb`；`--trim` 裁掉透明边。

## 保存时会发生什么

- 第一次覆盖一个图库时，原文件留作 `.Lib.bak`，以后不再改动它。
- 网页客户端优先用 `Data/HD` 里的高清图，所以被替换的帧的旧高清图会改名为 `.bak`。
- 重启游戏后才生效。不要在游戏开着的时候保存。

测试：`python3 -m unittest discover -s Tools/LibTool`
