// Meat over a campfire. The server keeps the time and decides (Server/MirObjects/Cook.cs); it starts
// and stops the bar with the packets of a quest timer, under the key "roast".
export const ROAST_KEY = "roast", MEAT = 15;
// Where the stages begin, in hundredths of the whole time, the same as in CookBook.cs.
export const DONE_AT = 55, PERFECT_AT = 75, PAST_AT = 88;

export function stageAt(percent) {
  if (percent < DONE_AT) return "raw";
  if (percent >= 100) return "burnt";
  return percent >= PERFECT_AT && percent < PAST_AT ? "perfect" : "done";
}
const WORDS = { raw: "还是生的…", done: "熟了，滋滋冒油", perfect: "火候正好！", burnt: "烤焦了" };
const TEA = { raw: "叶子还湿着…", done: "焙干了，茶香出来了", perfect: "火候正好！", burnt: "焙焦了" };

export class RoastBar {
  /// <summary>takeOff is called when the player clicks the bar or presses its key.</summary>
  constructor(takeOff, root = document.getElementById("roast"), clock = () => performance.now(), key = ROAST_KEY, words = WORDS) {
    this.key = key; this.words = words;
    this.takeOff = takeOff; this.root = root; this.clock = clock; this.until = null;
    root.onclick = () => this.press();
    root.style.setProperty("--done", `${DONE_AT}%`);
    root.style.setProperty("--perfect", `${PERFECT_AT}%`);
    root.style.setProperty("--past", `${PAST_AT}%`);
  }
  get active() { return this.until !== null; }
  receive(type, packet) {
    if (packet.Key !== this.key) return false;
    if (type === "ExpireTimer") this.stop();
    else {
      this.since = this.clock(); this.until = this.since + packet.Seconds * 1000;
      this.said = this.key === ROAST_KEY && packet.Type === 1 ? TEA : this.words; // Cook.cs: 1 for tea
      this.root.hidden = false;
      this.draw();
    }
    return true;
  }
  /// <summary>Takes the meat off. False when there is none on the fire.</summary>
  press() {
    if (!this.active) return false;
    this.takeOff();
    return true;
  }
  stop() { this.until = null; this.root.hidden = true; }
  draw() {
    if (!this.active) return;
    const percent = Math.min(100, (this.clock() - this.since) / (this.until - this.since) * 100), stage = stageAt(percent);
    this.root.querySelector("i").style.left = `${percent}%`;
    this.root.dataset.stage = stage;
    const words = this.root.querySelector("strong");
    if (words.textContent !== this.said[stage]) words.textContent = this.said[stage];
    requestAnimationFrame(() => this.draw());
  }
}
