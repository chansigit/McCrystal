#!/usr/bin/env python3
"""Makes the list of herbs of the game, Envir/Herbal.txt, from the text of 《本草纲目》's 草部 (volumes 12 to 21).

    python3 Tools/Herbal/read.py SOURCES > Packs/mir-176/Envir/Herbal.txt

SOURCES holds the wikitext of the eleven pages 草之一 … 草之十 and 雜草 of 本草綱目 at zh.wikisource.org, a file
each: 一.txt … 十.txt, 雜草.txt. It needs opencc-python-reimplemented, as the source is in traditional characters.
A line each: number|name|class|warmth|tastes|poison|what the book says of where it grows. Numbers are what characters
remember their finds by, so once the game has them a herb must keep its own: only ever add at the end.
"""
import re
import sys
from pathlib import Path

from opencc import OpenCC

simple = OpenCC("t2s").convert
CLASSES = [("一", "山草"), ("二", "山草"), ("三", "芳草"), ("四", "隰草"), ("五", "隰草"), ("六", "毒草"), ("七", "蔓草"),
           ("八", "水草"), ("九", "石草"), ("十", "苔草"), ("雜草", "杂草")]
# Parts of a plant and headings of the text, which are written like the names of herbs.
PARTS = set("根 叶 花 实 子 苗 茎 梢 稍 头 芦 芦头 蘆 仁 汁 皮 壳 蔓 藤 穗 芽 蕊 须 节 毛 笋 梗 心 角 瓤 蕤核 根皮 茎叶 花叶 根叶 叶茎 苗叶 茎根 子仁 "
            "释名 集解 修治 气味 主治 发明 正误 附方 附录 根及实 实根 藤汁 叶及茎中白汁 中白汁 花及子 浆 灰 油 滓 白英 根茎 茎叶根 隐忍叶".split())
# What the pages have wrongly, or in characters no font has.
NAMES = {"野狼毒": "狼毒", "野狼牙": "狼牙", "野狼尾草": "狼尾草", "野狼把草": "狼把草", "茹": "蕳茹", "朮": "术", "赤箭天麻": "天麻", "瑣陽": "锁阳", "局箬": "蒟蒻", "琐阳": "锁阳",
         "鼠-{曲}-草": "鼠曲草", "舩底苔": "船底苔", "律草": "葎草", "蓄": "萹蓄", "千岁": "千岁蘽", "萝": "萝藦", "白藓": "白鲜", "白芨": "白及",
         "苏": "紫苏", "莎根、香附子": "香附子", "独活羌活": "独活", "大蓟、小蓟": "大蓟", "常山、蜀漆": "常山", "营实、墙蘼": "蔷薇",
         "茺蔚": "益母草", "红蓝花": "红花", "芎䓖": "川芎"}


def tidy(text):
    text = re.sub(r"\{\{[^{}|]*\|?([^{}]*)\}\}|<[^>]+>|\[\[(?:[^\]|]*\|)?|\]\]|'''?|__\w+__", lambda m: m[1] or "", text)
    return simple(re.sub(r"\s+", "", text)).replace("︰", "：")


def herbs(page):
    """The headings that are herbs, each with its text up to the next one."""
    page = re.sub(r"(?m)^=+\s*(釋名|集解|修治|氣味|主治|發明|附方)\s*=+", r"【\1】", page)
    parts = re.split(r"(?m)^(=+)\s*(.*?)\s*=+\s*$", page)
    found, inside = [], False
    for level, title, body in zip(parts[1::3], parts[2::3], parts[3::3]):
        name = re.sub(r"【附录】|（.*?）|\(.*?\)|【.*?】", "", tidy(title)).strip("．。、 ")
        if name.startswith("草之") or re.search(r"草[类]?[上下]?[一二三四五六七八九十]+种|类$", name): continue
        name = NAMES.get(simple(title.strip()), NAMES.get(name, name))
        if not name or name in PARTS or len(name) > 7 or re.search(r"[，。]", name):
            if found: found[-1][1] += "\n" + body
            continue
        found.append([name, body])
    return found


def after(text, heading, most):
    """The first sentence or two under a heading, without who said it."""
    at = re.search(rf"【{heading}】", text)
    if not at: return ""
    rest = re.sub(r"《[^》]*》曰：|^.{1,4}曰：|（[^）]*）", "", text[at.end():at.end() + 400].split("【")[0])
    out = ""
    for sentence in re.findall(r"[^。]+。", rest):
        if out and len(out) + len(sentence) > most: break
        out += re.sub(r"^.{1,3}曰：", "", sentence)
    return out[:most * 2]


def main():
    seen, n = set(), 0
    print("; 《本草纲目》草部的药名、性味和产地，由 Tools/Herbal/read.py 从维基文库的点校本整理（CC BY-SA）。")
    print("; 编号|名字|类|性|味|毒|书上的话。编号会记进角色存档，只能往后加，不能改。")
    for file, kind in CLASSES:
        for name, body in herbs((Path(sys.argv[1]) / f"{file}.txt").read_text()):
            if name in seen: continue
            text = tidy(body)
            if len(text) < 12: continue
            seen.add(name)
            n += 1
            nature = after(text, "气味", 10)[:14]
            warmth = next((w for w in ("大热", "大寒", "微温", "微寒", "热", "温", "暖", "寒", "凉", "冷", "平") if w in nature), "")
            tastes = "".join(t for t in "甘苦辛酸咸淡涩" if t in nature)
            if name in ("天麻", "香蒲"): warmth, tastes = {"天麻": ("温", "辛"), "香蒲": ("平", "甘")}[name]   # given for a part of it
            poison = next((p for p in ("大毒", "小毒", "无毒", "有毒") if p in nature), "")
            says = after(text, "集解", 44) or re.sub(r"【[^】]*】|（[^）]*）|^.{1,4}曰：", "", text)[:60]
            print("|".join((str(n), name, kind, warmth, tastes, "" if poison == "无毒" else poison, says.replace("|", ""))))
    print(n, "herbs", file=sys.stderr)


main()
