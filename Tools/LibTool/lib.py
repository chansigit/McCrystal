#!/usr/bin/env python3
"""传奇 .Lib 图库读写器。

  python3 Tools/LibTool/lib.py                           打开浏览器界面
  python3 Tools/LibTool/lib.py info   CArmour/00         看看里面有什么
  python3 Tools/LibTool/lib.py export CArmour/00 导出目录   全部导出成 PNG 和 library.json
  python3 Tools/LibTool/lib.py pack   图片目录 新图库.Lib    PNG、JPG 等转成 .Lib（导出的目录改完也这样装回去）
  python3 Tools/LibTool/lib.py set    CArmour/00 816 新图.png   只换一张
  python3 Tools/LibTool/lib.py check  CArmour/00         检查每张图能不能解开

图库可以写成 Data 目录下的名字（CArmour/00），也可以写文件路径。覆盖原文件时，第一次会留一份 .bak。
"""
import argparse
import json
import sys
from pathlib import Path

from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
from mirlib import PICTURES, Library, prepare, retire_hd

DATA = Path(__file__).resolve().parents[2] / "Build/Client/Debug/Data"


def find(name, must_exist=True):
    for path in (Path(name), Path(f"{name}.Lib"), DATA / name, DATA / f"{name}.Lib"):
        if path.is_file(): return path
    if must_exist: raise ValueError(f"找不到图库 {name}")
    return Path(name) if Path(name).suffix.lower() == ".lib" else Path(f"{name}.Lib")


def info(a):
    path = find(a.library)
    library = Library.read(path)
    full = [f for f in library.frames if not f.blank]
    print(f"{path}\n版本 {library.version}，{len(library.frames)} 帧，其中 {len(full)} 帧有图，{sum(1 for f in full if f.mask)} 帧有第二层")
    if full: print(f"最大 {max(f.width for f in full)}x{max(f.height for f in full)}")
    for n in library.animations:
        print(f"  {n.name:<14} 从 {n.start} 开始，每个方向 {n.count} 帧，间隔 {n.skip}，每帧 {n.interval} 毫秒{'，倒放' if n.reverse else ''}{'，叠加发光' if n.blend else ''}")


def export(a):
    library, folder = Library.read(find(a.library)), Path(a.folder)
    if folder.exists() and any(folder.iterdir()): raise ValueError(f"{folder} 不是空的，换一个目录")
    folder.mkdir(parents=True, exist_ok=True)
    count = 0
    for i, frame in enumerate(library.frames):
        for layer, name in ((frame, f"{i:05}.png"), (frame.mask, f"{i:05}-mask.png")):
            if layer and not layer.blank:
                layer.image().save(folder / name)
                count += 1
    (folder / "library.json").write_text(json.dumps(library.describe(), ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"导出 {count} 张图到 {folder}")


def pack(a):
    source, target = Path(a.source), find(a.library, False)
    files = [source] if source.is_file() else sorted(p for p in source.iterdir() if p.suffix.lower() in PICTURES)
    if not files: raise ValueError(f"{source} 里没有图片")
    if target.exists() and not a.force: raise ValueError(f"{target} 已经存在；确定要覆盖就加 --force")
    about = source / "library.json"
    pictures = []
    for file in files:
        with Image.open(file) as picture: pictures.append((file.name, picture.convert("RGBA")))
    library = Library.build(pictures, json.loads(about.read_text("utf-8")) if about.is_file() else None, a.key, a.tolerance, a.trim, a.x, a.y)
    backup = library.write(target)
    moved = retire_hd(target, range(len(library.frames))) if a.force else 0
    print(f"{len(files)} 张图写入 {target}，共 {len(library.frames)} 帧" + (f"，原文件备份为 {backup}" if backup else "") + (f"，停用 {moved} 张旧高清图" if moved else ""))
    if not a.key and any(f.suffix.lower() in (".jpg", ".jpeg") for f in files): print("提示：JPG 没有透明色，背景会一起显示。要去掉背景加 --key auto")


def put(a):
    path = find(a.library)
    library = Library.read(path)
    if not 0 <= a.index < len(library.frames): raise ValueError(f"没有第 {a.index} 帧，一共 {len(library.frames)} 帧")
    frame = library.frames[a.index]
    with Image.open(a.picture) as picture: image, left, top = prepare(picture, a.key, a.tolerance, a.trim)
    if not image: raise ValueError("去掉背景以后图里什么都没有了")
    frame.put(image)
    frame.x, frame.y = (frame.x if a.x is None else a.x) + left, (frame.y if a.y is None else a.y) + top
    backup, moved = library.write(path), retire_hd(path, [a.index])
    print(f"已替换 {path} 的第 {a.index} 帧，偏移 {frame.x},{frame.y}" + (f"，原文件备份为 {backup}" if backup else "") + (f"，停用 {moved} 张旧高清图" if moved else ""))


def check(a):
    library, bad = Library.read(find(a.library)), 0
    for i, frame in enumerate(library.frames):
        for layer in (frame, frame.mask):
            try:
                if layer: layer.image()
            except Exception as e:
                bad += 1
                print(f"第 {i} 帧解不开：{e}")
    print(f"{len(library.frames)} 帧，{bad} 帧有问题")
    return bad > 0


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    commands = parser.add_subparsers(dest="command")
    def command(name, run, *names):
        c = commands.add_parser(name)
        for n in names: c.add_argument(n, type=int if n == "index" else str)
        c.set_defaults(run=run)
        return c
    def cutting(c, place):
        c.add_argument("--key", help="去掉背景：auto（按四角的颜色）、black、white 或 #rrggbb")
        c.add_argument("--tolerance", type=int, default=40, help="和背景色差多少还算背景，0-255")
        c.add_argument("--trim", action="store_true", help="裁掉透明边，偏移跟着调整")
        c.add_argument("--x", type=int, default=place)
        c.add_argument("--y", type=int, default=place)
    command("info", info, "library")
    command("export", export, "library", "folder")
    c = command("pack", pack, "source", "library")
    cutting(c, 0)
    c.add_argument("--force", action="store_true", help="覆盖已有的图库")
    cutting(command("set", put, "library", "index", "picture"), None)
    command("check", check, "library")
    c = command("ui", None)
    c.add_argument("--port", type=int, default=5095)
    c.add_argument("--no-browser", action="store_true")
    a = parser.parse_args()
    try:
        if a.command in (None, "ui"):
            from ui import serve
            return serve(DATA, getattr(a, "port", 5095), not getattr(a, "no_browser", False))
        return a.run(a)
    except (ValueError, OSError) as e:
        print(f"出错：{e}", file=sys.stderr)
        return 1


if __name__ == "__main__": sys.exit(main())
