import { MEAT } from "./roast.js";
import { herbal } from "./herbs.js";

// What 1.76 has no picture of is drawn by Tools/IconArt. Everything else has its number in Items.Lib.
export const icon = (name) => `icons/${name}.webp`;
const FOOD = {
  烤鸡肉: "chicken", 烤肉: "meat", 白鹿肉: "white-deer-raw", 烤白鹿肉: "white-deer", 硬木: "hardwood", 果木: "fruitwood",
  粗盐: "salt", 辣椒: "chili", 薄荷: "mint", 花椒: "pepper", 孜然: "cumin", 藏红花: "saffron", 灵芝粉: "lingzhi", 麝香: "musk", 钩: "hook", 钉耙: "rake",
};
// What the herbalist's stove makes: medicines by their number in Envir/Medicines.txt, treated herbs by the herb's.
const BREWS = ["桔梗汤", "忍冬汤", "芍药甘草汤", "佛手散", "泻心汤", "藿香半夏汤", "牵牛大黄散", "麻黄附子甘草汤", "参附汤", "菖蒲丹参饮", "石斛黄精饮", "蛇胆菊花饮", "麻沸散"];
const TREATED = { 制附子: 285, 制半夏: 294, 制曼陀罗花: 302, 制牵牛子: 329, 制钩吻: 316 };
/// <summary>The teas by their bush's number in the book: the leaves as picked, and what they are roasted to.</summary>
export const TEAS = { 鲜蒙顶: "t-464", 鲜阳羡: "t-465", 鲜仙茗: "t-466", 鲜紫笋: "t-467", 蒙顶茶: "c-464", 阳羡茶: "c-465", 瀑布仙茗: "c-466", 紫笋茶: "c-467" };
export const isLeaf = (info) => info?.Type === 16 && info.Shape === 44;
export const isTea = (info) => info?.Type === 13 && info.Shape === 8;
export const FOOD_ICONS = Object.values(FOOD);
/// <summary>Whether it is a herb: 41, or 42 for one that is poisonous (Tools/Mir176Import/Extras.cs).</summary>
export const isHerb = (info) => info?.Type === 16 && (info.Shape === 41 || info.Shape === 42);
/// <summary>Whether it is a poisonous herb that has not been treated, or one that has.</summary>
export const isRaw = (info) => info?.Type === 16 && info.Shape === 42;
export const isTreated = (info) => info?.Type === 16 && info.Shape === 43;
export const itemIcon = (info) => info.Name === "蛇胆" ? icon("gall")
  : info.Type === 13 && BREWS.includes(info.Name) ? icon(`m-${BREWS.indexOf(info.Name) + 1}`)
  : Object.hasOwn(TEAS, info.Name) ? icon(TEAS[info.Name])
  : Object.hasOwn(TREATED, info.Name) ? icon(`p-${TREATED[info.Name]}`)
  : isHerb(info) && herbal.byName.has(info.Name) ? icon(herbal.byName.get(info.Name).number) : Object.hasOwn(FOOD, info.Name) ? icon(FOOD[info.Name]) : `/assets/frame?library=Items&index=${info.Image}`;

export const GRADES = { poor: "下等", fair: "中等", good: "上等", best: "极品" };
/// <summary>Whether it is roast meat: a potion of Shape 6 (Server/MirObjects/Cook.cs).</summary>
export const isMeal = (info) => info?.Type === 13 && info.Shape === 6;
/// <summary>Firewood and roasting spices, by their Shape there too; Effect is the grade.</summary>
export const isWood = (info) => info?.Type === 17 && info.Shape === 30;
export const isSpice = (info) => info?.Type === 16 && (info.Shape === 40 || info.Shape === 41);
/// <summary>How good a piece is, from nothing to 1.</summary>
export const qualityOf = (item) => (item.MaxDura ? Math.min(1, item.CurrentDura / item.MaxDura) : 1);
/// <summary>How good a piece of meat, raw or roast, is, which the colour behind its picture shows; null for all else.</summary>
export function foodGrade(item, info) {
  if (info?.Type !== MEAT && !isMeal(info) && !isTea(info)) return null;
  const part = qualityOf(item);
  return part < 0.4 ? "poor" : part < 0.65 ? "fair" : part < 0.9 ? "good" : "best";
}
