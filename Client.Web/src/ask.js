// Questions put to the player inside the game. The browser's own confirm, prompt and alert stop the whole page,
// the game with it, until they are answered; this box leaves everything running. A question takes the place of
// the one before it, and an answer comes late: whoever asks has to look again at what it was about.
let box = null;

function open(text, value, then) {
  close();
  box = document.createElement("form");
  box.id = "ask"; box.setAttribute("role", "dialog"); box.setAttribute("aria-label", text);
  const words = document.createElement("p"), buttons = document.createElement("div");
  words.textContent = text;
  const input = value == null ? null : Object.assign(document.createElement("input"), { type: "text", inputMode: "numeric", value, ariaLabel: "数量" });
  const yes = Object.assign(document.createElement("button"), { type: "submit", textContent: "确定" });
  const no = Object.assign(document.createElement("button"), { type: "button", textContent: "取消" });
  no.onclick = close;
  buttons.append(yes, no);
  box.append(words, ...(input ? [input] : []), buttons);
  box.onsubmit = (event) => { event.preventDefault(); const answer = input?.value; close(); then(answer); };
  box.onkeydown = (event) => { if (event.key === "Escape") { event.stopPropagation(); close(); } };
  document.body.append(box);
  input?.focus(); input?.select(); // a plain question leaves the keys to the game
}
export function close() { box?.remove(); box = null; }

/// <summary>What the panels ask with. `then` is called only when the player agrees, with the text typed for a count.</summary>
export const dialog = {
  yes: (text, then) => open(text, null, then),
  count: (text, value, then) => open(text, String(value), then),
};
