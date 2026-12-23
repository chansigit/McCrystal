export function chatCommand(value, connected) {
  if (!connected) throw new Error("尚未连接到游戏，消息未发送");
  const message = value.trim();
  if (!message) return null;
  if (message.length > 80) throw new Error("消息不能超过 80 字符");
  return { Message: message, LinkedItems: [] };
}

/// <summary>Lines sent from the chat box, for the up and down keys. Kept until the page closes.</summary>
export class ChatHistory {
  constructor(limit = 50) { this.limit = limit; this.lines = []; this.index = 0; this.draft = ""; this.secret = false; }
  add(line) {
    // The line after @LOGIN is the GM password.
    const secret = this.secret;
    this.secret = /^@login\b/i.test(line.trim());
    if (!secret && line !== this.lines.at(-1)) this.lines.push(line);
    if (this.lines.length > this.limit) this.lines.shift();
    this.index = this.lines.length;
  }
  /// <summary>The line one step back (-1) or forward (1); null when there is none that way.</summary>
  move(step, current) {
    const next = this.index + step;
    if (next < 0 || next > this.lines.length) return null;
    // What was being typed comes back after the newest line.
    if (this.index === this.lines.length) this.draft = current;
    this.index = next;
    return next === this.lines.length ? this.draft : this.lines[next];
  }
}
