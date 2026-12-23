const $ = (id) => document.getElementById(id);

// Mentorship and marriage: MentorDialog and RelationshipDialog in one panel, plus the three
// yes/no boxes GameScene raises for the other side of each (GameScene.cs:6204-6235).

// S.MentorUpdate does not say which side the player is on. Native tells them apart by level
// (MentorDialog.UpdateInterface), which the level gap the server demands makes safe.
export function mentorRole(user, mentor) {
  if (!mentor?.Name) return "none";
  return (user?.Level || 0) > mentor.Level ? "mentor" : "student";
}

export function shortDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value || "");
  // CharacterInfo.MarriedDate is DateTime.MinValue for someone who never married;
  // RelationshipDialog treats anything before 2000 as "never".
  return match && Number(match[1]) >= 2000 ? match.slice(1).join("-") : "";
}

export function loverLines(lover) {
  if (lover?.Name) return [
    `配偶：${lover.Name}`,
    `结婚日期：${shortDate(lover.Date) || "未知"}（${lover.MarriedDays} 天）`,
    // The map name is the only online flag S.LoverUpdate has.
    lover.MapName ? `所在地图：${lover.MapName}` : "对方不在线",
  ];
  const divorced = shortDate(lover?.Date);
  return divorced ? ["未婚", `上次离婚：${divorced}`] : ["未婚"];
}

export function mentorLines(user, mentor) {
  const role = mentorRole(user, mentor);
  if (role === "none") return ["没有师徒关系"];
  const lines = [`${role === "mentor" ? "徒弟" : "师傅"}：${mentor.Name} · Lv.${mentor.Level} · ${mentor.Online ? "在线" : "不在线"}`];
  if (role === "mentor") lines.push(`徒弟累计经验：${Number(mentor.MenteeEXP || 0).toLocaleString()}`);
  return lines;
}

const REQUESTS = {
  MarriageRequest: { reply: "MarriageReply", text: (p) => `${p.Name} 向你求婚，是否接受？` },
  DivorceRequest: { reply: "DivorceReply", text: (p) => `${p.Name} 请求与你离婚，是否同意？` },
  MentorRequest: { reply: "MentorReply", text: (p) => `${p.Name}（Lv.${p.Level}）想拜你为师，是否接受？` },
};

export class RelationPanel {
  constructor(getUser, send) {
    this.getUser = getUser; this.send = send;
    this.panel = $("relation-panel");
    this.reset();
  }
  reset() {
    this.mentor = null; this.lover = null;
    // PlayerObject.AllowMentor, AllowMarriage and AllowLoverRecall are plain fields on an
    // object built at every login, so all three start off; each command flips one, and the
    // server confirms in chat only. Counting our own flips from off is therefore exact.
    this.allowMentor = false; this.allowMarriage = false; this.allowRecall = false;
    this.requests = [];
    this.disarm();
    if (this.panel) this.panel.hidden = true;
    this.ask();
    this.status("");
    this.render();
  }
  toggle() {
    this.panel.hidden = !this.panel.hidden;
    this.disarm();
    this.render();
  }
  close() { this.panel.hidden = true; this.disarm(); }
  status(text) { $("relation-status").textContent = text; }
  disarm() { clearTimeout(this.armTimer); this.armed = false; }

  // The server refuses further requests of a kind until the open one is answered, so an
  // unanswered box must not be overwritten by one of another kind: they queue.
  ask() {
    const next = this.requests[0];
    $("relation-invite").hidden = !next;
    if (next) $("relation-invite-text").textContent = REQUESTS[next.type].text(next);
  }
  answer(accept) {
    const request = this.requests.shift();
    if (request) this.send(REQUESTS[request.type].reply, { AcceptInvite: !!accept });
    this.ask();
  }

  addMentor(name) {
    const trimmed = String(name || "").trim();
    if (!trimmed) return this.status("请输入师傅的角色名");
    if (trimmed === this.getUser()?.Name) return this.status("不能拜自己为师");
    if (this.mentor?.Name) return this.status("你已经有师徒关系了");
    if (!this.send("AddMentor", { Name: trimmed })) return this.status("连接已断开");
    $("mentor-name").value = "";
    this.status("已提交，结果见聊天栏");
  }
  // C.CancelMentor starts a cooldown for the player who sends it, which native warns about in
  // a message box. Here the button asks for a second press.
  cancelMentor() {
    if (!this.mentor?.Name) return;
    if (!this.armed) {
      this.armed = true;
      this.armTimer = setTimeout(() => { this.disarm(); this.render(); }, 5000);
      this.status("解除后有一段时间不能再建立师徒关系，再点一次确认");
    } else {
      this.disarm();
      this.send("CancelMentor");
      this.status("");
    }
    this.render();
  }
  toggleMentor() {
    if (this.send("AllowMentor")) this.allowMentor = !this.allowMentor;
    this.render();
  }
  // One command, two meanings: MirConnection.ChangeMarriage flips proposals for a single
  // player and spouse recall for a married one.
  toggleMarriage() {
    const field = this.lover?.Name ? "allowRecall" : "allowMarriage";
    if (this.send("ChangeMarriage")) this[field] = !this[field];
    this.render();
  }
  // Neither command names anybody: the server takes whoever stands on the cell ahead, and
  // wants the two facing each other.
  propose() {
    if (this.send("MarriageRequest")) this.status("求婚已提交：需要两人面对面，且对方允许求婚");
  }
  divorce() {
    if (this.send("DivorceRequest")) this.status("离婚请求已提交：需要与配偶面对面，由对方同意");
  }

  receive(type, p) {
    if (type === "MentorUpdate") { this.mentor = p?.Name ? p : null; this.disarm(); }
    else if (type === "LoverUpdate") this.lover = p;
    else if (REQUESTS[type]) {
      this.requests = [...this.requests.filter((r) => r.type !== type), { type, ...p }];
      this.ask();
      return;
    } else return;
    this.render();
  }
  render() {
    if (!this.panel || this.panel.hidden) return;
    const fill = (id, lines) => $(id).replaceChildren(...lines.map((line) => {
      const row = document.createElement("p"); row.textContent = line; return row;
    }));
    const bonded = !!this.mentor?.Name, married = !!this.lover?.Name;
    fill("mentor-info", mentorLines(this.getUser(), this.mentor));
    $("mentor-name").hidden = bonded; $("mentor-add").hidden = bonded;
    $("mentor-cancel").hidden = !bonded;
    $("mentor-cancel").textContent = this.armed ? "确认解除" : "解除师徒";
    const switchButton = (id, label, on) => {
      $(id).textContent = `${label}：${on ? "开" : "关"}`;
      $(id).setAttribute("aria-pressed", String(on));
    };
    switchButton("mentor-allow", "允许拜师", this.allowMentor);
    fill("lover-info", loverLines(this.lover));
    $("marry").hidden = married; $("divorce").hidden = !married;
    switchButton("marriage-allow", married ? "允许配偶召唤" : "允许求婚", married ? this.allowRecall : this.allowMarriage);
  }
}
