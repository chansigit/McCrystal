// The same button and slider stand on the screen one logs in from and in the game.
const CONTROLS = ["login-sound", "sound"], KEPT = "crystal-sound";
export class GameAudio {
  constructor(storage = globalThis.localStorage) {
    this.buffers = new Map(); this.active = new Set(); this.volume = 0.35; this.muted = false;
    this.epoch = 0; this.storage = storage;
    try {
      const { volume, muted } = JSON.parse(storage?.getItem(KEPT)) || {};
      if (volume >= 0 && volume <= 1) this.volume = volume;
      this.muted = muted === true;
    } catch { /* nothing was kept, or it cannot be read */ }
    this.music = new Audio(); this.music.loop = true; this.music.preload = "none";
    const unlock = () => this.unlock();
    window.addEventListener("pointerdown", unlock, { capture: true });
    window.addEventListener("keydown", unlock, { capture: true });
    document.addEventListener("click", (event) => {
      const button = event.target.closest?.("button");
      if (!button || button.disabled) return;
      // An item slot names its item's sound, or none; the second click of a double says nothing.
      const own = button.dataset?.sound;
      if (own === undefined) this.play(10104);
      else if (own && event.detail < 2) this.play(Number(own));
    }, { capture: true });
    for (const name of CONTROLS) {
      document.getElementById(`${name}-toggle`).onclick = () => {
        this.muted = !this.muted; this.keep(); this.update();
        if (this.muted) this.clearEffects();
        else this.unlock();
      };
      document.getElementById(`${name}-volume`).oninput = (event) => { this.volume = Number(event.target.value) / 100; this.keep(); this.update(); };
    }
    this.update();
  }
  keep() {
    try { this.storage?.setItem(KEPT, JSON.stringify({ volume: this.volume, muted: this.muted })); } catch { /* not kept, then */ }
  }
  unlock() {
    if (!this.context) {
      this.context = new AudioContext();
      this.gain = this.context.createGain(); this.gain.connect(this.context.destination); this.update();
      for (const id of [10001, 10002, 10003, 10004]) this.load(id);
    }
    // "suspended" before the first gesture, "interrupted" after a sleep or a change of headphones.
    if (this.context.state !== "running") this.context.resume().then(() => this.update()).catch(() => {});
    this.startMusic();
  }
  setMusic(id) {
    const next = Number.isInteger(id) && id > 0 ? id : null;
    if (next === this.musicID) return;
    this.music.pause(); this.musicID = next;
    if (next === null) { this.music.removeAttribute("src"); this.music.load(); return; }
    this.music.src = `/assets/sound?id=${next}`;
    this.startMusic();
  }
  clearEffects() {
    this.epoch++;
    for (const source of this.active) source.stop();
  }
  startMusic() {
    if (this.musicID !== null && this.musicID !== undefined && !this.muted && this.volume > 0 && this.music.paused)
      this.music.play().catch(() => {});
  }
  update() {
    if (this.gain) this.gain.gain.value = this.muted ? 0 : this.volume;
    this.music.volume = this.volume; this.music.muted = this.muted;
    if (this.muted || !this.volume) this.music.pause();
    else this.startMusic();
    for (const name of CONTROLS) {
      const button = document.getElementById(`${name}-toggle`);
      button.setAttribute("aria-pressed", String(!this.muted));
      button.title = this.muted ? "开启声音" : "静音";
      button.setAttribute("aria-label", button.title);
      button.classList.toggle("muted", this.muted);
      document.getElementById(`${name}-volume`).value = String(Math.round(this.volume * 100));
    }
  }
  load(id) {
    if (!this.buffers.has(id)) {
      this.buffers.set(id, fetch(`/assets/sound?id=${id}`).then((response) => {
        // Many monsters have no swing in the sound folder; asking once is enough.
        if (response.status === 404) return null;
        if (!response.ok) throw new Error("Missing sound");
        return response.arrayBuffer();
      }).then((data) => data && this.context.decodeAudioData(data)).catch(() => {
        // Not remembered: a server that was restarting would leave the sound silent for good.
        this.buffers.delete(id);
        return null;
      }));
      if (this.buffers.size > 64) this.buffers.delete(this.buffers.keys().next().value);
    }
    return this.buffers.get(id);
  }
  /// <summary>The sound of rain and of snowy wind, each from 0 to 1. Made here: the game has none.</summary>
  setWeather(rain, wind) {
    if (this.context?.state !== "running") return;
    if (!this.weather) {
      if (!rain && !wind) return;
      const { context } = this, noise = context.createBuffer(1, context.sampleRate * 5, context.sampleRate), data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      this.noise = noise;
      const voice = (type, frequency, Q) => {
        const source = context.createBufferSource(), filter = context.createBiquadFilter(), gain = context.createGain();
        source.buffer = noise; source.loop = true; filter.type = type; filter.frequency.value = frequency; filter.Q.value = Q; gain.gain.value = 0;
        source.connect(filter).connect(gain).connect(this.gain); source.start(0, Math.random() * 5);
        return { gain: gain.gain, frequency: filter.frequency };
      };
      this.weather = { patter: voice("bandpass", 3200, 0.5), roar: voice("lowpass", 700, 0.3), wind: voice("bandpass", 380, 1.6) };
    }
    const { patter, roar, wind: gale } = this.weather, at = this.context.currentTime;
    patter.gain.setTargetAtTime(rain * 0.16, at, 0.4);
    roar.gain.setTargetAtTime(rain * rain * 0.30, at, 0.4);
    gale.gain.setTargetAtTime(wind * wind * (0.16 + 0.10 * Math.sin(at * 0.5)), at, 0.8);
    gale.frequency.setTargetAtTime(380 + 140 * Math.sin(at * 0.37) + 60 * Math.sin(at * 1.1), at, 0.8);
  }
  /// <summary>A clap of thunder after a delay in ms; the longer it took, the farther and softer it is.</summary>
  thunder(delay) {
    if (this.context?.state !== "running" || !this.noise) return;
    const { context } = this, at = context.currentTime + delay / 1000, near = 1 - delay / 3500;
    const source = context.createBufferSource(), filter = context.createBiquadFilter(), gain = context.createGain();
    source.buffer = this.noise; source.loop = true; filter.type = "lowpass"; filter.Q.value = 0.8;
    filter.frequency.setValueAtTime(200 + 900 * near, at); filter.frequency.exponentialRampToValueAtTime(70, at + 2.2);
    gain.gain.setValueAtTime(0.0001, at); gain.gain.exponentialRampToValueAtTime(0.5 + 0.9 * near, at + 0.05);
    for (const [t, level] of [[0.5, 0.35], [0.8, 0.7], [1.6, 0.3], [2.1, 0.45], [4.5, 0.0001]]) gain.gain.exponentialRampToValueAtTime(level * (0.5 + 0.5 * near) + 0.0001, at + t);
    source.connect(filter).connect(gain).connect(this.gain); source.start(at, Math.random() * 5); source.stop(at + 4.6);
    source.onended = () => gain.disconnect();
  }
  async play(id, maxDelay = 700) {
    if (this.muted || !this.volume || this.context?.state !== "running") return;
    const requested = performance.now();
    const epoch = this.epoch;
    const buffer = await this.load(id);
    if (!buffer || epoch !== this.epoch || this.muted || this.context.state !== "running" || performance.now() - requested > maxDelay) return;
    // In a crowd the oldest sound gives way, so the player's own is never the one left out.
    if (this.active.size >= 12) {
      const oldest = this.active.values().next().value;
      this.active.delete(oldest); oldest.stop();
    }
    const source = this.context.createBufferSource(); source.buffer = buffer; source.connect(this.gain);
    this.active.add(source); source.onended = () => { this.active.delete(source); source.disconnect(); };
    source.start();
  }
}
