"use strict";
/* A table other than the server's own lives under /t/<id>/ : whatever this page asks of the server is then asked of that table. */
const BASE = (location.pathname.match(/^\/t\/[a-z0-9-]+/) || [""])[0];
if (BASE) {
  const ask = window.fetch.bind(window);
  window.fetch = (url, options) => ask(typeof url === "string" && (/^\/api\//.test(url) || /^\/static\/[a-z_]+\.json/.test(url)) ? BASE + url : url, options);
  document.querySelectorAll('a[href^="/?"]').forEach(a => a.setAttribute("href", BASE + a.getAttribute("href")));
}
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids);
  return n;
};
const PROJECTOR = new URLSearchParams(location.search).get("vue") === "projecteur";
/* ?demo=etats: a living picture of every condition of the rules on figurines, to look at what each one shows. Nothing is sent to the table. */
const DEMO = new URLSearchParams(location.search).get("demo");
if (DEMO) HTMLDialogElement.prototype.showModal = function () {};          // nothing to choose on a demonstration page: no window comes over the picture
/* The time of day shown beside the scene's title: a drawing, never an hour. The GM sets it in [ETAT] {"moment": ...} and clears it when the characters cannot know. */
const MOMENTS = {
  aube: [t("world.aube"), `<svg viewBox="0 0 32 32"><g stroke="#ffd9a0" stroke-width="2" stroke-linecap="round"><line x1="16" y1="21" x2="28.2" y2="16.6"/><line x1="16" y1="21" x2="24.3" y2="11.0"/><line x1="16" y1="21" x2="16.0" y2="8.0"/><line x1="16" y1="21" x2="7.7" y2="11.0"/><line x1="16" y1="21" x2="3.8" y2="16.6"/></g><path d="M9 21a7 7 0 0 1 14 0z" fill="#ffc46b"/><line x1="3" y1="23" x2="29" y2="23" stroke="#9fb6c4" stroke-width="2" stroke-linecap="round"/></svg>`],
  jour: [t("world.jour"), `<svg viewBox="0 0 32 32"><g stroke="#ffe08a" stroke-width="2" stroke-linecap="round"><line x1="16" y1="16" x2="29.0" y2="16.0"/><line x1="16" y1="16" x2="25.2" y2="25.2"/><line x1="16" y1="16" x2="16.0" y2="29.0"/><line x1="16" y1="16" x2="6.8" y2="25.2"/><line x1="16" y1="16" x2="3.0" y2="16.0"/><line x1="16" y1="16" x2="6.8" y2="6.8"/><line x1="16" y1="16" x2="16.0" y2="3.0"/><line x1="16" y1="16" x2="25.2" y2="6.8"/></g><circle cx="16" cy="16" r="7.5" fill="#ffd34d" stroke="#1a2228" stroke-width="2"/></svg>`],
  crepuscule: [t("world.crepuscule"), `<svg viewBox="0 0 32 32"><path d="M8 21a8 8 0 0 1 16 0z" fill="#ff7a3d"/><line x1="3" y1="23" x2="29" y2="23" stroke="#c98a6a" stroke-width="2" stroke-linecap="round"/><line x1="8" y1="27" x2="24" y2="27" stroke="#8a5a4a" stroke-width="2" stroke-linecap="round"/></svg>`],
  nuit: [t("world.nuit"), `<svg viewBox="0 0 32 32"><path d="M21 4a12 12 0 1 0 7 17 10 10 0 0 1-7-17z" fill="#dfe9ff"/><circle cx="24" cy="8" r="1.2" fill="#dfe9ff"/><circle cx="28" cy="14" r=".9" fill="#dfe9ff"/></svg>`],
};
const DEMO_STATES = ["À terre", "Agrippé", "Assourdi", "Aveuglé", "Charmé", "Effrayé", "Empoisonné", "Entravé", "Étourdi", "Inconscient", "Invisible", "Neutralisé", "Paralysé", "Pétrifié", "Épuisement"];
function demoStates() {
  if (typeof ws === "undefined" || ws.readyState !== 1 || !window.fx) return void setTimeout(demoStates, 300);
  const faces = ["pj_magicienne.jpg", "pj_guerrier.jpg", "pj_roublard.jpg", "pj_clerc.jpg", "pj_barbare.jpg"];
  $$("dialog[open]").forEach(d => d.close());
  window.figs?.set(true);
  state = { started: true, scene: t("studio.demo_states"), etats: Object.fromEntries(DEMO_STATES.map(n => [n, [n]])),
    carte: { lieu: "demo", image: "map_sentier.jpg", cols: 16, rows: 9, pions: DEMO_STATES.map((n, i) => ({ nom: n, x: 1 + (i % 5) * 3, y: 1 + Math.floor(i / 5) * 3, pj: true, img: faces[i % 5] })) } };
  renderState();
  document.body.classList.add("demo");
}
const DEMO_SPELLS = [          // [name shown, words given to the effects engine, area or null]
  ["Décharge occulte", "Je lance Décharge occulte"], ["Projectile magique", "Je lance Projectile magique"], ["Trait de feu", "Je lance Trait de feu"], ["Rayon de givre", "Je lance Rayon de givre"],
  ["Orbe chromatique (acide)", "Je lance Orbe chromatique, acide"], ["Éclair", "Je lance Éclair de foudre"], ["Flamme sacrée", "Je lance Flamme sacrée"], ["Éclair guidé", "Je lance Éclair guidé, radiant"],
  ["Contact glacial", "Je lance Contact glacial"], ["Moquerie cruelle", "Je lance Moquerie cruelle"], ["Bouffée de poison", "Je lance Bouffée de poison"], ["Soins", "Je lance Soins"], [t("misc.spell_name_bouclier"), "Je lance Bouclier"],
  ["Flèche (arc long)", "J'attaque avec Arc long"], [t("misc.spell_name_épée_longue"), "J'attaque avec Épée longue", null, true], ["Marteau de guerre", "J'attaque avec Marteau de guerre", null, true],
  ["Dague", "J'attaque avec Dague", null, true], ["Hache d'armes", "J'attaque avec Hache d'armes", null, true], ["Masse d'armes", "J'attaque avec Masse d'armes", null, true], ["Bâton", "J'attaque avec Bâton", null, true], ["Lance", "J'attaque avec Lance", null, true],
  ["Griffes", "Griffes", null, true], ["Morsure", "Morsure", null, true], ["Mains nues", "J'attaque à mains nues", null, true],
  ["Arbalète légère", "J'attaque avec Arbalète légère"], ["Javeline lancée", "J'attaque avec Javeline"], ["Dague lancée", "J'attaque avec Dague"], ["Hachette lancée", "J'attaque avec Hachette"], ["Marteau léger lancé", "J'attaque avec Marteau léger"],
  ["Mains brûlantes (zone)", "Mains brûlantes", "fire"], ["Cône de froid (zone)", "Cône de froid", "cold"], ["Vague tonnante (zone)", "Vague tonnante", "thunder"], ["Nuage empoisonné (zone)", "Nuage puant, poison", "poison"],
  ["Tempête de foudre (zone)", "Appel de la foudre", "lightning"], ["Zone nécrotique", "Flétrissement, nécrotique", "necrotic"], ["Zone radiante", "Aube, radiant", "radiant"],
];
function demoSpells() {
  if (typeof ws === "undefined" || ws.readyState !== 1 || !window.fx) return void setTimeout(demoSpells, 300);
  $$("dialog[open]").forEach(d => d.close());
  window.figs?.set(true);
  const only = new URLSearchParams(location.search).get("sort"), list = only ? DEMO_SPELLS.filter(x => fold(x[0]).includes(fold(only))) : DEMO_SPELLS;
  state = { started: true, scene: t("studio.demo_effects"), etats: {},
    carte: { lieu: "demo", image: "map_sentier.jpg", cols: 16, rows: 9, pions: [{ nom: "Lanceur", x: 3, y: 4, pj: true, img: "pj_magicienne.jpg" }, { nom: "Cible", x: 11, y: 4, img: "pj_guerrier.jpg" }, { nom: "Voisin", x: 4, y: 5, img: "pj_barbare.jpg" }] } };
  renderState();
  document.body.classList.add("demo");
  const label = el("p", { id: "demo-label", textContent: t("studio.touch_effect") });
  $("#board").append(label);
  const run = ([name, words, zone, near]) => {
    const from = [3.5, 4.5], to = near ? [4.5, 5.5] : [11.5, 4.5];
    label.textContent = rn(name);
    if (zone) {
      const cells = [], near = zone === "fire" || zone === "cold" || zone === "thunder";          // a cone or a wave leaves the caster; the others fall around the target
      if (zone === "thunder") { for (let x = 4; x <= 6; x++) for (let y = 3; y <= 5; y++) cells.push([x, y]); }
      else if (near) { for (let x = 4; x <= (zone === "cold" ? 9 : 6); x++) for (let y = 0; y <= 8; y++) if (Math.abs(y - 4) <= (x - 3) * 0.55) cells.push([x, y]); }
      else for (let x = 9; x <= 13; x++) for (let y = 3; y <= 6; y++) if (Math.hypot(x - 11, y - 4.5) < 2.6) cells.push([x, y]);
      fx.area(cells, zone, near ? from : null, from);
    }
    else fx.play(words, from, to);
    window.__demoShown = name;
  };
  /* A button per effect, played when touched, as often as wanted; « Tout enchaîner » plays them one after the other. */
  let timer = null, i = 0;
  const bar = el("div", { id: "demo-bar" });
  const all = el("button", { type: "button", className: "primary", textContent: t("studio.play_all") });
  const stop = () => { clearInterval(timer); timer = null; all.textContent = t("studio.play_all"); };
  all.onclick = () => { if (timer) return stop(); all.textContent = t("studio.stop"); i = 0; run(list[i++ % list.length]); timer = setInterval(() => run(list[i++ % list.length]), 3000); };
  bar.append(all, ...list.map(x => { const b = el("button", { type: "button", textContent: rn(x[0]) }); b.onclick = () => { stop(); run(x); }; return b; }));
  document.body.append(bar);
  if (only) run(list[0]);
}
if (DEMO === "etats") addEventListener("load", () => setTimeout(demoStates, 600));
if (DEMO === "sorts") addEventListener("load", () => setTimeout(demoSpells, 600));
const ART = "/static/art/";
const METRES = 1.5;

let ws, state = {}, characters = [], cues = { ambience: {}, music: {}, sfx: {} }, portraits = [];
let who = "Table";
const aims = { of: null, kept: {} };    // the target of each character played on this screen
let target = null;              // the token this screen aims at: attacks and spells name it, so nobody has to say it
let seatOpen = false;            // the seat panel reopened during a game
const signed = n => (n >= 0 ? "+" : "") + n;

/* ---------- This device: which characters sit here, and whether it plays the sound ---------- */
const device = {
  seat: [], sound: true, watch: false, taken: [],      // watch: this screen only looks on; taken: characters played on other screens
  load() {
    try {
      const d = JSON.parse(localStorage.getItem("dnd-device") || "{}");
      this.seat = Array.isArray(d.seat) ? d.seat : [];
      this.sound = d.sound !== false;
      this.watch = !!d.watch;
    } catch { /* private window or blocked storage: defaults apply */ }
  },
  save(take = []) {
    try { localStorage.setItem("dnd-device", JSON.stringify({ seat: this.seat, sound: this.sound, watch: this.watch })); } catch { /* not kept */ }
    hello(take);
  },
  mine() { return characters.filter(c => this.seat.includes(c.id)); },
  plays(name) { return this.mine().some(c => c.nom === name); },          // a screen moves only the characters chosen on it
};
const screenId = (() => {              // this screen, the same after a reload: the table gives it back its own seats
  try { let id = localStorage.getItem("dnd-screen"); if (!id) { id = Math.random().toString(36).slice(2) + Date.now().toString(36); localStorage.setItem("dnd-screen", id); } return id; }
  catch { return ""; }
})();
function hello(take = []) { send({ type: "hello", id: screenId, sound: device.sound && !PROJECTOR, seat: device.mine().map(c => c.nom), ...(take.length ? { take } : {}) }); }

/* ---------- Audio: speech in order, looping beds, one-shot effects ---------- */
const VOICE_CHANGE_PAUSE = 950;          // milliseconds of silence between two lines spoken by different voices
const audio = {
  unlocked: false,
  vol: { voice: 1, music: 0.35, amb: 0.45, sfx: 0.7 },
  timeline: new Map(),   // seq -> item, played strictly in seq order
  next: null,            // seq being waited on
  speaking: null,        // current <audio>

  beds: { music: { el: null, id: null }, amb: { el: null, id: null } },
  get silent() { return PROJECTOR || !this.unlocked || !device.sound; },

  unlock() {
    if (this.unlocked) return;
    this.unlocked = true;
    const a = new Audio("data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=");
    a.play().catch(() => {});
    this.resume();
  },
  /* After a reload the browser waits for a tap before it plays anything: try at once, and say so if it refuses. */
  wake() {
    if (this.unlocked || PROJECTOR || !device.sound) return this.notice();
    const a = new Audio("data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=");
    a.play().then(() => { this.unlocked = true; this.resume(); }).catch(() => this.notice());
  },
  notice() { $("#sound-wake").hidden = PROJECTOR || !device.sound || this.unlocked || !state.started; },
  resume() {            // the ambience and music of the scene, for a screen that arrives, reloads or takes over the sound
    this.notice();
    if (this.silent || !state.started || !Object.keys(cues.ambience).length) return;      // the list of sounds is not loaded yet: asked again once it is
    for (const kind of ["ambience", "music"]) if ((state.sons || {})[kind]) this.cue(kind, state.sons[kind]);
  },
  push(seq, item) {
    this.timeline.set(seq, { ...this.timeline.get(seq), ...item });
    if (this.next === null) this.next = seq;
    this.pump();
  },
  pump() {
    if (this.speaking || this.waiting || this.next === null) return;
    const item = this.timeline.get(this.next);
    if (!item) {
      const later = [...this.timeline.keys()].filter(k => k > this.next).sort((a, b) => a - b)[0];
      if (later === undefined) return;
      this.next = later;
      return this.pump();
    }
    if (item.type === "cue") { this.cue(item.cue, item.id); return this.advance(); }
    if (item.type === "state") {
      const moved = applyState(item.state);
      if (!moved) return this.advance();
      this.waiting = setTimeout(() => { this.waiting = null; this.advance(); }, state.combat ? 1500 : 900);      // the token walks, then the story goes on
      return;
    }
    if (item.type === "dice") {            // in a fight the die is seen for a moment before its result is told
      const li = $(`#log li[data-seq="${this.next}"]`), told = [...this.timeline.keys()].some(k => k > this.next && this.timeline.get(k).type === "say");
      if (li && told && /degat/.test(fold(li._roll?.jet || "")) && fold(li._roll.qui || "") === this.lastDie) {
        this.held.push(this.next);          // the damage of a blow whose attack die was just shown: it waits for the story to say the blow lands
        return this.advance();
      }
      this.lastDie = fold(li?._roll?.qui || "");
      showDice(this.next);
      const now = performance.now();        // several dice thrown in a row (initiative): one rattle for the handful, not one each on top of the other
      if (now - (this.rattled || 0) > 1600) { this.rattled = now; if (!this.silent && window.dice3d?.rattle) dice3d.rattle.play([...String(li?._roll?.de || "d20").matchAll(/d(\d+)/g)].map(m => ({ d: +m[1] }))); else this.cue("sfx", "des"); }
      this.waiting = setTimeout(() => { this.waiting = null; this.advance(); }, state.combat ? 1300 : 350);
      return;
    }
    if (item.type === "say") { this.lastDie = null; this.earlyHits(this.next); }
    if (this.silent) {                      // no sound on this screen
      if (performance.now() - (this.ledAt ?? -1e9) < 180000) {          // another screen plays the voice: the subtitle waits for it, line by line (see beat)
        if (this.heard === this.next) { markSpeaking(this.next, true); this.waiting = setTimeout(() => { this.waiting = null; this.finish(); }, 45000); }
        else this.waiting = setTimeout(() => { this.waiting = null; this.ledAt = -1e9; this.pump(); }, 25000);      // the voice never came: this screen goes on by itself
        return;
      }
      markSpeaking(this.next, true);        // nobody plays the voice: the subtitle stays up for a reading time
      this.waiting = setTimeout(() => { this.waiting = null; this.finish(); }, Math.min(9000, 1100 + 60 * (item.chars || 40)));
      return;
    }
    if (item.url === undefined) {           // text arrived, speech still being generated
      clearTimeout(item.timer);
      item.timer = setTimeout(() => { if (item.url === undefined) { item.url = null; this.pump(); } }, 20000);
      return;
    }
    clearTimeout(item.timer);
    markSpeaking(this.next, true);
    send({ type: "beat", seq: this.next, on: true });          // the silent screens show this line now
    if (!item.url) { this.waiting = setTimeout(() => { this.waiting = null; this.finish(); }, 1500); return; }
    const a = new Audio(item.url);
    a.volume = this.vol.voice;
    a.preservesPitch = true; a.playbackRate = voicePace(item.speaker);
    this.speaking = a;
    this.duck(true);
    a.onended = a.onerror = () => this.finish();
    a.play().catch(() => this.finish());
  },
  /* A blow lands as its sentence begins: the GM writes the wounds ([ETAT] pv) after telling them, so the lost hit points that come
     next in this reply (before another die) are shown a moment after the line starts, not after the whole telling. Only the hit points:
     a death, a move or a new turn still wait for their place in the story. */
  earlyHits(seq) {
    for (const k of [...this.timeline.keys()].filter(k => k > seq).sort((a, b) => a - b)) {
      const it = this.timeline.get(k);
      if (it.type === "dice") return;
      if (it.type !== "state") continue;
      const pv = it.state.pv || {}, cur = state.pv || {};
      const hurt = Object.keys(pv).filter(n => cur[n] && pv[n] && Number.isFinite(pv[n].pv) && pv[n].pv < cur[n].pv);
      if (!hurt.length) continue;          // a map change or a turn before the wounds: look further
      const show = () => {
        const flying = (window.fx?.landsAt || 0) - performance.now();          // a missile still in the air, a blade still swinging: the wound waits for the blow
        if (flying > 0) return void setTimeout(show, flying + 120);
        const now = state.pv || {};
        if (!hurt.some(n => now[n] && pv[n].pv < now[n].pv)) return;          // already shown (the line was cut short)
        const shown = Object.fromEntries(hurt.map(n => [n, pv[n]]));
        for (const later of this.timeline.values())          // the pictures still waiting (a map change sent before the wounds) carry the old hit points: given the new ones, so the wound is not shown again
          if (later.type === "state" && later.state.pv) later.state = { ...later.state, pv: { ...later.state.pv, ...shown } };
        applyState({ ...state, pv: { ...now, ...shown } });
      };
      setTimeout(show, 600);
      return;
    }
  },
  /* The screen that plays the voice starts or ends a line: a silent screen follows it. What comes before that line is done at once
     (a token moved, a die shown), so that two screens never drift apart for long. */
  beat(seq, on) {
    if (!this.silent) return;
    this.ledAt = performance.now();
    if (!on) { if (this.next === seq && this.heard === seq) { clearTimeout(this.waiting); this.waiting = null; this.finish(); } return; }
    this.heard = seq;
    if (this.next === null || this.next > seq) return;
    clearTimeout(this.waiting); this.waiting = null;
    while (this.next !== null && this.next < seq) {
      const item = this.timeline.get(this.next);
      if (item) {
        clearTimeout(item.timer);
        if (item.type === "state") applyState(item.state);
        if (item.type === "cue" && item.cue !== "sfx") this.cue(item.cue, item.id);
        if (item.type === "dice") showDice(this.next);
        markSpeaking(this.next, false);
      }
      this.timeline.delete(this.next);
      const rest = [...this.timeline.keys()].sort((a, b) => a - b);
      this.next = rest.length ? rest[0] : null;
    }
    this.pump();
  },
  finish() {
    if (!this.silent && this.next !== null) send({ type: "beat", seq: this.next, on: false });
    markSpeaking(this.next, false);
    this.speaking = null;
    this.duck(false);
    // a breath between sentences, longer in a fight so each action lands before the next one
    // and a real pause when the voice changes (the GM, then a character, then another): the ear needs it to tell who speaks
    const mine = this.timeline.get(this.next), after = [...this.timeline.keys()].filter(k => k > this.next).sort((a, b) => a - b).map(k => this.timeline.get(k)).find(i => i.type === "say");
    const change = mine?.speaker && after?.speaker && mine.speaker !== after.speaker;
    if (this.timeline.size > 1) this.waiting = setTimeout(() => { this.waiting = null; this.advance(); }, change ? VOICE_CHANGE_PAUSE : state.combat ? 800 : 200);
    else this.advance();
  },
  /* Dice kept back (see pump) come out a moment after the sentence that tells them has begun; at once when the story is cut or skipped. */
  held: [], lastDie: null,
  release(after) {
    const due = this.held.splice(0);
    if (!due.length) return;
    const show = () => due.forEach(seq => showDice(seq));
    if (after) setTimeout(show, after); else show();
  },
  advance() {
    this.timeline.delete(this.next);
    const rest = [...this.timeline.keys()].sort((a, b) => a - b);
    this.next = rest.length ? rest[0] : null;
    if (this.next === null) endOfSpeech();
    this.pump();
  },
  hush() {                                  // a player cuts the GM off
    if (this.speaking) { this.speaking.onended = this.speaking.onerror = null; this.speaking.pause(); this.speaking = null; }
    clearTimeout(this.waiting); this.waiting = null;
    this.release(0);
    for (const [seq, item] of [...this.timeline].sort((a, b) => a[0] - b[0])) {
      clearTimeout(item.timer);
      if (item.type === "state") applyState(item.state);
      if (item.type === "cue" && item.cue !== "sfx") this.cue(item.cue, item.id);
      if (item.type === "dice") showDice(seq);
      markSpeaking(seq, false);
    }
    this.timeline.clear();
    this.next = null;
    this.duck(false);
    endOfSpeech();
  },
  duck(on) {
    const m = this.beds.music.el, amb = this.beds.amb.el;      // every voice is heard over the music and the ambience
    if (m) fade(m, this.vol.music * (on ? 0.45 : 1), 300);
    if (amb) fade(amb, this.vol.amb * (on ? 0.55 : 1), 300);
  },
  cue(kind, id) {
    if (this.silent) return;
    if (kind === "light") { send({ type: "light", id }); return; }   // the room lamps, switched by the server
    if (kind === "sfx") {
      if (!(id in cues.sfx)) return;
      const now = performance.now(); this.lastSfx ||= {};
      if (now - (this.lastSfx[id] || -1e9) < 1500) return;          // the same sound asked twice at once (the screen's own and the GM's): heard once
      this.lastSfx[id] = now;
      const a = new Audio(`/audio/sfx/${id}.mp3`);
      a.volume = this.vol.sfx;
      a.play().catch(() => {});
      return;
    }
    const bed = this.beds[kind === "music" ? "music" : "amb"];
    const dir = kind === "music" ? "music" : "ambience";
    if (bed.id === id) return;
    const old = bed.el;
    if (old) fade(old, 0, 1500, () => old.pause());
    bed.id = id; bed.el = null;
    if (id !== "silence" && id in cues[dir]) {
      const start = (base, failed) => {
        if (bed.id !== id || bed.el) return;          // another cue came while the list was read
        const target = () => this.vol[kind === "music" ? "music" : "amb"] * (kind === "music" && this.speaking ? 0.45 : 1);
        const gone = () => { if (bed.el !== a) return; bed.el = null; if (failed) failed(); };      // this piece will not play here: the next one of the mood
        const own = /\.(mp3|ogg|m4a|wav)$/.test(base);          // a file the table sent keeps its own ending
        const a = base.startsWith("yt:") ? youTubeBed(base, gone) : new Audio(own ? base : base + ".ogg");   // ogg loops without a gap; mp3 is the fallback
        if (!base.startsWith("yt:")) a.onerror = () => { if (!own && !a.src.endsWith(".mp3")) { a.src = base + ".mp3"; a.play().then(() => fade(a, target(), 1500)).catch(() => {}); } else gone(); };
        a.loop = true; a.volume = 0;
        a.play().then(() => fade(a, target(), 1500)).catch(() => {});
        bed.el = a; bed.src = base;
        showPlaying();
      };
      fetch(`/api/music-tracks?kind=${kind === "music" ? "music" : "ambience"}`, { cache: "no-store" }).then(r => r.ok ? r.json() : {}).catch(() => ({})).then(all => {
        const list = all[id] || [];           // the pieces the table kept for this mood (or ambience), taken in turn: every screen takes the same one in the same minute and a half
        if (!list.length) return start(`/audio/${dir}/${id}`);
        const first = Math.floor(Date.now() / 90000) % list.length;
        const from = k => { if (k < list.length) start(list[(first + k) % list.length], () => from(k + 1)); };
        from(0);
      });
    }
    showPlaying();
  },
  stopBeds() {
    for (const b of Object.values(this.beds)) { if (b.el) b.el.pause(); b.el = null; b.id = null; }
    showPlaying();
  },
  setVol(key, v) {
    this.vol[key] = v;
    if (key === "music" && this.beds.music.el) this.beds.music.el.volume = v;
    if (key === "amb" && this.beds.amb.el) this.beds.amb.el.volume = v;
    if (key === "voice" && this.speaking) this.speaking.volume = v;
  },
};

function fade(a, to, ms, done) {
  clearInterval(a._fade);
  const from = a.volume, t0 = performance.now();
  a._fade = setInterval(() => {
    const k = Math.min(1, (performance.now() - t0) / ms);
    a.volume = Math.max(0, Math.min(1, from + (to - from) * k));
    if (k === 1) { clearInterval(a._fade); done && done(); }
  }, 40);
}
function showPlaying() {
  const m = audio.beds.music.id, a = audio.beds.amb.id, parts = [];
  if (a && a !== "silence") parts.push(t("misc.ambience_label", {name: rn(cues.ambience[a] || a)}));
  if (m && m !== "silence") parts.push(t("misc.music_label", {name: rn(cues.music[m] || m)}));
  $("#now-playing").textContent = parts.join(". ");
}

/* ---------- What is said: subtitles on the map, full history in the drawer ---------- */
const clock = ts => new Date(ts || Date.now()).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
/* How fast a voice is played, exactly, whatever the voice engine made of it: the narrator a touch faster than its own pace,
   everyone faster in a fight. The pitch does not change. */
const VOICE_PACE = { narrator: 1.05, fight: 1.15 };          // this screen's own choice (Réglages), kept between games
try { const kept = JSON.parse(localStorage.getItem("dnd-pace") || "{}"); for (const k of ["narrator", "fight"]) if (kept[k] >= 0.5 && kept[k] <= 2) VOICE_PACE[k] = kept[k]; } catch { /* the defaults */ }
function setPace(key, percent) {            // changed in the middle of a sentence: heard at once
  VOICE_PACE[key] = Math.round(percent) / 100;
  try { localStorage.setItem("dnd-pace", JSON.stringify(VOICE_PACE)); } catch { /* not kept */ }
  $(`#pace-${key}-value`).textContent = Math.round(percent) + t("misc.percent");
  if (audio.speaking) audio.speaking.playbackRate = voicePace(audio.timeline.get(audio.next)?.speaker);
}
function voicePace(speaker) { return state.combat ? VOICE_PACE.fight : speaker === "MJ" || !speaker ? VOICE_PACE.narrator : 1; }
function addLine(cls, speaker, text, seq, ts) {
  // who speaks, with their face: the GM's emblem, a character's or creature's portrait (the unknown face when there is none)
  const face = cls === "gm" ? "tok_mj.jpg" : cls === "npc" || cls === "player" ? portraitOf(speaker) : "";
  const li = el("li", { className: cls }, el("span", { className: "who" }, ...(face ? [el("img", { className: "face", alt: "", src: ART + face, loading: "lazy" })] : []), speaker,
    el("time", { textContent: clock(ts) })), el("p", { textContent: text }));
  if (seq) {                      // a line still to be spoken stays out of the history until its subtitle shows: nobody reads ahead of the voice
    li.dataset.seq = seq; li.classList.add("pending");
    setTimeout(() => showLine(li), 120000);          // whatever happens to the voice, nothing stays hidden for good
  }
  const prev = $("#log").lastElementChild;      // same voice carrying on: one name for the whole speech
  if (prev && cls !== "player" && prev.dataset.speaker === speaker) li.classList.add("cont");
  li.dataset.speaker = speaker;
  li.dataset.kind = cls;
  $("#log").append(li);
  const box = $("#history");
  box.scrollTop = box.scrollHeight;
}
function showLine(li) {
  if (!li.classList.contains("pending")) return;
  li.classList.remove("pending");
  const box = $("#history");
  box.scrollTop = box.scrollHeight;
}
function placeVoice(top) {            // subtitles stay inside the map: along its bottom edge, or at its top when tokens stand there
  const v = $("#voice"), t = $("#thinking"), b = $("#board");
  if (PROJECTOR || b.hidden || matchMedia("(max-width: 900px)").matches) { for (const e of [v, t]) e.style.cssText = ""; return; }
  const r = b.getBoundingClientRect(), mid = r.left + r.width / 2 + "px", width = Math.min(900, r.width - 28) + "px", low = innerHeight - r.bottom + 12 + "px";
  Object.assign(v.style, { left: mid, width, bottom: top ? "auto" : low, top: top ? r.top + 78 + "px" : "auto" });
  Object.assign(t.style, { left: mid, bottom: low });
}
{
  const pick = document.getElementById("ui-lang");
  if (pick) { pick.value = L10N.lang; pick.onchange = () => L10N.set(pick.value); }
  const units = document.getElementById("ui-units");          // metres or feet on this screen, changed live
  if (units) { units.value = L10N.units || ""; units.onchange = () => { L10N.setUnits(units.value); applyState(state); renderSheet(); }; }          // no reload: the game goes on, every distance is drawn again
}
function subtitle(kind, speaker, text) {
  const v = $("#voice");
  v.className = kind;
  const shown = $("#voice-who").textContent, same = !v.hidden && (shown === speaker) && $("#voice-text").textContent !== text;
  $("#voice-prev").textContent = same ? $("#voice-text").textContent : "";      // the sentence before stays readable, paler
  $("#voice-prev").hidden = !same;
  $("#voice-who").textContent = speaker;
  $("#voice-text").textContent = text;
  v.hidden = false;
  $("#hush").hidden = kind === "player";
  clearTimeout(subtitle.timer);
  placeVoice(false);
  // tokens standing under the subtitle stay readable: the text moves to the top of the map
  const r = v.getBoundingClientRect();
  const under = [...document.querySelectorAll("#tokens .token")].some(t => {
    const q = t.getBoundingClientRect();
    return q.width && q.right > r.left && q.left < r.right && q.bottom + 22 > r.top && q.top < r.bottom;
  });
  if (under) { v.classList.add("top"); placeVoice(true); }
}
/* Whose turn the screens show. The GM's state is the rule, with two corrections so that the picture follows what is heard:
   a player who has just ended his turn is no longer "à toi" while the GM answers, and while a creature's dice are told, that creature is the one playing. */
const turnView = { over: null, acting: null, asked: null, rolling: null };
function turnDone() {                       // the character who ended its turn while the GM has not moved the turn on yet; the table keeps it (combat.fini)
  const t = state.combat?.tour, done = state.combat?.fini || turnView.over;
  return t && done && fold(done) === fold(t) ? done : null;
}
function shownTurn() {
  const t = state.combat?.tour;
  if (!t) return null;
  if (turnView.acting) return turnView.acting;
  return turnDone() ? null : t;
}
function gmAsks(speaker, text) {            // in a fight the GM stops and asks one character something outside its turn: "Corvin, veux-tu lancer Bouclier ?"
  if (speaker !== "MJ" || !state.combat) { if (!state.combat) turnView.asked = null; return; }
  const name = /^\s*([^,.!?]{2,30}),/.exec(text)?.[1].trim(), hit = name && characters.find(c => fold(c.nom) === fold(name));
  turnView.asked = hit && /\?\s*$/.test(text) ? hit.nom : null;
}
/* Dice wait on the map for one character of this screen (initiative, a save, a check the GM asked for): for that moment it is treated
   like its turn. The screen speaks as that character, its token is lit, its name is called in the middle, with the flash. */
window.diceOffer = by => {
  const mine = device.mine().find(c => fold(c.nom) === fold(by));
  turnView.rolling = mine ? mine.nom : null;
  if (!mine) return;
  if (who !== mine.nom) { who = mine.nom; renderWho(); renderSheet(); }
  turnRefresh(); flashTurn();
};
window.diceThrown = () => { if (turnView.rolling) { turnView.rolling = null; turnRefresh(); } };
function turnRefresh() { if (state.carte) board.tokens(); renderOrder(); renderTray(); }
function flashTurn() {                      // the turn has just come to a character of this screen: the whole screen marks it
  for (const e of [document.body, $("#your-turn")]) { e.classList.remove("turn-flash"); void e.offsetWidth; e.classList.add("turn-flash"); }
  clearTimeout(flashTurn.timer);
  flashTurn.timer = setTimeout(() => { document.body.classList.remove("turn-flash"); $("#your-turn").classList.remove("turn-flash"); }, 1500);
}
function endOfSpeech() {
  const asked = turnView.asked && device.mine().find(c => c.nom === turnView.asked);
  if (asked && who !== asked.nom && shownTurn() !== asked.nom) { who = asked.nom; renderWho(); renderSheet(); }      // the GM waits for that character: this screen speaks as it
  if (turnView.acting || asked) { turnView.acting = null; turnRefresh(); }      // the GM has finished: back to the state as it is (an ended turn stays ended)
  for (const e of document.querySelectorAll("#log li.pending")) showLine(e);          // the voice is over, or was cut: what was left is shown
  clearTimeout(subtitle.timer);
  $("#hush").hidden = true;                 // nothing left to cut
  subtitle.timer = setTimeout(() => { $("#voice").hidden = true; }, 12000);
}
function markSpeaking(seq, on) {
  const li = $(`#log li[data-seq="${seq}"]`);
  if (!li) return;
  li.classList.toggle("speaking", on);
  if (on) for (const e of document.querySelectorAll("#log li.pending")) { showLine(e); if (e === li) break; }          // this line and any before it that was skipped
  if (on) subtitle(li.dataset.kind, li.dataset.speaker, $("p", li).textContent);
  if (on) audio.release(1200);
}

/* ---------- Dice shown to the table ---------- */
function dieIcon(label, value, colour) {
  return `<svg viewBox="0 0 64 64" aria-hidden="true"><polygon points="32,3 58,18 58,46 32,61 6,46 6,18" fill="#13232a" stroke="${colour}" stroke-width="2.5"/>` +
    `<polygon points="32,3 58,18 32,30 6,18" fill="none" stroke="${colour}" stroke-width="1.2" opacity=".6"/><line x1="32" y1="30" x2="32" y2="61" stroke="${colour}" stroke-width="1.2" opacity=".6"/>` +
    `<text x="32" y="44" text-anchor="middle" font-family="Sofia Sans Condensed, sans-serif" font-weight="800" font-size="20" fill="#efe8d8">${value}</text>` +
    `<text x="32" y="19" text-anchor="middle" font-family="Sofia Sans Condensed, sans-serif" font-size="9" fill="${colour}">${label}</text></svg>`;
}
/* A natural 20 or a natural 1 on a d20: the whole table sees it and hears it. A big figure stamps the middle of the screen,
   gold with sparks for a 20, red and falling for a 1; the card of the roll keeps the colour while it stays in the pile. */
const natural = r => /^1?d20$/i.test(String(r.de || "d20").trim()) ? (Number(r.resultat) === 20 ? "nat20" : Number(r.resultat) === 1 ? "nat1" : "") : "";
const serverText = m => m.key && L10N.has(m.key) ? t(m.key, m.params) : m.text;          // a message of the server: its key in this screen's language
const isAttack = label => /attaque|je lance|morsure|griffe/.test(fold(L10N.canon(label || "")));
function flourish(nat, r) {
  audio.cue("sfx", nat === "nat20" ? "critique" : "echec_critique");
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const hit = isAttack(r.jet), word = nat === "nat20" ? (hit ? t("dice.crit") : t("dice.nat20")) : (hit ? t("dice.fail") : t("dice.nat1"));
  const stamp = el("div", { className: "nat-stamp " + nat }, el("b", { textContent: nat === "nat20" ? "20" : "1" }), el("span", { textContent: word }), el("small", { textContent: r.qui || "" }));
  if (nat === "nat20") for (let i = 0; i < 14; i++) {
    const spark = el("i");
    spark.style.setProperty("--a", (i * 360 / 14 + Math.random() * 14) + "deg");
    spark.style.setProperty("--d", (150 + Math.random() * 130) + "px");
    stamp.append(spark);
  }
  document.querySelectorAll(".nat-stamp, .nat-veil").forEach(e => e.remove());
  const veil = el("div", { className: "nat-veil " + nat });
  document.body.append(veil, stamp);
  setTimeout(() => { veil.remove(); stamp.remove(); }, 1900);
}
const crits = {};               // who just threw a natural 20 on an attack: their next damage dice are doubled
const ROLLS_SHOWN = 4, ROLL_STAYS = 9000;      // the last rolls stay stacked for a moment: several dice thrown in a row can all be read
function rollCard(r, pc, tumble, card) {
  const bonus = Number(r.bonus) || 0, safe = s => String(s ?? "").replace(/[<>&]/g, "");
  const box = $("#roll");
  if (!card) {                              // a new roll: on top of the pile, the oldest one beyond the limit leaves
    card = el("div", { className: "roll-card" });
    box.prepend(card);
    while (box.children.length > (innerWidth <= 900 ? 1 : innerHeight < 1000 ? 2 : ROLLS_SHOWN)) box.lastElementChild.remove();          // a shorter screen keeps two, a phone one: the pile must not hide the map
  }
  clearInterval(card._spin);
  if (tumble && !matchMedia("(prefers-reduced-motion: reduce)").matches) {      // the die tumbles for a moment before it settles
    const sides = parseInt(String(r.de || "d20").split("d").pop(), 10) || 20, end = Date.now() + 850;
    rollCard({ ...r, resultat: "?", total: "…" }, pc, false, card);
    card.classList.add("rolling"); box.classList.add("rolling");
    card._spin = setInterval(() => {
      if (Date.now() >= end) { clearInterval(card._spin); return rollCard(r, pc, false, card); }
      const t = $("svg text", card);
      if (t) t.textContent = 1 + Math.floor(Math.random() * sides);
    }, 70);
    return card;
  }
  const nat = natural(r);
  card.className = "roll-card" + (pc ? " pc" : "") + (nat ? " " + nat : "");
  if (nat && !card._nat) { card._nat = true; flourish(nat, r); }
  const thrower = r.qui && r.qui !== "La table" && r.qui !== "Table" ? portraitOf(String(r.qui)) : "";      // who threw it: the face of the character or of the creature
  card.innerHTML = (thrower ? `<img class="roll-face" alt="" src="${ART}${safe(thrower)}">` : "") + dieIcon(safe(r.de || "d20"), safe(r.resultat), pc ? "#4b9a7f" : "#c2553a") +
    `<div><small>${safe([r.qui, r.jet].filter(Boolean).join(", "))}</small><b>${safe(r.resultat)}${bonus ? ` ${bonus > 0 ? "+" : "−"} ${Math.abs(bonus)}` : ""}</b>` +
    (nat ? `<em class="nat-word">${nat === "nat20" ? (isAttack(r.jet) ? t("dice.crit") : t("dice.nat20")) : (isAttack(r.jet) ? t("dice.fail") : t("dice.nat1"))}</em>` : "") + `</div>` +
    `<div class="total">${safe(r.total ?? r.resultat)}</div>`;
  box.className = (pc ? "pc" : "") + (box.querySelector(".roll-card.rolling") ? " rolling" : "");
  box.hidden = false;
  clearTimeout(card._t);
  card._t = setTimeout(() => {              // it fades, then leaves the pile
    card.classList.add("leaving");
    setTimeout(() => { card.remove(); if (!box.children.length) box.hidden = true; }, 600);
  }, ROLL_STAYS);
  return card;
}
function addDice(seq, r, ts) {            // added hidden; revealed when the GM's speech reaches it
  const bonus = Number(r.bonus) || 0;
  const li = el("li", { className: "dice", hidden: true },
    el("time", { textContent: clock(ts) }),
    el("span", { className: "die", textContent: r.de || "d20" }),
    el("span", { textContent: [r.qui, r.jet].filter(Boolean).join(", ") }),
    el("span", { textContent: bonus ? `${r.resultat} ${bonus > 0 ? "+" : "−"} ${Math.abs(bonus)} =` : "" }),
    el("strong", { textContent: r.total ?? r.resultat }));
  li.dataset.seq = seq;
  li.dataset.speaker = "";
  li._roll = r;
  $("#log").append(li);
}
/* Something crosses the map when a shot or a spell leaves: an arrow, a bolt in the colour of its magic, then a burst where it lands.
   A healing spell rises around the one it mends. Blows at arm's length keep their slash on the token. */
const vfx = {
  hue(t) {
    return /soin|guerison|restauration|benediction|assistance|heroisme/.test(t) ? "#8ff0b4" : /sacre|radiant|guide|lumiere|divin|chatiment/.test(t) ? "#ffe08a"
      : /occulte|force|necrotique|malefice|ombre|contact glacial|fletrissement/.test(t) ? "#b07cff" : /feu|flamme|brulant|ardent/.test(t) ? "#ff9a3c"
      : /givre|froid|glace/.test(t) ? "#8fe3ff" : /foudre|eclair|electri|tonnerre|tonnante/.test(t) ? "#d6ecff" : /poison|acide|empoisonne/.test(t) ? "#9be06a" : "#a9c8ff";
  },
  kind(text) {
    const t = fold(text || "");
    if (/soin|guerison|restauration|benediction|assistance|heroisme|bouclier de la foi/.test(t)) return "heal";
    if (/\barc\b|fleche|arbalete|fronde|flechette|sarbacane|javeline|carreau/.test(t)) return "arrow";
    if (/foudre|eclair/.test(t) && !/guide/.test(t)) return "lightning";
    if (/je lance| lance |\bsort\b|rayon|decharge|trait de|projectile|flamme sacree|eclair guide|malefice|contact glacial|moquerie/.test(t)) return "bolt";
    return null;
  },
  make(tag, attrs) { const e = document.createElementNS("http://www.w3.org/2000/svg", tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); $("#vfx").append(e); return e; },
  run(ms, step, done) {
    const t0 = performance.now(), tick = now => { const t = Math.min(1, (now - t0) / ms); step(t); if (t < 1) requestAnimationFrame(tick); else if (done) done(); };
    requestAnimationFrame(tick);
  },
  burst(at, color, size = 0.75) {
    const ring = this.make("circle", { cx: at[0], cy: at[1], r: 0.15, fill: "none", stroke: color, "stroke-width": 0.09, class: "burst" });
    ring.style.filter = `drop-shadow(0 0 5px ${color})`;
    this.run(340, t => { ring.setAttribute("r", 0.15 + (size - 0.15) * t); ring.setAttribute("opacity", 0.95 * (1 - t)); }, () => ring.remove());
  },
  play(text, by, on) {
    const B = on && board.pion(on), A = by && board.pion(by);
    if (by && / lance |je lance/i.test(text)) this.caster = by;          // remembered: the area of its spell starts on its side
    if (window.fx && B && fx.theme(text) === "fire" && /lance|sort|trait|boule|flamme|mains|rayon/.test(fold(text))) {          // fire lights the place where it bursts
      board.flash([B.x + 0.5, B.y + 0.5], A ? 750 + 40 * Math.hypot(B.x - A.x, B.y - A.y) : 800, 3);
      if (A) board.flash([A.x + 0.5, A.y + 0.5], 0, 1.6, 500);
    }
    if (window.fx && B) return fx.play(text, A ? [A.x + 0.5, A.y + 0.5] : null, [B.x + 0.5, B.y + 0.5]);      // the real thing (web/fx.js); what follows is the plain version, when there is no canvas
    const c = state.carte, kind = this.kind(text), b = on && board.pion(on), a = by && board.pion(by);
    if (!c || !kind || !b || !$("#vfx") || matchMedia("(prefers-reduced-motion: reduce)").matches) return null;
    $("#vfx").setAttribute("viewBox", `0 0 ${c.cols} ${c.rows}`);
    const t = fold(text), to = [b.x + 0.5, b.y + 0.5], color = kind === "arrow" ? "#f3ead2" : this.hue(t);
    if (kind === "heal") {                  // motes rising around the one who is mended
      for (let i = 0; i < 6; i++) {
        const x = to[0] + (i - 2.5) * 0.14, dot = this.make("circle", { cx: x, cy: to[1] + 0.3, r: 0.07, fill: color, class: "heal" });
        dot.style.filter = `drop-shadow(0 0 4px ${color})`;
        setTimeout(() => this.run(700, k => { dot.setAttribute("cy", to[1] + 0.3 - 0.9 * k); dot.setAttribute("opacity", k < 0.7 ? 1 : (1 - k) / 0.3); }, () => dot.remove()), i * 60);
      }
      return kind;
    }
    if (!a || (a.x === b.x && a.y === b.y)) return null;
    const from = [a.x + 0.5, a.y + 0.5], dx = to[0] - from[0], dy = to[1] - from[1], far = Math.hypot(dx, dy), ux = dx / far, uy = dy / far;
    if (kind === "lightning") {             // no travel: a jagged flash from one to the other
      const pts = [from];
      for (let i = 1; i < 7; i++) pts.push([from[0] + dx * i / 7 + (Math.random() - 0.5) * 0.5, from[1] + dy * i / 7 + (Math.random() - 0.5) * 0.5]);
      pts.push(to);
      const zap = this.make("polyline", { points: pts.map(q => q.join(",")).join(" "), fill: "none", stroke: color, "stroke-width": 0.1, "stroke-linejoin": "round", class: "zap" });
      zap.style.filter = `drop-shadow(0 0 6px ${color})`;
      this.run(280, k => zap.setAttribute("opacity", k < 0.5 ? 1 : 2 * (1 - k)), () => zap.remove());
      this.burst(to, color);
      return kind;
    }
    const shots = /projectile magique/.test(t) ? 3 : 1, ms = Math.max(200, Math.min(620, far * (kind === "arrow" ? 42 : 55)));
    for (let i = 0; i < shots; i++) setTimeout(() => {
      const bend = shots > 1 ? (i - 1) * 0.5 : 0, len = kind === "arrow" ? 0.75 : 1.1;
      const tail = this.make("line", { stroke: color, "stroke-width": kind === "arrow" ? 0.06 : 0.1, "stroke-linecap": "round", opacity: kind === "arrow" ? 1 : 0.75, class: kind });
      const head = kind === "arrow" ? null : this.make("circle", { r: 0.17, fill: "#fff", class: "bolt-head" });
      tail.style.filter = (head || tail).style.filter = `drop-shadow(0 0 ${kind === "arrow" ? 2 : 6}px ${color})`;
      this.run(ms, k => {
        const side = Math.sin(Math.PI * k) * bend, x = from[0] + dx * k - uy * side, y = from[1] + dy * k + ux * side, back = Math.min(len, far * k);
        tail.setAttribute("x1", x - ux * back); tail.setAttribute("y1", y - uy * back); tail.setAttribute("x2", x); tail.setAttribute("y2", y);
        if (head) { head.setAttribute("cx", x); head.setAttribute("cy", y); }
      }, () => { tail.remove(); head?.remove(); this.burst(to, color, kind === "arrow" ? 0.4 : 0.75); });
    }, i * 110);
    return kind;
  },
};
/* The sound of a blow, picked from the words of the roll: a bow does not sound like a mace. It follows the dice by half a second. */
function fightSound(text, foe) {
  const t = fold(text || "");
  const shot = /arbalete/.test(t) ? "arbalete" : /\barc\b|fleche|fronde|flechette|sarbacane|javeline|dard/.test(t) ? "fleche" : null;
  let id;
  if (/^degats|degats de|degat/.test(t)) id = shot ? "fleche_impact" : /sort|magi|feu|froid|foudre|force|radiant|necrotique|psychique|acide/.test(t) ? "magie_impact" : "coup";
  else if (shot) id = shot;
  else if (/morsure|griffe|croc|queue|tentacule|dard/.test(t)) id = "griffe";
  else if (/je lance|sort|rayon|decharge|trait de feu|projectile/.test(t)) id = "sort_magie";
  else if (/masse|marteau|gourdin|baton|fleau|massue|morgenstern|mains nues|poing|coup de/.test(t)) id = "masse";
  else if (/attaque|epee|lame|hache|dague|rapiere|cimeterre|lance|hallebarde|serpe|faux|glaive|trident/.test(t)) id = foe && !/epee|lame|hache|dague|rapiere|cimeterre|lance|hallebarde|serpe|faux|glaive|trident/.test(t) ? "coup" : "lame";
  if (id) setTimeout(() => audio.cue("sfx", id), 520);
  return id || null;
}
function showDice(seq) {
  const li = $(`#log li[data-seq="${seq}"]`);
  if (!li) return;
  li.hidden = false;
  rollCard(li._roll, false, true);
  const foe = (state.combat?.initiative || []).find(i => !i.pj && fold(li._roll.qui || "") === fold(i.nom));
  if (foe && turnView.acting !== foe.nom && /attaque|morsure|griffe|coup/.test(fold(li._roll.jet || ""))) { turnView.acting = foe.nom; turnRefresh(); }          // its dice are being told: it is the one playing
  const hit = board.named(li._roll.jet);                  // "Attaque contre Brannoc": the blow lands on that token
  if (hit && /attaque|degat|morsure|griffe|coup/.test(fold(li._roll.jet || ""))) {
    board.strike(hit); fightSound(li._roll.jet, true);
    const by = [...board.els.keys()].find(n => n !== hit && fold(li._roll.qui || "").includes(fold(n))) || (state.combat?.tour !== hit ? state.combat?.tour : null);
    if (!/degat/.test(fold(li._roll.jet))) vfx.play(li._roll.jet, by, hit);
  }
}

/* ---------- The map: painted place, grid, tokens, torchlight ---------- */
const FLAMES = { brasier: [.47, .4], feu: [.5, .43], torche: [.62, .3], lanterne: [.5, .62] };          // where the flame is on each lit thing's picture (web/art/decor)
const board = {
  img: new Image(), src: null, els: new Map(), drag: null, plan: null, expect: null, thingEls: new Map(),
  seen: new Map(),        // per place: a canvas remembering where torchlight has already reached
  render() {
    const c = state.carte, box = $("#board");
    box.hidden = !c;
    if (!c) { this.src = null; for (const e of this.els.values()) e.remove(); this.els.clear(); for (const e of this.thingEls.values()) e.remove(); this.thingEls.clear(); this.cancelPlan(); return; }
    if (this.src !== c.image) {
      this.jump = !!this.src;               // another place: everybody is simply there, nobody walked across the map
      this.src = c.image;
      this.img = new Image();
      this.img.onload = () => { this.paint(); this.light(); };
      this.img.src = ART + c.image;
    }
    this.things();
    this.tokens();
    this.light();
    this.checkPlan();
  },
  /* The things that change: one picture each, laid freely on the map; its picture follows its state. */
  things() {
    const c = state.carte, layer = $("#things"), seen = new Set(), fresh = this.thingsOf !== c.lieu;
    this.thingsOf = c.lieu;
    if (fresh) { for (const e of this.thingEls.values()) e.remove(); this.thingEls.clear(); closeThingMenu(); }
    for (const o of c.objets || []) {
      seen.add(o.nom);
      let e = this.thingEls.get(o.nom);
      if (!e) {
        e = el("button", { type: "button", className: "thing" + (fresh ? "" : " arrive") }, el("img", { alt: "" }));
        e.onclick = ev => { ev.stopPropagation(); thingMenu(o.nom, ev.clientX, ev.clientY); };
        layer.append(e);
        this.thingEls.set(o.nom, e);
      } else if (e.dataset.state !== o.etat) {          // it changed under the players' eyes: a short pulse, and its sound
        e.classList.remove("arrive", "changed"); void e.offsetWidth; e.classList.add("changed");
      }
      e.dataset.state = o.etat;
      const flame = $(".flame", e), at = FLAMES[o.genre] || [.5, .5];          // a light of the place: its flame breathes, warm, over the painted one
      if (o.lumiere && !flame) { e.append(el("i", { className: "flame" + (o.genre === "lanterne" ? " glass" : "") })); this.fires = null; }
      else if (!o.lumiere && flame) { flame.remove(); this.fires = null; }
      const lit = $(".flame", e);
      if (lit) { lit.style.left = (o.peint ? 50 : at[0] * 100) + "%"; lit.style.top = (o.peint ? 50 : at[1] * 100) + "%"; lit.style.rotate = o.pivot ? `${o.pivot}deg` : ""; }
      e.classList.toggle("painted", !!o.peint);          // already on the painting as it stands: only a place to touch
      e.classList.toggle("doorway", !!o.seuil);          // a door draws the opening it stands in, over whatever wall is painted there
      e.style.setProperty("--depth", 100 / Math.max(o.w, o.h) + "%");
      const img = $("img", e);
      if (!img.getAttribute("src")?.endsWith(o.img)) img.src = ART + o.img;
      img.style.transform = o.pivot ? `rotate(${o.pivot}deg)` : "";
      e.style.left = (o.x + o.w / 2 + o.dx) / c.cols * 100 + "%";
      e.style.top = (o.y + o.h / 2 + o.dy) / c.rows * 100 + "%";
      e.style.width = Math.max(o.w, o.h) * o.echelle / c.cols * 100 + "%";
      e.style.setProperty("--turn", o.angle + "deg");
      e.setAttribute("aria-label", `${rn(o.nom)}, ${rn(o.etat)}`);
      e.title = `${rn(o.nom)} (${rn(o.etat)})` ;
    }
    for (const [name, e] of this.thingEls) if (!seen.has(name)) { this.thingEls.delete(name); e.classList.add("gone"); setTimeout(() => e.remove(), 600); }
  },
  paint() {
    const c = state.carte, cv = $("#map"), g = cv.getContext("2d");
    if (!c) return;
    g.drawImage(this.img, 0, 0, cv.width, cv.height);
    const cw = cv.width / c.cols, ch = cv.height / c.rows;
    g.strokeStyle = "rgba(239, 232, 216, .13)"; g.lineWidth = 1;
    g.beginPath();
    for (let i = 1; i < c.cols; i++) { g.moveTo(Math.round(i * cw) + .5, 0); g.lineTo(Math.round(i * cw) + .5, cv.height); }
    for (let i = 1; i < c.rows; i++) { g.moveTo(0, Math.round(i * ch) + .5); g.lineTo(cv.width, Math.round(i * ch) + .5); }
    g.stroke();
  },
  /* The fog of war of a lit place (the server says what the party sees now, "vue", and what it saw before, "vu"): black where nobody
     has looked yet, dim where the party looked before, clear where it looks now. Drawn once each time that changes, soft at its edges;
     a change fades in instead of snapping. */
  fogOf(c, w, h) {
    const key = [c.lieu, w, h, JSON.stringify(c.vu), JSON.stringify(c.vue)].join("|");
    if (this.fog?.key === key) return this.fog;
    const cv = Object.assign(document.createElement("canvas"), { width: w, height: h }), g = cv.getContext("2d");
    const cw = w / c.cols, ch = h / c.rows;
    g.fillStyle = "rgba(5, 10, 13, .95)";
    g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = "destination-out";
    g.filter = `blur(${Math.max(2, Math.round(cw * .32))}px)`;
    const cut = (runs, alpha) => {            // a run on the edge of the map goes past it: the blur must not leave a dark rim there
      g.fillStyle = `rgba(0,0,0,${alpha})`;
      for (const [x0, y0, x1, y1] of runs || []) {
        const l = x0 === 0 ? -cw : x0 * cw, t = y0 === 0 ? -ch : y0 * ch, r = x1 === c.cols - 1 ? w + cw : (x1 + 1) * cw, b = y1 === c.rows - 1 ? h + ch : (y1 + 1) * ch;
        g.fillRect(l - .5, t - .5, r - l + 1, b - t + 1);
      }
    };
    cut(c.vu, .5);                            // seen before: the place shows, dimmed
    cut(c.vue, 1);                            // in sight now: clear
    const was = this.fog;
    this.fog = { key, lieu: c.lieu, cv };
    if (was && was.lieu === c.lieu && !matchMedia("(prefers-reduced-motion: reduce)").matches) { this.fogWas = was; this.fogAt = performance.now(); }
    else this.fogWas = null;
    return this.fog;
  },
  FOG_FADE: 450,
  flashes: [],
  frame() {                  // one more frame of the light while something in it moves; nothing runs when nothing moves or when the page is not seen
    if (this.raf || document.hidden) return;
    this.raf = requestAnimationFrame(now => {
      this.raf = 0;
      if (now - (this.drawn || 0) < 32 && !this.fogWas && !this.flashes.length) return this.frame();          // a flame needs no more than 30 frames a second: an old laptop keeps its breath
      this.light(now);
    });
  },
  /* A burst of fire lights the place for a moment: a warm flash where it lands, that cuts the night on a dark map. */
  flash(at, delay = 0, size = 4, ms = 650) {
    if (!at || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    this.flashes.push({ x: at[0] - .5, y: at[1] - .5, t0: performance.now() + delay, ms, size });
    this.frame();
  },
  light(now) {               // night and fog cover the map; each torch cuts a warm hole in it, and every flame breathes
    const c = state.carte, cv = $("#light"), g = cv.getContext("2d");
    g.globalCompositeOperation = "source-over";
    g.clearRect(0, 0, cv.width, cv.height);
    if (!c) { this.flashes = []; return; }
    const tick = typeof now === "number";          // a frame of the flames, not a change of the map: what was seen is not written again
    now = tick ? now : performance.now();
    this.drawn = now;
    let more = false;
    const cell = cv.width / c.cols, calm = matchMedia("(prefers-reduced-motion: reduce)").matches, s = now / 1000;
    // a flame is never still: its reach and its warmth waver a little, each one in its own time
    const flicker = i => calm ? 1 : 1 + .045 * Math.sin(s * 7.3 + i * 1.7) + .03 * Math.sin(s * 12.9 + i * 4.1) + .025 * Math.sin(s * 2.9 + i * .6);
    if (!tick || !this.fires) this.fires = new Map((c.objets || []).filter(o => o.lumiere).map(o => [o.nom, this.thingFlame(o.nom)]));          // the fires of the place stay where they are
    const lamps = [...c.pions.filter(t => t.lamp).map(t => this.local(t)),          // torches carried, lit from their flame, and the fires of the place
      ...(c.objets || []).filter(o => o.lumiere).map(o => { const f = this.fires.get(o.nom), cx = o.x + o.w / 2 - .5 + o.dx, cy = o.y + o.h / 2 - .5 + o.dy;
        return { x: f ? f[0] - .5 : cx, y: f ? f[1] - .5 : cy, cx, cy, lamp: o.lumiere, tient: o.genre === "lanterne" ? "lanterne" : "" }; })]
      .map((t, i) => ({ ...t, k: t.tient === "lanterne" ? 1 + (flicker(i) - 1) * .4 : flicker(i) }));          // a flame behind glass hardly wavers
    this.flashes = this.flashes.filter(f => now < f.t0 + f.ms);
    const flashes = this.flashes.map(f => ({ ...f, k: now < f.t0 ? 0 : 1 - (now - f.t0) / f.ms })).filter(f => f.k > 0);
    if (this.flashes.length) more = true;
    const warm = (t, alpha, reach) => {          // the warm pool of light round a flame
      const x = (t.x + .5) * cell, y = (t.y + .5) * cell, r = reach * cell, gr = g.createRadialGradient(x, y, 0, x, y, r), w = Math.round(176 + 40 * (t.k - 1) * 10);
      gr.addColorStop(0, `rgba(255, ${Math.max(140, Math.min(215, w))}, 80, ${alpha})`); gr.addColorStop(.45, `rgba(242, 160, 60, ${alpha * .45})`); gr.addColorStop(1, "rgba(242, 150, 50, 0)");
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
    };
    if (!c.sombre) {          // by day a fire still glows warm round itself, under the fog
      for (const t of lamps) warm(t, .3 * (1 + (t.k - 1) * 4), (t.lamp + 2) * t.k);
      if (lamps.length && !calm) more = true;
    }
    if (c.brume && !c.sombre) {
      const fog = this.fogOf(c, cv.width, cv.height);
      g.drawImage(fog.cv, 0, 0);
      const k = this.fogWas ? (now - this.fogAt) / this.FOG_FADE : 1;
      if (k < 1) { g.globalAlpha = 1 - k; g.drawImage(this.fogWas.cv, 0, 0); g.globalAlpha = 1; more = true; }
      else this.fogWas = null;
    }
    if (c.sombre) {
      const wall = (x, y) => (c.murs || []).some(([x0, y0, x1, y1]) => x >= x0 && x <= x1 && y >= y0 && y <= y1);
      const sight = t => {             // in a maze a light stops at the rock: the squares it reaches in a straight line, and the wall faces it touches
        const out = [], reach = t.lamp + 1, x0 = Math.round(t.cx ?? t.x), y0 = Math.round(t.cy ?? t.y);          // from the square of the one who holds it
        for (let y = y0 - reach; y <= y0 + reach; y++) for (let x = x0 - reach; x <= x0 + reach; x++) {
          if (x < 0 || y < 0 || x >= c.cols || y >= c.rows || Math.hypot(x - x0, y - y0) > reach + .5) continue;
          const n = Math.max(Math.abs(x - x0), Math.abs(y - y0)) * 2;
          let clear = true;
          for (let i = 1; i < n && clear; i++) {
            const cx = Math.round(x0 + (x - x0) * i / n), cy = Math.round(y0 + (y - y0) * i / n);
            if ((cx !== x || cy !== y) && wall(cx, cy)) clear = false;
          }
          if (clear) out.push([x, y]);
        }
        return out;
      };
      const hole = (ctx, t, strength) => {
        if (c.labyrinthe) {
          ctx.save();
          ctx.filter = "blur(7px)";
          ctx.fillStyle = `rgba(0,0,0,${strength})`;
          for (const [x, y] of sight(t)) ctx.fillRect(x * cell - 1, y * cell - 1, cell + 2, cell + 2);
          ctx.restore();
          return;
        }
        const x = (t.x + .5) * cell, y = (t.y + .5) * cell, r = (t.lamp + 2.5) * cell * (ctx === g ? t.k : 1), gr = ctx.createRadialGradient(x, y, cell * .4, x, y, r);
        gr.addColorStop(0, `rgba(0,0,0,${strength})`); gr.addColorStop(.55, `rgba(0,0,0,${strength * .85})`); gr.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
      };
      // what has never been lit stays black; what was lit earlier stays dimly visible; what is lit now is clear
      let memory = this.seen.get(c.lieu);
      if (!memory) {
        memory = Object.assign(document.createElement("canvas"), { width: cv.width, height: cv.height });
        this.seen.set(c.lieu, memory);
      }
      const mg = memory.getContext("2d");
      if (!tick) for (const t of lamps) hole(mg, t, 1);
      g.fillStyle = c.labyrinthe ? "rgb(3, 8, 11)" : "rgba(4, 10, 14, .93)";          // a maze nobody has walked shows nothing at all
      g.fillRect(0, 0, cv.width, cv.height);
      g.globalCompositeOperation = "destination-out";
      g.globalAlpha = .34;
      g.drawImage(memory, 0, 0);
      g.globalAlpha = 1;
      for (const t of lamps) hole(g, t, 1);
      for (const f of flashes) if (!c.labyrinthe) hole(g, { x: f.x, y: f.y, lamp: f.size, k: .6 + .4 * f.k }, .9 * f.k);          // a burst of fire lights the dark round it for a moment
      g.globalCompositeOperation = "source-over";
      for (const t of c.labyrinthe ? [] : lamps) warm(t, .2 * (1 + (t.k - 1) * 4), (t.lamp + 1) * t.k);
      if (lamps.length && !calm && !c.labyrinthe) more = true;
    }
    for (const f of flashes) warm({ ...f, k: 1 }, .42 * f.k, f.size * (.7 + .3 * (1 - f.k)));
    this.effect(g, cell);
    if (more) this.frame();
  },
  /* A player aims a spell: the area follows the pointer on this screen only, and is placed for everyone on "Lancer". */
  aim(sheet, spell) {
    const caster = sheet.nom;
    this.cancelPlan();
    const d = fold(spell.detail);
    const mode = d.includes("emanation") ? "soi" : spell.zone.forme === "cone" || spell.zone.forme === "ligne" || d.includes("portee personnelle") ? "depuis" : "centre";
    this.aiming = { caster, sheet, spell, mode, target: null, cells: [] };
    $("#aim").hidden = false;
    $("#aim-ok").disabled = mode !== "soi" || !!aimBlock(sheet, spell);
    $("#aim-text").textContent = aimBlock(sheet, spell) || (mode === "soi" ? t("board.area_around", {spell: rn(spell.nom), caster}) : t("board.tap_map_to_aim", {spell: rn(spell.nom)}));
    document.body.classList.add("aiming");
    if (mode === "soi") this.aimAt(null);
  },
  aimAt(target, confirme = false) {
    const a = this.aiming;
    if (!a) return;
    if (target && aimBlock(a.sheet, a.spell)) { $("#aim-ok").disabled = true; $("#aim-text").textContent = aimBlock(a.sheet, a.spell); }
    else if (target) { a.target = target; a.locked = confirme || a.locked; $("#aim-ok").disabled = false; $("#aim-text").textContent = t("board.cast_to_confirm", {spell: rn(a.spell.nom)}); }
    send({ type: "aim", nom: a.spell.nom, forme: a.spell.zone.forme, taille: a.spell.zone.taille, origine: a.caster, mode: a.mode, cible: a.target, confirme });
  },
  aimFrom(ev) {
    const c = state.carte, b = $("#board").getBoundingClientRect();
    if (!this.aiming || this.aiming.mode === "soi" || !c) return;
    const x = Math.floor((ev.clientX - b.left) / b.width * c.cols), y = Math.floor((ev.clientY - b.top) / b.height * c.rows);
    if (x < 0 || y < 0 || x >= c.cols || y >= c.rows) return;
    const t = this.aiming.target;
    if (ev.type === "pointermove" && this.aiming.locked) return;      // a tap fixes the target: the pointer may then travel to the button
    if (ev.type === "pointerdown") this.aiming.locked = true;
    if (!t || t[0] !== x || t[1] !== y) this.aimAt([x, y]);
  },
  cancelAim() {
    this.aiming = null;
    $("#aim").hidden = true;
    document.body.classList.remove("aiming");
    this.light();
  },
  confirmAim() {
    const a = this.aiming;
    if (!a || (a.mode !== "soi" && !a.target) || aimBlock(a.sheet, a.spell)) return;
    this.aimAt(null, true);
    this.cancelAim();
    economy.spend(a.caster, economy.cost({ kind: "spell", detail: a.spell.detail || "" })); renderTray();
    if (a.spell.attaque) rollFor(a.sheet, L10N.proto("proto.i_cast", {spell: L10N.pn(a.spell.nom), target: onTarget(L10N.proto("proto.on"))}), a.sheet.sort_attaque || 0);
    else say(`${a.caster} lance ${a.spell.nom}.`);
  },
  effect(g, cell) {       // a spell's area, drawn over the map: every square it covers
    const aimed = this.aiming?.cells.length ? { nom: this.aiming.spell.nom, cells: this.aiming.cells } : null;
    const e = aimed || state.carte?.effet, label = $("#effect");
    label.hidden = !e;
    label.classList.toggle("aimed", !!aimed);
    if (!e || !e.cells.length) return;
    g.fillStyle = aimed ? "rgba(242, 181, 68, .26)" : "rgba(194, 85, 58, .34)";
    g.strokeStyle = aimed ? "rgba(242, 181, 68, .95)" : "rgba(255, 156, 133, .9)";
    g.lineWidth = 2;
    const set = new Set(e.cells.map(c => c[0] + "," + c[1]));
    for (const [x, y] of e.cells) g.fillRect(x * cell, y * cell, cell, cell);
    g.beginPath();                          // outline: only the edges that face outside the area
    for (const [x, y] of e.cells) {
      if (!set.has(`${x},${y - 1}`)) { g.moveTo(x * cell, y * cell); g.lineTo((x + 1) * cell, y * cell); }
      if (!set.has(`${x},${y + 1}`)) { g.moveTo(x * cell, (y + 1) * cell); g.lineTo((x + 1) * cell, (y + 1) * cell); }
      if (!set.has(`${x - 1},${y}`)) { g.moveTo(x * cell, y * cell); g.lineTo(x * cell, (y + 1) * cell); }
      if (!set.has(`${x + 1},${y}`)) { g.moveTo((x + 1) * cell, y * cell); g.lineTo((x + 1) * cell, (y + 1) * cell); }
    }
    g.stroke();
    const top = e.cells.reduce((a, c) => (c[1] < a[1] ? c : a)), cc = state.carte;
    label.textContent = rn(e.nom);
    label.style.left = (top[0] + .5) / cc.cols * 100 + "%";
    label.style.top = top[1] / cc.rows * 100 + "%";
  },
  /* Where the flame a character holds shows on the map, in squares from its corner (the middle of square x is x + .5), or null: the
     figurine's own flame (web/figs.js), else the torch drawn beside the round token, wherever the token walks or leaps. */
  flameAt(name) {
    const f = window.figs?.flameAt?.(name);
    if (f) return f;
    const e = this.els.get(name), fire = e && e.querySelector(".torch .fire"), c = state.carte;
    if (!fire || !c) return null;
    const r = fire.getBoundingClientRect(), b = $("#board").getBoundingClientRect();
    return r.width && b.width ? [(r.left + r.width / 2 - b.left) / b.width * c.cols, (r.top + r.height * .62 - b.top) / b.height * c.rows] : null;
  },
  thingFlame(name) {          // the flame of a fire, a brazier, a torch or a lantern of the place, in squares, or null
    const e = this.thingEls.get(name)?.querySelector(".flame"), c = state.carte;
    if (!e || !c) return null;
    const r = e.getBoundingClientRect(), b = $("#board").getBoundingClientRect();
    return r.width && b.width ? [(r.left + r.width / 2 - b.left) / b.width * c.cols, (r.top + r.height / 2 - b.top) / b.height * c.rows] : null;
  },
  local(t) { const f = this.flameAt(t.nom); return f ? { ...t, x: f[0] - .5, y: f[1] - .5, cx: t.x, cy: t.y } : t; },          // a carried light shines from its flame
  fx(e, kind, ms, text) {                    // a short effect drawn over a token, removed by itself
    const f = el("span", { className: "fx " + kind, textContent: text || "" });
    e.append(f);
    setTimeout(() => f.remove(), ms);
  },
  float(name, text, kind) {
    const e = this.els.get(name);
    if (!e) return;
    this.fx(e, "float " + kind, 1900, text); this.fx(e, "flash " + kind, 700);
    const h = (state.pv || {})[name];
    if (kind === "heal") audio.cue("sfx", "soin");
    else if (h && h.pv <= 0) setTimeout(() => audio.cue("sfx", "chute"), 350);      // the one who falls is heard falling
  },
  strike(name) { const e = this.els.get(name) || this.els.get(this.named(name)); if (e) this.fx(e, "slash", 650); },
  named(text) {                              // the token a sentence speaks about, longest name first
    const t = fold(text || "");
    return [...this.els.keys()].sort((a, b) => b.length - a.length).find(n => t.includes(fold(n))) || null;
  },
  trail(pts, time, friend, high) {          // the way walked, drawn behind the walker for a moment; a jump draws its arc
    const c = state.carte, svg = $("#trails");
    svg.setAttribute("viewBox", `0 0 ${c.cols} ${c.rows}`);
    const line = document.createElementNS("http://www.w3.org/2000/svg", high ? "path" : "polyline");
    if (high) line.setAttribute("d", arcPath(pts[0], pts[pts.length - 1], high));
    else line.setAttribute("points", pts.map(q => `${q[0] + .5},${q[1] + .5}`).join(" "));
    line.setAttribute("class", (friend ? "friend" : "foe") + (high ? " leap" : ""));
    line.style.animationDuration = time + 1.2 + "s";
    svg.append(line);
    setTimeout(() => line.remove(), (time + 1.2) * 1000);
  },
  place(e, t) { const c = state.carte; e.style.left = (t.x + .5) / c.cols * 100 + "%"; e.style.top = (t.y + .5) / c.rows * 100 + "%"; },
  /* A token walks the way the server says it went, square by square: a small hop on each square, leaning the way it goes
     (a figurine follows the token and turns to face its way, web/figs.js). About 6 squares a second, never more than 2 seconds. */
  way(from, t) {
    const way = t.chemin, end = way?.[way.length - 1];
    if (!way || way.length < 2 || end[0] !== t.x || end[1] !== t.y) return null;
    const i = way.findIndex(q => q[0] === from[0] && q[1] === from[1]);
    const pts = i >= 0 ? way.slice(i) : [from, ...way];
    return pts.length > 1 ? pts : null;
  },
  stopWalk(e) {
    if (!e._walk) return;
    cancelAnimationFrame(e._walk);
    e._walk = 0; e._pos = null; e._lift = 0; e._squash = 0;
    const face = $(".face", e), torch = $(".torch", e);
    face.style.translate = face.style.rotate = face.style.scale = "";
    if (torch) torch.style.translate = "";
    e.classList.remove("walking", "leaping");
  },
  /* A token leaps: it rises and falls along a parabola from where it stood to where it lands, its shadow staying on the ground (the
     figurine reads e._lift and e._squash, web/figs.js), and squashes a little as it lands. */
  leap(e, pts, friend) {
    const c = state.carte, face = $(".face", e), a = pts[0], b = pts[pts.length - 1];
    this.stopWalk(e);
    const far = Math.hypot(b[0] - a[0], b[1] - a[1]), ms = Math.min(1100, 480 + far * 130), high = Math.min(1.6, .35 + far * .25), t0 = performance.now(), land = 230;
    e.classList.add("walking", "leaping");
    this.trail([a, b], ms / 1000, friend, high);
    const step = now => {
      if (state.carte !== c && state.carte?.lieu !== c.lieu) return this.stopWalk(e);
      const k = Math.min(1, Math.max(0, now - t0) / ms), x = a[0] + (b[0] - a[0]) * k, y = a[1] + (b[1] - a[1]) * k;
      e._pos = [x, y];
      e.style.left = (x + .5) / c.cols * 100 + "%"; e.style.top = (y + .5) / c.rows * 100 + "%";
      e._lift = 4 * high * k * (1 - k);
      const s = now - t0 - ms, squash = s > 0 ? Math.sin(Math.PI * Math.min(1, s / land)) : 0;
      e._squash = squash;
      face.style.translate = `0 ${(-e._lift * 100).toFixed(2)}%`;
      const torch = $(".torch", e);
      if (torch) torch.style.translate = `0 ${(-e._lift * 100 / .84).toFixed(2)}%`;          // the light leaps with its bearer (its box is .84 of the token high)
      face.style.scale = squash ? `${(1 + squash * .14).toFixed(3)} ${(1 - squash * .2).toFixed(3)}` : `${(1 + e._lift * .12).toFixed(3)}`;
      face.style.rotate = `${(Math.sign(b[0] - a[0]) * Math.sin(Math.PI * k) * 10).toFixed(2)}deg`;
      if (s < land) e._walk = requestAnimationFrame(step);
      else { this.stopWalk(e); this.place(e, { x: b[0], y: b[1] }); }
    };
    e._walk = requestAnimationFrame(step);
  },
  walk(e, pts, friend) {
    const c = state.carte, face = $(".face", e), legs = [];
    this.stopWalk(e);
    for (let i = 1; i < pts.length; i++) legs.push(Math.max(1, Math.max(Math.abs(pts[i][0] - pts[i - 1][0]), Math.abs(pts[i][1] - pts[i - 1][1]))));          // a square a step, a diagonal too, as the rules count it
    const len = legs.reduce((a, b) => a + b, 0), ms = Math.max(200, Math.min(2000, len / 6 * 1000)), t0 = performance.now();
    e.classList.add("walking");
    this.trail(pts, ms / 1000, friend);
    const step = now => {
      if (state.carte !== c && state.carte?.lieu !== c.lieu) return this.stopWalk(e);          // the party went somewhere else meanwhile
      const k = Math.min(1, Math.max(0, now - t0) / ms);
      let at = k * len, i = 0;
      while (i < legs.length - 1 && at > legs[i]) { at -= legs[i]; i++; }
      const f = legs[i] ? Math.min(1, at / legs[i]) : 1, a = pts[i], b = pts[i + 1];
      const x = a[0] + (b[0] - a[0]) * f, y = a[1] + (b[1] - a[1]) * f, hop = Math.sin(Math.PI * f);
      e._pos = [x, y];
      e.style.left = (x + .5) / c.cols * 100 + "%"; e.style.top = (y + .5) / c.rows * 100 + "%";
      face.style.translate = `0 ${(-hop * 12).toFixed(2)}%`;
      face.style.rotate = `${(Math.sign(b[0] - a[0]) * hop * 7).toFixed(2)}deg`;
      const torch = $(".torch", e);
      if (torch) torch.style.translate = `0 ${(-hop * 12 / .84).toFixed(2)}%`;
      if (k < 1) e._walk = requestAnimationFrame(step);
      else { this.stopWalk(e); this.place(e, { x: pts[pts.length - 1][0], y: pts[pts.length - 1][1] }); }
    };
    e._walk = requestAnimationFrame(step);
  },
  tokens() {
    const c = state.carte, layer = $("#tokens"), seen = new Set(), hp = state.pv || {}, turn = turnView.rolling || shownTurn(), jump = this.jump;
    this.jump = false;
    const carried = [];                     // the states that show on the creatures (web/fx.js)
    for (const t of c.pions) {
      seen.add(t.nom);
      let e = this.els.get(t.nom);
      if (!e) {
        e = el("button", { className: "token" });
        e.innerHTML = `<span class="face"><img alt=""></span><span class="hp"><i></i></span><span class="name"></span><span class="conds"></span>`;
        e.setAttribute("aria-label", rn(t.nom));
        $(".name", e).textContent = rn(t.nom);
        this.wire(e, t.nom);
        layer.append(e);
        this.els.set(t.nom, e);
        this.place(e, t);
        e.at = [t.x, t.y];
        if (this.seen.size) this.fx(e, "arrive", 900);
      }
      const img = $("img", e);
      if (!img.src.endsWith(t.img)) img.src = ART + t.img;
      const h = hp[t.nom], pct = h ? Math.max(0, Math.min(100, 100 * h.pv / (h.max || 1))) : 100;
      e.className = "token" + (t.pj ? "" : t.neutre ? " neutral" : " foe") + (turn === t.nom ? " turn" : "") + (t.nom === who ? " actor" : "") + (h && pct <= 34 ? " hurt" : "") +
        (h && h.pv <= 0 ? " down" : "") + (t.pj && device.plays(t.nom) && !PROJECTOR ? " mine" : "") + (tempHp.of(t.nom) ? " warded" : "");
      const conds = (state.etats || {})[t.nom] || [], has = k => conds.some(x => fold(x).startsWith(k));
      e.classList.toggle("prone", has("a terre") || has("inconscient") || has("endormi"));          // asleep: lying down, with its zzz (fx "sleep")
      if (window.fx && !t.cache && !t.mort) for (const kind of new Set(conds.map(x => fx.aura(x)).filter(Boolean))) carried.push({ at: [t.x + 0.5, t.y + 0.5], kind });
      const light = t.lamp ? t.tient || (t.pj ? "torche" : "lanterne") : "";          // what it holds up: a torch, a lantern, or nothing
      if ((e.dataset.light || "") !== light) {
        if (!light && e.dataset.light) window.fx?.puff(this.flameAt(t.nom));          // put out or dropped: a wisp of smoke where the flame was
        $(".torch", e)?.remove();
        if (light) e.append(el("span", { className: "torch " + (light === "lanterne" ? "lantern" : "brand"), ariaHidden: "true" }, el("i", { className: "stick" }), el("i", { className: "fire" })));
        e.dataset.light = light;
        this.fires = null;
      }
      if (window.fx && light === "torche") { const name = t.nom; carried.push({ at: [t.x + .5, t.y + .1], kind: "torch", where: () => this.flameAt(name) }); }          // embers rising from it now and then
      e.classList.toggle("dead", !!t.mort);
      if (t.mort) e.classList.remove("hurt", "down", "turn");
      e.classList.toggle("faint", has("invisible"));
      e.classList.toggle("stone", has("petrifi"));
      e.classList.toggle("blind", has("aveugl"));
      e.classList.toggle("spent", has("epuis"));
      e.classList.toggle("focus", has("concentration"));
      const shown = t.mort ? [L10N.t("board.body")] : conds.filter(x => !fold(x).startsWith("concentration")), saves = !t.mort && (state.mort || {})[t.nom];
      if (saves) shown.unshift(saves.mort ? "mort" : saves.stable ? "stable" : L10N.t("sheet.death_saves"));          // the death saving throws the table counts
      $(".conds", e).textContent = shown.slice(0, 2).map(rn).join(", ") + (shown.length > 2 ? ` +${shown.length - 2}` : "");
      $(".conds", e).hidden = !shown.length;
      e.setAttribute("aria-label", conds.length ? `${rn(t.nom)}, ${conds.map(rn).join(", ")}` : rn(t.nom));
      e.title = conds.map(rn).join(", ");
      $(".hp", e).hidden = !t.pj;
      $(".hp i", e).style.width = pct + "%";
      e.style.width = 100 / c.cols + "%";
      let walking = false;
      if (e.at && (e.at[0] !== t.x || e.at[1] !== t.y)) {          // a walk takes time, with a trail behind: along the way the server says, else straight
        const from = e._pos ? e._pos.map(Math.round) : e.at, way = !jump && !matchMedia("(prefers-reduced-motion: reduce)").matches && this.way(from, t);
        if (way) { walking = true; t.saut ? this.leap(e, way, t.pj) : this.walk(e, way, t.pj); }          // a jump: in an arc, not square by square
        else {
          this.stopWalk(e);
          const cells = Math.max(Math.abs(e.at[0] - t.x), Math.abs(e.at[1] - t.y)), time = Math.min(2.4, Math.max(0.7, cells * 0.32));
          e.style.transitionDuration = (jump ? 0 : time) + "s";
          if (!jump) this.trail([e.at, [t.x, t.y]], time, t.pj);
        }
      }
      e.at = [t.x, t.y];
      if (!walking && !e._walk) this.place(e, t);
    }
    for (const [name, e] of this.els) if (!seen.has(name)) {       // somebody leaves the map: fades out instead of vanishing
      this.els.delete(name);
      e.classList.add("gone");
      setTimeout(() => e.remove(), 900);
    }
    for (const o of c.objets || []) if (o.lumiere && o.genre !== "lanterne") { const name = o.nom; carried.push({ at: [o.x + o.w / 2 + o.dx, o.y + o.h / 2 + o.dy], kind: "embers", where: () => this.thingFlame(name) }); }          // a fire of the place sends up its sparks too
    window.fx?.carry(carried);
    if (target && !seen.has(target)) { target = null; renderTray(); }
    for (const [name, e] of this.els) e.classList.toggle("target", name === target);
    climbs.render();
    scout.draw();
  },
  /* A player plans a move: a ghost shows where the token would go, and nothing is official until they confirm. */
  wire(e, name) {
    e.onpointerdown = ev => {
      if (ev.pointerType !== "mouse") {      // a finger held still for a moment opens the card
        const at = [ev.clientX, ev.clientY];
        clearTimeout(this.held);
        this.held = setTimeout(() => { this.heldOn = name; tokenCard(name); }, 650);
        const drop = m => { if (m.type !== "pointermove" || Math.hypot(m.clientX - at[0], m.clientY - at[1]) > 8) { clearTimeout(this.held); removeEventListener("pointermove", drop); removeEventListener("pointerup", drop); removeEventListener("pointercancel", drop); } };
        addEventListener("pointermove", drop); addEventListener("pointerup", drop); addEventListener("pointercancel", drop);
      }
      this.grab(ev, e, name);
    };
    e.oncontextmenu = ev => { ev.preventDefault(); if (this.heldOn !== name) tokenCard(name); this.heldOn = null; };
    e.onclick = () => {                      // a tap on somebody else's token shows its card; in a fight, or once an attack or a spell is chosen, the tap aims
      if (this.heldOn === name) { this.heldOn = null; return; }      // that tap was the long press that opened the card
      if (this.aiming || PROJECTOR || e.classList.contains("mine")) return;
      const t = this.pion(name);
      const fight = !!state.combat && device.mine().length && t && !t.pj && !t.mort;          // in a fight a click on a creature aims at it; its card is a right click or a long press
      if (!fight && (!device.mine().length || !scout.armed)) return tokenCard(name);
      this.aimToken(target === name ? null : name);
    };
  },
  aimToken(name) {            // this screen's target: attacks, spells and maneuvers name it
    target = name;
    this.tokens(); renderTray(); renderSheet();
  },
  pion(name) { return state.carte?.pions.find(p => p.nom === name); },
  grab(ev, handle, name) {
    const t = this.pion(name);
    if (!t || !this.els.get(name)?.classList.contains("mine")) return;
    const turn = state.combat?.tour;
    if (turn && fold(turn) === fold(name) && turnDone()) { $("#mic-status").textContent = L10N.t("fight.turn_done", {name: name}); return; }
    if (turn && fold(turn) !== fold(name)) {            // in a fight a character moves on its own turn only
      $("#mic-status").textContent = L10N.t("fight.turn_later", {name: name, turn: turn});
      return;
    }
    ev.preventDefault();
    handle.setPointerCapture(ev.pointerId);
    const start = this.plan?.nom === name ? this.plan : t;
    this.drag = { nom: name, x: start.x, y: start.y, moved: false };
    handle.onpointermove = mv => {
      const c = state.carte, b = $("#board").getBoundingClientRect();
      this.drag.x = Math.max(0, Math.min(c.cols - 1, Math.floor((mv.clientX - b.left) / b.width * c.cols)));
      this.drag.y = Math.max(0, Math.min(c.rows - 1, Math.floor((mv.clientY - b.top) / b.height * c.rows)));
      this.drag.moved = true;
      this.preview(name, this.drag.x, this.drag.y, true);
    };
    handle.onpointerup = handle.onpointercancel = () => {
      handle.onpointermove = handle.onpointerup = handle.onpointercancel = null;
      const d = this.drag, now = this.pion(name);
      this.drag = null;
      if (!d || !d.moved || !now) return;
      if (d.x === now.x && d.y === now.y) return this.cancelPlan();
      this.plan = { nom: name, x: d.x, y: d.y };
      this.preview(name, d.x, d.y, false);
    };
  },
  preview(name, x, y, dragging) {
    const c = state.carte, t = this.pion(name), ghost = $("#ghost"), path = $("#path"), panel = $("#plan");
    if (!c || !t) return this.cancelPlan();
    ghost.hidden = false;
    ghost.style.width = 100 / c.cols + "%";
    this.place(ghost, { x, y });
    $("img", ghost).src = ART + t.img;
    ghost.onpointerdown = ev => this.grab(ev, ghost, name);
    path.setAttribute("viewBox", `0 0 ${c.cols} ${c.rows}`);
    const line = $("line", path);
    line.setAttribute("x1", t.x + .5); line.setAttribute("y1", t.y + .5); line.setAttribute("x2", x + .5); line.setAttribute("y2", y + .5);
    path.removeAttribute("hidden");            // an SVG element has no .hidden property
    if (!scout.steps || scout.stepsFor !== `${name}:${t.x},${t.y}`) { scout.steps = scout.walk(name); scout.stepsFor = `${name}:${t.x},${t.y}`; }
    const step = scout.steps.get(`${x},${y}`), left = scout.left(name), fr = n => n.toLocaleString("fr-FR");
    const metres = step ? step.cost * METRES : Math.max(Math.abs(x - t.x), Math.abs(y - t.y)) * METRES;       // the way around obstacles; a diagonal costs one square
    const strikers = scout.leaving(name, x, y);
    path.setAttribute("hidden", "");            // the way is drawn square by square instead of a straight line
    // a jump: asked for ("Sauter"), or the walk cannot get there, or goes the long way round, and a straight leap would
    const jump = scout.leap(name, x, y), walks = step && !step.taken && step.cost * METRES <= left;
    const leaping = this.leaping === name || (jump.ok && (!walks || step.cost >= jump.squares + 2)) || (!jump.ok && (!step || step.taken) && jump.reason !== "land");
    $("#plan-ok").disabled = leaping && !jump.ok;
    if (leaping) {
      scout.draw({ name, x, y, jump });
      $("#plan-dist").textContent = scout.leapText(jump, left) + (jump.ok && strikers.length ? L10N.t("board.leaving_reach", {names: strikers.join(", ")}) : "");
      if (this.plan) Object.assign(this.plan, { metres: jump.metres, saut: true, elan: jump.runup, bad: !jump.ok });
    } else {
      scout.draw({ name, x, y });
      $("#plan-dist").textContent = !step || step.taken ? L10N.t("board.cannot_go") : L10N.len(metres) + (metres > left ? L10N.t("board.beyond_left", {left: L10N.len(left)}) : state.combat ? L10N.t("board.left_after", {left: L10N.len(left - metres)}) : "")
        + (step?.slow ? L10N.t("board.difficult_terrain") : "")
        + (strikers.length ? L10N.t("board.leaving_reach", {names: strikers.join(", ")}) : "");
      if (this.plan) Object.assign(this.plan, { metres, saut: false, elan: false, bad: false });
    }
    panel.classList.toggle("leap", leaping);
    panel.classList.toggle("over", leaping ? !jump.ok || strikers.length > 0 : !step || step.taken || metres > left || strikers.length > 0);
    panel.classList.toggle("dragging", dragging);
    panel.hidden = false;
    const wide = $("#board").clientWidth, half = panel.offsetWidth / 2;          // kept inside the map near its edges
    panel.style.left = (half * 2 + 8 < wide ? Math.max(half + 4, Math.min(wide - half - 4, (x + .5) / c.cols * wide)) / wide * 100 : (x + .5) / c.cols * 100) + "%";
    panel.style.top = (y + .5) / c.rows * 100 + "%";
    panel.classList.toggle("below", leaping ? y < c.rows - 3 : y < 2);          // a jump's arc rises above: its panel goes under the landing square
  },
  cancelPlan() {
    this.plan = null;
    scout.steps = null;
    for (const id of ["ghost", "path", "plan"]) $("#" + id).setAttribute("hidden", "");
    $("#plan-ok").disabled = false;
    scout.draw();
  },
  confirmPlan() {
    const p = this.plan;
    if (!p || p.bad) return;
    this.expect = p;
    const t = this.pion(p.nom), way = [];
    if (!p.saut && t && scout.steps) for (let k = `${p.x},${p.y}`; k && scout.steps.has(k); k = scout.steps.get(k).prev) way.unshift(k.split(",").map(Number));
    scout.runFrom(p.nom, p.saut ? null : way);          // the last 3 m walked, for the run-up of a jump right after
    if (state.combat) { scout.moved[p.nom] = (scout.moved[p.nom] || 0) + (p.metres || 0); renderTray(); }      // counted against the speed for this turn; a jump too, metre for metre
    send({ type: "move", nom: p.nom, x: p.x, y: p.y, ...(p.saut ? { saut: true, elan: !!p.elan } : {}) });
    this.cancelPlan();
    this.cancelLeap();
  },
  /* "Sauter" in the actions: the screen aims a jump; the square under the pointer (or tapped) shows the arc, and the plan is confirmed
     as a move. Escape or Cancel leaves it. */
  leapAim(name) {
    if (!this.pion(name)) return false;
    this.cancelAim(); this.cancelPlan();
    this.leaping = name;
    const j = jumps(characters.find(c => c.nom === name) || {}), run = scout.runUp(name, null);
    $("#aim").hidden = false; $("#aim").classList.add("leap");
    $("#aim-ok").hidden = true;
    $("#aim-text").textContent = L10N.t("board.jump_aim", {name, max: L10N.len(run ? j.long : j.long / 2), how: run === true ? "" : L10N.t("board.jump_standing_short")});
    document.body.classList.add("aiming", "leaping");
    return true;
  },
  leapFrom(ev) {
    const c = state.carte, b = $("#board").getBoundingClientRect(), name = this.leaping;
    if (!name || !c || ev.target.closest("#plan, #aim")) return;
    const x = Math.floor((ev.clientX - b.left) / b.width * c.cols), y = Math.floor((ev.clientY - b.top) / b.height * c.rows), me = this.pion(name);
    if (x < 0 || y < 0 || x >= c.cols || y >= c.rows || !me) return;
    if (ev.type === "pointermove") {          // the mouse looks around; once a square is tapped the plan stays until another is
      if (this.plan) return;
      if (x === me.x && y === me.y) { $("#plan").hidden = true; scout.draw(); return; }
      return this.preview(name, x, y, true);
    }
    if (x === me.x && y === me.y) return;
    this.plan = { nom: name, x, y };
    this.preview(name, x, y, false);
  },
  cancelLeap() {
    if (!this.leaping) return;
    this.leaping = null;
    $("#aim").hidden = true; $("#aim").classList.remove("leap");
    $("#aim-ok").hidden = false;
    document.body.classList.remove("aiming", "leaping");
    this.cancelPlan();
  },
  checkPlan() {            // called on every state update
    if (this.expect) {
      const t = this.pion(this.expect.nom);
      if (t && (t.x !== this.expect.x || t.y !== this.expect.y)) {
        const trapped = (state.carte?.objets || []).some(o => o.etat === "déclenché" && t.x >= o.x && t.x < o.x + o.w && t.y >= o.y && t.y < o.y + o.h);
        const said = L10N.t(trapped ? "board.trap_stopped" : "board.move_blocked");          // a trap that stopped the walk is not a refused move
        $("#mic-status").textContent = said;
        setTimeout(() => { if ($("#mic-status").textContent === said) $("#mic-status").textContent = ""; }, 7000);          // said once, then gone
      }
      this.expect = null;
    }
    if (this.plan) {
      const t = this.pion(this.plan.nom);
      if (!t || (t.x === this.plan.x && t.y === this.plan.y)) { this.cancelPlan(); this.cancelLeap(); }
      else if (!this.drag) this.preview(this.plan.nom, this.plan.x, this.plan.y, false);
    }
  },
};

/* ---------- State: scene, initiative, sheet ---------- */
function portraitOf(name) {
  const pions = state.carte?.pions || [], stem = name.toLowerCase().replace(/s$/, "");
  const t = pions.find(p => p.nom === name) || pions.find(p => !p.pj && p.nom.toLowerCase().startsWith(stem));
  if (t) return t.img;
  const c = characters.find(x => x.nom === name);
  return (c && c.portrait) || "tok_inconnu.jpg";
}
function renderState() {
  const started = !!state.started;
  document.body.classList.toggle("setup", !started);
  document.body.classList.toggle("playing", started && !PROJECTOR);
  const choose = started && !device.watch && characters.length && !device.mine().length;      // every player picks a character first
  $("#start-panel").hidden = PROJECTOR || (started && !choose && !seatOpen);
  $("#start-panel").classList.toggle("choosing", started);
  $("#start-title").textContent = started ? t("start.choose_char") : t("start.who_sits");
  $("#start").hidden = started; $("#close-start").hidden = !started;
  $("#talk").hidden = !started || PROJECTOR;
  $("#end-game").hidden = $("#end-top").hidden = !started;
  $("#leave-game").hidden = !started || PROJECTOR || !device.mine().length;          // this screen's characters leave; the game goes on for the others
  $("#end-top").textContent = state.campagne ? t("start.end_session") : t("start.end_game");
  $("#end-game").textContent = state.campagne ? t("start.end_session_log") : t("start.end_game");
  renderTray(); renderAsk();
  $("#scene-title").textContent = started ? (state.scene || t("start.game_begins")) : "";
  document.title = started && state.scene ? L10N.t("page.tab_in_game", {scene: state.scene}) : L10N.t("page.index.la_table");          // the browser tab names the adventure being played
  const moment = started && MOMENTS[state.moment] ? state.moment : "";          // the time of day, as the GM last said the characters know it; nothing when they cannot tell
  const sky = $("#scene-moment");
  if (sky.dataset.moment !== moment) {
    sky.dataset.moment = moment;
    sky.hidden = !moment;
    sky.innerHTML = moment ? MOMENTS[moment][1] : "";
    sky.title = moment ? MOMENTS[moment][0] : "";
    sky.setAttribute("aria-label", moment ? MOMENTS[moment][0] : "");
    $("#scene").classList.toggle("timed", !!moment);
  }
  $("#backdrop-title").textContent = started ? (state.scene || t("start.game_begins")) : t("board.the_table");
  board.render();

  renderOrder();
  renderSheet();
}
function renderOrder() {                    // the order of the fight, at the top of every screen
  const combat = state.combat, order = $("#order"), now = shownTurn();
  order.hidden = !combat || !(combat.initiative || []).length;
  if (!order.hidden) order.replaceChildren(el("div", { className: "round" }, t("fight.round"), el("b", { textContent: combat.round || 1 })),
    ...combat.initiative.slice().sort((a, b) => b.init - a.init).map(i => el("div", { className: "slot" + (i.pj ? "" : " foe") + (now && fold(i.nom) === fold(now) ? " now" : "") },
      el("img", { src: ART + portraitOf(i.nom), alt: "" }), el("span", { textContent: i.nom }))));
  requestAnimationFrame(clearOrder);
}
/* A long fight order reaches the buttons at the top right (Fiches, Terminer la partie...): they then go under it, and the dice results
   under them, instead of covering it. */
function clearOrder() {
  const order = $("#order"), bar = $("#topbar"), roll = $("#roll");
  bar.style.top = ""; roll.style.top = "";
  if (order.hidden) return;
  const o = order.getBoundingClientRect(), t = bar.getBoundingClientRect();
  if (o.right <= t.left - 8 || o.left >= t.right + 8 || o.bottom <= t.top || o.top >= t.bottom) return;
  bar.style.top = Math.round(o.bottom + 8) + "px";
  if (getComputedStyle(roll).top !== "auto" && getComputedStyle(roll).position === "fixed")
    roll.style.top = Math.round(o.bottom + 8 + t.height + 8) + "px";
}
addEventListener("resize", () => requestAnimationFrame(clearOrder));
const whoBox = document.querySelector("#who");
function placeWho() {          // above the character sheet when it shows; in the bar otherwise (phone, shared screen without a sheet)
  const sheet = $("#sheet"), wide = matchMedia("(min-width: 1101px)").matches, home = !sheet.hidden && wide ? sheet : $("#talk");
  if (whoBox.parentElement !== home || home.firstElementChild !== whoBox) home.prepend(whoBox);
  whoBox.classList.toggle("tabs", home === sheet);
}
function renderWho() {
  const mine = device.mine();
  const names = mine.length ? mine.map(c => c.nom) : ["Table"];      // a screen speaks as its own characters; a watching screen as the table
  if (!names.includes(who)) who = names[0];
  if (who !== aims.of) {                    // two characters on one screen: each keeps its own target and its own half-chosen attack
    if (aims.of) aims.kept[aims.of] = target;
    aims.of = who;
    target = aims.kept[who] && state.carte?.pions.some(p => p.nom === aims.kept[who]) ? aims.kept[who] : null;
    scout.armed = null; scout.shown = null;
    if (state.carte) board.tokens();
  }
  whoBox.hidden = names.length < 2;
  whoBox.replaceChildren(...names.map(n => {
    const sheet = characters.find(c => c.nom === n), b = el("button", { type: "button" },
      ...(sheet ? [el("img", { alt: "", src: ART + (sheet.portrait || "tok_inconnu.jpg") })] : []), el("span", { textContent: n === "Table" ? t("board.all_table") : n }));
    if (shownTurn() && fold(shownTurn()) === fold(n)) b.classList.add("now");
    b.setAttribute("role", "radio");
    b.setAttribute("aria-checked", n === who);
    b.onclick = () => { who = n; renderWho(); renderSheet(); renderTray(); };
    return b;
  }));
  renderSeat();
  renderSheet();
  $("#start-chars").textContent = characters.length
    ? t("start.sheets_ready") + characters.map(c => `${c.nom} (${rn(c.classe) || "?"} ${c.niveau || 1})`).join(", ") + "."
    : t("start.no_sheets");
  $("#start-sheets").className = characters.length ? "" : "primary";
}
/* One game at a table: the adventure says which, and only the sheets made for it sit down. Tapping a hero of another game
   changes the adventure to one of his game; tapping an adventure of another game sends the heroes sitting here back to the shelf. */
const tableGame = () => adventureList.find(a => a.id === (state.started ? state.adventure : $("#adventure").value))?.jeu?.id || "";
const fitsTable = c => (c.jeu || "") === tableGame();
function fitSeats() {
  if (!adventureList.length || state.started) return;
  const keep = device.seat.filter(id => { const c = characters.find(x => x.id === id); return !c || fitsTable(c); });
  if (keep.length !== device.seat.length) { device.seat = keep; device.save(); renderWho(); }
}
function renderSeat() {
  const order = [...characters].sort((a, b) => fitsTable(b) - fitsTable(a));
  $("#seat").replaceChildren(...(characters.length ? order.map(c => {
    const here = device.seat.includes(c.id), taken = !here && device.taken.includes(c.nom), other = !!adventureList.length && !fitsTable(c);
    const box = el("input", { type: "checkbox", checked: here, disabled: taken || other && state.started });
    box.onchange = () => {
      const same = id => (characters.find(x => x.id === id)?.jeu || "") === (c.jeu || "");
      device.seat = box.checked ? [...device.seat.filter(same), c.id].slice(-3) : device.seat.filter(i => i !== c.id);      // two players may share a screen
      if (box.checked) device.watch = false;
      device.save(); followParty(); fitSeats(); renderWho(); renderSeat(); adventureCards(); if (state.carte) board.tokens();
    };
    const what = c.jeu ? [c.classe, gameVariant(c), c.espece].filter(Boolean).join(", ")
      : [[rn(c.classe), c.sous_classe && `(${rn(c.sous_classe)})`, c.niveau && t("sheet.level_label", {level: c.niveau})].filter(Boolean).join(" "), rn(c.espece)].filter(Boolean).join(", ");
    const face = el("img", { className: "seat-face", alt: "", src: ART + (c.portrait || "tok_inconnu.jpg") });
    const here_now = el("button", { type: "button", className: "seat-take", textContent: t("sheet.play_here"), title: t("sheet.take_over", {name: c.nom}) });
    here_now.onclick = e => {          // a seat left on a phone that went to sleep, or on a tab closed badly: this screen takes it over
      e.preventDefault();
      device.seat = [...device.seat, c.id].slice(-3); device.watch = false;
      device.taken = device.taken.filter(n => n !== c.nom);
      device.save([c.nom]); renderWho(); renderSeat(); adventureCards(); if (state.carte) board.tokens();
    };
    return el("label", { className: "check seat-row" + (taken ? " taken" : "") + (other ? " other" : "") }, box, face,
      el("span", { className: "seat-who" }, el("strong", { textContent: c.nom }),
        el("small", { textContent: other ? gameOf(c)?.nom || t("games.dnd") : what || t("sheet.incomplete") }),
        el("small", { className: "muted", textContent: taken ? t("sheet.already_taken") : c.joueur ? t("sheet.played_by", {player: c.joueur}) : "" }),
        ...(taken ? [here_now] : [])));
  }) : [el("span", { className: "muted small", textContent: t("sheet.none_yet") })]),
    (() => { const b = el("button", { type: "button", className: "seat-new", title: $("#start-sheets").textContent }, el("i", { textContent: "+" }), el("strong", { textContent: t("start.new_hero") })); b.onclick = () => { const g = tableGame(); if (g && otherGames.some(x => x.id === g && x.modeles.length)) openGameChar(g); else $("#start-sheets").click(); }; return b; })());
  for (const id of ["sound-on", "sound-on-2"]) $("#" + id).checked = device.sound;
  $("#close-start").textContent = device.mine().length ? t("start.return_game") : t("start.watch_only");
}

const ABILITIES = [["FOR", "Force"], ["DEX", "Dextérité"], ["CON", "Constitution"], ["INT", "Intelligence"], ["SAG", "Sagesse"], ["CHA", "Charisme"]];
const SKILL_AB = { Acrobaties: "DEX", Arcanes: "INT", Athlétisme: "FOR", Discrétion: "DEX", Dressage: "SAG", Escamotage: "DEX", Histoire: "INT",
  Intimidation: "CHA", Investigation: "INT", Médecine: "SAG", Nature: "INT", Perception: "SAG", Perspicacité: "SAG", Persuasion: "CHA",
  Religion: "INT", Représentation: "CHA", Survie: "SAG", Tromperie: "CHA" };
const SKILLS = Object.keys(SKILL_AB);

const d = sides => 1 + Math.floor(Math.random() * sides);
/* Temporary hit points. The GM keeps them with the hit points ("temp"); until it does, a player can write his own on his sheet:
   kept on this screen only, and left as soon as the GM's count is there. */
const tempHp = {
  own: (() => { try { return JSON.parse(localStorage.getItem("dnd.temp") || "{}"); } catch { return {}; } })(),
  of(name) { const t = (state.pv || {})[name]?.temp; return Math.max(0, Number(t ?? this.own[name]) || 0); },
  set(name, n) {
    if (n > 0) this.own[name] = n; else delete this.own[name];
    try { localStorage.setItem("dnd.temp", JSON.stringify(this.own)); } catch { /* private window */ }
  },
  ask(name) {
    const v = prompt(t("sheet.temp_hp_prompt", {name: name}), String(this.of(name)));
    if (v === null) return;
    const n = Math.max(0, Math.min(999, parseInt(v, 10) || 0));
    this.set(name, n);
    if ((state.pv || {})[name]) state.pv[name].temp = n;
    renderSheet(); if (state.carte) board.tokens();
  },
};
const onTarget = word => target ? word + target : "";
let edge = "";                  // "avantage" or "desavantage" for the next d20, chosen in the dice tray
function throwDice(name, label, dice, finish) {     // dice: [{d}]. Thrown by hand over the map when the dice in relief are there (dice3d.js), drawn otherwise;
  audio.unlock();                                  // finish(values) then says what was rolled: shown here, on the other screens, and told to the GM
  const by = device.mine().find(c => c.nom === name)?.nom || who, drawn = () => dice.map(x => d(x.d));
  const tell = (values, tumble) => { const { roll, text } = finish(values); rollCard(roll, true, tumble); audio.hush(); send({ type: "say", text, who: by, roll }); settleAsks(by, roll.jet); };
  if (window.dice3d?.able() && dice.length && state.carte) return void dice3d.ask(dice, by, t("dice.who_rolls", {name, label})).then(v => tell(v, false), () => tell(drawn(), true));
  tell(drawn(), true);
}
function rollFor(c, label, bonus, sides = 20) {
  const name = c ? c.nom : "La table", twin = sides === 20 ? edge : "";
  if (twin) { edge = ""; renderTray(); }
  const jet = label + (twin ? (twin === "avantage" ? L10N.proto("dice.advantage_comma") : L10N.proto("dice.disadvantage_comma")) : "");
  throwDice(name, jet, twin ? [{ d: 20 }, { d: 20 }] : [{ d: sides }], v => {
    const r = !twin ? v[0] : twin === "avantage" ? Math.max(v[0], v[1]) : Math.min(v[0], v[1]);
    const how = twin ? L10N.proto("proto.twin", {edge: L10N.proto(twin === "avantage" ? "proto.adv" : "proto.dis"), a: v[0], b: v[1]}) : "";
    const total = r + bonus, hit = sides === 20 && isAttack(label);
    if (hit) { if (r === 20) crits[name] = true; else delete crits[name]; }      // a critical hit doubles the damage dice thrown next
    const nat = !hit ? "" : r === 20 ? L10N.proto("dice.crit_hit") : r === 1 ? L10N.proto("dice.crit_fumble") : "";
    return { roll: { qui: name, jet, de: "d" + sides, resultat: r, bonus, total }, text: L10N.proto("proto.roll_result", {label, how, sides, r, extra: bonus ? L10N.proto("proto.roll_extra", {bonus: signed(bonus), total}) : "", nat}) };
  });
}
/* The GM asked for a roll: find the bonus on the sheet from the name of the roll, so the player only taps. */
function askBonus(c, jet) {
  const f = fold(jet), m = c.modificateurs || {}, pb = c.maitrise || 2;
  const named = x => f.includes(fold(x)) || f.includes(fold(L10N.pn(x)));          // the GM asks in the table's language
  const ab = ABILITIES.find(([k, label]) => named(label));
  if (f.includes("initiative")) return c.initiative || 0;
  if (/sauvegarde|saving throw|\bsave\b/.test(f)) return ab ? (m[ab[0]] || 0) + ((c.sauvegardes || []).includes(ab[0]) ? pb : 0) : null;
  const skill = SKILLS.find(named);
  if (skill) return (m[SKILL_AB[skill]] || 0) + pb * ((c.competences || {})[skill] || 0);
  const attack = (c.attaques || []).find(a => a.nom && named(a.nom));
  if (attack) return parseInt(String(attack.bonus).replace("+", ""), 10) || 0;
  if (/\bsort|\bspell/.test(f)) return c.sort_attaque || 0;
  return ab ? (m[ab[0]] || 0) : null;
}
function answerAsk(c, ask) {
  const jet = ask.jet || "Jet", de = String(ask.de || "d20").toLowerCase().replace(/\s/g, "").replace(/(^|[^\d])d(\d)/g, "$11d$2").replace(/^1d20$/, "d20");          // "d8" is one d8
  if (de === "d20" || de === "1d20") {
    const bonus = askBonus(c, jet);
    edge = fold(ask.avantage || "").startsWith("des") ? "desavantage" : ask.avantage ? "avantage" : "";
    return rollFor(c, jet + (/attaque|attack/.test(fold(jet)) ? onTarget(L10N.proto("proto.against")) : ""), bonus ?? 0);
  }
  const attack = (c.attaques || []).find(a => a.nom && (fold(jet).includes(fold(a.nom)) || fold(jet).includes(fold(L10N.pn(a.nom)))));
  const own = attack && /degat|damage/.test(fold(jet)) ? attack : null,          // "Dégâts, Épée longue" or, at an English table, "Damage, Longsword"
    count = t => [...String(t || "").matchAll(/(\d*)\s*d\s*(\d+)/gi)].reduce((n, m) => n + (+m[1] || 1), 0);
  if (own && count(de) > count(own.degats) * (crits[c.nom] ? 2 : 1)) {          // the GM asks for more than the weapon (its dice plus a superiority die, a smite, a sneak attack): his dice are thrown, as he wrote them, with the weapon's kind of damage
    const kind = String(own.degats || "").replace(/[\d\s+\-d]+/i, "").trim();
    delete crits[c.nom];          // the dice he asks for already count a critical hit
    return rollDamage(c, { ...own, degats: de + (kind ? " " + kind : "") }, false);
  }
  rollDamage(c, own || { nom: jet, degats: de }, !attack);
}
function askLabel(c, ask) {
  const de = String(ask.de || "d20"), bonus = /^1?d20$/i.test(de.trim()) ? askBonus(c, ask.jet || "") : null;
  const how = ask.avantage ? (fold(ask.avantage).startsWith("des") ? t("dice.with_disadvantage") : t("dice.with_advantage")) : "";
  return t("dice.ask_button", {roll: ask.jet || t("dice.roll_word"), die: de, bonus: bonus ? " " + signed(bonus) : "", how});
}
const askDone = new Set();          // rolls the GM asked for whose dice are already out on the map
const askKey = a => [a.qui, a.jet, a.de, a.avantage || "", a.t ?? ""].join("|");
/* The pictures of the table are shown when the voice gets to them, so the one on screen may be a few seconds old: a roll it asks for
   counts only if the newest list received still asks for it. A request already answered never comes back with an older picture. */
let liveAsks = [];
const askSettled = new Set();       // answered on this screen: stays out until the server's list has dropped it (the server may be busy with the GM for a while)
const askOpen = a => !askSettled.has(askKey(a)) && liveAsks.some(l => askKey(l) === askKey(a))
  && !(state.combat?.tour && fold(a.jet || "").includes("initiative"));          // the fight has begun: nobody is asked for initiative any more
const openAsks = () => (state.jets || []).filter(askOpen);
const askedOf = c => c && liveAsks.find(a => fold(a.qui) === fold(c.nom) && askOpen(a));          // what the GM wants from this character, even before the voice says it
function settleAsks(name, jet) {          // dice thrown for a character: they answer the request they name, else the oldest one asked of it
  const mine = liveAsks.filter(a => fold(a.qui) === fold(name) && askOpen(a));
  const hit = mine.find(a => a.jet && fold(jet || "").includes(fold(a.jet))) || mine[0];
  if (hit) askSettled.add(askKey(hit));
  renderAsk();
}
/* A die of the tray pressed while the GM waits for a roll of that character: the roll asked for leaves, with its right dice. */
function trayDie(c, n) {
  const ask = askedOf(c);
  if (!ask) return rollFor(c, "Jet de d" + n, 0, n);
  if (askDone.has(askKey(ask)) && window.dice3d?.busy) return;          // its dice are already on the map, waiting for the hand
  askDone.add(askKey(ask));
  answerAsk(c, ask);
}
function renderAsk() {
  const box = $("#ask"), asks = openAsks();
  for (const k of [...askDone]) if (!asks.some(a => askKey(a) === k)) askDone.delete(k);
  const sheetOf = a => device.mine().find(c => fold(c.nom) === fold(a.qui));
  const others = asks.filter(a => !sheetOf(a)).map(a => a.qui);
  box.hidden = !state.started || PROJECTOR || !asks.length;
  if (box.hidden) return;
  const parts = [];
  for (const mine of asks.filter(sheetOf)) {
    const c = sheetOf(mine), key = askKey(mine);
    if (askDone.has(key)) { parts.push(el("small", { className: "muted", textContent: t("dice.on_map", {name: c.nom, jet: mine.jet || t("dice.roll_word_lower")}) })); continue; }
    if (state.started && !PROJECTOR && state.carte && window.dice3d?.able()) {          // with dice in relief nothing to press: they come out by themselves, ready to be thrown
      askDone.add(key);
      setTimeout(() => { who = c.nom; renderWho(); renderSheet(); answerAsk(c, mine); renderAsk(); }, 0);
      continue;
    }
    const b = el("button", { type: "button", className: "primary big", textContent: askLabel(c, mine) });
    b.onclick = () => { who = c.nom; renderWho(); renderSheet(); answerAsk(c, mine); };
    parts.push(el("span", { className: "ask-who", textContent: t("dice.your_turn", {name: c.nom}) }), b);
  }
  if (others.length) parts.push(el("small", { className: "muted", textContent: t("dice.waiting_for", {who: others.join(", ")}) }));
  box.replaceChildren(...parts);
}
function rollDamage(c, attack, plain) {            // "1d8+3 tranchant", "2d6 + 1d4 feu": every die thrown, the flat bonus added
  const text = String(attack.degats || ""), dice = [...text.matchAll(/(\d+)\s*d\s*(\d+)/gi)];
  if (!dice.length) return;
  const crit = !!crits[c.nom], twice = crit ? 2 : 1;
  delete crits[c.nom];
  const thrown = dice.flatMap(m => Array.from({ length: Math.min(40, +m[1] * twice) }, () => ({ d: +m[2] })));
  const flat = [...text.replace(/\d+\s*d\s*\d+/gi, "").matchAll(/([+-])\s*(\d+)/g)].reduce((n, m) => n + (m[1] === "-" ? -1 : 1) * +m[2], 0);
  const kind = text.replace(/[\d\s+\-d]+/i, "").trim(), jet = (plain ? L10N.pn(attack.nom) : L10N.proto("proto.damage_jet", {weapon: L10N.pn(attack.nom)})) + (crit ? L10N.proto("proto.crit_jet") : ""), on = onTarget(L10N.proto("proto.against"));
  // Savage Attacker (origin feat, Player's Handbook 2024): once per turn, on a weapon hit, the weapon's damage dice are rolled twice and
  // the better roll is kept. The weapon's own dice come first in the list; dice the GM adds (a superiority die) are rolled once.
  const weapon = !plain && (c.attaques || []).find(a => fold(a.nom) === fold(attack.nom)), turn = state.combat ? `${state.combat.round}|${state.combat.tour}` : "";
  const k = weapon ? Math.min(thrown.length, [...String(weapon.degats || "").matchAll(/(\d*)\s*d\s*(\d+)/gi)].reduce((n, m) => n + (+m[1] || 1), 0) * twice) : 0;
  const savage = k > 0 && hasFeature(c, "sauvagerie martiale") && (!turn || savaged[c.nom] !== turn);
  const again = savage ? thrown.slice(0, k).map(d => ({ d: d.d })) : [];
  throwDice(c.nom, jet, [...thrown, ...again], rolls => {
    let used = rolls.slice(0, thrown.length), note = "";
    if (savage) {
      const first = rolls.slice(0, k), second = rolls.slice(thrown.length), total = r => r.reduce((a, b) => a + b, 0), best = total(second) > total(first) ? second : first;
      used = [...best, ...used.slice(k)];
      note = L10N.proto("proto.savage", {a: first.join(L10N.proto("proto.and")), b: second.join(L10N.proto("proto.and")), kept: L10N.proto(best === first ? "proto.first" : "proto.second")});
      if (turn) savaged[c.nom] = turn;
    }
    const sum = used.reduce((a, b) => a + b, 0);
    return { roll: { qui: c.nom, jet, de: dice.map(m => m[1] * twice + "d" + m[2]).join("+"), resultat: sum, bonus: flat, total: sum + flat },
      text: L10N.proto("proto.damage_result", {head: plain ? L10N.pn(attack.nom) : L10N.proto("proto.damage_of", {weapon: L10N.pn(attack.nom), target: on}), crit: crit ? L10N.proto("proto.crit_doubled") : "", dice: used.join(L10N.proto("proto.and")), note, flat: flat ? `, ${signed(flat)}` : "", total: sum + flat, kind: kind ? " " + L10N.pn(kind) : ""}) };
  });
}
/* A spell of level 1 or more needs a free slot of its level or higher (the counts the GM keeps in "emplacements", the sheet's when he
   has said nothing). With none left, the screen does not let it leave and spends nothing: the action stays for something else. */
function slotFree(c, spell) {
  const level = Number(spell?.niveau) || 0, slots = c?.emplacements || {}, mine = (state.emplacements || {})[c?.nom] || {};
  if (!level || !Object.keys(slots).length) return true;          // a cantrip, or a sheet without slots: the GM decides
  return Object.keys(slots).map(Number).filter(n => n >= level).some(n => (mine[n] ?? slots[n]) > 0);
}
/* In a fight a character acts on its own turn only (moves are already held back in board.grab); on another's turn, only what takes
   its reaction (an opportunity attack, Shield, Riposte). The screen holds the rest back: the GM never has to. */
const offTurn = c => !!state.combat && fold(shownTurn() || "") !== fold(c?.nom || "");
const outOfTurn = (c, cost) => offTurn(c) && cost !== "reaction";
const notYours = c => t("fight.not_your_turn", {name: c.nom});
const aimBlock = (c, spell) => outOfTurn(c, economy.cost({ kind: "spell", detail: spell.detail || "" })) ? notYours(c) : !slotFree(c, spell) ? noSlot(spell) : "";
const noSlot = spell => t("spells.no_slot", {level: spell.niveau, spell: spell.nom});
const savaged = {};          // the turn in which each character last used Savage Attacker (once per turn)
const hasFeature = (c, name) => (c.capacites_liste || []).some(f => fold(f.nom) === fold(name)) || fold(c.capacites || "").includes(fold(name));
const DIE_SHAPES = { 4: "20,5 37,34 3,34", 6: "7,7 33,7 33,33 7,33", 8: "20,3 36,20 20,37 4,20", 10: "20,3 36,17 20,37 4,17", 12: "20,3 37,15 30,36 10,36 3,15",
  20: "20,3 35,11.5 35,28.5 20,37 5,28.5 5,11.5", 100: "20,3 35,11.5 35,28.5 20,37 5,28.5 5,11.5" };
function dieButton(n) {              // each die drawn with its own outline, the way the real ones look from above
  const b = el("button", { type: "button", className: "die", title: t("dice.roll_d_title", {d: n}), ariaLabel: `d${n}` });
  b.innerHTML = `<svg viewBox="0 0 40 40" aria-hidden="true"><polygon points="${DIE_SHAPES[n]}"/>` +
    `<text x="20" y="${n === 4 ? 29 : 25}" text-anchor="middle" font-size="${n === 100 ? 11 : 13}">${n === 100 ? "%" : n}</text></svg><small>d${n}</small>`;
  b.dataset.d = n;
  return b;
}
/* What a character has left this turn: action, bonus action, reaction, metres. Kept on this screen: marked when an attack or a spell
   leaves, corrected by a tap on the token. It informs and never forbids: the GM has the last word. */
const economy = {
  used: {},                 // per character: {action, bonus, reaction, hits: weapon attacks made with the Attack action}
  cost(action) { const d = fold(action.detail || ""); return action.kind !== "spell" ? "action" : /action bonus/.test(d) ? "bonus" : /reaction/.test(d) ? "reaction" : "action"; },
  swings(name) {            // attacks in one Attack action: Extra Attack and its bigger sisters, read on the sheet
    const c = characters.find(x => x.nom === name) || {}, t = fold((c.capacites_liste || []).map(x => x.nom).join(" ; ") + " ; " + (c.capacites || ""));
    return /trois attaques supplementaires/.test(t) ? 4 : /deux attaques supplementaires/.test(t) ? 3 : /attaque supplementaire/.test(t) ? 2 : 1;
  },
  raw(name, what) {         // the action under way, without counting one kept in reserve
    const u = this.used[name] || {};
    if (!u[what]) return "free";
    return what === "action" && u.hits && u.hits < this.swings(name) ? "part" : "spent";
  },
  state(name, what) {       // "free", "part" (the Attack action is under way, attacks are left) or "spent"
    const st = this.raw(name, what);
    return st === "spent" && what === "action" && (this.used[name] || {}).bank > 0 ? "free" : st;          // a second action (Action Surge) waits behind the first
  },
  left(name) {              // actions still to take this turn, and how many the turn has in all
    const u = this.used[name] || {};
    return [(u.bank || 0) + (this.raw(name, "action") === "spent" ? 0 : 1), 1 + (u.surge || 0)];
  },
  surge(name) { const u = (this.used[name] ||= {}); u.surge = (u.surge || 0) + 1; u.bank = (u.bank || 0) + 1; },
  has(name, what, action) { const st = this.state(name, what); return st === "free" || (st === "part" && action?.kind === "attack"); },
  spend(name, what, action) {
    if (!state.combat) return;
    const u = (this.used[name] ||= {});
    if (what === "action" && u.bank > 0 && this.raw(name, "action") === "spent") { u.bank--; u.action = false; u.hits = 0; }      // the first action is done: this one starts the second
    if (what === "action") u.hits = action?.kind === "attack" && (!u.action || u.hits) ? (u.hits || 0) + 1 : 0;      // a weapon attack counts one swing; anything else takes the whole action
    u[what] = true;
  },
  toggle(name, what) {      // a correction by hand: with two actions, each touch takes one, then gives everything back
    const u = (this.used[name] ||= {});
    if (what === "action" && u.surge) { const [left, all] = this.left(name); u.hits = 0; if (left > 0) { if (u.action) u.bank = Math.max(0, u.bank - 1); else u.action = true; } else { u.action = false; u.bank = all - 1; } return; }
    u[what] = !u[what]; if (what === "action") u.hits = 0;
  },
  SHAPES: { action: '<circle cx="12" cy="12" r="8.5"/>', bonus: '<polygon points="12,3 21.5,20 2.5,20"/>', reaction: '<path d="M19 12a7 7 0 1 1-2.3-5.2" fill="none"/><polygon points="15.2,2.8 21,6.6 14.6,9.4" class="tip"/>' },
  NAMES: { action: t("economy.action"), bonus: t("economy.bonus"), reaction: t("economy.reaction") },
  pill(name, what) {
    const st = this.state(name, what), free = st !== "spent", n = what === "action" ? this.swings(name) : 1, hits = (this.used[name] || {}).hits || 0;
    const b = el("button", { type: "button", className: `eco ${what}${st === "free" ? "" : " " + st}`,
      title: t("economy.pill_title_fix", {name: this.NAMES[what], state: st === "free" ? t("economy.available") : st === "part" ? t("economy.attack_progress", {hits, n}) : t("economy.already_used")}) });
    const [left, all] = what === "action" ? this.left(name) : [0, 1], many = all > 1 ? ` · ${left}/${all}` : "";          // two actions this turn: how many are left is written
    const label = what === "bonus" ? t("economy.bonus_short") : st === "part" ? t("economy.attack_count", {hits, n, many}) : all > 1 ? t("economy.actions_count", {left, all}) : what === "action" && n > 1 && st === "free" ? t("economy.action_attacks", {n}) : this.NAMES[what];
    b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${this.SHAPES[what]}</svg><span>${label}</span>`;
    b.setAttribute("aria-label", t("economy.pill_aria", {name: this.NAMES[what], state: st === "free" ? t("economy.available") : st === "part" ? t("economy.attack_progress", {hits, n}) : t("economy.used")}));
    b.setAttribute("aria-pressed", String(st === "spent"));
    b.onclick = () => { if (what === "action") this.toggle(name, what); else { ecoOpen = ecoOpen === what ? null : what; basicsOpen = false; featsOpen = false; } renderTray(); };
    if (what !== "action") { b.setAttribute("aria-expanded", String(ecoOpen === what)); b.title = t("economy.pill_title_open", {name: this.NAMES[what], state: st === "free" ? t("economy.available") : t("economy.already_used")}); }
    return b;
  },
  walk(sheet) {             // one mark per square of the speed, lit while it can still be walked
    const speed = (sheet.vitesse || 9) * (1 + ((this.used[sheet.nom] || {}).dash || 0)), left = scout.left(sheet.nom), n = Math.max(1, Math.round(speed / METRES)), lit = Math.floor(left / METRES + 1e-6);
    return el("div", { className: "eco-move" + (left <= 0 ? " spent" : ""), title: t("economy.movement", {left: L10N.num(left), speed: L10N.num(speed)}) },
      el("span", { className: "steps" }, ...Array.from({ length: n }, (_, i) => el("i", { className: i < lit ? "lit" : "" }))), el("b", { textContent: L10N.len(left) }));
  },
};
/* The actions everybody has in a fight besides attacking and casting (2024 rules): one button each, under "Autres actions". */
const shoveDC = c => 8 + ((c.modificateurs || {}).FOR || 0) + (c.maitrise || 2);          // an unarmed strike that shoves or grapples: the target saves against this
const BASICS = [
  { id: "bousculer", nom: t("fight.basic_shove"), coup: true, effet: t("fight.basic_shove_effect", {dist: L10N.len(1.5)}), dit: (t, c) => `Je bouscule ${t || "un ennemi au contact"} (attaque à mains nues, à la place d'une attaque de mon action Attaquer) : sauvegarde de Force ou de Dextérité, à son choix, contre ${shoveDC(c)}. S'il rate, je dis si je le pousse de 1,5 m ou si je le jette à terre.` },
  { id: "empoigner", nom: t("fight.basic_grapple"), coup: true, effet: t("fight.basic_grapple_effect"), dit: (t, c) => `J'empoigne ${t || "un ennemi au contact"} (attaque à mains nues, à la place d'une attaque de mon action Attaquer) : sauvegarde de Force ou de Dextérité, à son choix, contre ${shoveDC(c)}. S'il rate, il est agrippé.` },
  { id: "foncer", nom: t("fight.basic_dash"), effet: t("fight.basic_dash_effect"), ruse: true, dit: () => "Je fonce (action Foncer) : mon déplacement est doublé ce tour." },
  { id: "desengager", nom: t("fight.basic_disengage"), effet: t("fight.basic_disengage_effect"), ruse: true, dit: () => "Je me désengage (action Se désengager) : mes déplacements de ce tour ne provoquent pas d'attaque d'opportunité." },
  { id: "esquiver", nom: t("fight.basic_dodge"), effet: t("fight.basic_dodge_effect"), dit: () => "J'esquive (action Esquiver) : jusqu'à mon prochain tour, les attaques contre moi ont le désavantage et j'ai l'avantage aux sauvegardes de Dextérité." },
  { id: "aider", nom: t("fight.basic_help"), effet: t("fight.basic_help_effect"), dit: t => `J'aide ${t || "un allié"} (action Aider).` },
  { id: "cacher", nom: t("fight.basic_hide"), effet: t("fight.basic_hide_effect"), ruse: true, dit: () => "Je me cache (action Se cacher)." },
  { id: "pret", nom: t("fight.basic_ready"), effet: t("fight.basic_ready_effect"), dit: () => "Je me tiens prêt (action Se tenir prêt). Je dis ce que j'attends et ce que je ferai alors." },
  { id: "chercher", nom: t("fight.basic_search"), effet: t("fight.basic_search_effect"), dit: () => "Je cherche (action Chercher)." },
  { id: "etudier", nom: t("fight.basic_study"), effet: t("fight.basic_study_effect"), dit: () => "J'étudie (action Étudier)." },
  { id: "influencer", nom: t("fight.basic_influence"), effet: t("fight.basic_influence_effect"), dit: t => `J'essaie d'influencer ${t || "quelqu'un"} (action Influencer).` },
  { id: "objet", nom: t("fight.basic_utilize"), effet: t("fight.basic_utilize_effect"), dit: () => "J'utilise un objet (action Utiliser un objet)." },
  // not an action: a jump costs movement, one metre per metre jumped. Long jump: the Strength score in feet after a 3 m run-up, half
  // standing; high jump: 3 + the Strength modifier in feet (at least 0), half standing
  { id: "sauter", mouvement: true, nom: t("fight.basic_jump"), effet: "", dit: (_t, c) => { const j = jumps(c); return `Je saute (saut en longueur : jusqu'à ${jumpM(j.long)} m avec 3 m d'élan, ${jumpM(j.long / 2)} m sans élan ; saut en hauteur : ${jumpM(j.high)} m avec élan, ${jumpM(j.high / 2)} m sans ; chaque mètre sauté coûte un mètre de déplacement). Je dis où.`; } },
];
function jumps(c) {          // in metres (5 feet = 1.5 m)
  const score = Number((c.caracteristiques || {}).FOR) || 10 + 2 * (Number((c.modificateurs || {}).FOR) || 0), mod = Math.floor((score - 10) / 2);
  return { long: score * .3, high: Math.max(0, 3 + mod) * .3 };
}
const jumpM = m => (Math.round(m * 10) / 10).toLocaleString("fr-FR");
function arcPath(a, b, high) {          // the arc of a jump in map squares, from the middle of one square to the middle of the other, as high as asked at its top
  const x0 = a[0] + .5, y0 = a[1] + .5, x1 = b[0] + .5, y1 = b[1] + .5;
  return `M${x0},${y0} Q${(x0 + x1) / 2},${(y0 + y1) / 2 - 2 * high} ${x1},${y1}`;
}
/* The Battle Master's maneuvers, read in the 2024 Player's Handbook (Fighter, Battle Master, "Maneuver Options") and told in our own
   words. quand: when it is used; cout: what it takes besides the superiority die; js: the save it asks of the target, if any. */
const MANEUVERS = [
  { nom: "Embuscade", quand: "un test de Discrétion ou un jet d'initiative", effet: "ajoutez le dé de supériorité au jet" },
  { nom: "Appât et échange", quand: "à votre tour, à 1,5 m d'une créature consentante, en dépensant au moins 1,5 m de déplacement", effet: "vous échangez vos places sans provoquer d'attaque d'opportunité ; vous ou elle gagnez le dé de supériorité en classe d'armure jusqu'à votre prochain tour" },
  { nom: "Frappe du commandant", quand: "à la place d'une de vos attaques de l'action Attaquer", coup: true, effet: "un allié qui vous voit ou vous entend attaque aussitôt avec sa réaction et ajoute le dé de supériorité à ses dégâts s'il touche" },
  { nom: "Présence imposante", quand: "un test d'Intimidation, de Représentation ou de Persuasion", effet: "ajoutez le dé de supériorité au test" },
  { nom: "Attaque désarmante", quand: "après une attaque qui touche", effet: "ajoutez le dé de supériorité aux dégâts ; la cible lâche un objet qu'elle tient, à votre choix, si elle rate sa sauvegarde", js: "Force" },
  { nom: "Frappe distrayante", quand: "après une attaque qui touche", effet: "ajoutez le dé de supériorité aux dégâts ; la prochaine attaque d'un autre que vous contre la cible a l'avantage, avant votre prochain tour" },
  { nom: "Jeu de jambes défensif", quand: "action bonus", cout: "bonus", effet: "vous vous désengagez, et vous ajoutez le dé de supériorité à votre classe d'armure jusqu'à votre prochain tour" },
  { nom: "Feinte", quand: "action bonus, contre une créature à 1,5 m", cout: "bonus", effet: "avantage à votre prochaine attaque contre elle ce tour ; si elle touche, ajoutez le dé de supériorité aux dégâts" },
  { nom: "Provocation", quand: "après une attaque qui touche", effet: "ajoutez le dé de supériorité aux dégâts ; si elle rate sa sauvegarde, la cible a le désavantage pour attaquer d'autres que vous jusqu'à la fin de votre prochain tour", js: "Sagesse" },
  { nom: "Fente", quand: "action bonus", cout: "bonus", effet: "vous foncez ; si vous avancez d'au moins 1,5 m en ligne droite juste avant de toucher au corps à corps ce tour, ajoutez le dé de supériorité aux dégâts" },
  { nom: "Attaque de manœuvre", quand: "après une attaque qui touche", effet: "ajoutez le dé de supériorité aux dégâts ; un allié peut, avec sa réaction, se déplacer de la moitié de sa vitesse sans provoquer d'attaque d'opportunité de la cible" },
  { nom: "Attaque menaçante", quand: "après une attaque qui touche", effet: "ajoutez le dé de supériorité aux dégâts ; la cible est effrayée jusqu'à la fin de votre prochain tour si elle rate sa sauvegarde", js: "Sagesse" },
  { nom: "Parade", quand: "réaction, quand une attaque au corps à corps vous blesse", cout: "reaction", effet: "réduisez les dégâts du dé de supériorité + votre modificateur de Force ou de Dextérité", mod: true },
  { nom: "Attaque précise", quand: "après une attaque qui rate", effet: "ajoutez le dé de supériorité au jet d'attaque, qui peut ainsi toucher" },
  { nom: "Attaque repoussante", quand: "après une attaque d'arme ou à mains nues qui touche", effet: "ajoutez le dé de supériorité aux dégâts ; une cible de taille G ou moins est repoussée jusqu'à 4,5 m si elle rate sa sauvegarde", js: "Force" },
  { nom: "Ralliement", quand: "action bonus, un allié à 9 m qui vous voit ou vous entend", cout: "bonus", effet: "il gagne en points de vie temporaires le dé de supériorité + la moitié de votre niveau de guerrier", half: true },
  { nom: "Riposte", quand: "réaction, quand une créature vous rate au corps à corps", cout: "reaction", effet: "vous l'attaquez au corps à corps ; si vous touchez, ajoutez le dé de supériorité aux dégâts" },
  { nom: "Attaque balayante", quand: "après une attaque au corps à corps qui touche", effet: "une autre créature à 1,5 m de la cible et à votre portée, que le même jet d'attaque toucherait, subit le dé de supériorité en dégâts du même type" },
  { nom: "Évaluation tactique", quand: "un test d'Histoire, d'Investigation ou de Perspicacité", effet: "ajoutez le dé de supériorité au test" },
  { nom: "Croc-en-jambe", quand: "après une attaque d'arme ou à mains nues qui touche", effet: "ajoutez le dé de supériorité aux dégâts ; une cible de taille G ou moins tombe à terre si elle rate sa sauvegarde", js: "Force" },
];
const warlord = c => /maitre de guerre/.test(fold(c.sous_classe || "")) && fold(c.classe || "") === "guerrier" && (c.niveau || 1) >= 3;
const supDie = c => (c.niveau >= 18 ? 12 : c.niveau >= 10 ? 10 : 8), supMax = c => (c.niveau >= 15 ? 6 : c.niveau >= 7 ? 5 : 4), knownMax = c => 3 + 2 * [7, 10, 15].filter(n => (c.niveau || 1) >= n).length;
const supDC = c => 8 + Math.max((c.modificateurs || {}).FOR || 0, (c.modificateurs || {}).DEX || 0) + (c.maitrise || 2);
const supLeft = {             // superiority dice left, kept on this screen; given back by the button after a rest
  used: (() => { try { return JSON.parse(localStorage.getItem("dnd.sup") || "{}"); } catch { return {}; } })(),
  of(c) { return Math.max(0, supMax(c) - (this.used[c.nom] || 0)); },
  set(c, used) { this.used[c.nom] = Math.max(0, Math.min(supMax(c), used)); try { localStorage.setItem("dnd.sup", JSON.stringify(this.used)); } catch { /* private window */ } },
};
async function learnManeuver(c, name, on) {            // which maneuvers the character knows is written on its sheet
  const known = (c.manoeuvres || []).filter(n => n !== name);
  c.manoeuvres = on ? [...known, name] : known;
  await putSheet(c.id, c).catch(() => null);
}
function useManeuver(c, m) {
  if (outOfTurn(c, m.cout || "action")) return;
  const die = supDie(c), cost = m.cout || null;
  supLeft.set(c, (supLeft.used[c.nom] || 0) + 1);
  if (m.coup) economy.spend(c.nom, "action", { kind: "attack" }); else if (cost) economy.spend(c.nom, cost);
  who = c.nom; renderWho(); renderTray();
  const mod = Math.max((c.modificateurs || {}).FOR || 0, (c.modificateurs || {}).DEX || 0), plus = m.mod ? mod : m.half ? Math.floor((c.niveau || 1) / 2) : 0;
  throwDice(c.nom, `Manœuvre, ${m.nom}`, [{ d: die }], v => ({
    roll: { qui: c.nom, jet: `Manœuvre, ${m.nom}`, de: "d" + die, resultat: v[0], bonus: plus, total: v[0] + plus },
    text: `J'utilise ma manœuvre ${m.nom}${onTarget(" sur ")} (${m.quand}) : le dé de supériorité fait ${v[0]}${plus ? `, ${signed(plus)}, total ${v[0] + plus}` : ""}. Effet : ${m.effet}.` +
      (m.js ? ` Sauvegarde de ${m.js} de la cible contre ${supDC(c)}.` : "") + ` Il me reste ${supLeft.of(c)} dé${supLeft.of(c) > 1 ? "s" : ""} de supériorité.`,
  }));
}
/* « Capacités » on the bar: everything the character has unlocked and can use, each one a button (maneuvers first for a Battle Master). */
let featsOpen = false, learning = false;
function featsMenu(c) {
  const parts = [], fight = !!state.combat;
  if (warlord(c)) {
    const known = c.manoeuvres || [], pick = learning || !known.length, left = supLeft.of(c);
    const give = el("button", { type: "button", className: "sup-back", textContent: t("maneuvers.rest_return"), title: t("maneuvers.after_rest") });
    give.onclick = () => { supLeft.set(c, 0); renderTray(); };
    const edit = el("button", { type: "button", className: "sup-back", textContent: pick ? t("maneuvers.done") : t("maneuvers.change") });
    edit.onclick = () => { learning = !pick; renderTray(); };
    parts.push(el("p", { className: "eco-title sup" }, el("b", { textContent: t("maneuvers.superiority", {left, max: supMax(c), die: supDie(c)}) }), ...(known.length ? [edit] : []), ...(left < supMax(c) ? [give] : [])));
    if (pick) parts.push(el("p", { className: "eco-title", textContent: t("maneuvers.choose", {max: knownMax(c), known: known.length}) }));
    for (const m of MANEUVERS.filter(m => pick || known.includes(m.nom))) {
      const on = known.includes(m.nom), cost = m.cout || (m.coup ? "action" : "free");
      const can = pick ? on || known.length < knownMax(c) : left > 0 && (!fight || ((!m.cout || economy.has(c.nom, m.cout)) && !outOfTurn(c, m.cout || "action")));
      const b = el("button", { type: "button", role: "menuitem", className: pick && on ? "known" : "", disabled: !can },
        el("b", { textContent: (pick ? (on ? "✓ " : "") : "") + rn(m.nom) }), el("small", { className: "cost " + cost, textContent: pick ? (on ? t("maneuvers.known") : t("maneuvers.learn")) : cost === "free" ? t("maneuvers.sup_die") : COST_NAMES[cost] }),
        el("span", { textContent: t("maneuvers.line", {when: rn(m.quand), effect: rn(m.effet), save: m.js ? t("maneuvers.save_vs", {ability: rn(m.js), dc: supDC(c)}) : ""}) }));
      b.onclick = async () => { if (pick) { learning = true; await learnManeuver(c, m.nom, !on); renderTray(); } else { featsOpen = false; useManeuver(c, m); renderTray(); } };
      parts.push(b);
    }
  }
  const feats = featureList(c).cards.filter(x => x.effect && featureCost(x) && !/^superiorite au combat/.test(fold(x.name)));
  if (feats.length) parts.push(el("p", { className: "eco-title", textContent: t("features.of", {name: c.nom}) }));
  for (const x of feats) {
    const cost = featureCost(x), paid = cost !== "free", can = !fight || !paid || economy.has(c.nom, cost);
    const b = el("button", { type: "button", role: "menuitem", disabled: !can, title: can ? "" : t("economy.spent", {name: COST_NAMES[cost]}) },
      el("b", { textContent: rn(x.name) }), el("small", { className: "cost " + cost, textContent: COST_NAMES[cost] }), el("span", { textContent: rn(x.effect) }));
    b.onclick = () => { featsOpen = false; useFeature(c, x, cost); renderTray(); };
    parts.push(b);
  }
  if (!parts.length) parts.push(el("p", { className: "eco-title", textContent: t("features.none", {name: c.nom}) }));
  return el("div", { id: "eco-menu", className: "feats", role: "menu" }, ...parts);
}
let basicsOpen = false;
let ecoOpen = null;             // "bonus" or "reaction": the list of what the character can do with it is open above the bar
/* A touch on the mark of the bonus action or of the reaction does not spend it: it lists what this character can do with it (features,
   spells, potions), each one a button. The last line corrects the mark by hand. */
function ecoMenu(c, what) {
  const name = economy.NAMES[what], can = !state.combat || (economy.has(c.nom, what) && !outOfTurn(c, what)), lines = [];
  const line = (title, effect, fn) => {
    const b = el("button", { type: "button", role: "menuitem", disabled: !can, title: can ? "" : outOfTurn(c, what) ? notYours(c) : t("economy.spent", {name}) },
      el("b", { textContent: title }), el("small", { className: "cost " + what, textContent: name }), el("span", { textContent: effect }));
    b.onclick = () => { ecoOpen = null; fn(); renderTray(); };
    lines.push(b);
  };
  for (const x of featureList(c).cards.filter(x => x.effect && featureCost(x) === what)) line(rn(x.name), rn(x.effect), () => useFeature(c, x, what));
  for (const x of (c.sorts_connus || []).filter(x => economy.cost({ kind: "spell", detail: x.detail || "" }) === what)) {
    const rspx = L10N.rspell(x.nom); line(rn(x.nom), slotFree(c, x) ? (rspx?.detail || spellGist(x) || t("spells.spell_word")) : noSlot(x), () => {
      who = c.nom; renderWho();
      if (!slotFree(c, x)) return;          // the line says why
      if (x.zone && state.carte) return board.aim(c, x);
      economy.spend(c.nom, what);
      if (x.attaque) rollFor(c, L10N.proto("proto.i_cast", {spell: L10N.pn(x.nom), target: onTarget(L10N.proto("proto.on"))}), c.sort_attaque || 0); else say(L10N.proto("proto.casts", {name: c.nom, spell: L10N.pn(x.nom), target: onTarget(L10N.proto("proto.on"))}));
    });
  }
  if (what === "bonus") {
    for (const i of (c.inventaire || []).filter(i => itemCost(i) === "bonus")) line(i.qte > 1 ? `${rn(i.nom)} × ${i.qte}` : rn(i.nom), t("inventory.drink_or_give"), () => useItem(c, i, "bonus"));
    if (/\bruse\b/.test(fold(c.capacites || ""))) for (const a of BASICS.filter(a => a.ruse)) line(rn(a.nom), rn(a.effet) + t("fight.cunning_action_suffix"), () => {
      economy.spend(c.nom, "bonus");
      if (a.id === "foncer") economy.used[c.nom].dash = (economy.used[c.nom].dash || 0) + 1;
      who = c.nom; renderWho(); say(a.dit(target, c));
    });
  }
  if (what === "reaction") line(t("fight.oppy_attack"), t("fight.oppy_desc"), () => { who = c.nom; renderWho(); renderSheet(); });
  const none = !lines.length || (what === "reaction" && lines.length === 1);
  const fix = el("button", { type: "button", role: "menuitem", className: "eco-fix" },
    el("b", { textContent: economy.raw(c.nom, what) === "spent" ? t("economy.return_action", {action: what === "bonus" ? t("economy.the_bonus_action") : t("economy.the_reaction")}) : t("economy.mark_spent") }),
    el("span", { textContent: t("economy.fix_note") }));
  fix.onclick = () => { economy.toggle(c.nom, what); ecoOpen = null; renderTray(); };
  return el("div", { id: "eco-menu", role: "menu" }, el("p", { className: "eco-title", textContent: none ? t("economy.nothing_to_do", {name: c.nom, action: what === "bonus" ? t("economy.their_bonus_action") : t("economy.their_reaction")}) : t("economy.action_of", {action: name, name: c.nom}) }), ...lines, fix);
}
function basicsMenu(c) {             // the list itself, above the bar; each line says what it costs right now
  const sly = /\bruse\b/.test(fold(c.capacites || ""));          // a rogue dashes, disengages and hides with the bonus action
  return el("div", { id: "basics", role: "menu" }, ...BASICS.map(a => {
    const swing = a.coup ? { kind: "attack" } : undefined;          // shoving and grappling take one attack of the Attack action, not all of it
    const cost = a.mouvement ? "move" : a.ruse && sly && economy.has(c.nom, "bonus") ? "bonus" : "action";
    const can = a.mouvement ? !outOfTurn(c, "action") : economy.has(c.nom, cost, swing) && !outOfTurn(c, cost);
    const j = a.id === "sauter" ? jumps(c) : null, effet = j ? t("fight.basic_jump_effect", {long: L10N.len(j.long), long2: L10N.len(j.long / 2), high: L10N.len(j.high)}) : a.effet;
    const b = el("button", { type: "button", role: "menuitem", disabled: !can, title: can ? "" : outOfTurn(c, cost) ? notYours(c) : t("economy.spent", {name: economy.NAMES[cost]}) },
      el("b", { textContent: a.nom }), el("small", { className: "cost " + cost, textContent: a.mouvement ? t("fight.basic_jump_cost") : economy.NAMES[cost] }), el("span", { textContent: effet }));
    b.dataset.id = a.id;
    b.onclick = () => {
      if (a.id === "bousculer" && !PROJECTOR && state.carte && board.pion(c.nom)) {          // on the map: aim it like an attack; the bar then offers to push or to knock down, the table does it
        if (board.aiming) board.cancelAim();
        const action = { kind: "attack", name: a.nom, shove: true };
        basicsOpen = false; who = c.nom; renderWho();
        scout.armed = { key: "basic:bousculer", who: c.nom, action, fire: null }; scout.shown = action;
        scout.draw(); renderTray(); renderSheet();
        return;
      }
      if (!a.mouvement) economy.spend(c.nom, cost, swing);
      if (a.id === "foncer") economy.used[c.nom].dash = (economy.used[c.nom].dash || 0) + 1;
      basicsOpen = false; who = c.nom; renderWho();
      if (a.id === "sauter" && !PROJECTOR && board.leapAim(c.nom)) { renderTray(); return; }          // on the map: aim the jump; the GM learns where it went from the move
      say(a.dit(target, c));
      renderTray();
    };
    return b;
  }), ...(climbs.can(c) ? climbs.buttons(c.nom) : []));          // down the ladder, up the drainpipe: it costs movement, the table moves the character
}
/* Shove chosen on the map: the bar over the map asks what to do with the target if its save fails, push it 1.5 m or knock it Prone.
   The server rolls the save, moves the token or lays it down, and tells the GM (server/shove.py); one attack of the Attack action is spent here. */
const shoveSent = {};            // per character, its economy before the last shove, given back if the table refuses it
function shoveDock(c, ready) {
  const drop = () => { scout.armed = null; scout.shown = null; scout.draw(); renderTray(); renderSheet(); };
  const me = board.pion(c.nom), aim = target && board.pion(target), swing = { kind: "attack" };
  const v = aim && aim.nom !== c.nom ? scout.verdict(ready.action, c) : null;
  const gone = outOfTurn(c, "action") ? notYours(c) : !aim || aim.nom === c.nom ? t("fight.choose_target_first") : aim.mort ? t("fight.shove_body")
    : !me || scout.metres(me, aim) > 1.5 ? t("fight.shove_reach") : state.combat && !economy.has(c.nom, "action", swing) ? t("economy.spent_no_action", {action: economy.NAMES.action}) : "";
  const go = (choix, label) => {
    const b = el("button", { type: "button", className: "confirm-go shove-" + choix, disabled: !!gone }, el("b", { textContent: label }));
    b.dataset.choix = choix;
    b.onclick = () => {
      shoveSent[c.nom] = JSON.parse(JSON.stringify(economy.used[c.nom] || {}));
      economy.spend(c.nom, "action", swing);
      audio.unlock(); send({ type: "shove", nom: c.nom, cible: target, choix });
      drop();
    };
    return b;
  };
  const no = el("button", { type: "button", className: "confirm-no", textContent: t("misc.cancel") });
  no.onclick = drop;
  const end = aim && me && !gone ? scout.shove(me, aim, 1.5) : null;
  return el("div", { className: "confirm shove" },
    el("div", { className: "confirm-what" }, el("b", { textContent: rn(ready.action.name) + (aim ? t("fight.on_target", {target}) : "") }),
      el("small", { className: gone ? "verdict warn" : "muted", textContent: gone || t("fight.shove_how", {dc: shoveDC(c)}) + (end ? " " + t("fight.shove_push_end", {end: end.note}) : "") }),
      ...(v && v.cls === "no" && !gone ? [el("small", { className: "verdict no", textContent: v.text })] : [])),
    el("span", { className: "confirm-row" }, go("pousser", t("fight.shove_push", {dist: L10N.len(1.5)})), go("terre", t("fight.shove_prone")), no));
}
function shoveRefused(m) {           // the table would not do it (too big, out of reach): the attack is given back and the screen says why
  if (shoveSent[m.nom]) economy.used[m.nom] = shoveSent[m.nom];
  delete shoveSent[m.nom];
  const why = { too_big: t("fight.shove_too_big"), reach: t("fight.shove_reach"), target: t("fight.shove_body") }[m.refused] || t("fight.shove_refused");
  addLine("error", t("misc.problem"), why, 0, Date.now());
  renderTray();
}
function renderTray() {
  const tray = $("#tray"), side = $("#turn-box"), c = device.mine().find(x => x.nom === who);
  tray.hidden = side.hidden = !state.started || PROJECTOR;
  if (tray.hidden) return;
  const cycle = { "": "avantage", avantage: "desavantage", desavantage: "" };
  const mode = el("button", { type: "button", className: "edge" + (edge ? " on" : ""), title: t("dice.edge_tooltip"),
    textContent: edge === "avantage" ? t("dice.advantage") : edge === "desavantage" ? t("dice.disadvantage") : t("dice.normal_roll") });
  mode.onclick = () => { edge = cycle[edge]; renderTray(); };
  tray.replaceChildren(...[20, 12, 10, 8, 6, 4, 100].map(n => {
    const b = dieButton(n);
    b.onclick = () => trayDie(c, n);
    return b;
  }), mode);
  // right side of the bar: what matters in a fight, the target and the end of the turn
  const parts = [], turn = shownTurn(), mineNow = turn && device.mine().find(x => fold(x.nom) === fold(turn));
  const waiting = state.combat && !turn && turnDone();          // a player has ended his turn and the GM has not passed the turn on yet
  const roller = turnView.rolling && device.mine().find(x => x.nom === turnView.rolling);          // dice wait for this character's hand
  document.body.classList.toggle("my-turn", !!(mineNow || roller));          // the whole screen says it: the map's edge, the sheet and the bar light up
  const turnLeft = renderTray.mine && !mineNow;          // the turn has just left this screen
  renderTray.mine = !!mineNow;
  if (state.combat && turnLeft && (target || scout.armed || scout.shown)) {          // in a fight, when the turn leaves this screen, nothing stays aimed: no line, no dimmed tokens, no reach notes. A reaction chosen later, outside the turn, is not touched
    target = null; aims.kept = {}; scout.armed = null; scout.shown = null;
    board.tokens(); renderSheet();
  }
  const me = c && board.pion(c.nom), aimed = target && board.pion(target);
  if (!aimed && c && !mineNow && !state.combat && state.carte?.pions.some(p => !p.pj)) parts.push(el("small", { className: "muted", textContent: t("board.click_target") }));
  const ready = scout.armed && c && scout.armed.who === c.nom ? scout.armed : null;
  if (scout.armed && !ready) { scout.armed = null; scout.shown = null; }
  const dock = $("#act-dock");
  document.body.classList.toggle("docked", !!ready);
  dock.hidden = !ready;
  if (ready && ready.action.shove) dock.replaceChildren(shoveDock(c, ready));          // Shove: push or knock down, the table rolls and moves
  else if (ready) {                    // an attack or a spell was chosen: it is thrown only from here, over the map, away from the end of the turn
    const strike = state.combat && ready.action.kind === "attack" && !(mineNow && mineNow.nom === c.nom);          // a blow outside one's turn is an opportunity attack: it takes the reaction
    const v = scout.verdict(ready.action, c), spell = ready.action.kind === "spell", cost = strike ? "reaction" : economy.cost(ready.action);
    const go = el("button", { type: "button", className: "confirm-go" }, el("b", { textContent: spell ? t("spells.cast") : strike ? t("fight.oppy_attack") : t("fight.attack") }));
    const no = el("button", { type: "button", className: "confirm-no", textContent: t("misc.cancel") });
    const drop = () => { scout.armed = null; scout.shown = null; scout.draw(); renderTray(); renderSheet(); };
    go.onclick = () => { const fire = ready.fire; economy.spend(c.nom, cost, ready.action); drop(); fire(); };
    no.onclick = drop;
    const known = spell && (c.sorts_connus || []).find(x => fold(x.nom) === fold(ready.action.name));
    const aimed = ready.action.kind === "attack" || !!known?.attaque;          // a weapon or a spell attack needs somebody to hit
    const gone = outOfTurn(c, cost) ? notYours(c) : aimed && !target ? t("fight.choose_target_first") : known && !slotFree(c, known) ? noSlot(known)
      : state.combat && !economy.has(c.nom, cost, ready.action) ? t("economy.spent_no_action", {action: economy.NAMES[cost]}) : "";
    go.disabled = !!gone;          // what is spent is spent: the attack or the spell does not leave
    dock.replaceChildren(el("div", { className: "confirm" },
      el("div", { className: "confirm-what" }, el("b", { textContent: rn(ready.action.name) + (target ? t("fight.on_target", {target}) : "") }),
        el("small", { className: v ? "verdict " + v.cls : "muted", textContent: v ? v.text : target ? "" : t("fight.no_target_hint") }),
        ...(gone ? [el("small", { className: "verdict warn", textContent: gone })] : [])),
      el("span", { className: "confirm-row" }, go, no)));
  } else dock.replaceChildren();
  if (mineNow) {                       // the turn lasts until the player says so: what is left to do, then this button, kept quiet while something is about to be thrown
    const spent = economy.state(mineNow.nom, "action") === "spent";
    const done = el("button", { type: "button", className: "end-turn" + (spent && !ready ? " due" : ""), textContent: t("fight.end_turn") });
    done.title = t("fight.end_turn_of", {name: mineNow.nom});
    done.disabled = !!ready;
    done.onclick = () => {
      who = mineNow.nom; renderWho(); audio.hush(); send({ type: "say", text: L10N.proto("fight.i_end_turn"), who });
      turnView.over = mineNow.nom; turnView.acting = null; turnRefresh();          // at once: it is no longer this character's turn on the screens
    };
    const more = el("button", { type: "button", className: "more-open" + (basicsOpen ? " on" : ""), textContent: t("fight.other_actions"), title: t("fight.other_actions_examples") });
    more.setAttribute("aria-expanded", String(basicsOpen));
    more.onclick = () => { basicsOpen = !basicsOpen; ecoOpen = null; featsOpen = false; renderTray(); };
    const feats = el("button", { type: "button", className: "more-open feats-open" + (featsOpen ? " on" : ""), textContent: warlord(mineNow) ? t("features.maneuvers_and_abilities") : t("features.abilities"), title: t("features.unlocked_tooltip") });
    feats.setAttribute("aria-expanded", String(featsOpen));
    feats.onclick = () => { featsOpen = !featsOpen; basicsOpen = false; ecoOpen = null; renderTray(); };
    parts.push(el("div", { className: "economy" },
      el("div", { className: "eco-row" }, economy.pill(mineNow.nom, "action"), economy.pill(mineNow.nom, "bonus"), economy.pill(mineNow.nom, "reaction")), economy.walk(mineNow)),
      ...(basicsOpen && !ready ? [basicsMenu(mineNow)] : []), ...(ecoOpen && !ready ? [ecoMenu(mineNow, ecoOpen)] : []), ...(featsOpen && !ready ? [featsMenu(mineNow)] : []), more, feats, done);
  } else if ((turn || waiting) && device.mine().length) {
    basicsOpen = false; featsOpen = false;
    if (ecoOpen === "bonus") ecoOpen = null;
    parts.push(waiting ? el("span", { className: "others-turn" }, el("small", { textContent: t("fight.turn_of_ended", {name: waiting}) }), el("b", { textContent: t("fight.others_turn") }))
      : el("span", { className: "others-turn" }, el("small", { textContent: t("fight.turn_of") }), el("b", { textContent: turn })));
    if (c && state.combat) parts.push(el("div", { className: "economy idle" }, el("div", { className: "eco-row" }, economy.pill(c.nom, "reaction"))), ...(ecoOpen === "reaction" ? [ecoMenu(c, "reaction")] : []));      // a reaction is played on somebody else's turn
  }
  side.replaceChildren(...parts);
  const call = $("#your-turn"), asked = !mineNow && state.combat && turnView.asked && device.mine().find(x => x.nom === turnView.asked);
  call.hidden = !mineNow && !asked && !roller;
  call.classList.toggle("asked", !!asked && !roller);
  if (roller) call.replaceChildren(el("img", { alt: "", src: ART + (roller.portrait || "tok_inconnu.jpg") }), el("b", { textContent: t("fight.ready_to_roll", {name: roller.nom}) }));
  else if (mineNow) call.replaceChildren(el("img", { alt: "", src: ART + (mineNow.portrait || "tok_inconnu.jpg") }), el("b", { textContent: t("fight.your_turn", {name: mineNow.nom}) }));
  else if (asked) call.replaceChildren(el("img", { alt: "", src: ART + (asked.portrait || "tok_inconnu.jpg") }), el("b", { textContent: t("fight.gm_waiting", {name: asked.nom}) }));
  document.body.classList.toggle("has-target", !!aimed);
  for (const b of whoBox.children) b.classList.toggle("now", !!(turnView.rolling || turn) && fold(b.textContent) === fold(turnView.rolling || turn));
}
/* ---------- Before acting: reach, line of sight, where a walk can go, where a shove ends ---------- */
const TRAP_KINDS = ["fosse cachée", "fosse à pieux", "plafond piégé", "filet piégé", "statue de feu", "fléchettes empoisonnées", "aiguille empoisonnée", "rocher roulant"];          // data/objets_carte.json, the kinds with "piege"
const scout = {
  shown: null,          // the attack or spell being looked at: {kind: "attack" | "spell", name, detail}
  armed: null,          // the attack or spell chosen and not yet thrown: {key, who, action, fire}; the bar asks to confirm it
  moved: {},            // metres already walked this turn, per character
  steps: null,          // cells the token being dragged can reach: "x,y" -> {cost, prev}
  inside(zones, x, y) { return (zones || []).some(([x0, y0, x1, y1]) => x >= x0 && x <= x1 && y >= y0 && y <= y1); },
  blocked(x, y) { const c = state.carte; return x < 0 || y < 0 || x >= c.cols || y >= c.rows || this.inside(c.bloque, x, y); },
  wall(x, y) { return this.inside(state.carte.murs, x, y); },
  metres(a, b) { return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) * METRES; },
  sight(a, b) {         // no wall on the straight line between the two squares
    const n = Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) * 4;
    for (let i = 1; i < n; i++) if (this.wall(Math.floor(a.x + .5 + (b.x - a.x) * i / n), Math.floor(a.y + .5 + (b.y - a.y) * i / n))) return false;
    return true;
  },
  foes() { return (state.carte?.pions || []).filter(p => !p.pj && !p.neutre); },
  reach(action) {       // metres: {melee, normal, long, ranged, self, push}
    const num = t => parseFloat(String(t).replace(",", "."));
    if (action.shove) return { melee: 1.5, normal: 1.5, long: 1.5, ranged: false, push: 1.5 };          // Shove: an unarmed strike, in contact; the table pushes 1.5 m
    if (action.kind === "attack") {
      const item = catalog.find(i => i.genre === "arme" && fold(i.nom) === fold(action.name)), props = fold(item?.proprietes || "");
      const far = /(\d+(?:[.,]\d+)?)\s*\/\s*(\d+(?:[.,]\d+)?)\s*m/.exec(item?.proprietes || ""), ranged = props.includes("munitions");
      const melee = ranged ? 0 : props.includes("allonge") ? 3 : 1.5;
      return { melee, normal: far ? num(far[1]) : melee, long: far ? num(far[2]) : melee, ranged: ranged || !!far, push: item?.botte === "Poussée" ? 3 : 0 };
    }
    const d = action.detail || "", far = /portée (\d+(?:,\d+)?) m/.exec(d), shove = /repouss\S* de (\d+(?:,\d+)?) m/.exec(d);
    const self = /portée personnelle/.test(d) || (!far && !/portée contact/.test(d));
    const r = far ? num(far[1]) : 1.5;
    return { melee: far ? 0 : 1.5, normal: r, long: r, ranged: !!far, self, push: shove ? num(shove[1]) : 0 };
  },
  verdict(action, sheet) {      // can this reach the chosen target, and how well: {cls: "ok" | "warn" | "no", text}
    const me = sheet && board.pion(sheet.nom), aim = target && board.pion(target);
    if (!me || !aim) return null;
    const r = this.reach(action), d = this.metres(me, aim);
    if (r.self) return null;
    if (!this.sight(me, aim)) return { cls: "no", text: t("board.verdict_no_sight") };
    if (r.melee && d <= r.melee) return { cls: "ok", text: t("board.verdict_in_reach") };
    const close = r.ranged && this.foes().some(f => this.metres(me, f) <= 1.5);      // shooting or casting at range with an enemy in contact
    if (d <= r.normal) return close ? { cls: "warn", text: t("board.verdict_enemy_close") } : { cls: "ok", text: t("board.verdict_in_range") };
    if (d <= r.long) return { cls: "warn", text: t("board.verdict_long_range") };
    return { cls: "no", text: t("board.too_far", {dist: L10N.len(d - r.long)}) };
  },
  shove(me, aim, metres) {      // where a pushed creature ends: straight away from the pusher, stopped by a wall or somebody, lost over an edge, onto a trap. The same as the server's (server/tactical.py Board.shove)
    const dx = Math.sign(aim.x - me.x), dy = Math.sign(aim.y - me.y), c = state.carte;
    let x = aim.x, y = aim.y, note = "";
    for (let i = 0; i < Math.round(metres / METRES); i++) {
      const nx = x + dx, ny = y + dy, edge = this.inside(c.vide, nx, ny);
      if (nx < 0 || ny < 0 || nx >= c.cols || ny >= c.rows || this.wall(nx, ny) || (this.blocked(nx, ny) && !edge)) { note = t("board.hits_obstacle"); break; }
      if ((c.pions || []).some(p => p.x === nx && p.y === ny && !p.mort && p.nom !== aim.nom)) { note = t("board.stopped_by"); break; }          // one is pushed over a body
      x = nx; y = ny;
      if (edge) { note = t("board.falls_off"); break; }
      const pit = (c.objets || []).find(o => TRAP_KINDS.includes(o.genre) && (o.etat === "armé" || (o.etat === "déclenché" && /^fosse/.test(o.genre))) && x >= o.x && x < o.x + (o.w || 1) && y >= o.y && y < o.y + (o.h || 1));
      if (pit) { note = t("board.onto_trap", {thing: rn(pit.nom)}); break; }
    }
    return { x, y, note: note || t("board.pushed", {dist: L10N.num(this.metres({ x, y }, aim))}) };
  },
  slow(x, y) { return this.inside(state.carte.lent, x, y); },          // something to climb on, or water: the square costs double
  run: {},              // per character, the last 3 m walked this turn in a straight-ish line: {x, y, dx, dy} where it ended and which way
  runFrom(name, way) {
    delete this.run[name];
    if (!way || way.length < 3) return;
    const a = way[way.length - 3], e = way[way.length - 1];
    if (Math.max(Math.abs(e[0] - a[0]), Math.abs(e[1] - a[1])) < 2) return;          // it turned on its last two squares: no run-up
    const n = Math.hypot(e[0] - a[0], e[1] - a[1]);
    this.run[name] = { x: e[0], y: e[1], dx: (e[0] - a[0]) / n, dy: (e[1] - a[1]) / n };
  },
  runUp(name, to) {     // a run-up of 3 m in about the way of the jump, just walked this turn; outside a fight, always
    if (!state.combat) return true;
    const r = this.run[name], me = board.pion(name);
    if (!r || !me || r.x !== me.x || r.y !== me.y) return false;
    if (!to) return true;
    const dx = to[0] - me.x, dy = to[1] - me.y, n = Math.hypot(dx, dy);
    return !n || (dx * r.dx + dy * r.dy) / n >= .7;
  },
  leapStop(x, y) { return this.inside(state.carte.bloque, x, y) && !this.inside(state.carte.vide, x, y); },          // a wall or a shut door; the void is jumped over
  leapLine(a, b) {      // the same line as the server (server/tactical.py leap_line): sampled between the grid lines, the two ends left out
    const n = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y)) * 4;
    for (let i = 0; i < n; i++) {
      const f = (i + .5) / n, x = Math.floor(a.x + .5 + (b.x - a.x) * f), y = Math.floor(a.y + .5 + (b.y - a.y) * f);
      if ((x !== a.x || y !== a.y) && (x !== b.x || y !== b.y) && this.leapStop(x, y)) return false;
    }
    return true;
  },
  leap(name, x, y) {    // a long jump from where the token stands: {ok, reason, metres, max, runup, squares}
    const me = board.pion(name), sheet = characters.find(c => c.nom === name) || {};
    const squares = Math.max(Math.abs(x - me.x), Math.abs(y - me.y)), metres = squares * METRES, runup = this.runUp(name, [x, y]);
    const max = jumps(sheet).long * (runup ? 1 : .5), left = this.left(name);
    const land = !this.blocked(x, y) && !(state.carte.pions || []).some(p => p.nom !== name && p.x === x && p.y === y && !p.mort);
    const reason = !squares || !land ? "land" : !this.leapLine(me, { x, y }) ? "wall" : metres > max + 1e-6 ? "far" : state.combat && metres > left + 1e-6 ? "move" : "";
    return { ok: !reason, reason, metres, max, runup, squares, left };
  },
  leapText(j, left) {   // what the panel says of a jump
    if (j.reason === "far") return L10N.t("board.jump_too_far", {dist: L10N.len(j.metres), max: L10N.len(j.max)}) + (j.runup ? "" : L10N.t("board.jump_standing_short"));
    if (j.reason === "wall") return L10N.t("board.jump_wall");
    if (j.reason === "land") return L10N.t("board.jump_no_land");
    if (j.reason === "move") return L10N.t("board.jump", {dist: L10N.len(j.metres)}) + L10N.t("board.beyond_left", {left: L10N.len(left)});
    return L10N.t("board.jump", {dist: L10N.len(j.metres)}) + (j.runup ? (state.combat ? L10N.t("board.jump_run") : "") : L10N.t("board.jump_standing"))
      + (state.combat ? L10N.t("board.left_after", {left: L10N.len(left - j.metres)}) : "");
  },
  walk(name) {                  // every square the token can walk to, with the length of the way around what blocks it (cheapest way first)
    const from = board.pion(name), out = new Map([[`${from.x},${from.y}`, { cost: 0, prev: null }]]), queue = [[0, from.x, from.y]];
    const others = (state.carte.pions || []).filter(p => p.nom !== name), limit = 14;
    while (queue.length) {
      queue.sort((a, b) => a[0] - b[0]);
      const [cost, x, y] = queue.shift(), here = out.get(`${x},${y}`);
      if (cost > here.cost || cost >= limit) continue;
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
        const nx = x + dx, ny = y + dy, key = `${nx},${ny}`;
        if ((!dx && !dy) || this.blocked(nx, ny)) continue;
        if (others.some(p => p.x === nx && p.y === ny && !p.pj)) continue;            // nobody walks through an enemy or a bystander
        const next = cost + (this.slow(nx, ny) ? 2 : 1), seen = out.get(key);
        if (seen && seen.cost <= next) continue;
        out.set(key, { cost: next, prev: `${x},${y}`, taken: others.some(p => p.x === nx && p.y === ny), slow: this.slow(nx, ny) });
        queue.push([next, nx, ny]);
      }
    }
    return out;
  },
  left(name) {                  // metres of movement left this turn; outside a fight, the full speed each time
    const speed = (characters.find(c => c.nom === name) || {}).vitesse || 9, dash = (economy.used[name] || {}).dash || 0;          // Foncer: the speed once more
    return state.combat ? Math.max(0, speed * (1 + dash) - (this.moved[name] || 0)) : speed;
  },
  leaving(name, x, y) {         // enemies in contact now that would no longer be: they may strike as the character leaves
    const me = board.pion(name);
    return this.foes().filter(f => this.metres(me, f) <= 1.5 && this.metres({ x, y }, f) > 1.5).map(f => f.nom);
  },
  draw(dragging) {              // dragging: {name, x, y} while a token is being moved
    const svg = $("#preview"), c = state.carte, NS = "http://www.w3.org/2000/svg";
    const top = $("#preview-top");              // the words are drawn over the tokens, the lines and squares under them
    svg.replaceChildren(); top.replaceChildren();
    if (!c || PROJECTOR) return;
    svg.setAttribute("viewBox", `0 0 ${c.cols} ${c.rows}`); top.setAttribute("viewBox", `0 0 ${c.cols} ${c.rows}`);
    const add = (tag, attrs, text) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); if (text) e.textContent = text; svg.append(e); return e; };
    const label = (x, y, text, cls) => { top.append(add("text", { x, y, class: "halo" }, text), add("text", { x, y, class: cls || "" }, text)); };
    if (dragging && dragging.jump) {          // a jump: its arc in the air, its shadow on the ground, where it lands, how far
      const me = board.pion(dragging.name), j = dragging.jump, a = [me.x, me.y], b = [dragging.x, dragging.y], cls = j.ok ? "" : " no";
      const high = Math.min(1.6, .35 + Math.hypot(b[0] - a[0], b[1] - a[1]) * .25);
      add("line", { x1: a[0] + .5, y1: a[1] + .5, x2: b[0] + .5, y2: b[1] + .5, class: "leap-shadow" + cls });
      add("ellipse", { cx: b[0] + .5, cy: b[1] + .5, rx: .42, ry: .3, class: "leap-land" + cls });
      const arc = add("path", { d: arcPath(a, b, high), class: "leap" + cls });
      top.append(arc);
      const text = j.ok ? L10N.len(j.metres) + (j.runup ? "" : ", " + L10N.t("board.jump_standing_short").replace(/^[\s,]+/, "")) : j.reason === "far" ? L10N.t("board.jump_too_far_short", {max: L10N.len(j.max)}) : j.reason === "wall" ? L10N.t("board.jump_wall") : j.reason === "move" ? L10N.t("board.jump_no_move") : L10N.t("board.jump_no_land");
      label((a[0] + b[0]) / 2 + .5, (a[1] + b[1]) / 2 + .5 - high - .22, text, j.ok ? "leap" : "no");
      return;
    }
    if (dragging && this.steps) {
      const budget = Math.round(this.left(dragging.name) / METRES);
      for (const [key, s] of this.steps) {
        if (!s.cost || s.taken || s.cost > budget * 2) continue;
        const [x, y] = key.split(",").map(Number);
        add("rect", { x: x + .06, y: y + .06, width: .88, height: .88, rx: .12, class: (s.cost <= budget ? "step" : "step far") + (s.slow ? " slow" : "") });
      }
      const way = [];
      for (let k = `${dragging.x},${dragging.y}`; k && this.steps.has(k); k = this.steps.get(k).prev) way.push(k.split(",").map(n => Number(n) + .5).join(","));
      if (way.length > 1) add("polyline", { points: way.join(" "), class: "way" });
      return;
    }
    const sheet = device.mine().find(x => x.nom === who), me = sheet && board.pion(sheet.nom), aim = target && board.pion(target);
    if (!me) return;
    const r = this.shown ? this.reach(this.shown) : null;
    if (r && !r.self) {
      const square = (m, cls) => {           // the reach, kept inside the map; one that covers the whole map is not drawn at all: the verdict says it
        const n = Math.round(m / METRES), c = state.carte;
        const x0 = Math.max(0, me.x - n), y0 = Math.max(0, me.y - n), x1 = Math.min(c.cols, me.x + n + 1), y1 = Math.min(c.rows, me.y + n + 1);
        if (x0 === 0 && y0 === 0 && x1 === c.cols && y1 === c.rows) return;
        add("rect", { x: x0, y: y0, width: x1 - x0, height: y1 - y0, rx: .6, class: cls });
      };
      if (r.long > r.normal) square(r.long, "reach long");
      square(Math.max(r.normal, r.melee), "reach");
    }
    if (aim) {
      const clear = this.sight(me, aim), v = this.shown && this.verdict(this.shown, sheet);
      add("line", { x1: me.x + .5, y1: me.y + .5, x2: aim.x + .5, y2: aim.y + .5, class: "sight " + (v ? v.cls : clear ? "ok" : "no") });
      label((me.x + aim.x) / 2 + .5, (me.y + aim.y) / 2 + .32, t("board.distance_reach", {dist: L10N.num(this.metres(me, aim)), verdict: v ? ", " + v.text : clear ? "" : t("board.sight_cut")}), v ? v.cls : clear ? "ok" : "no");
      if (r && r.push && (!v || v.cls !== "no")) {
        const end = this.shove(me, aim, r.push);
        add("line", { x1: aim.x + .5, y1: aim.y + .5, x2: end.x + .5, y2: end.y + .5, class: "shove" });
        add("circle", { cx: end.x + .5, cy: end.y + .5, r: .34, class: "shove-end" });
        label(end.x + .5, end.y + 1.35, end.note, "warn");
      }
    }
  },
};
/* ---------- A new state of the table: shown with what changed, so the eye can follow ---------- */
const reveal = { seen: new Set(), queue: [], timer: null,
  next() {
    const box = $("#reveal");
    if (this.timer || PROJECTOR) return;
    const t = this.queue.shift();
    if (!t) { box.hidden = true; return; }
    const pic = $("img", box);
    pic.style.visibility = "hidden"; pic.onload = () => { pic.style.visibility = ""; };      // never the previous picture under the new name
    pic.src = ART + t.img; $("span", box).textContent = t.nom;
    box.onclick = () => { this.close(); tokenCard(t.nom); };
    box.hidden = false; box.classList.remove("in"); void box.offsetWidth; box.classList.add("in");
    this.timer = setTimeout(() => this.close(), 4200);
  },
  close() { clearTimeout(this.timer); this.timer = null; $("#reveal").hidden = true; this.next(); } };
/* The party may stand on two maps at once (one climbed down to the street, the others stayed on the roofs: server/tactical.py climb).
   The server sends the map the GM plays in carte and the others in carte.ailleurs; this screen shows the one where its own character
   stands (the chosen one first), a screen with no character the GM's. */
function ownMap(s) {
  const all = s?.carte ? [s.carte, ...(s.carte.ailleurs || [])] : [];
  if (all.length < 2 || PROJECTOR) return s;
  const mine = device.mine().map(c => c.nom), on = (c, n) => c.pions.some(p => p.pj && p.nom === n);
  const pick = all.find(c => mine.includes(who) && on(c, who)) || all.find(c => mine.some(n => on(c, n)));
  return pick && pick !== s.carte ? { ...s, carte: { ...pick, ailleurs: all.filter(c => c !== pick) } } : s;
}
/* A map's links: where one goes down or up to another map (a ladder, a drainpipe, the drop into an alley). Standing on such a square or
   next to it, the chosen character gets a small arrow on it; the arrow, the thing's menu (the ladder) and "Other actions" offer the way.
   The server checks, asks the roll when there is one, rolls a fall, and moves the character. */
const climbs = {
  of(name) {                 // [{l, cell}]: the links this character can take from where it stands, each by its nearest square
    const c = state.carte, me = board.pion(name);
    if (!c?.liens || !me) return [];
    const far = q => Math.abs(q[0] - me.x) + Math.abs(q[1] - me.y);
    return c.liens.map(l => ({ l, cell: l.cases.filter(q => Math.max(Math.abs(q[0] - me.x), Math.abs(q[1] - me.y)) <= 1).sort((a, b) => far(a) - far(b) || a[1] - b[1] || a[0] - b[0])[0] }))
      .filter(x => x.cell);
  },
  label(l) { return L10N.lang === "en" ? l.en || rn(l.nom) : l.nom; },
  title(l) { return L10N.t(l.moyen === "saut" ? "climb.jump" : l.sens === "haut" ? "climb.up" : "climb.down", { what: this.label(l) }); },
  detail(l) {
    return l.test ? L10N.t("climb.check", { skill: rn(l.test.comp), dc: l.test.dd, fall: L10N.len(l.hauteur) })
      : l.moyen === "saut" ? L10N.t("climb.fall", { fall: L10N.len(l.hauteur) }) : L10N.t("climb.free");
  },
  can(c) { return !!c && !PROJECTOR && !!state.started && !(state.combat && offTurn(c)); },
  go(name, x) { closeThingMenu(); basicsOpen = false; audio.unlock(); send({ type: "climb", nom: name, lien: x.l.i, case: x.cell }); },
  buttons(name, only) {      // one button per way, for a menu
    return this.of(name).filter(x => !only || only(x)).map(x => {
      const b = el("button", { type: "button", role: "menuitem", className: "climb-go" }, el("b", { textContent: this.title(x.l) }), el("small", { textContent: this.detail(x.l) }));
      b.onclick = () => this.go(name, x);
      return b;
    });
  },
  render() {                 // the arrows over the map, for this screen's chosen character
    const layer = $("#climbs"), c = state.carte && device.mine().find(x => x.nom === who);
    if (!layer) return;
    const ways = this.can(c) ? this.of(c.nom) : [], cells = [...new Map(ways.map(x => [x.cell.join(","), x])).values()];
    const key = (c?.nom || "") + "|" + (state.carte?.lieu || "") + "|" + ways.map(x => x.l.i + ":" + x.cell).join("|");
    if (layer.dataset.key === key) return;
    layer.dataset.key = key;
    layer.replaceChildren(...cells.map(x => {
      const here = ways.filter(w => w.cell.join(",") === x.cell.join(",")), up = here.every(w => w.l.sens === "haut");
      const b = el("button", { type: "button", className: "climb-chip" + (up ? " up" : "") + (here.some(w => w.l.moyen === "saut") && here.length === 1 ? " drop" : ""), title: here.map(w => this.title(w.l)).join(" / ") },
        el("span", { textContent: up ? "↑" : "↓", ariaHidden: "true" }));
      b.setAttribute("aria-label", b.title);
      const me = board.pion(c.nom), on = me && me.x === x.cell[0] && me.y === x.cell[1];          // under the character's own feet: at the square's corner, not over the figurine
      b.style.left = (x.cell[0] + (on ? .88 : .5)) / state.carte.cols * 100 + "%";
      b.style.top = (x.cell[1] + (on ? .82 : .5)) / state.carte.rows * 100 + "%";
      b.dataset.cell = x.cell.join(",");
      b.style.width = 100 / state.carte.cols * .62 + "%";
      b.onclick = ev => { ev.stopPropagation(); this.menu(c.nom, x.cell, ev.clientX, ev.clientY); };
      return b;
    }));
  },
  menu(name, cell, px, py) {
    closeThingMenu();
    const menu = el("div", { id: "thing-menu", role: "menu", className: "climb-menu" }, el("b", { textContent: name }),
      ...this.buttons(name, x => x.cell.join(",") === cell.join(",")));
    document.body.append(menu);
    const r = menu.getBoundingClientRect();
    menu.style.left = Math.max(8, Math.min(innerWidth - r.width - 8, px + 10)) + "px";
    menu.style.top = Math.max(8, Math.min(innerHeight - r.height - 8, py + 10)) + "px";
    setTimeout(() => addEventListener("pointerdown", function away(ev) { if (!menu.contains(ev.target)) { closeThingMenu(); removeEventListener("pointerdown", away); } }), 0);
  },
};
function applyState(next) {
  next = ownMap(next);
  const before = state, was = before.combat;
  state = next;
  // the GM sometimes sends only the new turn: the order of the fight stays on screen until the fight ends
  if (state.combat && !(state.combat.initiative || []).length && was?.initiative?.length) state.combat = { ...was, ...state.combat, initiative: was.initiative };
  const turn = state.combat?.tour;             // a shared screen follows the fight: the sheet and the dice switch to the character whose turn it is
  if (turn !== was?.tour) { turnView.over = null; turnView.acting = null; }          // the GM moved the turn on: the state is the rule again
  if (turn && turn !== was?.tour && !PROJECTOR && device.mine().some(c => fold(c.nom) === fold(turn))) setTimeout(flashTurn, 60);
  if (turn !== was?.tour) { scout.moved = {}; scout.run = {}; scout.armed = null; scout.shown = null; for (const k of Object.keys(crits)) delete crits[k]; if (turn) delete economy.used[turn]; }      // whoever starts a turn has everything again
  if (!state.combat) economy.used = {};          // a new turn: the full speed again, nothing left half-chosen
  if (turn && turn !== was?.tour && turn !== who && device.mine().some(c => c.nom === turn)) { who = turn; renderWho(); }
  if (state.started) $("#closing").hidden = true;
  const spots = p => JSON.stringify((p?.pions || []).map(t => [t.nom, t.x, t.y]));
  const moved = before.carte?.lieu === state.carte?.lieu && spots(before.carte) !== spots(state.carte);
  const arriving = !reveal.ready; reveal.ready = true;          // the first picture of the table this screen gets (a load, a reload)
  if (!arriving && state.started && state.carte) {            // somebody new steps into the scene: their picture is shown large for a moment, once per picture
    const had = new Set(before.carte && before.started ? before.carte.pions.map(t => t.nom) : []);          // the first map of a game counts too (it comes at once now)
    for (const t of state.carte.pions) if (!t.pj && !had.has(t.nom) && t.img && t.img !== "tok_inconnu.jpg" && !reveal.seen.has(t.img)) { reveal.seen.add(t.img); reveal.queue.push(t); }
    reveal.next();
  } else if (state.carte) for (const t of state.carte.pions) reveal.seen.add(t.img);      // already there when this screen arrived
  renderState();
  window.world?.update(state.started ? state.monde : null);
  const area = state.carte?.effet, areaKey = area?.cells?.length ? area.nom + "|" + area.cells.length + "|" + area.cells[0] : "";
  if (areaKey && areaKey !== applyState.area && window.fx) {          // a spell's area has just been laid: it is seen filling up, in the colour of its magic
    const from = vfx.caster && board.pion(vfx.caster), o = from && [from.x + 0.5, from.y + 0.5];
    const near = o && area.cells.some(q => Math.hypot(q[0] + 0.5 - o[0], q[1] + 0.5 - o[1]) < 2.2);
    if (fx.area(area.cells, fx.theme(area.nom), near ? o : null, o || null)) audio.cue("sfx", "sort_magie");
    if (fx.theme(area.nom) === "fire") {          // a fire filling an area lights the place as it spreads
      const mid = area.cells.reduce((m, q) => [m[0] + (q[0] + .5) / area.cells.length, m[1] + (q[1] + .5) / area.cells.length], [0, 0]);
      board.flash(mid, 1000, 2 + Math.sqrt(area.cells.length), 900);
    }
  }
  applyState.area = areaKey;
  if (before.started && state.started) {
    for (const [name, h] of Object.entries(state.pv || {})) {            // wounds and healing float over the token
      const old = (before.pv || {})[name];
      if (old && Number.isFinite(old.pv) && Number.isFinite(h.pv) && old.pv !== h.pv) {
        board.float(name, (h.pv > old.pv ? "+" : "−") + Math.abs(h.pv - old.pv), h.pv > old.pv ? "heal" : "hurt");
        const t = h.pv < old.pv && window.fx?.recent && performance.now() - fx.recent.at < 90000 && board.pion(name);      // wounded by the spell just cast: it burns, freezes or crackles on them for a moment
        if (t) fx.struck([t.x + 0.5, t.y + 0.5], fx.recent.theme);
      }
    }
    if (turn && turn !== was?.tour) banner(t("fight.turn_banner", {name: turn}), state.combat.round && state.combat.round !== was?.round ? t("fight.round_banner", {round: state.combat.round}) : "");
    else if (state.combat && !was) banner(t("fight.combat"), "");
    else if (was && !state.combat) banner(t("fight.combat_end"), "");
  }
  audio.unlocked ? audio.resume() : audio.wake();
  return moved;
}
function banner(text, small) {
  const b = $("#turn-banner");
  b.replaceChildren(el("b", { textContent: text }), ...(small ? [el("small", { textContent: small })] : []));
  b.hidden = false;
  b.classList.remove("show");
  void b.offsetWidth;                       // restart the animation
  b.classList.add("show");
  clearTimeout(banner.timer);
  banner.timer = setTimeout(() => { b.hidden = true; }, 2200);
}

/* ---------- Small drawn icons for the play sheet: what a row is, at a glance ---------- */
const ICON_PATHS = {
  armor: "M8 3l4 2l4-2l4 3l-2 4l-2-1v11H8V9l-2 1l-2-4z",
  potion: "M10 3h4M10.500 3v5l-4 7.500a3 3 0 0 0 2.700 4.500h5.600a3 3 0 0 0 2.700-4.500l-4-7.500V3M8 14h8",
  key: "M8 11a4 4 0 1 0 0 0.010M12 11h9M18 11v3.500M15 11v2.500",
  scroll: "M7 4h11v13a3 3 0 0 1-3 3H6a2.500 2.500 0 0 1 0-5h9M10 8h5M10 11.500h5",
  rope: "M12 4a6 6 0 1 0 0 12a6 6 0 0 0 0-12zM12 7a3 3 0 1 0 0 6a3 3 0 0 0 0-6zM16.500 14.500L20 20",
  pack: "M8 7V5a4 4 0 0 1 8 0v2M6 7h12a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2zM9 13h6v3H9z",
  food: "M5 10a7 7 0 0 1 14 0zM4 13h16M6 13c0 4 2.500 6 6 6s6-2 6-6",
  cloth: "M9 4l3 2l3-2l5 3.500l-2.500 3.500L16 9.500V20H8V9.500L6.500 11L4 7.500z",
  tool: "M14.500 5a4 4 0 0 0 4.500 5.500L10 19.500a2.100 2.100 0 0 1-3-3l9-9A4 4 0 0 0 14.500 5z",
  gem: "M7 4h10l4 5.500L12 20L3 9.500zM3 9.500h18M9.500 9.500L12 20l2.500-10.500M7 4l2.500 5.500M17 4l-2.500 5.500",
  quiver: "M6 20L16 6M12 20l8-11M8 9l3-5l2 5M15 12l3-5l2 5",
  wand: "M5 19L16 8M14 4l1 2.500l2.500 1l-2.500 1l-1 2.500l-1-2.500l-2.500-1l2.500-1zM19 13l.600 1.400l1.400.600l-1.400.600l-.600 1.400l-.600-1.400l-1.400-.600l1.400-.600z",
  sword: "M19 5L9 15M6.5 12.5l5 5M8 16l-3 3M19 5h-3.5M19 5v3.5",
  bow: "M7 3c7 2.5 11 8 11 18M7 3l11 18M3 21l9-9M12 12H8.5M12 12v3.5",
  burst: "M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M18.4 5.6l-2.8 2.8M8.4 15.6l-2.8 2.8",
  flame: "M12 3c1 4 5 5.5 5 10a5 5 0 0 1-10 0c0-2 1-3.5 2-4.5c0 2 1 3 2 3c1-2-.5-5 1-8.5z",
  snow: "M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9M12 3l-2 2M12 3l2 2M12 21l-2-2M12 21l2-2",
  bolt: "M13 3L6 13h5l-1 8l7-10h-5z",
  heart: "M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.500-7 10-7 10z",
  drop: "M12 3c3 4.5 6 7.5 6 11a6 6 0 0 1-12 0c0-3.5 3-6.500 6-11z",
  skull: "M12 4a7 7 0 0 0-4 12.700V19h8v-2.300A7 7 0 0 0 12 4zM9.500 12h.01M14.500 12h.01M11 19v-2M13 19v-2",
  sun: "M12 8a4 4 0 1 0 0 8a4 4 0 0 0 0-8zM12 2v3M12 19v3M2 12h3M19 12h3M4.900 4.900l2.100 2.100M17 17l2.100 2.100M19.100 4.900L17 7M7 17l-2.100 2.100",
  star: "M12 3l2.200 6.800L21 12l-6.800 2.200L12 21l-2.200-6.800L3 12l6.800-2.200z",
  eye: "M2.500 12s3.500-6 9.500-6s9.500 6 9.500 6s-3.500 6-9.500 6s-9.500-6-9.500-6zM12 9.500a2.500 2.500 0 1 0 0 5a2.500 2.500 0 0 0 0-5z",
  shield: "M12 3l7 3v5c0 5-3.500 8.500-7 10c-3.500-1.500-7-5-7-10V6z",
  dice: "M12 3l8 4.500v9L12 21l-8-4.500v-9zM12 12l8-4.500M12 12v9M12 12L4 7.500",
  speed: "M5 6l6 6-6 6M13 6l6 6-6 6",
  path: "M7 3v18M7 9c6 0 10-1 10-5M7 15c6 0 10 1 10 5",
  coin: "M12 4a8 8 0 1 0 0 16a8 8 0 0 0 0-16zM12 8v8M9.500 10h3.500a1.500 1.500 0 0 1 0 3h-2a1.500 1.500 0 0 0 0 3H15",
};
function icon(kind) {
  if (!ICON_PATHS[kind]) return el("span", { className: "ico none" });
  const span = el("span", { className: "ico " + kind });
  span.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICON_PATHS[kind]}"/></svg>`;
  return span;
}
// which picture suits a spell, from what it does
function spellIcon(x) {
  const t = fold(`${x.nom} ${x.detail || ""}`);
  for (const [kind, words] of [["heart", /soin|guerison|rend .*points de vie|points de vie temporaires|restauration/], ["flame", /feu|flamme|brul/], ["snow", /froid|givre|glace/],
    ["bolt", /foudre|electri|tonnerre|tonnant|eclair/], ["drop", /acide|poison|empoisonn/], ["skull", /necroti|malefice|mort|glacial/], ["sun", /radiant|sacre|lumiere|lueur/],
    ["eye", /psychique|charme|illusion|sommeil|invisib|detection|moquerie|fou rire/], ["shield", /armure|bouclier|protection|sanctuaire|\bca\b|resistance/]])
    if (words.test(t)) return kind;
  return "star";
}
// the few words that matter in play: damage, save, area; the full text stays in the tooltip
/* A description that would not fit a line: shown beside the thing while the pointer is on it or it has the focus. */
function tip(node, title, text, foot) {
  const show = () => {
    let box = $("#tip");
    if (!box) { box = el("div", { id: "tip", role: "tooltip" }); document.body.append(box); }
    box.replaceChildren(el("b", { textContent: title }), el("p", { textContent: text }), ...(foot ? [el("small", { textContent: foot })] : []));
    box.hidden = false;
    const r = node.getBoundingClientRect(), w = box.offsetWidth, h = box.offsetHeight;
    const left = r.right + 12 + w <= innerWidth ? r.right + 12 : r.left - 12 - w >= 0 ? r.left - 12 - w : Math.max(8, innerWidth - w - 8);
    box.style.left = left + "px";
    box.style.top = Math.max(8, Math.min(innerHeight - h - 8, r.top + (left > r.right || left + w < r.left ? 0 : r.height + 8))) + "px";
  };
  const hide = () => { const box = $("#tip"); if (box) box.hidden = true; };
  node.addEventListener("pointerenter", show); node.addEventListener("focus", show);
  node.addEventListener("pointerleave", hide); node.addEventListener("blur", hide); node.addEventListener("click", hide);
}
const spellEffect = x => L10N.rspell(x.nom)?.effect || rn(x.effet || grimoire.find(g => fold(g.nom) === fold(x.nom))?.effet || "");          // what the spell does, in one sentence (web/spells.json)
/* Spells still to choose: what the class gives at this level (prepared spells, cantrips) against what the sheet lists. Spells that
   come from a feat or a species are counted too, so the number may run one or two short: the sheet's form has the last word. */
function spellsOwed(c) {
  if (c.jeu) return null;          // another game's sheet owes nothing to the fifth edition's classes
  const cls = options.classes?.find(x => fold(x.nom) === fold(c.classe || "")), row = cls && classLevels[cls.nom]?.[c.niveau || 1];
  if (!row) return null;
  const res = resMap(row.ressources), top = Math.max(0, ...Object.keys(row.emplacements || {}).map(Number)), known = (c.sorts_connus || []).filter(x => !x.toujours);
  const wizard = fold(cls.nom) === "magicien";          // a wizard's sheet lists his spellbook: six spells at level 1, two more at each level after (Player's Handbook 2024, Wizard, Spellbook)
  const due = wizard ? 6 + 2 * ((c.niveau || 1) - 1) : Number(res["sorts préparés"]) || 0;
  const slots = Math.max(0, due - known.filter(x => Number(x.niveau) > 0).length);
  const cantrips = Math.max(0, (Number(res["sorts mineurs"]) || 0) - known.filter(x => !Number(x.niveau)).length);
  const have = known.map(x => fold(x.nom));
  const list = grimoire.filter(g => (g.classes || []).some(k => fold(k) === fold(cls.nom)) && !have.includes(fold(g.nom)) && g.niveau <= top && (g.niveau ? slots : cantrips));
  return (slots && top) || cantrips ? { cls, top, slots: top ? slots : 0, cantrips, list, wizard } : null;
}
const owedPick = { who: null, picked: [], search: "" };
function openSpellChoice(c, onAdd) {
  owedPick.who = c.nom; owedPick.picked = []; owedPick.search = "";
  let box = $("#spellpick");
  if (!box) { box = el("dialog", { id: "spellpick" }); document.body.append(box); }
  const draw = () => {
    const owed = spellsOwed(c);
    if (!owed) return box.close();
    const count = n => owedPick.picked.filter(x => (x.niveau ? 1 : 0) === n).length, k = fold(owedPick.search);
    const filter = el("input", { type: "search", placeholder: t("spells.search"), value: owedPick.search, ariaLabel: t("spells.search") });
    const list = el("div", { className: "spell-picks" }, ...owed.list.filter(g => !k || fold(g.nom).includes(k) || fold(g.effet || "").includes(k))
      .sort((x, y) => y.niveau - x.niveau || x.nom.localeCompare(y.nom, "fr")).map(g => {
        const on = owedPick.picked.includes(g), full = !on && count(g.niveau ? 1 : 0) >= (g.niveau ? owed.slots : owed.cantrips);
        const b = el("button", { type: "button", className: "spell-pick", ariaPressed: String(on), disabled: full },
          icon(spellIcon(g)), el("span", {}, el("b", { textContent: rn(g.nom) }), el("small", { textContent: levelShown(g.niveau) }),
            ...(g.effet ? [el("em", { className: "spell-what", textContent: L10N.rspell(g.nom)?.effect || rn(g.effet) })] : []), ...(spellGist(g) ? [el("em", { className: "spell-what stats", textContent: spellGist(g) })] : [])));
        b.onclick = () => { owedPick.picked = on ? owedPick.picked.filter(x => x !== g) : [...owedPick.picked, g]; draw(); };
        return b;
      }));
    filter.oninput = () => { owedPick.search = filter.value; const at = filter.selectionStart; draw(); const f = $("#spellpick input"); f.focus(); f.setSelectionRange(at, at); };
    const ok = el("button", { type: "button", className: "primary", textContent: owedPick.picked.length ? t("spells.add_count", {count: owedPick.picked.length}) : t("spells.add_to_sheet"), disabled: !owedPick.picked.length });
    ok.onclick = async () => {
      ok.disabled = true;
      const mine = owedPick.picked.map(g => ({ nom: g.nom, niveau: g.niveau || 0, detail: g.detail || levelLabel(g.niveau), ...(g.zone ? { zone: g.zone } : {}), ...(g.attaque ? { attaque: g.attaque } : {}) }));
      if (onAdd) { onAdd(owedPick.picked); return box.close(); }          // the big sheet: added to its form, saved with it
      const next = { ...c, sorts_connus: [...(c.sorts_connus || []), ...mine].sort((a, b) => a.niveau - b.niveau || a.nom.localeCompare(b.nom, "fr")) };
      const r = await putSheet(c.id, next).catch(() => null);
      if (!r?.ok) { ok.disabled = false; return void ($("#spellpick .note").textContent = t("sheet.save_error")); }
      Object.assign(c, next); box.close(); renderSheet();
    };
    const later = el("button", { type: "button", textContent: t("misc.later") });
    later.onclick = () => box.close();
    const what = [owed.slots ? tn("levelup.spell_slots", owed.slots, {picked: count(1), slots: owed.slots, top: owed.top}) : "", owed.cantrips ? tn("levelup.spell_cantrips", owed.cantrips, {picked: count(0), cantrips: owed.cantrips}) : ""].filter(Boolean).join(", ");
    box.replaceChildren(el("header", {}, el("h2", { textContent: t("spells.choose_for", {name: c.nom}) }), later),
      el("p", { id: "spell-owed-count", textContent: t("spells.owed_list", {what, class: rn(owed.cls.nom), level: c.niveau || 1, wizard_note: owed.wizard ? t("spells.wizard_note") : ""}) }), filter, list,
      el("footer", {}, el("span", { className: "note muted small" }), ok));
  };
  draw();
  if (!box.open) box.showModal();
}
function spellGist(x) {          if (L10N.rspell(x.nom)?.detail) return L10N.rspell(x.nom).detail;
  if (L10N.lang !== "fr" && x.detail && rn(x.detail) !== x.detail) return rn(x.detail);          // a spell outside the SRD: our English summary
  const parts = String(x.detail || "").split(/,\s+/).map(t => t.trim()).filter(t => t && !/^niveau \d|^sort mineur|^action$|^action bonus$|^réaction/i.test(t));
  const rank = t => /\d+d\d+|points de vie/i.test(t) ? 0 : /sauvegarde/i.test(t) ? 1 : /cône|sphère|ligne|cube|émanation/i.test(t) ? 2 : /portée/i.test(t) ? 3 : /concentration/i.test(t) ? 4 : 5;
  return parts.map((t, i) => [rank(t), i, t]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, 3).map(r => r[2]).join(", ");
}
/* The play sheet is cut in four panes under what is always needed (life, armour, abilities, initiative): one is shown at a time, so
   a high-level character's sheet stays one screen long. Each character of the screen keeps its own pane and its own spell level. */
const sheetPane = {}, spellLevel = {};
const PANES = [["combat", t("sheet.pane_combat"), "sword"], ["tests", t("sheet.pane_tests"), "dice"], ["capacites", t("sheet.pane_features"), "star"], ["sac", t("sheet.pane_bag"), "pack"]];
function showPane(name, who_) {
  const c = device.mine().find(x => x.nom === (who_ || who)) || device.mine()[0];
  if (c) sheetPane[c.nom] = name;
  renderSheet();
}
function renderSheet() {
  const card = $("#sheet");
  const book = $("details.spellbook", card), spellsOpen = book ? book.open : true;      // open at first, then as the player leaves it
  document.body.classList.toggle("has-sheet", !PROJECTOR && !!state.started);
  if (PROJECTOR || !state.started) { card.hidden = true; return; }
  const c = characters.find(x => x.nom === who && device.seat.includes(x.id));
  const hpAll = state.pv || {};
  card.hidden = false;
  queueMicrotask(placeWho);                 // the sheet is rebuilt below: the tabs go back on top of it
  if (!c) {                                 // shared screen: the whole party at a glance
    card.replaceChildren(...(characters.length ? characters.map(p => {
      const h = hpAll[p.nom] || { pv: p.pv_max, max: p.pv_max }, pct = Math.max(0, Math.min(100, 100 * h.pv / (h.max || 1)));
      return el("div", { className: "party-row" }, el("div", {}, el("strong", { textContent: p.nom }), el("span", { textContent: `${h.pv} / ${h.max}` })),
        el("div", { className: "vital" }, el("div", { className: "bar" + (pct <= 34 ? " low" : "") }, el("i", { style: `width:${pct}%` }))),
        el("small", { className: "warn", textContent: ((state.etats || {})[p.nom] || []).map(rn).join(", ") }));
    }) : [el("p", { className: "muted", textContent: t("sheet.no_character_sheet") })]));
    return;
  }
  const hp = hpAll[c.nom] || { pv: c.pv_max, max: c.pv_max }, pct = Math.max(0, Math.min(100, 100 * hp.pv / (hp.max || 1)));
  const m = c.modificateurs || {}, pb = c.maitrise || 2;
  const pane = PANES.some(x => x[0] === sheetPane[c.nom]) ? sheetPane[c.nom] : "combat", lvl = spellLevel[c.nom] ?? "";
  // one row of the sheet: an icon that says what it is, a name, at most one line of detail, the number to roll
  const act = (name, detail, value, fn, kind = "dice") => {
    const b = el("button", { type: "button", className: "act" }, icon(kind),
      el("span", { className: "what" }, el("span", { className: "label", textContent: name }), detail ? el("em", { textContent: detail }) : ""),
      el("strong", { textContent: value }));
    if (detail) b.title = detail;
    if (fn) b.onclick = fn; else b.disabled = true;
    return b;
  };
  const look = (row, action) => {            // what this attack or spell can reach: shown on the map while the pointer is on the row
    const v = scout.verdict(action, c), key = action.kind + ":" + action.name, fire = row.onclick;
    if (v) $(".what", row).append(el("small", { className: "verdict " + v.cls, textContent: v.text }));
    row.onpointerenter = row.onfocus = () => { scout.shown = action; scout.draw(); };
    row.onpointerleave = row.onblur = () => { scout.shown = scout.armed?.action || null; scout.draw(); };
    const mine = scout.armed && scout.armed.key === key && scout.armed.who === c.nom;
    if (mine) { scout.armed.fire = fire; scout.armed.action = action; row.classList.add("armed"); row.setAttribute("aria-pressed", "true"); }
    row.onclick = ev => {                    // a first click only chooses: the reach shows on the map, the bar offers to throw; nothing leaves before that
      if (action.direct) {                   // a spell with an area has its own aiming step: whatever was chosen before leaves the bar
        if (scout.armed || scout.shown) { scout.armed = null; scout.shown = null; scout.draw(); renderTray(); renderSheet(); }
        return fire(ev);
      }
      if (board.aiming) board.cancelAim();   // one thing chosen at a time: an area being aimed gives way
      scout.armed = mine ? null : { key, who: c.nom, action, fire };
      scout.shown = scout.armed ? action : null;
      scout.draw(); renderTray(); renderSheet();
    };
    return row;
  };
  const head = (kind, text, ...more) => el("h2", { className: "sec" }, icon(kind), el("span", { textContent: text }), ...more);
  const slots = c.emplacements || {};
  const pips = n => {
    const max = slots[n], left = Math.max(0, Math.min(max, ((state.emplacements || {})[c.nom] || {})[n] ?? max));
    return el("span", { className: "slot-level", ariaLabel: t("spells.slot_pips_aria", {level: n, left, max}), title: t("spells.slot_pips_title") },
      ...Array.from({ length: max }, (_, i) => el("i", { className: i < left ? "full" : "" })), el("b", { textContent: `${left}/${max}` }));
  };
  const known = c.sorts_connus || [], levels = [...new Set([...known.map(x => Number(x.niveau) || 0), ...Object.keys(slots).map(Number)])].sort((a, b) => a - b);
  const cast = x => x.zone && state.carte ? board.aim(c, x) : x.attaque ? rollFor(c, L10N.proto("proto.i_cast", {spell: L10N.pn(x.nom), target: onTarget(L10N.proto("proto.on"))}), c.sort_attaque || 0) : say(L10N.proto("proto.casts", {name: c.nom, spell: L10N.pn(x.nom), target: onTarget(L10N.proto("proto.on"))}));
  const conds = ((state.etats || {})[c.nom] || []).map(rn).join(", ");
  card.replaceChildren(
    el("header", {}, (() => { const b = el("button", { type: "button", className: "face-open", title: t("sheet.view_portrait"), ariaLabel: t("sheet.view_big", {name: c.nom}) }, el("img", { src: ART + portraitOf(c.nom), alt: "" }));
      b.onclick = () => tokenCard(c.nom); return b; })(),
      el("div", {}, el("h1", { textContent: rn(c.nom) }), el("small", { textContent: [c.jeu ? c.classe : rn(c.classe), c.jeu ? c.espece : rn(c.espece), c.jeu ? gameVariant(c) : c.niveau && t("sheet.level_label", {level: c.niveau})].filter(Boolean).join(", ") })),
      (() => { const b = el("button", { type: "button", className: "path-open", title: t("sheet.progression_title"), ariaLabel: t("sheet.view_progression") }, icon("path"));
        b.onclick = () => openPath(c, null, owed(c) ? () => openLevelUp(c) : null); return b; })()),
    ...(owed(c) ? [el("button", { type: "button", className: "levelup-call", onclick: () => openLevelUp(c) }, icon("path"),
      el("span", {}, el("b", { textContent: t("sheet.level_up_to", {level: (Number(c.niveau) || 1) + 1}) }), el("small", { textContent: t("sheet.gm_grants_level") })))] : []),
    el("div", { className: "vitals" },
      el("div", { className: "vital" }, el("b", {}, String(hp.pv), el("small", { textContent: ` / ${hp.max}` }), ...(tempHp.of(c.nom) ? [el("span", { className: "temp-hp", textContent: `+${tempHp.of(c.nom)}`, title: t("sheet.temp_hp_note") })] : [])),
        (() => { const b = el("button", { type: "button", className: "temp-set", textContent: tempHp.of(c.nom) ? t("sheet.hp_with_temp") : t("sheet.hp"), title: t("sheet.temp_hp_set") }); b.onclick = () => tempHp.ask(c.nom); return b; })(),
        el("div", { className: "bar" + (pct <= 34 ? " low" : "") + (tempHp.of(c.nom) ? " warded" : "") }, el("i", { style: `width:${pct}%` }))),
      el("div", { className: "vital" }, el("b", { textContent: c.ca ?? "?" }), el("small", { textContent: t("sheet.armor") })),
      el("div", { className: "vital" }, el("b", { textContent: L10N.len(c.vitesse ?? 9) }), el("small", { textContent: t("sheet.speed") }))),
    ...(conds ? [el("p", { className: "warn small", textContent: conds })] : []),
    (() => {
      const purse = { po: c.po || 0, pa: c.pa || 0, pc: c.pc || 0, ...((state.argent || {})[c.nom] || {}) };
      return el("p", { className: "purse-line", title: c.train_de_vie ? t("sheet.lifestyle", {lifestyle: rn(c.train_de_vie)}) : t("sheet.purse") }, icon("coin"),
        ...[["po", "or"], ["pa", "argent"], ["pc", "cuivre"]].filter(([k]) => purse[k] || k === "po").map(([k, word]) => el("span", { className: k }, el("b", { textContent: purse[k] || 0 }), " " + { po: t("sheet.coin_gp"), pa: t("sheet.coin_sp"), pc: t("sheet.coin_cp") }[k])),
        ...(c.train_de_vie ? [el("small", { textContent: rn(c.train_de_vie.split(" (")[0]).toLowerCase() })] : []));
    })(),
    ...(hp.pv <= 0 && state.started ? [el("div", { className: "dying" }, el("b", { textContent: t("sheet.at_zero_hp") }),
      (() => { const b = el("button", { type: "button", className: "primary", textContent: t("sheet.death_save") }); b.onclick = () => rollFor(c, L10N.proto("proto.death_save"), 0); return b; })())] : []),
    ...(state.started && !state.combat && hp.pv > 0 ? [(() => {          // between fights: a rest is asked for here, and each hit die is thrown with the Constitution
      const die = (options.classes.find(x => fold(x.nom) === fold(c.classe || "")) || {}).de_vie || 8, btn = (text, title, fn) => { const b = el("button", { type: "button", textContent: text, title }); b.onclick = fn; return b; };
      return el("div", { className: "rest-row" },
        btn(t("sheet.short_rest"), t("sheet.short_rest_desc"), () => say(L10N.proto("sheet.short_rest_msg"))),
        ...(c.jeu ? [] : [btn(t("sheet.hit_die", {die}), t("sheet.hit_die_desc", {die, bonus: signed(m.CON || 0)}), () => rollFor(c, L10N.proto("sheet.hit_die_roll", {die}), m.CON || 0, die))]),
        btn(t("sheet.long_rest"), t("sheet.long_rest_desc"), () => say(L10N.proto("sheet.long_rest_msg"))));
    })()] : []),
    el("div", { className: "abils" }, ...ABILITIES.map(([k, label]) => {
      const b = el("button", { type: "button", title: t("sheet.ability_test", {ability: rn(label)}) }, el("small", { textContent: rn(k) }), el("b", { textContent: signed(m[k] || 0) }));
      b.onclick = () => rollFor(c, `Test de ${label}`, m[k] || 0);
      return b;
    })),
    act(t("sheet.initiative"), "", signed(c.initiative || 0), () => rollFor(c, "Initiative", c.initiative || 0), "speed"),
    el("nav", { className: "sheet-panes", ariaLabel: t("sheet.panes_aria") }, ...PANES.map(([id, label, ic]) => {
      const count = id === "sac" ? (c.inventaire || []).length : id === "combat" ? (c.sorts_connus || []).length + (c.attaques || []).length : 0;
      const b = el("button", { type: "button", className: pane === id ? "on" : "" }, icon(ic), el("span", { textContent: label }), ...(count ? [el("small", { textContent: count })] : []),
        ...(id === "combat" && spellsOwed(c) && !PROJECTOR ? [el("i", { className: "dot", title: t("sheet.spells_to_choose") })] : []));
      b.dataset.pane = id;
      b.setAttribute("aria-pressed", String(pane === id));
      b.onclick = () => showPane(id, c.nom);
      return b;
    })),
    el("section", { className: "pane", hidden: pane !== "combat" }, ...[
    ...((c.attaques || []).length ? [head("sword", t("sheet.attacks"))] : []),
    ...(c.attaques || []).map(a => {
      const b = parseInt(String(a.bonus).replace("+", ""), 10) || 0;
      const row = look(act(rn(a.nom), "", signed(b), () => rollFor(c, target ? L10N.proto("fight.attack_on", {target, weapon: L10N.pn(a.nom)}) : L10N.proto("fight.attack_with", {weapon: L10N.pn(a.nom)}), b),
        /arc|arbalete|fronde|flechette|sarbacane|pistolet|mousquet/.test(fold(a.nom)) ? "bow" : "sword"), { kind: "attack", name: a.nom });
      if (!a.degats) return row;
      const short = (String(a.degats).match(/^[\dd+\-\s]+/i) || [a.degats])[0].replace(/\s+/g, "") || a.degats;      // the dice only; the damage type is in the tooltip
      const dmg = el("button", { type: "button", className: "dmg", title: t("fight.roll_damage", {damages: rn(a.degats)}) }, icon("burst"), short);
      dmg.onclick = () => rollDamage(c, a);
      return el("div", { className: "attack-row" }, row, dmg);
    }),
    ...(() => {          // spells the class still gives and the sheet does not list: said here, chosen from here
      const owed = spellsOwed(c);
      if (!owed || PROJECTOR) return [];
      const b = el("button", { type: "button", className: "spells-owed", textContent: [owed.slots ? tn("spells.n_to_pick", owed.slots) : "", owed.cantrips ? tn("spells.cantrips_to_pick", owed.cantrips, {cantrips: owed.cantrips}) : ""].filter(Boolean).join(", ") });
      b.title = t("spells.see_list_desc");
      b.onclick = () => openSpellChoice(c);
      return [b];
    })(),
    ...(levels.length ? [el("details", { className: "spellbook", open: spellsOpen }, el("summary", {}, icon("star"), (known.length ? t("spells.title_count", {n: known.length}) : t("spells.title")),
        ...(c.sort_dd ? [el("small", { textContent: t("spells.dc_attack", {dc: c.sort_dd, attack: signed(c.sort_attaque || 0)}) })] : [])),
      ...(levels.length > 2 ? [el("div", { className: "bag-chips spell-levels" }, ...[["", t("spells.filter_all")], ...levels.map(n => [String(n), n ? t("spells.level_short", {level: n}) : t("spells.cantrips_short")])].map(([id, text]) => {
        const b = el("button", { type: "button", className: "bag-chip" + (lvl === id ? " on" : ""), textContent: text });
        b.setAttribute("aria-pressed", String(lvl === id));
        b.onclick = () => { spellLevel[c.nom] = id; renderSheet(); };
        return b;
      }))] : []),
      ...levels.filter(n => lvl === "" || String(n) === lvl).flatMap(n => [
        el("div", { className: "slots-left level" }, el("small", { textContent: n ? t("spells.level_label", {level: n}) : t("spells.cantrips") }), ...(slots[n] ? [pips(n)] : [])),
        ...known.filter(x => (Number(x.niveau) || 0) === n).map(x => { const rsp = L10N.rspell(x.nom), row = look(act(rn(x.nom), rsp?.detail || spellGist(x), "", () => cast(x), spellIcon(x)), { kind: "spell", name: x.nom, detail: rsp?.detail || x.detail || "", direct: !!(x.zone && state.carte) });
          row.removeAttribute("title");
          if (rsp?.effect || spellEffect(x)) tip(row, rn(x.nom), rsp?.effect || spellEffect(x), rsp?.detail || rn(x.detail) || "");      // the whole description when the pointer is on the spell (or it has the focus); the line stays short
          return row; })]))] : []),
    ...(!(c.attaques || []).length && !levels.length ? [el("p", { className: "muted small", textContent: t("sheet.no_attacks_spells") })] : [])]),
    el("section", { className: "pane", hidden: pane !== "tests" }, ...[
    ...(Object.keys(c.competences || {}).length ? [head("dice", t("sheet.skills")), el("div", { className: "skills-grid" },
      ...Object.entries(c.competences).map(([name, lvl]) => {
        const b = (m[SKILL_AB[name]] || 0) + pb * lvl;
        return act(rn(name), "", signed(b), () => rollFor(c, L10N.proto("sheet.skill_test", {skill: L10N.pn(name)}), b), "none");
      }))] : []),
      head("shield", t("sheet.saving_throws")),
      el("div", { className: "abils" }, ...ABILITIES.map(([k, label]) => {
        const v = (m[k] || 0) + ((c.sauvegardes || []).includes(k) ? pb : 0);
        const b = el("button", { type: "button", title: t("sheet.save_throw", {ability: rn(label)}) }, el("small", { textContent: t("sheet.save_short", {ability: rn(k)}) }), el("b", { textContent: signed(v) }));
        b.onclick = () => rollFor(c, L10N.proto("sheet.save_throw", {ability: L10N.pn(label)}), v);
        return b;
      }))]),
    el("section", { className: "pane", hidden: pane !== "capacites" }, ...[
      ...(c.sorts ? [el("p", { className: "pre muted", textContent: c.sorts })] : []),
      ...(() => {
        const list = featureList(c);
        return [...(list.resources.length ? [el("p", { className: "res-line" }, ...list.resources.map(r => { const [k, v] = r.split(" : "); return el("span", {}, `${rn(k)} `, el("b", { textContent: v || "" })); }))] : []),
          ...list.cards.map(x => featureLine(c, x)),
          ...(!list.resources.length && !list.cards.length && !c.sorts ? [el("p", { className: "muted small", textContent: t("features.none_on_sheet") })] : [])];
      })()]),
    el("section", { className: "pane", hidden: pane !== "sac" }, ...[
      ...bagSection(c),
      ...(c.equipement ? [el("p", { className: "pre muted", textContent: c.equipement })] : []),
      ...(!(c.inventaire || []).length && !c.equipement ? [el("p", { className: "muted small", textContent: t("sheet.empty_bag") })] : [])]));
}

/* ---------- Server link ---------- */
function connect() {
  ws = new WebSocket(`wss://${location.host}${BASE}/ws`);
  const badge = $("#conn");
  ws.onopen = () => { badge.textContent = t("board.online"); badge.className = "conn on"; hello(); };
  ws.onclose = () => { badge.textContent = t("board.offline"); badge.className = "conn off"; setTimeout(connect, 1500); };
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (DEMO && m.type === "state") return;          // a demonstration page keeps its own picture
    if (m.type === "throw") { window.dice3d?.replay(m); return; }
    if (m.type === "beat") { audio.beat(m.seq, m.on); return; }
    if (m.type === "lamp") { $("#lamp-on").checked = !!m.on; return; }
    if (m.type === "player" && turnView.asked && m.who === turnView.asked) { turnView.asked = null; renderTray(); }          // dice thrown by hand on another screen
    if (m.type === "state") {
      liveAsks = m.state.jets || [];          // the newest list of rolls asked for, known at once
      for (const k of [...askSettled]) if (!liveAsks.some(a => askKey(a) === k)) askSettled.delete(k);          // the server has taken the answer in
      // what the GM changes while speaking (a move, a wound, the next turn) shows when the voice gets there, not before
      const queued = [...audio.timeline.entries()].filter(([, i]) => i.type === "state").map(([k]) => k);
      const talking = audio.next !== null || audio.speaking || audio.waiting;
      if (m.seq && talking) audio.push(m.seq, { type: "state", state: m.state });
      else {                                   // a player's own move, a sheet, a reset: shown at once; it is the newest picture of the table, so older ones waiting are dropped
        for (const k of queued) audio.timeline.delete(k);
        applyState(m.state);
      }
    }
    else if (m.type === "aim") { if (board.aiming) { board.aiming.cells = m.cells; board.light(); } }
    else if (m.type === "presence") {
      device.taken = m.taken || []; renderSeat(); adventureCards();
      const msg = m.sound === 1 ? "" : m.sound === 0
        ? t("settings.no_sound_device")
        : t("settings.multiple_sound_devices", {count: m.sound});
      for (const id of ["sound-warn", "sound-warn-2"]) { $("#" + id).textContent = msg; $("#" + id).hidden = !msg; }
    }
    else if (m.type === "history") {           // on arrival or after a reload: what was said so far, without replaying the sound
      $("#log").replaceChildren();
      for (const h of m.items) {
        if (h.type === "player") addLine("player", h.who === "Table" ? t("world.the_table") : h.who, h.text, 0, h.ts);
        else if (h.type === "say") addLine(h.speaker === "MJ" ? "gm" : "npc", h.speaker === "MJ" ? t("world.the_gm") : h.speaker, h.text, 0, h.ts);
        else if (h.type === "dice") { addDice(0, h.roll, h.ts); $("#log").lastElementChild.hidden = false; }
        else if (h.type === "error") addLine("error", t("misc.problem"), serverText(h), 0, h.ts);
      }
    }
    else if (m.type === "characters") { if ($("#view-sheets").hidden) loadCharacters(); }      // a sheet was saved on another screen
    else if (m.type === "seat") {              // the character was chosen on another screen first
      const gone = m.refused || [];
      device.seat = device.seat.filter(id => !gone.includes((characters.find(c => c.id === id) || {}).nom));
      device.save(); renderWho(); renderSeat(); renderState();
    }
    else if (m.type === "player") {
      const name = m.who === "Table" ? t("world.the_table") : m.who;
      addLine("player", name, m.text, 0, m.ts);
      const said = L10N.canon(m.text);          // the French words the effects read, whatever the table speaks
      const aimed = /^J'attaque (.+?) avec |^Dégâts de .+? contre (.+?) :| sur (.+?) :/.exec(said);      // a player's blow lands on its target, on every screen
      if (m.roll && aimed) {
        board.strike(aimed[1] || aimed[2] || aimed[3]); fightSound(said, false);
        if (!/^Dégâts/.test(said)) vfx.play(said, m.who, board.named(aimed[1] || aimed[2] || aimed[3]));
      } else {                               // a spell with no attack roll: "Valère lance Maléfice sur Noyé un."
        if (/ lance .+\.$/.test(said) && m.who) vfx.caster = m.who;
        const cast = / lance (.+?) sur (.+?)\.$/.exec(said);
        if (cast && vfx.play(said, m.who, board.named(cast[2]))) audio.cue("sfx", vfx.kind(said) === "heal" ? "soin" : "sort_magie");
        else if (!cast && / lance .+\.$/.test(said) && !/ sur /.test(said) && window.fx && board.pion(m.who)
          && !(characters.find(c => c.nom === m.who)?.sorts_connus || []).some(x => x.zone && fold(said).includes(fold(x.nom)))) {          // not a spell laid as an area: that one fills its own shape          // a spell with no target (Thaumaturgie, Lumière, Bouclier): it shows on the one who casts it
          setTimeout(() => {                   // the area, if there is one, comes right behind the words
            const me = board.pion(m.who), laid = state.carte?.effet?.nom;
            if (!me || (laid && fold(said).includes(fold(laid)))) return;
            if (fx.play(said.replace(/\.$/, "") + ", sort", null, [me.x + 0.5, me.y + 0.5])) audio.cue("sfx", "sort_magie");
          }, 350);
        }
      }
      if (m.roll && !(device.mine().length ? device.mine().some(c => c.nom === m.who) : m.who === "Table")) rollCard(m.roll, true, !window.dice3d?.seen(m.who));          // somebody else's die, thrown on their screen (already watched rolling when it was thrown by hand)
      if (!audio.speaking && !audio.waiting) { subtitle("player", name, m.text); endOfSpeech(); }
    }
    else if (m.type === "say") {
      gmAsks(m.speaker, m.text);
      addLine(m.speaker === "MJ" ? "gm" : "npc", m.speaker === "MJ" ? t("world.the_gm") : m.speaker, m.text, m.seq, m.ts);
      audio.push(m.seq, { type: "say", chars: m.text.length, speaker: m.speaker });
    }
    else if (m.type === "audio") audio.push(m.seq, { type: "say", url: m.url, speaker: m.speaker });
    else if (m.type === "dice") { addDice(m.seq, m.roll, m.ts); audio.push(m.seq, { type: "dice" }); }
    else if (m.type === "cue") audio.push(m.seq, { type: "cue", cue: m.cue, id: m.id });
    else if (m.type === "closing") { $("#closing p").textContent = serverText(m); $("#closing").hidden = false; $("#settings").hidden = true; }
    else if (m.type === "reset") {
      $("#closing").hidden = true;
      loadCampaigns();
      reveal.seen.clear(); reveal.queue = []; reveal.close();
      board.seen.clear();
      audio.hush(); audio.stopBeds();
      $("#log").replaceChildren(); $("#start").disabled = false; $("#voice").hidden = true; $("#roll").replaceChildren(); $("#roll").hidden = true;
    }
    else if (m.type === "thinking") $("#thinking").hidden = !m.on;
    else if (m.type === "shove" && m.refused) shoveRefused(m);
    else if (m.type === "error") { addLine("error", t("misc.problem"), serverText(m), 0, m.ts); $("#mic-status").textContent = serverText(m); if (!state.started) { $("#start").disabled = false; $("#campaign-note").textContent = serverText(m); } }
  };
}
/* The notices laid over the top of the map (the order of the fight, "your turn", the turn's announcement, the dice just rolled, the subtitles) each have
   their place, but on a narrow screen they fall on one another: each one that would cover an earlier one moves down below it. */
function stackNotices() {
  const bar = $("#topbar")?.getBoundingClientRect(), placed = bar?.height ? [bar] : [];          // the buttons at the top stay where they are: the rest goes round them
  for (const id of ["order", "your-turn", "turn-banner", "roll", "voice"]) {          // the subtitles last: at the top of the map when tokens stand at its foot
    const e = $("#" + id);
    if (!e) continue;
    e.style.marginTop = "";
    if (e.hidden || getComputedStyle(e).display === "none") continue;
    const narrow = matchMedia("(max-width: 900px)").matches;
    if (id === "voice" && narrow) continue;          // a phone shows the subtitles under the map, not over it
    e.style.visibility = id === "turn-banner" && narrow && !$("#your-turn").hidden ? "hidden" : "";          // a phone has no room for both: "your turn" already says it
    if (e.style.visibility) continue;
    const box = () => {          // its full size, round its centre: an announcement still growing (scale) takes the room it will take
      const r = e.getBoundingClientRect(), cx = (r.left + r.right) / 2, cy = (r.top + r.bottom) / 2, w = e.offsetWidth, h = e.offsetHeight;
      return { left: cx - w / 2, right: cx + w / 2, top: cy - h / 2, bottom: cy + h / 2, height: h, width: w };
    };
    let r = box();
    if (!r.height || !r.width) continue;
    for (let k = 0, shift = 0; k < 6; k++) {          // moved below one, it may land on another further down: again until it is clear
      const over = placed.filter(p => r.left < p.right && p.left < r.right && r.top < p.bottom && p.top < r.bottom);
      if (!over.length) break;
      shift += Math.max(...over.map(p => p.bottom)) + 6 - r.top;
      e.style.marginTop = shift + "px";
      r = box();
    }
    placed.push(r);
  }
}
function send(obj) { if (ws?.readyState === 1) ws.send(JSON.stringify(obj)); }
/* A thing touched on the map: what it is, how it stands, and what this screen's character may do with it. */
function closeThingMenu() { $("#thing-menu")?.remove(); }
function thingMenu(name, x, y) {
  closeThingMenu();
  const o = (state.carte?.objets || []).find(t => t.nom === name);
  if (!o) return;
  const can = !PROJECTOR && device.mine().length > 0;
  const menu = el("div", { id: "thing-menu", role: "menu" }, el("b", { textContent: (n => n.charAt(0).toUpperCase() + n.slice(1))(rn(o.nom) || "") }), el("small", { textContent: rn(o.etat) }),
    ...(can ? o.gestes : []).map(g => {
      const b = el("button", { type: "button", role: "menuitem", textContent: rn(g).replace(/ (de|sur|à|derrière|avec|par|dans|sous|of|on|at|to|behind|with|by|into|in|under|through|from)$/, "") });          // the whole gesture is translated, then its dangling word dropped
      b.onclick = () => { closeThingMenu(); audio.unlock(); say(L10N.proto("proto.touch", {gesture: L10N.pn(g), thing: L10N.pn(o.nom)})); };          // in the table's language, like the other actions
      return b;
    }),
    // the ladder (a drainpipe...) is a way to another map: the chosen character, within reach, takes it from here
    ...(can && climbs.can(device.mine().find(c => c.nom === who)) ? climbs.buttons(who, x => x.l.moyen !== "saut" && x.l.cases.some(q => q[0] >= o.x && q[0] < o.x + o.w && q[1] >= o.y && q[1] < o.y + o.h)) : []));
  document.body.append(menu);
  const r = menu.getBoundingClientRect();
  menu.style.left = Math.max(8, Math.min(innerWidth - r.width - 8, x + 10)) + "px";
  menu.style.top = Math.max(8, Math.min(innerHeight - r.height - 8, y + 10)) + "px";
  setTimeout(() => addEventListener("pointerdown", function away(ev) { if (!menu.contains(ev.target)) { closeThingMenu(); removeEventListener("pointerdown", away); } }), 0);
}
addEventListener("keydown", e => { if (e.key === "Escape") closeThingMenu(); });
function say(text) {
  text = text.trim();
  if (!text) return;
  audio.hush();
  send({ type: "say", text, who });
}

/* ---------- Microphone: hold to talk ---------- */
/* The sound goes through a small chain of this page: the chosen microphone, a gain the player sets (Réglages), a meter, then the recorder.
   So a quiet microphone can be turned up, the level is seen while talking, and a recording that caught nothing says so. */
const mic = { rec: null, chunks: [], stream: null, down: false, raw: null, ctx: null, src: null, gain: null, meter: null, out: null, peak: 0, watch: null };
const micPref = {
  get(k, d) { try { return localStorage.getItem("dnd-mic-" + k) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem("dnd-mic-" + k, v); } catch { /* private window */ } },
};
async function micOpen(again) {            // (re)open the chosen microphone and wire the chain
  if (mic.stream && !again) return;
  mic.raw?.getTracks().forEach(t => t.stop());
  const id = micPref.get("device", ""), ask = dev => navigator.mediaDevices.getUserMedia({ audio: { ...(dev ? { deviceId: { exact: dev } } : {}), echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  try { mic.raw = await ask(id); } catch (e) { if (!id) throw e; mic.raw = await ask(""); }          // the chosen one was unplugged: the default one
  mic.ctx ||= new (window.AudioContext || window.webkitAudioContext)();
  if (mic.ctx.state === "suspended") await mic.ctx.resume();
  mic.src?.disconnect();
  mic.src = mic.ctx.createMediaStreamSource(mic.raw);
  if (!mic.gain) {
    mic.gain = mic.ctx.createGain(); mic.meter = mic.ctx.createAnalyser(); mic.meter.fftSize = 1024; mic.out = mic.ctx.createMediaStreamDestination();
    mic.gain.connect(mic.meter); mic.gain.connect(mic.out);
  }
  mic.gain.gain.value = Number(micPref.get("gain", 100)) / 100;
  mic.src.connect(mic.gain);
  mic.stream = mic.out.stream;
}
function micLevel() {                      // loudest sample right now, 0 to 1
  if (!mic.meter) return 0;
  const buf = new Uint8Array(mic.meter.fftSize);
  mic.meter.getByteTimeDomainData(buf);
  let top = 0;
  for (const v of buf) top = Math.max(top, Math.abs(v - 128) / 128);
  return top;
}
async function micStart() {
  if (mic.down || $("#talk").hidden) return;
  mic.down = true;
  audio.unlock();
  audio.hush();
  try {
    await micOpen();
  } catch (e) {
    mic.down = false;
    $("#mic-status").textContent = t("voice.mic_refused_or_type");
    return;
  }
  if (!mic.down) return;
  mic.chunks = []; mic.peak = 0;
  mic.rec = new MediaRecorder(mic.stream);
  mic.rec.ondataavailable = e => e.data.size && mic.chunks.push(e.data);
  mic.rec.onstop = micSend;
  mic.rec.start();
  clearInterval(mic.watch);
  mic.watch = setInterval(() => { const now = micLevel(); mic.peak = Math.max(mic.peak, now); $("#mic").style.setProperty("--level", Math.min(1, now * 1.6).toFixed(2)); }, 60);
  $("#mic").classList.add("rec");
  $(".mic-label").textContent = t("voice.listening");
  $("#mic-status").textContent = "";
}
function micStop() {
  if (!mic.down) return;
  mic.down = false;
  clearInterval(mic.watch);
  $("#mic").classList.remove("rec");
  $("#mic").style.removeProperty("--level");
  $(".mic-label").textContent = t("voice.hold_to_speak");
  if (mic.rec?.state === "recording") mic.rec.stop();
}
const MIC_QUIET = 0.06;                    // under this peak the microphone caught next to nothing
async function micHeard(blob) {            // the words of a recording, or "" when nothing was understood
  const form = new FormData();
  form.append("audio", blob, "voix.webm");
  const r = await fetch("/api/stt", { method: "POST", body: form });
  return (await r.json()).text || "";
}
/* Local change: let go of the microphone once the words are recorded. A speakerphone or headset whose microphone stays open
   stays in call mode, and Windows then cuts or lowers the voice played through it. The Settings drawer keeps it for its meter. */
function micClose() {
  if (mic.down || !$("#settings").hidden) return;
  mic.raw?.getTracks().forEach(t => t.stop());
  mic.src?.disconnect();
  mic.raw = mic.src = mic.stream = null;
}
async function micSend() {
  const blob = new Blob(mic.chunks, { type: mic.rec.mimeType });
  micClose();
  if (blob.size < 2000) { $("#mic-status").textContent = t("voice.too_short"); return; }
  $("#mic-status").textContent = t("voice.transcribing");
  try {
    const text = await micHeard(blob);
    if (text) { $("#mic-status").textContent = ""; say(text); }
    else $("#mic-status").textContent = mic.peak < MIC_QUIET
      ? t("voice.mic_quiet")
      : t("voice.not_understood");
  } catch {
    $("#mic-status").textContent = t("voice.transcription_failed");
  }
}
/* Réglages, Micro: which microphone, how loud, a live meter and a real test (record, play back, show what was understood). */
const micSetup = {
  loop: null,
  async devices() {
    const box = $("#mic-device"), list = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === "audioinput" && d.deviceId !== "communications");
    const chosen = micPref.get("device", "");
    box.replaceChildren(el("option", { value: "", textContent: t("voice.default_device") }),
      ...list.filter(d => d.deviceId !== "default").map((d, i) => el("option", { value: d.deviceId, textContent: d.label || t("voice.mic_n", {n: i + 1}) })));
    box.value = [...box.options].some(o => o.value === chosen) ? chosen : "";
  },
  async start() {                          // open the microphone and run the meter while the drawer is open
    const note = $("#mic-test-result");
    try { await micOpen(); } catch { note.textContent = t("voice.mic_denied"); return false; }
    await this.devices();
    cancelAnimationFrame(this.loop);
    let held = 0;
    const tick = () => {
      if ($("#settings").hidden) { micClose(); return; }
      const now = micLevel();
      held =Math.max(now, held * 0.94);
      $("#mic-meter i").style.width = Math.round(Math.min(1, held * 1.4) * 100) + "%";
      $("#mic-meter").className = held < MIC_QUIET ? "quiet" : held > 0.92 ? "loud" : "good";
      this.loop = requestAnimationFrame(tick);
    };
    tick();
    return true;
  },
  async test() {
    const note = $("#mic-test-result"), btn = $("#mic-test");
    if (!await this.start()) return;
    btn.disabled = true;
    const chunks = [], rec = new MediaRecorder(mic.stream);
    let peak = 0;
    const watch = setInterval(() => { peak = Math.max(peak, micLevel()); }, 50);
    rec.ondataavailable = e => e.data.size && chunks.push(e.data);
    rec.onstop = async () => {
      clearInterval(watch);
      const blob = new Blob(chunks, { type: rec.mimeType }), level = Math.round(Math.min(1, peak) * 100);
      note.textContent = t("voice.playback_then_transcribe");
      const play = new Audio(URL.createObjectURL(blob));
      play.volume = 1;
      play.play().catch(() => {});
      let text = "";
      try { text = await micHeard(blob); } catch { text = null; }
      btn.disabled = false;
      note.className = "small " + (text ? "ok" : "warn");
      note.textContent = text === null ? t("voice.server_no_response")
        : text ? t("voice.heard", {text: text, level: level})
        : peak < MIC_QUIET ? t("voice.almost_no_sound", {level: level})
        : t("voice.sound_no_words", {level: level});
    };
    let left = 4;
    note.className = "small muted";
    note.textContent = tn("voice.speak_now_seconds", left, {n: left});
    rec.start();
    const count = setInterval(() => { left -= 1; if (left > 0) note.textContent = tn("voice.speak_now_seconds", left, {n: left}); else { clearInterval(count); rec.stop(); } }, 1000);
  },
  init() {
    if (!$("#mic-device")) return;
    $("#mic-gain").value = micPref.get("gain", 100);
    $("#mic-gain-value").textContent = $("#mic-gain").value + " %";
    $("#mic-gain").oninput = e => { micPref.set("gain", e.target.value); $("#mic-gain-value").textContent = e.target.value + " %"; if (mic.gain) mic.gain.gain.value = e.target.value / 100; };
    $("#mic-device").onchange = async e => { micPref.set("device", e.target.value); try { await micOpen(true); } catch { /* shown by the test */ } this.start(); };
    $("#mic-listen").onclick = () => this.start();
    $("#mic-test").onclick = () => this.test();
    navigator.mediaDevices?.addEventListener?.("devicechange", () => this.devices().catch(() => {}));
  },
};
micSetup.init();

/* ---------- Character sheet editor ---------- */
let current = null;
/* The players' sheet follows the rules: they choose (species, class, feats, spells, equipment), the sheet computes. Nothing is added by
   hand, numbers that come from the rules are not typed, and abilities are set at creation then moved by level-ups only. The table
   master's code opens the free editing on this screen; the test table is free. */
let editFree = false, masterCode = "";          // the table master's code, once given on this screen: sent with each sheet so the server lets it through
const LOCKED_FIELDS = ["ca", "pv_max", "vitesse", "maitrise", "initiative", "perception_passive", "sort_dd", "sort_attaque", "sort_carac", "capacites"];
function applyEditLock() {
  const f = $("#sheet-form");
  if (!f) return;
  const locked = !editFree, made = !!(current && current.id);
  f.classList.toggle("by-rules", locked);
  for (const sel of ["#feature-own", "[data-open-homebrew]", "#add-attack", "#calc-hint", "#ac-hint"]) for (const e of $$(sel)) e.classList.toggle("gm-only", locked);
  const other = f.elements.sorts?.closest("label");
  if (other) other.classList.toggle("gm-only", locked);
  const loose = f.elements.equipement;               // « Autres objets », typed freely: what is there stays readable, nothing is added by the player
  if (loose) { loose.readOnly = locked; loose.closest("label").classList.toggle("gm-only", locked && !loose.value.trim()); }
  for (const k of LOCKED_FIELDS) { const e = f.elements[k]; if (!e) continue; if (e.tagName === "SELECT") e.disabled = locked; else e.readOnly = locked; }
  if (f.elements.niveau) f.elements.niveau.readOnly = locked && made;                        // a level is gained with « Monter de niveau »
  for (const k of ["classe", "espece", "historique"]) if (f.elements[k]) f.elements[k].readOnly = locked && made;          // chosen at creation
  for (const k of ["po", "pa", "pc"]) if (f.elements[k]) f.elements[k].readOnly = locked && made;          // the purse: the GM changes it (purchases, loot)
  if (f.elements.sous_classe) f.elements.sous_classe.readOnly = locked && made && !!(current?.sous_classe || "").trim();   // chosen once, at its level
  for (const e of $$("#sheet-form input[name^='save_'], #sheet-form input[name^='slot_']")) { if (e.type === "checkbox") e.disabled = locked; else e.readOnly = locked; }      // they follow the class and the level
  for (const e of $$("#abilities input[type=number]")) e.readOnly = locked && made;       // abilities: at creation, then by the level-ups
  for (const e of $$("#attacks input")) e.readOnly = locked;
  for (const e of $$("#attacks button")) e.classList.toggle("gm-only", locked);
  let note = $("#edit-lock");
  if (!note) { note = el("p", { id: "edit-lock", className: "hint" }); $("#sheet-tabs").before(note); }
  note.hidden = !locked;
  if (locked) {
    const open = el("button", { type: "button", className: "link", textContent: t("sheet.unlock_master") });
    open.onclick = async () => {
      const code = prompt(t("sheet.master_code"));
      if (!code) return;
      const r = await fetch("/api/unlock", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code }) }).catch(() => null);
      if (r?.ok) { editFree = true; masterCode = code; applyEditLock(); }
      else note.firstChild.textContent = r?.status === 404 ? t("sheet.no_master_code") : t("sheet.code_refused");
    };
    note.replaceChildren(document.createTextNode(made ? t("sheet.follows_rules")
      : t("sheet.creation_instructions")), open);
  }
}
const slug = s => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "perso";
const mod = v => Math.floor((Number(v) - 10) / 2);

function buildSheetForm() {
  $("#abilities").replaceChildren(...ABILITIES.map(([k, label]) => el("div", { className: "ability" },
    el("b", { textContent: rn(label) }),
    el("input", { type: "number", name: "car_" + k, min: 1, max: 30, value: 10, ariaLabel: rn(label), oninput: updateMods }),
    el("span", { className: "mod", id: "mod_" + k, textContent: "+0" }),
    el("label", {}, el("input", { type: "checkbox", name: "save_" + k }), t("sheet.save")))));
  $("#skills").replaceChildren(...SKILLS.map(s => {
    const b = el("button", { type: "button", textContent: rn(s) });
    b.dataset.skill = s; b.dataset.level = 0;
    b.onclick = () => { b.dataset.level = (Number(b.dataset.level) + 1) % 3; calc(); };
    return b;
  }));
  $("#slots").replaceChildren(...[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n =>
    el("label", {}, t("sheet.spell_level", {level: n}), el("input", { type: "number", name: "slot_" + n, min: 0, max: 9, value: 0 }))));
}
/* Train de vie: one card for each way of living, with what it costs, what it opens and what it risks; the purse says how long it lasts.
   The choice is kept in the form's own field, so nothing changes in what is saved. */
let lifestyles = null;
async function buildLifestyles() {
  const f = $("#sheet-form"), box = $("#lifestyles");
  if (!box) return;
  try { lifestyles ||= await (await fetch("/static/lifestyles.json")).json(); } catch { $("#lifestyle-box").hidden = true; $('[name="train_de_vie"]', f).closest("label").hidden = false; return; }
  $("#lifestyle-rule").textContent = rn(lifestyles.regle);
  const purse = () => (Number(f.elements.po.value) || 0) * 100 + (Number(f.elements.pa.value) || 0) * 10 + (Number(f.elements.pc.value) || 0);
  const lasts = l => l.prix_pc ? (d => d >= 1 ? t("sheet.purse_duration", {days: d > 365 ? t("sheet.more_than_a_year") : tn("world.days", d)}) : t("sheet.purse_insufficient"))(Math.floor(purse() / l.prix_pc)) : "";
  const chosen = f.elements.train_de_vie.value;
  box.replaceChildren(...lifestyles.trains.map(l => {
    const on = l.valeur === chosen, b = el("button", { type: "button", className: "lifestyle" + (on ? " on" : "") },
      el("span", { className: "head" }, el("b", { textContent: rn(l.nom) }), el("small", { textContent: rn(l.prix) })),
      el("p", { textContent: rn(l.vie) }),
      el("ul", { className: "plus" }, ...l.atouts.map(x => el("li", { textContent: rn(x) }))),
      el("ul", { className: "minus" }, ...l.risques.map(x => el("li", { textContent: rn(x) }))),
      ...(lasts(l) ? [el("small", { className: "lasts", textContent: lasts(l) })] : []));
    b.setAttribute("role", "radio");
    b.setAttribute("aria-checked", String(on));
    b.onclick = () => { f.elements.train_de_vie.value = on ? "" : l.valeur; f.elements.train_de_vie.dispatchEvent(new Event("change", { bubbles: true })); buildLifestyles(); };
    return b;
  }));
  for (const k of ["po", "pa", "pc"]) f.elements[k].oninput = () => buildLifestyles();
}
function buildPortraits(selected) {       // the chosen face shown large; the whole choice opens only when asked for
  const show = p => { $("#portrait-big").src = ART + (p || "tok_inconnu.jpg"); buildPortraits.now = p || ""; $("#fig-redo").hidden = !p; window.figView?.show(p); };
  const open = on => { $("#portraits").hidden = !on; $("#portrait-edit").setAttribute("aria-expanded", String(on)); $("#portrait-edit").textContent = on ? t("portrait.close_choice") : t("portrait.choose_a_portrait"); };
  $("#portraits").replaceChildren(...(portraits.length ? portraits.map(p => {
    const b = el("button", { type: "button", title: t("sheet.choose_portrait") }, el("img", { src: ART + p, alt: "", loading: "lazy" }));
    b.dataset.portrait = p;
    b.setAttribute("aria-pressed", p === selected);
    b.onclick = () => { for (const x of $$("#portraits button")) x.setAttribute("aria-pressed", x === b); show(p); open(false); };
    return b;
  }) : [el("span", { className: "muted small", textContent: t("sheet.no_portraits") })]));
  show(selected);
  open(false);
  $("#portrait-edit").hidden = !portraits.length;
  $("#portrait-edit").onclick = () => { studio.show(false); open($("#portraits").hidden); };
  $("#studio-open").onclick = () => { open(false); studio.from = null; studio.show($("#studio").hidden); };
  $("#fig-redo").onclick = () => { open(false); studio.show(false); studio.from = buildPortraits.now; studio.show(true); };      // the same panel, starting from the portrait the sheet has
  studio.show(false);
}

/* Portrait studio: a portrait made for this character (species and class from the sheet, sex and a few words from the player),
   tried as often as wanted; the one that is kept joins the choice and gets its figurine, which can be redone too. */
/* The assistant that helps write a character's story (sheet, tab Histoire): a short talk kept on this page, sent whole at each turn. */
const story = {
  talk: [], busy: false,
  open(on) {
    $("#story").hidden = !on; $("#story-open").setAttribute("aria-expanded", String(on));
    $("#story-open").textContent = on ? t("misc.close_assistant") : t("sheet.write_history");
    if (on && !this.talk.length) this.turn();
    if (on) $("#story-input").focus();
  },
  reset() { this.talk = []; this.busy = false; this.open(false); this.paint(); },          // another character: another talk
  sheet() { const f = $("#sheet-form"), v = n => f.elements[n]?.value || ""; return { nom: v("nom"), espece: v("espece"), classe: v("classe"), sous_classe: v("sous_classe"), niveau: v("niveau"), historique: v("historique"), age: v("age"), apparence: v("apparence"), notes: v("notes"), histoire: v("histoire") }; },
  say(text) {
    text = String(text || "").trim();
    if (!text || this.busy) return;
    this.talk.push({ qui: "joueur", texte: text });
    $("#story-input").value = "";
    this.turn();
  },
  async turn() {
    this.busy = true; this.failed = false; this.paint();
    try {
      const r = await fetch("/api/histoire", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fiche: this.sheet(), messages: this.talk }) });
      if (!r.ok) throw new Error("erreur " + r.status);
      const a = await r.json();
      this.talk.push({ qui: "assistant", texte: a.dire || "Voici son histoire.", propositions: a.propositions || [], histoire: a.histoire || null });
    } catch { this.failed = true; }
    this.busy = false; this.paint();
  },
  paint() {
    const last = this.talk[this.talk.length - 1], picks = !this.busy && last?.qui === "assistant" ? last.propositions || [] : [];
    $("#story-log").replaceChildren(...this.talk.map(m => {
      const li = el("li", { className: m.qui }, el("p", { textContent: m.texte }));
      if (m.histoire) {
        const use = el("button", { type: "button", className: "primary", textContent: t("sheet.put_in_sheet") });
        use.onclick = () => { const box = $("#sheet-form").elements.histoire; box.value = m.histoire; box.dispatchEvent(new Event("input", { bubbles: true })); $("#story-status").textContent = t("sheet.history_saved"); box.focus(); };
        li.append(el("blockquote", { textContent: m.histoire }), use);
      }
      return li;
    }));
    $("#story-picks").replaceChildren(...picks.map(t => { const b = el("button", { type: "button", textContent: t }); b.onclick = () => this.say(t); return b; }),
      ...(picks.length ? [(() => { const b = el("button", { type: "button", className: "quiet", textContent: t("sheet.invent_for_me") }); b.onclick = () => this.say(L10N.proto("sheet.invent_and_write")); return b; })()] : []));
    $("#story-send").disabled = $("#story-input").disabled = this.busy;
    $("#story-status").textContent = this.busy ? t("sheet.assistant_thinking") : this.failed ? t("sheet.assistant_no_response") : last?.histoire ? t("sheet.ask_change_or_put") : "";
    $("#story-log").lastElementChild?.scrollIntoView({ block: "nearest" });
  },
};
let paintedFig = "";
window.addEventListener("figview", () => { if (buildPortraits.now) figView.show(buildPortraits.now); });          // the viewer arrives after the page: show what the sheet has
const studio = {
  job: null, timer: null, from: null,          // from: the portrait whose figurine is being made again (the portrait itself stays)
  ask() { const f = $("#sheet-form"); return { espece: f.espece.value, classe: f.classe.value, sexe: f.studio_sexe.value, details: $("#studio-details").value, portrait: this.from || undefined }; },
  show(on) {
    $("#studio").hidden = !on;
    $("#studio-open").setAttribute("aria-expanded", String(on));
    $("#studio-open").textContent = on && !this.from ? t("portrait.close_creation") : t("sheet.create_portrait");
    if (!on) { this.from = null; return this.leave(); }
    const a = this.ask();
    $("#studio-from").textContent = a.espece || a.classe ? t("sheet.portrait_from_sheet", {species_class: [rn(a.espece), rn(a.classe)].filter(Boolean).join(", ")}) : t("sheet.set_species_class_first");
    this.paint();
  },
  leave() {                                  // a try nobody kept is thrown away
    clearTimeout(this.timer);
    if (this.job?.id) fetch("/api/studio/" + this.job.id, { method: "DELETE" }).catch(() => {});      // the tries that were not chosen go away
    this.job = null;
  },
  async call(path, method = "POST") {
    try {
      const r = await fetch("/api/studio" + path, { method, headers: { "Content-Type": "application/json" }, body: method === "POST" ? JSON.stringify(this.ask()) : undefined });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).detail || "erreur " + r.status);
      this.job = await r.json();
    } catch (e) { this.job = { ...(this.job || {}), etat: "erreur", erreur: String(e.message || e) }; }
    this.paint();
    clearTimeout(this.timer);
    if (["portrait", "figurine"].includes(this.job.etat)) this.timer = setTimeout(() => this.call("/" + this.job.id, "GET"), 1200);
  },
  make() { this.call(this.job?.id && (this.job.essais?.length || this.job.portrait) ? `/${this.job.id}/refaire` : this.from ? "/figurine" : ""); },
  keep() { this.call(`/${this.job.id}/garder`); },
  pick(n) { if (this.job) this.call(`/${this.job.id}/choisir/${n}`); },
  paint() {
    const j = this.job || {}, busy = ["portrait", "figurine"].includes(j.etat), kept = !!j.portrait || !!this.from, tries = j.essais || [], figs = j.figures || [];
    const face = j.portrait ? j.portrait + "?" + j.id : this.from || tries[j.choisi], fig = figs[j.figure_choisie];
    if (j.etat === "fini" && j.portrait && paintedFig !== (fig?.file || "")) { paintedFig = fig?.file || ""; window.figView?.show(j.portrait, true); }      // the sheet shows the figurine that is now the portrait's
    $(".studio-out").hidden = !face;
    if (face) $("#studio-face").src = ART + face;
    $("#studio-body").hidden = !fig;
    if (fig) $("#studio-body").src = ART + fig.image;
    const list = kept ? figs.map(f => f.image) : tries, chosen = kept ? j.figure_choisie : j.choisi;      // every try stays until the studio is closed
    $("#studio-tries").hidden = list.length < 2;
    $("#studio-tries").className = "studio-tries" + (kept ? " bodies" : "");
    $("#studio-tries").replaceChildren(...list.map((src, n) => {
      const b = el("button", { type: "button", title: t("sheet.back_to_try", {n: n + 1}), disabled: busy }, el("img", { src: ART + src, alt: t("sheet.try_n", {n: n + 1}) }));
      b.setAttribute("role", "radio"); b.setAttribute("aria-checked", String(n === chosen));
      b.onclick = () => this.pick(n);
      return b;
    }));
    $("#studio-make").disabled = busy; $("#studio-keep").disabled = busy;
    $("#studio-keep").hidden = kept || !tries.length || j.etat === "portrait" && !tries.length;
    $("#studio-make").textContent = kept ? t("sheet.remake_figurine") : tries.length ? t("sheet.remake_portrait") : t("portrait.create_portrait");
    $("#studio-make").classList.toggle("primary", !tries.length);
    $("#studio-keep").classList.toggle("primary", !kept && tries.length > 0);
    $("#studio-status").textContent = {
      portrait: t("sheet.portrait_drawing"),
      pret: tries.length > 1 ? t("sheet.choose_or_change_portrait") : t("sheet.portrait_ready"),
      figurine: figs.length || this.from ? t("sheet.figurine_making") : t("sheet.figurine_from_portrait"),
      fini: figs.length > 1 ? t("sheet.figurine_ready_choose") : t("sheet.figurine_ready_modify"),
      erreur: t("sheet.creation_failed", {reason: j.erreur || t("misc.unknown_reason")}),
    }[j.etat] || (this.from ? t("sheet.modify_figurine_desc") : "");
    if (j.portrait && !portraits.includes(j.portrait)) {              // the kept portrait joins the choice, chosen
      portraits.push(j.portrait); portraits.sort();
      const job = this.job; this.job = null;                     // rebuilding the choice closes the panel: keep this job through it
      buildPortraits(j.portrait);
      this.job = job; $("#studio").hidden = false; $("#studio-open").setAttribute("aria-expanded", "true"); $("#studio-open").textContent = t("portrait.close_creation");
      this.paint();
    }
  },
};
$("#story-open").onclick = () => story.open($("#story").hidden);
$("#story-send").onclick = () => story.say($("#story-input").value);
$("#story-input").onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); story.say(e.target.value); } };
$("#studio-make").onclick = () => studio.make();
$("#studio-keep").onclick = () => studio.keep();
$("#studio-close").onclick = () => studio.show(false);
function updateMods() {
  for (const [k] of ABILITIES) $("#mod_" + k).textContent = signed(mod($(`[name=car_${k}]`).value || 10));
}
function attackRow(a = {}) {
  const row = el("div", { className: "attack" },
    el("input", { placeholder: t("sheet.sword_example"), value: a.nom || "", ariaLabel: t("sheet.attack_name") }),
    el("input", { placeholder: t("sheet.bonus_example"), value: a.bonus || "", ariaLabel: t("sheet.attack_bonus") }),
    el("input", { placeholder: t("sheet.damage_example"), value: a.degats || "", ariaLabel: t("sheet.damage") }),
    el("button", { type: "button", textContent: t("misc.remove"), onclick: () => row.remove() }));
  return row;
}
// ---- equipment: official list, the table's own items, free text for the rest ----
let catalog = [];
const fold = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const abilityMod = k => mod($("#sheet-form").elements["car_" + k].value || 10);
async function loadCatalog() {
  [catalog, grimoire] = await Promise.all([fetch("/api/equipment").then(r => r.json()), fetch("/api/spells").then(r => r.json())]);
  renderHomebrew();
  refreshSubclassSpells();
}
let gearView = "";             // the filter of the big sheet's inventory: a kind of object, "$" for what is to sell, or everything
function renderGearBar() {
  const host = $("#items");
  if (!host) return;
  let bar = $("#gear-bar");
  if (!bar) { bar = el("div", { id: "gear-bar" }); host.before(bar); }
  const rows = $$("#items .item"), kinds = [...new Map(rows.map(r => { const k = itemKind(r.item); return [k.label, k]; })).values()], selling = rows.filter(r => r.item.vendre);
  if (gearView && gearView !== "$" && !kinds.some(k => k.label === gearView) || (gearView === "$" && !selling.length)) gearView = "";
  for (const r of rows) r.hidden = !!gearView && (gearView === "$" ? !r.item.vendre : itemKind(r.item).label !== gearView);
  const chip = (id, text) => { const b = el("button", { type: "button", className: "bag-chip" + (gearView === id ? " on" : ""), textContent: text }); b.setAttribute("aria-pressed", String(gearView === id)); b.onclick = () => { gearView = id; renderGearBar(); }; return b; };
  const sort = (text, key) => { const b = el("button", { type: "button", className: "gear-sort", textContent: text }); b.onclick = () => { host.append(...$$("#items .item").sort((a, z) => key(a).localeCompare(key(z), "fr"))); }; return b; };
  const sign = rows.map(r => r.item.nom + (r.item.vendre ? "$" : "")).join("|") + "#" + gearView;
  if (bar.dataset.sign === sign) return;
  bar.dataset.sign = sign;
  bar.hidden = rows.length < 2;
  bar.replaceChildren(el("div", { className: "bag-chips" }, chip("", t("sheet.all_items", {count: rows.length})), ...kinds.map(k => chip(k.label, t("sheet.item_kind_count", {kind: k.label, count: rows.filter(r => itemKind(r.item).label === k.label).length}))), ...(selling.length ? [chip("$", t("sheet.to_sell_count", {count: selling.length}))] : [])),
    el("div", { className: "gear-sorts" }, el("small", { textContent: t("sheet.sort_colon") }), sort(t("sheet.sort_by_name"), r => fold(r.item.nom)), sort(t("sheet.sort_by_type"), r => itemKind(r.item).label + " " + fold(r.item.nom))));
}
function itemRow(it) {
  const sell = el("button", { type: "button", className: "item-sell" + (it.vendre ? " on" : ""), title: t("sheet.mark_to_sell"), ariaLabel: t("sheet.mark_to_sell_item", {item: rn(it.nom)}) }, icon("coin"));
  sell.setAttribute("aria-pressed", String(!!it.vendre));
  sell.onclick = () => { if (it.vendre) delete it.vendre; else it.vendre = true; sell.classList.toggle("on", !!it.vendre); sell.setAttribute("aria-pressed", String(!!it.vendre)); row.classList.toggle("selling", !!it.vendre); renderGearBar(); };
  const where = formWhere(it);
  const row = el("div", { className: "item" + (it.vendre ? " selling" : "") }, icon(itemIcon(it)),
    el("span", { className: "item-name" }, el("strong", { textContent: rn(it.nom) }), el("small", { textContent: rn(it.detail) || "" })),
    where, el("input", { type: "number", min: 1, max: 9999, value: it.qte || 1, ariaLabel: t("sheet.quantity_of_item", {item: rn(it.nom)}) }), sell,
    el("button", { type: "button", textContent: t("misc.remove"), onclick: () => { row.remove(); armorHint(true); } }));
  row.item = it;
  return row;
}
/* The big sheet says where each piece is worn too, with the same rules as the play sheet's « Ce que je porte ». */
function formWhere(it) {
  const box = el("span", { className: "item-where" });
  box.draw = () => {
    const slots = catalog.length ? slotsFor(it) : [];
    if (!slots.length) return void box.replaceChildren();
    const f = $("#sheet-form"), ok = trained({ classe: f.elements.classe?.value || "", capacites: f.elements.capacites?.value || "" }, it);
    const sel = el("select", { ariaLabel: t("sheet.where_worn", {item: rn(it.nom)}) }, el("option", { value: "", textContent: t("sheet.in_bag") }),
      ...slots.map(k => el("option", { value: k, textContent: SLOTS.find(x => x[0] === k)[1].toLowerCase() })));
    sel.value = it.porte || "";
    sel.onchange = () => formWear(it, sel.value);
    box.replaceChildren(sel, ...(ok === null ? [] : [el("small", { className: "trained " + (ok ? "yes" : "no"), textContent: ok ? t("sheet.proficient") : t("sheet.not_proficient") })]));
  };
  box.draw();
  return box;
}
function formWear(item, slot) {
  const bag = $$("#items .item").map(r => r.item);
  if (!bag.some(i => i.porte)) {             // a sheet from before this page: its armour and its shield were worn already
    const a = bag.find(i => gearOf(i).genre === "armure" && gearOf(i).ca), sh = bag.find(i => gearOf(i).genre === "bouclier");
    if (a) a.porte = "armure";
    if (sh) sh.porte = "bouclier";
  }
  const at = k => bag.find(i => i.porte === k);
  for (const i of bag) if (i === item || (slot && i.porte === slot)) delete i.porte;       // one thing per place
  if (slot) {
    item.porte = slot;
    if (slot === "main" && gearOf(item).twoHands) for (const i of bag) if (i.porte === "main2" || i.porte === "bouclier") delete i.porte;
    if (slot === "bouclier" || slot === "main2") {
      const main = at("main");
      if (main && gearOf(main).twoHands) delete main.porte;
      for (const i of bag) if (i !== item && (i.porte === "bouclier" || i.porte === "main2")) delete i.porte;      // the other hand holds one thing
    }
  }
  for (const r of $$("#items .item")) $(".item-where", r)?.draw();
  armorHint(true);
}
function weaponAttack(i) {
  const a = i.carac === "DEX" ? abilityMod("DEX") : i.carac === "finesse" ? Math.max(abilityMod("FOR"), abilityMod("DEX")) : abilityMod("FOR");
  const f = $("#sheet-form"), fit = trained({ classe: f.elements.classe?.value || "", capacites: f.elements.capacites?.value || "" }, i);
  const prof = fit === false ? 0 : Number(f.elements.maitrise.value) || 2;      // no proficiency bonus with a weapon one is not trained for
  return { nom: i.nom, bonus: signed(a + prof), degats: `${i.degats || ""}${a ? signed(a) : ""} ${i.type || ""}`.trim() };
}
function addItem(i) {
  const rows = $$("#items .item"), same = rows.find(r => fold(r.item.nom) === fold(i.nom));
  if (same) { const q = $("input", same); q.value = Number(q.value || 1) + 1; }
  else {
    const it = { nom: i.nom, qte: 1, genre: i.genre, detail: i.detail || "" };
    if (i.ca !== undefined) it.ca = i.ca;
    if (i.dex) it.dex = i.dex;
    $("#items").append(itemRow(it));
    if (i.genre === "arme" && !$$("#attacks .attack").some(r => fold($("input", r).value) === fold(i.nom))) $("#attacks").append(attackRow(weaponAttack(i)));
  }
  calc(true);
  $("#item-search").value = ""; searchItems("");
  armorHint();
}
function searchItems(q) {
  const box = $("#item-results"), k = fold(q.trim());
  $("#item-search").setAttribute("aria-expanded", k.length >= 2);
  if (k.length < 2) { box.hidden = true; return; }
  const rank = i => fold(i.nom).startsWith(k) ? 0 : fold(i.nom).includes(k) ? 1 : 2;
  const hits = catalog.filter(i => fold(i.nom).includes(k) || fold(i.en).includes(k) || fold(i.cat).includes(k)).sort((a, b) => rank(a) - rank(b)).slice(0, 8);
  box.replaceChildren(...hits.map(i => {
    const b = el("button", { type: "button" }, el("strong", { textContent: rn(i.nom) }),
      el("small", { textContent: [i.maison ? t("inventory.homebrew_item") : rn(i.cat), rn(i.detail)].filter(Boolean).join(", ") }));
    b.onclick = () => addItem(i);
    return el("li", {}, b);
  }));
  if (!hits.length) box.replaceChildren(el("li", { className: "muted small", textContent: editFree ? t("inventory.search_not_found_free") : t("inventory.search_not_found_official") }));
  box.hidden = false;
}
function armorHint(touched) {            // touched: the player has just put armour in or out of the bag
  const f = $("#sheet-form"), items = $$("#items .item").map(r => r.item), dex = abilityMod("DEX"), hint = $("#ac-hint");
  const said = items.some(i => i.porte);            // the sheet says what is worn (the play sheet's « Ce que je porte »): only that counts
  const G = i => catalog.length ? gearOf(i) : i;          // the catalogue's numbers when the sheet's line does not carry them
  const armor = items.find(i => i.genre === "armure" && G(i).ca && (!said || i.porte === "armure")), shield = items.find(i => i.genre === "bouclier" && (!said || i.porte === "bouclier"));
  const feats = fold(f.elements.capacites.value), cls = fold(f.elements.classe.value.trim()), owns = n => items.some(i => fold(i.nom) === fold(n));
  const parts = [];                                  // what the proposal is made of, named in the hint
  let ca;
  if (armor) {
    ca = Number(G(armor).ca) + (G(armor).dex === "oui" ? dex : G(armor).dex === "max2" ? Math.min(dex, 2) : 0);
    parts.push(rn(armor.nom).toLowerCase());
    if (/(^|\n)\s*defense\b/.test(feats)) { ca += 1; parts.push(t("sheet.defense_style")); }      // +1 while wearing armour
  } else if (cls === "barbare" && feats.includes("defense sans armure")) { ca = 10 + dex + abilityMod("CON"); parts.push(t("sheet.unarmored_defense_hint")); }
  else if (cls === "moine" && feats.includes("defense sans armure") && !shield) { ca = 10 + dex + abilityMod("SAG"); parts.push(t("sheet.unarmored_defense_hint")); }
  else ca = 10 + dex;
  if (shield && !(said && catalog.length && trained({ classe: f.elements.classe.value, capacites: f.elements.capacites.value }, shield) === false)) { ca += Number(G(shield).ca ?? 2); parts.push(rn(shield.nom).toLowerCase()); }
  for (const n of ["Anneau de protection", "Cape de protection"]) if (owns(n)) { ca += 1; parts.push(rn(n).toLowerCase()); }
  if (!armor && !shield && owns("Bracelets de défense")) { ca += 2; parts.push(t("sheet.bracers_hint")); }
  if (!parts.length) { if (touched === true && !editFree) f.elements.ca.value = ca; hint.hidden = true; return; }      // nothing worn any more: back to 10 + Dexterity
  hint.hidden = Number(f.elements.ca.value) === ca;
  hint.dataset.ca = ca;
  if (!editFree && !hint.hidden) { f.elements.ca.value = ca; hint.hidden = true; }
  const list = parts.length > 1 ? parts.slice(0, -1).join(", ") + t("misc.and_join") + parts[parts.length - 1] : parts[0];
  $("span", hint).textContent = t("sheet.armor_class_would_be", {list: list, ca: ca});
}
let options = { classes: [], especes: [], historiques: [] };
let classLevels = {}, subclassLevels = {}, classFeatures = {}, featAbilities = {}, adventureList = [];
const subclassTag = (name, d) => ` (${name}${d.srd || d.livre ? "" : ", à vérifier dans le livre"}) : `;
async function loadOptions() {
  options = await (await fetch("/static/options.json")).json();
  classLevels = (await (await fetch("/static/class_levels.json")).json()).classes;
  subclassLevels = (await (await fetch("/static/subclass_levels.json")).json()).sous_classes;
  try { featAbilities = (await (await fetch("/static/feat_abilities.json")).json()).dons; } catch { featAbilities = {}; }
  try { classFeatures = (await (await fetch("/static/class_features.json")).json()).classes; } catch { classFeatures = {}; }
  for (const [id, list] of [["classes", options.classes], ["especes", options.especes], ["historiques", options.historiques]])
    $("#" + id).replaceChildren(...list.map(o => el("option", { value: o.nom })));
  $("#dons").replaceChildren(...(options.dons || []).flatMap(g => g.noms.map(n => el("option", { value: n, label: g.groupe }))),
    ...(options.options_classe || []).flatMap(g => g.options.map(([n]) => el("option", { value: n, label: g.groupe }))));
  classHint();
}
const NL = String.fromCharCode(10);
// ---- campaigns: the same table and characters from one evening to the next ----
let campaigns = [];
async function loadCampaigns() {
  try { const r = await fetch("/api/campaigns"); campaigns = r.ok ? await r.json() : []; } catch { campaigns = []; }
  const sel = $("#campaign"), keep = sel.value;
  sel.replaceChildren(el("option", { value: "", textContent: t("campaign.single_game") }),
    ...campaigns.map(c => el("option", { value: c.id, textContent: `${c.nom} (${c.seances.length ? tn("campaign.sessions_played", c.seances.length) : t("campaign.not_played_yet_lower")})` })),
    el("option", { value: "+", textContent: t("campaign.new_campaign") }));
  sel.value = [...sel.options].some(o => o.value === keep) ? keep : "";
  renderCampaign();
}
/* The games one can take up, as cards: the name, the adventure, when it was last played and by whom, where it stopped. */
function campaignCards() {
  const sel = $("#campaign"), day = d => new Date(d.replace(" ", "T")).toLocaleDateString(L10N.lang === "en" ? "en-GB" : "fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const card = (value, title, lines, extra = []) => {
    const b = el("button", { type: "button", className: "camp-card" + (sel.value === value ? " on" : ""), role: "radio" }, el("b", { textContent: title }), ...lines.filter(Boolean).map(t => el("small", { textContent: t })), ...extra);
    b.dataset.id = value; b.setAttribute("aria-checked", String(sel.value === value));
    b.onclick = () => { sel.value = value; renderCampaign(); if (value === "+") $("#campaign-name").select(); };
    return b;
  };
  const erase = c => {            // asked twice; the file is put aside on the server, not destroyed
    const b = el("button", { type: "button", className: "camp-erase", textContent: t("misc.erase"), title: t("campaign.erase_from_list", {name: c.nom}) });
    b.onclick = async () => {
      if (!confirm(tn("campaign.erase_game_ask", c.seances.length, {name: c.nom}))) return;
      const r = await fetch("/api/campaigns/" + c.id, { method: "DELETE" }).catch(() => null);
      if (!r?.ok) return void ($("#campaign-note").textContent = r?.status === 409 ? t("campaign.game_in_progress") : t("campaign.erase_failed"));
      if (sel.value === c.id) sel.value = "";
      await loadCampaigns();
    };
    return b;
  };
  $("#campaign-list").replaceChildren(
    ...campaigns.map(c => {
      const last = c.seances[c.seances.length - 1], adv = adventureList.find(a => a.id === c.aventure), who = last?.joueurs || [];
      return el("div", { className: "camp-slot" }, erase(c), card(c.id, c.nom, [adv ? adv.title : "", last ? tn("campaign.sessions_last_date_display", c.seances.length, {date: day(last.date)}) : t("campaign.not_yet_played"),
        c.a_rattraper ? t("campaign.unclosed_session") : last?.ou_on_en_est || ""],
        who.length ? [el("span", { className: "camp-cast" }, ...who.map(p => el("span", { className: "camp-who", title: [rn(p.classe), rn(p.espece), p.niveau && t("sheet.level_label", {level: p.niveau})].filter(Boolean).join(", ") },
          el("img", { alt: "", src: ART + (p.portrait || "tok_inconnu.jpg") }), el("span", {}, el("b", { textContent: p.nom }), ...(p.joueur ? [el("small", { textContent: p.joueur })] : [])))))] : []));
    }),
    card("", t("campaign.single_game_title"), [t("campaign.no_memory")]),
    card("+", t("campaign.new_campaign_title"), [t("campaign.journal_each_session")]));
}
/* The adventures as cards. The advised party is a suggestion: the GM scales the fights to who really sits down. */
const span = (r, one, many) => !Array.isArray(r) ? "" : r[0] === r[1] ? `${r[0]} ${r[0] > 1 ? many : one}` : `${r[0]} à ${r[1]} ${many}`;
/* Where an adventure stands on the shelves: its game, or the story it is a chapter of, or the stories told in one evening. */
function shelfOf(a) {
  if (a.jeu) return { key: "jeu:" + a.jeu.id, name: a.jeu.nom, short: a.title, jeu: a.jeu.id };
  const m = /^(.+?), (?:chapitre|chapter) (\d+)\s*:\s*(.+)$/i.exec(a.title || "");
  return m ? { key: m[1], name: m[1], num: m[2], short: m[3] } : { key: "", name: t("start.one_evening"), short: a.title };
}
const partyGame = () => { const g = [...new Set(characters.filter(c => device.seat.includes(c.id)).map(c => c.jeu || ""))]; return g.length === 1 ? g[0] : null; };
/* Who sits down says which game is played: the adventure follows, unless a campaign already holds it. */
const lastAdv = {};
function followParty() {
  const sel = $("#adventure"), g = partyGame(), now = adventureList.find(x => x.id === sel.value);
  if (g === null || !now || sel.disabled || (now.jeu?.id || "") === g) return;
  const open = [...sel.options].filter(o => !o.disabled && (adventureList.find(x => x.id === o.value)?.jeu?.id || "") === g);
  const next = open.find(o => o.value === lastAdv[g]) || open[0];          // the adventure last chosen for this game, if there is one
  if (next) { sel.value = next.value; nameCampaign(); }
}
let advPicked = false;          // until a poster is tapped, the adventure shown is one for the game of who sits here
function adventureCards() {
  if (!advPicked && !state.started) followParty();
  { const before = device.seat.length; fitSeats(); if (device.seat.length !== before) renderSeat(); }
  const sel = $("#adventure"), g = partyGame(), shelves = new Map();
  for (const o of sel.options) {
    const a = adventureList.find(x => x.id === o.value) || { title: o.textContent }, s = shelfOf(a);
    if (!shelves.has(s.key)) shelves.set(s.key, { ...s, list: [] });
    shelves.get(s.key).list.push({ o, a, s });
  }
  const facts = (a, f = a.fiche || {}) => [f.duree, (!Array.isArray(f.joueurs) ? "" : f.joueurs[0] === f.joueurs[1] ? tn("campaign.players_n", f.joueurs[0]) : t("campaign.players_range", {lo: f.joueurs[0], hi: f.joueurs[1]})), !a.jeu && f.niveaux && (f.niveaux[0] === f.niveaux[1] ? t("campaign.level_n", {level: f.niveaux[0]}) : t("campaign.levels_range", {lo: f.niveaux[0], hi: f.niveaux[1]})), ...(f.ambiance || [])].filter(Boolean);
  const rows = [...shelves.values()].map((s, i) => ({ ...s, hue: i % 5 })).sort((x, y) => g === null ? 0 : ((y.jeu || "") === g) - ((x.jeu || "") === g));          // the party's own game comes first
  for (const s of rows) s.list.sort((x, y) => (Number(x.s.num) || 0) - (Number(y.s.num) || 0));
  const keep = Object.fromEntries($$("#adventure-list .shelf-row").map(r => [r.dataset.key, r.scrollLeft]));
  $("#adventure-list").replaceChildren(...rows.map(s => el("section", { className: "shelf hue" + s.hue + (g !== null && (s.jeu || "") !== g ? " far" : "") },
    el("h3", { textContent: s.name }),
    (() => { const row = el("div", { className: "shelf-row" }, ...s.list.map(({ o, a, s: at }) => {
      const f = a.fiche || {}, on = sel.value === o.value;
      const b = el("button", { type: "button", className: "adv-card" + (on ? " on" : ""), role: "radio", disabled: o.disabled || sel.disabled && !on, title: a.title || o.textContent },
        ...(f.image ? [Object.assign(el("img", { src: ART + f.image, alt: "", loading: "lazy" }), { style: f.cadrage ? `object-position: ${f.cadrage}` : "" })] : []),
        ...(at.num ? [el("i", { className: "adv-num", textContent: at.num })] : []), el("b", { textContent: at.short || o.textContent }));
      b.dataset.id = o.value; b.setAttribute("aria-checked", String(on));
      b.onclick = () => { advPicked = true; sel.value = o.value; lastAdv[a.jeu?.id || ""] = o.value; fitSeats(); renderSeat(); adventureCards(); nameCampaign(); };
      return b;
    })); row.dataset.key = s.key; return row; })())));
  for (const r of $$("#adventure-list .shelf-row")) { if (r.dataset.key in keep) r.scrollLeft = keep[r.dataset.key]; else { const on = $(".adv-card.on", r); if (on) r.scrollLeft = on.offsetLeft - r.clientWidth / 2 + on.offsetWidth / 2; } }
  {          // the adventure chosen, told large above everything
    const a = adventureList.find(x => x.id === sel.value) || {}, f = a.fiche || {}, at = shelfOf(a), row = rows.find(s => s.key === at.key);
    const hero = $("#start-hero"), art = f.image ? `url("${ART + f.image}")` : "none";
    hero.className = "hue" + (row ? row.hue : 0);
    if (hero.dataset.id !== (a.id || "")) { hero.dataset.id = a.id || ""; $("#hero-art").style.backgroundImage = art; $("#hero-art").style.backgroundPosition = f.cadrage || ""; $("#start-panel").style.setProperty("--cover", art); $("#hero-text").animate?.([{ opacity: 0, transform: "translateY(10px)" }, { opacity: 1, transform: "none" }], { duration: 380, easing: "ease-out" }); }
    $("#hero-kicker").textContent = [at.name, at.num && t("start.chapter_n", {n: at.num})].filter(Boolean).join(" \u00b7 ");
    $("#hero-title").textContent = a.id ? at.short || "" : "";
    $("#hero-hook").textContent = f.accroche || "";
    $("#hero-facts").replaceChildren(...facts(a).map(x => el("span", { textContent: x })));
  }
  // the party sitting at the table, set against what the chosen adventure advises
  const chosen = adventureList.find(x => x.id === sel.value) || {}, f = chosen.fiche || {}, party = characters.filter(c => device.seat.includes(c.id) || device.taken.includes(c.nom));
  const strangers = party.filter(c => (c.jeu || "") !== (chosen.jeu?.id || ""));          // a sheet made for another game than the adventure's
  if (strangers.length) { $("#party-note").classList.add("off"); return void ($("#party-note").textContent = t("games.wrong_sheets", {names: strangers.map(c => c.nom).join(", "), game: chosen.jeu?.nom || t("games.this_table")})); }
  const note = $("#party-note"), levels = party.map(c => +c.niveau || 1), lo = Math.min(...levels), hi = Math.max(...levels);
  note.classList.remove("off");
  if (characters.length && !characters.some(fitsTable)) { note.classList.add("off"); return void (note.textContent = t("games.no_hero", {game: chosen.jeu?.nom || t("games.dnd")})); }
  if (chosen.jeu) return void (note.textContent = "");          // another game counts no levels
  if (!party.length || !f.joueurs || !f.niveaux) return void (note.textContent = f.joueurs ? t("campaign.advice_disclaimer") : "");
  const who = (lo === hi ? tn("campaign.party_level", party.length, {level: lo}) : tn("campaign.party_levels", party.length, {lo, hi}));
  const few = party.length < f.joueurs[0], many = party.length > f.joueurs[1], low = lo < f.niveaux[0], high = hi > f.niveaux[1];
  const why = [few && t("campaign.advice_too_few_players"), many && t("campaign.advice_too_many_players"), low && t("campaign.advice_level_too_low"), high && t("campaign.advice_level_too_high")].filter(Boolean);
  note.classList.toggle("off", why.length > 0);
  note.textContent = why.length ? t("campaign.party_mismatch", {party: who, reasons: why.join(t("misc.and_join"))}) : t("campaign.party_matches", {party: who});
}
/* A new campaign gets a name of its own at once, from the adventure chosen: the player changes it only if they wish. */
function nameCampaign() {
  const box = $("#campaign-name");
  if ($("#campaign").value !== "+" || (box.value && box.value !== box.dataset.auto)) return;          // a name typed by hand is kept
  const title = (adventureList.find(a => a.id === $("#adventure").value) || {}).title || t("campaign.new_adventure_default_title");
  const base = title.split(/, chapitre| : /)[0].trim().slice(0, 54), taken = campaigns.map(c => fold(c.nom));
  let name = base;
  for (let n = 2; taken.includes(fold(name)); n++) name = `${base} ${n}`;
  box.value = box.dataset.auto = name;
}
function renderCampaign() {
  const v = $("#campaign").value, c = campaigns.find(x => x.id === v);
  $("#campaign-name-box").hidden = v !== "+";
  campaignCards();
  const next = c ? adventureList.filter(a => (a.suite_de || []).includes(c.aventure)) : [];          // a campaign goes on with its adventure, or with the chapter that follows it
  for (const o of $("#adventure").options) o.disabled = !!c && o.value !== c.aventure && !next.some(a => a.id === o.value);
  $("#adventure").disabled = !!c && !next.length;
  if (c && [...$("#adventure").options].some(o => o.value === c.aventure) && (renderCampaign.last !== v || $("#adventure").selectedOptions[0]?.disabled)) $("#adventure").value = c.aventure;
  renderCampaign.last = v;
  adventureCards();
  nameCampaign();
  $("#campaign-note").textContent = v === "" ? t("campaign.gm_will_forget")
    : v === "+" ? t("campaign.journal_at_session_end")
    : c.a_rattraper ? t("campaign.journal_at_startup")
    : c.seances.length ? t("campaign.session_n", {n: c.seances.length + 1, status: c.seances[c.seances.length - 1].ou_on_en_est || ""}) : t("campaign.first_session");
  if (next.length) $("#campaign-note").textContent += t("campaign.next_chapter_hint", {chapters: next.map(a => a.title).join(", ")});
  $("#start").textContent = c && c.seances.length ? t("campaign.resume") : t("campaign.start_game");
  $("#journal").hidden = !(c && c.seances.length);
  $("#journal-body").replaceChildren(...(c ? [...c.seances].reverse().map((s, i) => el("article", {},
    el("h3", { textContent: t("campaign.session_heading", {n: c.seances.length - i, date: new Date(s.date.replace(" ", "T")).toLocaleDateString(L10N.lang === "en" ? "en-GB" : "fr-FR", { day: "numeric", month: "long", year: "numeric" }), title: s.titre ? t("campaign.session_title_suffix", {title: s.titre}) : ""}) }),
    el("p", { textContent: s.resume || "" }),
    ...((s.fils_ouverts || []).length ? [el("p", { className: "muted", textContent: t("campaign.open_threads", {threads: s.fils_ouverts.join(" ; ")}) })] : []))) : []));
}
function addFeat() {
  const pick = $("#feat-pick"), name = pick.value.trim(), box = $("#sheet-form").elements.capacites;
  if (!name) return;
  const choice = (options.options_classe || []).flatMap(g => g.options.map(([n, effect]) => ({ n, effect, groupe: g.groupe }))).find(o => fold(o.n) === fold(name));
  const group = choice?.groupe || (options.dons || []).find(g => g.noms.some(n => fold(n) === fold(name)))?.groupe;
  const lines = box.value.split(NL).map(l => l.trim()).filter(Boolean);
  if (!lines.some(l => fold(l).startsWith(fold(name)))) lines.push((group ? `${name} (${group.toLowerCase()})` : name) + (choice ? ` : ${choice.effect}` : ""));
  box.value = lines.join(NL);
  pick.value = "";
  armorHint(); classHint();
  renderFeatureCards();
}
// feats that give spells from outside the character's class
const SPELL_FEATS = [["initie a la magie", t("spells.feat_note_magic_initiate")],
  ["touche par les fees", t("spells.feat_note_fey_touched")],
  ["touche par l'ombre", t("spells.feat_note_shadow_touched")],
  ["lanceur de rituels", t("spells.feat_note_ritual_caster")],
  ["secrets magiques", t("spells.feat_note_magical_secrets")]];
function spellFeats() {
  const feats = fold($("#sheet-form").elements.capacites.value).replace(/’/g, "'");
  return SPELL_FEATS.filter(([k]) => feats.includes(k)).map(([, text]) => text);
}
function spellNote() {
  const notes = spellFeats(), f = $("#sheet-form"), note = $("#spell-note");
  note.hidden = !notes.length;
  note.textContent = notes.join(" ") + (notes.length ? t("spells.search_all_classes")
    + (f.elements.sort_carac.value ? "" : t("spells.choose_casting_ability")) : "");
}
/* ---- Numbers that follow from the rest of the sheet ----
   A field that still holds its computed value follows along when an ability, the level or a skill changes.
   A field the player set by hand is left alone: the difference is offered in a hint with one button. */
const CALC_LABEL = { initiative: t("sheet.calc_initiative"), perception_passive: t("sheet.calc_passive_perception"), pv_max: t("sheet.calc_hit_points"), vitesse: t("sheet.calc_speed") };
const CALC_DEFAULT = { initiative: 0, perception_passive: 10, pv_max: 10, vitesse: 9 };
let calcPrev = {};
// hit points gained at every level besides the hit die and Constitution: the Tough feat, a dwarf, a draconic sorcerer
function hpExtra() {
  const f = $("#sheet-form"), tough = fold(f.elements.capacites.value).split(NL).some(l => l.trim().startsWith("robuste"));
  return (tough ? 2 : 0) + (fold(f.elements.espece.value) === "nain" ? 1 : 0) + (fold(f.elements.sous_classe.value) === "sorcellerie draconique" ? 1 : 0);
}
function computed() {
  const f = $("#sheet-form"), caps = fold(f.elements.capacites.value), prof = Number(f.elements.maitrise.value) || 2;
  const level = Math.min(20, Math.max(1, Number(f.elements.niveau.value) || 1)), con = abilityMod("CON");
  const cls = options.classes.find(c => fold(c.nom) === fold(f.elements.classe.value.trim()));
  const species = (options.especes || []).find(s => fold(s.nom) === fold(f.elements.espece.value.trim()));
  const perception = Number($('#skills button[data-skill="Perception"]')?.dataset.level || 0);
  const hasLine = k => caps.split(NL).some(l => l.trim().startsWith(k));
  const out = { initiative: abilityMod("DEX") + (hasLine("vigilant") ? prof : 0), perception_passive: 10 + abilityMod("SAG") + prof * perception };
  if (species) out.vitesse = species.vitesse;
  if (cls) {                  // full hit die at level 1, the average afterwards, as the 2024 rules give by default
    const extra = hpExtra();
    out.pv_max = Math.max(level, cls.de_vie + con + (level - 1) * (cls.de_vie / 2 + 1 + con) + extra * level);
    out.pv_range = [Math.max(level, cls.de_vie + con + (level - 1) * (1 + con) + extra * level), cls.de_vie + con + (level - 1) * (cls.de_vie + con) + extra * level];
  }
  return out;
}
function weaponRows() {      // attack lines that carry the name of a weapon of the list: their bonus and damage follow the abilities
  return $$("#attacks .attack").map(row => {
    const [name, bonus, dmg] = $$("input", row), item = catalog.find(i => i.genre === "arme" && fold(i.nom) === fold(name.value.trim()));
    return item ? { row, bonus, dmg, want: weaponAttack(item) } : null;
  }).filter(Boolean);
}
function calc(loading) {
  const f = $("#sheet-form"), now = computed(), gaps = [];
  for (const k of Object.keys(CALC_LABEL)) {
    if (now[k] === undefined) continue;
    const field = f.elements[k], value = Number(field.value);
    const follows = !loading && (calcPrev[k] === undefined ? value === CALC_DEFAULT[k] : value === calcPrev[k]);
    if (follows) field.value = now[k];
    else if (value !== now[k] && !(k === "pv_max" && value >= now.pv_range[0] && value <= now.pv_range[1])) gaps.push([k, now[k]]);      // hit points rolled by the player are fine
  }
  const rows = weaponRows();
  for (const r of rows) {
    const auto = r.row.dataset.auto, mine = r.bonus.value.trim() + "|" + r.dmg.value.trim(), want = r.want.bonus + "|" + r.want.degats;
    if (!loading && (auto === mine || mine === "|")) { r.bonus.value = r.want.bonus; r.dmg.value = r.want.degats; }
    else if (mine !== want) gaps.push([r, r.want]);
    r.row.dataset.auto = want;
  }
  calcPrev = now;
  const hint = $("#calc-hint");
  hint.hidden = !gaps.length;
  hint.gaps = gaps;
  if (!editFree && gaps.length && !calc.busy) { calc.busy = true; try { applyCalc(); } finally { calc.busy = false; } return; }      // nothing to accept by hand: the sheet follows the rules
  $("span", hint).textContent = t("sheet.according_to_rest_of_sheet") + gaps.map(([k, v]) => typeof k === "string"
    ? `${CALC_LABEL[k]} ${k === "initiative" ? signed(v) : k === "vitesse" ? L10N.len(v) : v}`
    : `${$("input", k.row).value.trim()} ${v.bonus} (${v.degats})`).join(", ") + ".";
}
function applyCalc() {
  const f = $("#sheet-form");
  for (const [k, v] of $("#calc-hint").gaps || []) {
    if (typeof k === "string") f.elements[k].value = v;
    else { k.bonus.value = v.bonus; k.dmg.value = v.degats; }
  }
  calc(true);
}

/* ---- Quick character: a complete, playable sheet from a name, a class and a species ---- */
let quick = null;
async function openQuick() {
  quick = quick || await (await fetch("/static/quickstart.json")).json();
  const d = $("#quick"), f = $("#quick-form");
  f.elements.classe.replaceChildren(...Object.keys(quick.classes).map(n => el("option", { textContent: rn(n), value: n })));
  f.elements.espece.replaceChildren(...(options.especes || []).map(s => el("option", { textContent: rn(s.nom), value: s.nom, selected: s.nom === t("page.index.humain") })));
  f.elements.niveau.value = Math.max(1, ...characters.map(c => Number(c.niveau) || 1));
  f.elements.nom.value = ""; f.elements.joueur.value = "";
  d.showModal();
}
function randomName() {
  const used = characters.map(c => c.nom), free = quick.noms.filter(n => !used.includes(n));
  return (free.length ? free : quick.noms)[Math.floor(Math.random() * (free.length || quick.noms.length))];
}
function quickSheet({ nom, joueur, classe, espece, niveau }) {
  const q = quick.classes[classe], f = $("#sheet-form"), kind = fold(classe).replace(/[^a-z]/g, "");
  const taken = characters.map(c => c.portrait), mine = portraits.filter(p => fold(p).includes(kind.slice(0, 6)));
  const face = mine.find(p => !taken.includes(p)) || mine[0] || portraits.find(p => !taken.includes(p)) || portraits[0];
  fillSheet({ nom, joueur, niveau, classe, espece, historique: q.historique, portrait: face, ca: 10, pv_max: 10, vitesse: 9, maitrise: 2 });
  q.ordre.forEach((k, i) => { f.elements["car_" + k].value = quick.valeurs[i] + (i === 0 ? 2 : i === 1 ? 1 : 0); });      // +2 and +1 from the background
  updateMods();
  for (const b of $$("#skills button")) b.dataset.level = q.competences.includes(b.dataset.skill) ? 1 : 0;
  applyClass();
  const box = f.elements.capacites;
  for (const n of q.dons || []) { $("#feat-pick").value = n; addFeat(); }
  box.value = [box.value, `Historique ${q.historique} : +2 et +1 aux deux premières caractéristiques, déjà comptés`].filter(Boolean).join(NL);
  for (const n of q.objets) { const it = catalog.find(i => i.nom === n); if (it) addItem(it); }
  const level = Number(niveau) || 1;
  for (const n of q.sorts) { const s = grimoire.find(x => x.nom === n); if (s && (s.niveau === 0 || classFacts()?.slots || level >= 1)) addSpell(s); }
  applyClass();
  armorHint();
  if (!$("#ac-hint").hidden) f.elements.ca.value = $("#ac-hint").dataset.ca;
  armorHint();
  calc(); applyCalc();
  f.elements.po.value = 15; f.elements.train_de_vie.value = t("page.index.modeste_1_po_par_jour");
  f.elements.notes.value = t("sheet.quick_gen_note");
}
// what the chosen class gives: saving throws, casting ability, spell numbers, proficiency bonus for the level
function classFacts() {
  const f = $("#sheet-form"), cls = options.classes.find(c => fold(c.nom) === fold(f.elements.classe.value.trim()));
  if (!cls) return null;
  const prof = 2 + Math.floor((Math.min(20, Math.max(1, Number(f.elements.niveau.value) || 1)) - 1) / 4);
  const ability = cls.incantation || (spellFeats().length ? f.elements.sort_carac.value : "");      // a feat's spells use the ability the player picked
  const dd = ability ? 8 + prof + abilityMod(ability) : null;
  const level = Math.min(20, Math.max(1, Number(f.elements.niveau.value) || 1)), rows = classLevels[cls.nom];
  let lines = [], slots = null;
  if (rows) {                                // every feature gained so far; an upgraded one ("deux utilisations") replaces its earlier form
    const feats = [], base = x => x.replace(/ \(.*\)$/, "");
    for (let l = 1; l <= level; l++) for (const x of rows[l].capacites) {
      const i = feats.findIndex(y => base(y) === base(x));
      if (i >= 0) feats[i] = x; else feats.push(x);
    }
    lines = [`${cls.nom} niveau ${level} : ${feats.join(", ")}`, ...(rows[level].ressources ? [`Ressources de ${cls.nom} : ${rows[level].ressources}`] : [])];
    if (Object.keys(rows[20].emplacements).length) slots = rows[level].emplacements;
  }
  const sub = Object.entries(subclassLevels).find(([n, d]) => fold(n) === fold(f.elements.sous_classe.value.trim()) && d.classe === cls.nom);
  if (sub) for (let l = 1; l <= level; l++) for (const [n, effect] of sub[1].niveaux[l] || []) lines.push(n + subclassTag(...sub) + effect);
  return { cls, prof, dd, ability, lines, slots, count: lines.length ? lines[0].split(" : ")[1].split(", ").length : 0 };
}
// a line written by the class proposal (class features, resources, subclass features): replaced as a block, never the player's own text
const managedLine = l => options.classes.some(c => l.startsWith(c.nom + " niveau ") || l.startsWith(`Ressources de ${c.nom} : `))
  || Object.entries(subclassLevels).some(([n, d]) => l.includes(subclassTag(n, d)) || l.includes(` (${n}, à vérifier dans le livre) : `));
const sheetLines = () => $("#sheet-form").elements.capacites.value.split(NL).map(l => l.trim()).filter(Boolean);
function classHint() {
  const f = $("#sheet-form"), facts = classFacts(), hint = $("#class-hint");
  spellNote();
  $("#sous-classes").replaceChildren(...(facts?.cls.sous_classes || []).map(o => el("option", { value: o.nom })));
  if (!facts) { hint.hidden = true; return; }
  const { cls, prof, dd, ability, lines, slots, count } = facts, name = k => ABILITIES.find(a => a[0] === k)[1], have = sheetLines();
  const same = lines.every(l => have.includes(l)) && !have.some(l => managedLine(l) && !lines.includes(l)) && (!slots || [1, 2, 3, 4, 5, 6, 7, 8, 9].every(n => Number(f.elements["slot_" + n].value || 0) === (slots[n] || 0)))
    && ABILITIES.every(([k]) => f.elements["save_" + k].checked === cls.sauvegardes.includes(k)) && Number(f.elements.maitrise.value) === prof
    && (!cls.incantation || f.elements.sort_carac.value === cls.incantation) && (!dd || (Number(f.elements.sort_dd.value) === dd && Number(f.elements.sort_attaque.value) === dd - 8));
  hint.hidden = same;
  $("span", hint).textContent = t("sheet.class_hint_head", {cls: rn(cls.nom), level: f.elements.niveau.value || 1, prof: signed(prof), saves: cls.sauvegardes.map(x => rn(name(x))).join(t("misc.and_join"))}) +
    (dd ? t("sheet.class_hint_spells", {ability: rn(name(ability)), dc: dd, attack: signed(dd - 8)}) : "") + t("sheet.class_hint_hit_die", {die: cls.de_vie}) +
    (count ? tn("sheet.class_hint_features", count) : "") + (slots ? t("sheet.class_hint_slots") : "") + ".";
}
function applyClass() {
  const f = $("#sheet-form"), facts = classFacts();
  if (!facts) return;
  for (const [k] of ABILITIES) f.elements["save_" + k].checked = facts.cls.sauvegardes.includes(k);
  f.elements.maitrise.value = facts.prof;
  if (facts.cls.incantation) f.elements.sort_carac.value = facts.cls.incantation;
  if (facts.dd) { f.elements.sort_dd.value = facts.dd; f.elements.sort_attaque.value = facts.dd - 8; }
  if (facts.lines.length) {                  // the class lines are replaced as a block; everything the player wrote stays
    const mine = sheetLines().filter(l => !managedLine(l));
    f.elements.capacites.value = [...facts.lines, ...mine].join(NL);
  }
  if (facts.slots) for (let n = 1; n <= 9; n++) f.elements["slot_" + n].value = facts.slots[n] || 0;
  armorHint();
  classHint(); searchSpells();
  calc();
  renderFeatureCards();
}
/* ---- Progression path: what each level of the class brings, from 1 to 20 ----
   One row per level along a rail: past levels ticked, the current one lit, the next ones readable.
   A diamond marks a level where the player chooses something. Subclasses run side by side until one is chosen. */
const profAt = l => 2 + Math.floor((l - 1) / 4);
const resMap = s => Object.fromEntries(String(s || "").split(", ").map(x => x.split(" : ")).filter(x => x.length === 2));
const CHOICES = { "Sous-classe": t("levelup.choice_subclass_desc"),
  "Amélioration de caractéristique": t("levelup.choice_asi_desc"),
  "Faveur épique": t("levelup.choice_boon_desc") };
function pathLevels(className) {
  const rows = classLevels[className];
  if (!rows) return [];
  const told = classFeatures[className] || {}, seen = new Set(), base = x => x.replace(/ \(.*\)$/, "");
  return Array.from({ length: 20 }, (_, i) => {
    const l = i + 1, row = rows[l], before = rows[l - 1], feats = [], chips = [];
    let lanes = false;
    for (const name of row.capacites) {
      if (name === "Capacité de sous-classe") { lanes = true; continue; }
      if (name === "Sous-classe") lanes = true;
      const first = !seen.has(base(name));
      seen.add(base(name));
      feats.push({ name, choice: name in CHOICES, effect: CHOICES[name] || told[`${name}@${l}`] || told[name] || (first ? told[base(name)] : "") || "" });
    }
    if (l > 1 && profAt(l) !== profAt(l - 1)) chips.push([t("levelup.proficiency_bonus"), signed(profAt(l))]);
    const res = resMap(row.ressources), old = resMap(before?.ressources);
    for (const [k, v] of Object.entries(res)) if (l > 1 && old[k] !== v) chips.push([k[0].toUpperCase() + k.slice(1), v, old[k]]);
    const slots = row.emplacements || {}, was = before?.emplacements || {};
    for (const n of Object.keys(slots)) if (l > 1 && slots[n] !== was[n])
      chips.push([was[n] ? t("levelup.slots_of_level", {level: n}) : t("levelup.spells_of_level", {level: n}), was[n] ? String(slots[n]) : tn("levelup.slots_n", slots[n]), was[n], !was[n]]);
    return { l, feats, chips, lanes };
  });
}
function renderPath(c, pick, climb) {
  const cls = options.classes.find(x => fold(x.nom) === fold(c.classe || ""));
  const d = $("#way"), list = $("#way-levels"), level = Math.min(20, Math.max(1, Number(c.niveau) || 1));
  $("#way-title").textContent = c.nom ? t("levelup.path_title", {name: c.nom}) : t("page.index.progression");
  $("#way-face").hidden = !c.portrait;
  if (c.portrait) $("#way-face").src = ART + c.portrait;
  if (!cls || !classLevels[cls.nom]) {
    $("#way-sub").textContent = t("levelup.choose_class_first");
    $("#way-note").textContent = ""; $("#way-compare-box").hidden = true;
    list.replaceChildren();
    return;
  }
  const subs = cls.sous_classes || [], mine = subs.find(s => fold(s.nom) === fold(c.sous_classe || ""));
  const custom = !mine && (c.sous_classe || "").trim() ? { nom: c.sous_classe.trim() } : null;       // a subclass of the table's own, or from another book
  const chosen = mine || custom;
  $("#way-sub").textContent = [rn(cls.nom), chosen?.nom ? rn(chosen.nom) : null, t("sheet.level_label", {level})].filter(Boolean).join(", ");
  $("#way-note").textContent = t("levelup.hp_per_level_note", {avg: cls.de_vie / 2 + 1, die: cls.de_vie});
  $("#way-compare-box").hidden = !chosen || subs.length < 2;
  const compare = !chosen || $("#way-compare").checked;
  const shown = compare ? [...subs, ...(custom ? [custom] : [])] : [chosen];
  const lane = (s, l, fork) => {
    const data = Object.entries(subclassLevels).find(([n, x]) => fold(n) === fold(s.nom) && x.classe === cls.nom)?.[1], feats = data?.niveaux[l] || [];
    const is = chosen && fold(chosen.nom) === fold(s.nom);
    const box = el("section", { className: "lane" + (is ? " mine" : "") + (data ? "" : " unknown") },
      el("h4", {}, rn(s.nom), ...(is ? [el("small", { textContent: t("levelup.chosen") })] : [])),
      ...(data ? feats.map(([n, effect]) => el("p", {}, el("strong", { textContent: rn(n) }), el("span", { textContent: rn(effect) })))
        : [el("p", { className: "muted", textContent: fork ? t("levelup.detail_in_book") : t("levelup.ability_in_book") })]),
      ...(data && !data.srd && !data.livre && fork ? [el("p", { className: "muted small", textContent: t("levelup.noted_from_memory_check_book") })] : []));
    if (pick && fork && !is) box.append(el("button", { type: "button", textContent: t("levelup.choose_this_path"), onclick: () => pick(s.nom) }));
    return box;
  };
  list.replaceChildren(...pathLevels(cls.nom).map(r => {
    const when = r.l < level ? "past" : r.l === level ? "now" : "next", choice = r.feats.some(f => f.choice);
    const fork = r.feats.some(f => f.name === "Sous-classe");
    return el("li", { className: `lvl ${when}` + (choice ? " choice" : "") },
      el("div", { className: "node", ariaLabel: t("levelup.level_n", {level: r.l}) + (when === "past" ? t("levelup.acquired_comma") : when === "now" ? t("levelup.current_level_comma") : "") }, el("b", { textContent: r.l })),
      el("div", { className: "gains" },
        ...(when === "now" ? [el("p", { className: "here", textContent: t("levelup.current_level_title") })] : r.l === level + 1 ? [el("p", { className: "here soon" }, t("levelup.next_level"),
          ...(climb ? [el("button", { type: "button", className: "primary", textContent: t("levelup.level_up_button", {level: r.l}), onclick: () => { $("#way").close(); climb(); } })] : []))] : []),
        ...(r.feats.length ? [el("div", { className: "feats" }, ...r.feats.map(f => el("article", { className: "feat" + (f.choice ? " pick" : "") },
          el("strong", { textContent: f.choice ? t("levelup.choice_of", {what: rn(f.name)[0].toLowerCase() + rn(f.name).slice(1)}) : rn(f.name) }), ...(f.effect ? [el("span", { textContent: rn(f.effect) })] : []))))] : []),
        ...(r.lanes && shown.length ? [el("div", { className: "lanes", style: `--lanes:${shown.length}` }, ...shown.map(s => lane(s, r.l, fork)))] : []),
        ...(r.chips.length ? [el("p", { className: "chips" }, ...r.chips.map(([k, v, old, fresh]) =>
          el("span", { className: fresh ? "fresh" : "" }, t("levelup.chip_label", {name: rn(k)}), el("b", { textContent: v }), ...(old ? [el("small", { textContent: t("levelup.instead_of", {old}) })] : []))))] : []),
        ...(!r.feats.length && !r.lanes && !r.chips.length ? [el("p", { className: "muted small", textContent: t("levelup.hp_only") })] : [])));
  }));
  d.pathOf = c; d.pathPick = pick; d.pathClimb = climb;
}
function openPath(c, pick, climb) {
  $("#way-compare").checked = false;
  renderPath(c, pick, climb);
  const d = $("#way");
  if (!d.open) d.showModal();
  ($("#way-levels .now") || $("#way-levels li"))?.scrollIntoView({ block: "center" });
}
/* ---- Level up, by milestones: the GM grants a level to the party, each player takes it on their own screen ----
   Hit points (the average or a roll), what the level brings by itself, then the choices: subclass, ability scores or a feat, new spells.
   The sheet is rewritten through the same form as a hand edit, so every number that follows from the level follows. */
const owed = c => !c.jeu && state.started && Number(state.niveau) > (Number(c.niveau) || 1) && (Number(c.niveau) || 1) < 20;
let lv = null;
const generalFeat = name => (options.dons || []).some(g => g.groupe === "Don général" && g.noms.some(n => fold(n) === fold(name.trim()) && fold(n) !== "amelioration de caracteristique"));
function openLevelUp(c) {
  const cls = options.classes.find(x => fold(x.nom) === fold(c.classe || "")), from = Math.min(20, Math.max(1, Number(c.niveau) || 1));
  const d = $("#levelup");
  $("#levelup-face").hidden = !c.portrait;
  if (c.portrait) $("#levelup-face").src = ART + c.portrait;
  $("#levelup-status").textContent = "";
  if (!cls || !classLevels[cls.nom] || from >= 20) {
    lv = null;
    $("#levelup-title").textContent = t("levelup.title");
    $("#levelup-sub").textContent = from >= 20 ? t("levelup.already_max_level", {name: c.nom}) : t("levelup.class_not_found");
    $("#levelup-body").replaceChildren(); $("#levelup-ok").hidden = true;
    if (!d.open) d.showModal();
    return;
  }
  const to = from + 1, row = pathLevels(cls.nom)[to - 1], subs = cls.sous_classes || [];
  const con = c.modificateurs?.CON ?? Math.floor(((c.caracteristiques?.CON ?? 10) - 10) / 2);
  const fork = row.feats.some(f => f.name === "Sous-classe") && !(c.sous_classe || "").trim();
  const res = resMap(classLevels[cls.nom][to].ressources), was = resMap(classLevels[cls.nom][from].ressources);
  const top = Math.max(0, ...Object.keys(classLevels[cls.nom][to].emplacements || {}).map(Number));
  const known = (c.sorts_connus || []).map(s => fold(s.nom));
  const book = grimoire.filter(s => (s.classes || []).some(k => fold(k) === fold(cls.nom)) && !known.includes(fold(s.nom)));
  const more = k => Math.max(0, (Number(res[k]) || 0) - (Number(was[k]) || 0));
  lv = { c, cls, from, to, row, con, fork, hp: null, sub: fork ? "" : (c.sous_classe || "").trim(),
    asi: row.feats.some(f => f.name === "Amélioration de caractéristique") ? { mode: "two", a: "", b: "", feat: "", plus: "" } : null,
    boon: row.feats.some(f => f.name === "Faveur épique") ? "" : null,
    spells: { top, list: book, picked: [], cantrips: more("sorts mineurs"), slots: top ? Math.max(more("sorts préparés"), fold(cls.nom) === "magicien" ? 2 : 0) : 0 } };
  $("#levelup-title").textContent = t("levelup.level_up", {name: rn(c.nom), level: to});
  $("#levelup-sub").textContent = [rn(cls.nom), lv.sub ? rn(lv.sub) : null].filter(Boolean).join(", ");
  $("#levelup-ok").hidden = false;
  $("#levelup-ok").textContent = t("levelup.level_up_button", {level: to});
  renderLevelUp();
  if (!d.open) d.showModal();
  $("#levelup-body").scrollTop = 0;
}
function renderLevelUp() {
  const { c, cls, to, row, con } = lv, avg = cls.de_vie / 2 + 1, body = $("#levelup-body"), keep = body.scrollTop;
  const step = (title, ...kids) => el("section", { className: "step" }, el("h3", { textContent: title }), ...kids);
  $("#levelup-status").textContent = "";
  const die = lv.hp ?? avg, gain = Math.max(1, die + con);
  const hpStep = step(t("levelup.hp_title"),
    el("div", { className: "row" },
      el("button", { type: "button", className: "hp-pick", ariaPressed: String(lv.hp === null), disabled: lv.hp !== null, textContent: t("levelup.hp_average", {avg: avg}), id: "hp-avg" }),
      (() => { const b = el("button", { type: "button", className: "hp-pick", ariaPressed: String(lv.hp !== null), disabled: lv.hp !== null, id: "hp-roll",
          textContent: lv.hp === null ? t("levelup.hp_roll", {die: cls.de_vie}) : t("levelup.hp_rolled", {result: lv.hp}) });
        b.onclick = () => { lv.hp = 1 + Math.floor(Math.random() * cls.de_vie); renderLevelUp(); }; return b; })()),
    el("p", { id: "hp-gain" }, t("levelup.hp_gain_ability", {die: die, con: signed(con)}), el("b", { textContent: tn("levelup.hp_gained", gain) }),
      lv.hp === null ? " " + t("levelup.hp_note_once") : " " + t("levelup.hp_note_kept")));
  const lane = lv.sub && Object.entries(subclassLevels).find(([n, x]) => fold(n) === fold(lv.sub) && x.classe === cls.nom)?.[1];
  const plain = row.feats.filter(f => !f.choice), mine = (lane && lane.niveaux[to]) || [];
  const gains = step(t("levelup.what_brings"),
    ...(plain.length || mine.length ? [el("div", { className: "feats" },
      ...plain.map(f => el("article", { className: "feat" }, el("strong", { textContent: rn(f.name) }), ...(f.effect ? [el("span", { textContent: rn(f.effect) })] : []))),
      ...mine.map(([n, effect]) => el("article", { className: "feat" }, el("strong", { textContent: rn(n) }), el("span", { textContent: rn(effect) }))))] : []),
    ...(row.lanes && lv.sub && !lane ? [el("p", { className: "muted", textContent: t("levelup.subclass_read_in_book", {subclass: rn(lv.sub)}) })] : []),
    ...(row.chips.length ? [el("p", { className: "chips" }, ...row.chips.map(([k, v, old, fresh]) =>
      el("span", { className: fresh ? "fresh" : "" }, t("levelup.chip_label", {name: rn(k)}), el("b", { textContent: v }), ...(old ? [el("small", { textContent: t("levelup.instead_of", {old}) })] : []))))] : []),
    ...(!plain.length && !mine.length && !row.chips.length ? [el("p", { className: "muted", textContent: t("levelup.no_features") })] : []));
  const steps = [hpStep, gains];
  if (lv.fork) steps.push(step(t("levelup.subclass_choice"), el("div", { className: "lanes pickable", style: `--lanes:${Math.min(4, (cls.sous_classes || []).length)}` },
    ...(cls.sous_classes || []).map(s => {
      const data = Object.entries(subclassLevels).find(([n, x]) => fold(n) === fold(s.nom) && x.classe === cls.nom)?.[1];
      const b = el("button", { type: "button", className: "lane" + (fold(lv.sub) === fold(s.nom) ? " mine" : ""), ariaPressed: String(fold(lv.sub) === fold(s.nom)) },
        el("h4", { textContent: rn(s.nom) }),
        ...(data ? (data.niveaux[to] || []).map(([n, effect]) => el("p", {}, el("strong", { textContent: rn(n) }), el("span", { textContent: rn(effect) })))
          : [el("p", { className: "muted", textContent: t("levelup.book_detail") })]));
      b.onclick = () => { lv.sub = s.nom; $("#levelup-sub").textContent = [rn(cls.nom), rn(lv.sub)].join(", "); renderLevelUp(); };
      return b;
    }))));
  if (lv.asi) {
    const scores = c.caracteristiques || {}, a = lv.asi;
    const pickScore = (key, need, label = t("page.index.caracteristique"), none = t("levelup.choose"), only = null) => {
      const s = el("select", { ariaLabel: label }, el("option", { value: "", textContent: none }),
        ...ABILITIES.filter(([k]) => (scores[k] ?? 10) + need <= 20 && (!only || only.includes(k))).map(([k, label]) => el("option", { value: k, textContent: `${rn(label)} (${scores[k] ?? 10})`, selected: a[key] === k })));
      s.onchange = () => { a[key] = s.value; renderLevelUp(); };
      return s;
    };
    const mode = (id, label, ...kids) => {
      const radio = el("input", { type: "radio", name: "asi", value: id, checked: a.mode === id });
      radio.onchange = () => { a.mode = id; a.a = a.b = a.plus = ""; renderLevelUp(); };
      return el("div", { className: "asi-mode" + (a.mode === id ? " on" : "") }, el("label", { className: "check" }, radio, label), ...(a.mode === id ? kids : []));
    };
    const known = ((options.dons || []).find(g => g.groupe === "Don général") || { noms: [] }).noms.filter(n => !/^Amélioration/.test(n));          // the feats this table holds: the hint names some of them
    const feat = el("input", { placeholder: (known.length > 3 ? t("levelup.feat_placeholder_examples") : known.slice(0, 3).join(", ") || t("levelup.feat_name")) + "…", value: a.feat, ariaLabel: "Don" });
    feat.setAttribute("list", "dons");
    const allowed = Object.entries(featAbilities).find(([n]) => fold(n) === fold(a.feat.trim()))?.[1] || null;
    if (allowed && !allowed.includes(a.plus)) a.plus = allowed.filter(k => (scores[k] ?? 10) < 20).length === 1 ? allowed.find(k => (scores[k] ?? 10) < 20) : "";
    feat.oninput = () => { a.feat = feat.value; if (Object.keys(featAbilities).some(n => fold(n) === fold(a.feat.trim())) || allowed) { renderLevelUp(); const again = $('#levelup .asi-mode.on input[aria-label="Don"]'); again.focus(); again.setSelectionRange(again.value.length, again.value.length); } };
    steps.push(step(t("levelup.ability_or_feat"),
      mode("two", t("levelup.plus2_ability"), pickScore("a", 2)),
      mode("split", t("levelup.plus1_two_abilities"), pickScore("a", 1), pickScore("b", 1)),
      mode("feat", t("levelup.feat_choice"), feat, pickScore("plus", 1, t("levelup.feat_ability_label"), t("levelup.feat_ability_pick"), allowed),
        el("p", { className: "muted small", textContent: allowed ? t("levelup.feat_gives_plus1", {abilities: allowed.map(k => rn(ABILITIES.find(x => x[0] === k)[1])).join(", ")})
          : t("levelup.feat_note") })),
      el("p", { className: "muted small", textContent: t("levelup.ability_max") })));
  }
  if (lv.boon !== null) {
    const boon = el("input", { placeholder: t("levelup.boon_placeholder_examples"), value: lv.boon, ariaLabel: t("levelup.boon_label") });
    boon.setAttribute("list", "dons");
    boon.oninput = () => { lv.boon = boon.value; };
    steps.push(step(t("levelup.boon_choice_title"), boon, el("p", { className: "muted small", textContent: t("levelup.boon_note") })));
  }
  const sp = lv.spells;
  if (sp.top && (sp.slots || sp.cantrips) && sp.list.length) {
    const count = n => sp.picked.filter(s => (s.niveau ? 1 : 0) === n).length;
    const filter = el("input", { type: "search", placeholder: t("spells.search"), value: sp.search || "", ariaLabel: t("spells.search") });
    const list = el("div", { className: "spell-picks" });
    const draw = () => {
      const k = fold(sp.search || "");
      list.replaceChildren(...sp.list.filter(s => s.niveau <= sp.top && (s.niveau ? sp.slots : sp.cantrips) && (!k || fold(s.nom).includes(k)))
        .sort((x, y) => y.niveau - x.niveau || x.nom.localeCompare(y.nom, "fr")).map(s => {
          const on = sp.picked.includes(s), full = !on && count(s.niveau ? 1 : 0) >= (s.niveau ? sp.slots : sp.cantrips);
          const b = el("button", { type: "button", className: "spell-pick", ariaPressed: String(on), disabled: full, title: L10N.rspell(s.nom)?.detail || rn(s.detail) || "" },
            icon(spellIcon(s)), el("span", {}, el("b", { textContent: rn(s.nom) }), el("small", { textContent: levelShown(s.niveau) }),
              ...(spellEffect(s) ? [el("em", { className: "spell-what", textContent: spellEffect(s) })] : []), ...(spellGist(s) ? [el("em", { className: "spell-what stats", textContent: spellGist(s) })] : [])));          // what the spell does, read before choosing
          b.onclick = () => { sp.picked = on ? sp.picked.filter(x => x !== s) : [...sp.picked, s]; renderLevelUp(); };
          return b;
        }));
    };
    filter.oninput = () => { sp.search = filter.value; draw(); };
    draw();
    steps.push(step(t("levelup.new_spells_choice"),
      el("p", { id: "spell-count" }, [sp.slots ? tn("levelup.spell_slots", sp.slots, {picked: count(1), slots: sp.slots, top: sp.top}) : "", sp.cantrips ? tn("levelup.spell_cantrips", sp.cantrips, {picked: count(0), cantrips: sp.cantrips}) : ""].filter(Boolean).join(", ") +
        ". " + t("levelup.spell_note")), filter, list));
  }
  body.replaceChildren(...steps);
  body.scrollTop = keep;
}
async function applyLevelUp() {
  if (!lv) return;
  const { c, cls, to, from, con } = lv, status = $("#levelup-status"), a = lv.asi;
  const wait = (text, title) => {              // a choice is missing: say which, and bring it into view
    status.textContent = text;
    $$("#levelup .step h3").find(h => h.textContent === title)?.scrollIntoView({ block: "start", behavior: "smooth" });
  };
  if (lv.fork && !lv.sub) return wait(t("levelup.choose_subclass"), t("levelup.subclass_choice_title"));
  if (a && ((a.mode === "two" && !a.a) || (a.mode === "split" && (!a.a || !a.b || a.a === a.b)) || (a.mode === "feat" && (!a.feat.trim() || (generalFeat(a.feat) && !a.plus)))))
    return wait(a.mode === "feat" && a.feat.trim() ? t("levelup.choose_ability_boosted_by_feat") : a.mode === "split" ? t("levelup.choose_two_abilities") : a.mode === "feat" ? t("levelup.write_feat") : t("levelup.choose_ability_to_boost"), t("levelup.ability_or_feat"));
  if (lv.boon !== null && !lv.boon.trim()) return wait(t("levelup.write_boon"), t("levelup.boon_choice_title"));
  status.textContent = "";
  $("#levelup-ok").disabled = true;
  const keepView = { form: $("#sheet-form").hidden, empty: $("#sheet-empty").hidden, cur: current };
  fillSheet(c);
  const f = $("#sheet-form"), before = hpExtra(), fitted = $("#ac-hint").hidden;
  f.elements.niveau.value = to;
  if (lv.sub) f.elements.sous_classe.value = lv.sub;
  if (a?.mode === "two") f.elements["car_" + a.a].value = Number(f.elements["car_" + a.a].value) + 2;
  if (a?.mode === "feat" && a.plus) f.elements["car_" + a.plus].value = Number(f.elements["car_" + a.plus].value) + 1;
  if (a?.mode === "split") for (const k of [a.a, a.b]) f.elements["car_" + k].value = Number(f.elements["car_" + k].value) + 1;
  updateMods();
  applyClass();
  for (const name of [a?.mode === "feat" ? a.feat.trim() : "", lv.boon ? lv.boon.trim() : ""].filter(Boolean)) { $("#feat-pick").value = name; addFeat(); }
  for (const s of lv.spells.picked) addSpell(s);
  calc();
  const conNow = abilityMod("CON"), die = lv.hp ?? cls.de_vie / 2 + 1;
  f.elements.pv_max.value = (Number(c.pv_max) || 0) + Math.max(1, die + conNow) + (conNow - con) * from + hpExtra() * to - before * from;
  armorHint();
  if (fitted && !$("#ac-hint").hidden) { f.elements.ca.value = $("#ac-hint").dataset.ca; armorHint(); }
  calc(true);
  const sheet = readSheet();
  const r = await putSheet(c.id, sheet, sheetBase.form);
  $("#levelup-ok").disabled = false;
  if (!r.ok) { status.textContent = t("sheet.save_failed"); return; }
  current = await r.json();
  await loadCharacters();
  if ($("#view-sheets").hidden && !keepView.cur) { current = null; f.hidden = keepView.form; $("#sheet-empty").hidden = keepView.empty; }
  else fillSheet(current);
  lv = null;
  $("#levelup").close();
  renderSheet();
  $("#sheet-status").textContent = t("sheet.leveled_up", {name: sheet.nom, level: to, hp: sheet.pv_max});
}
/* ---- The sheet in pages: one part edited at a time; a dot on a tab says a proposal waits there ---- */
let sheetTab = "perso";
function showTab(key) {
  sheetTab = key;
  for (const b of $$("#sheet-tabs button")) b.setAttribute("aria-selected", String(b.dataset.tab === key));
  for (const s of $$("#sheet-form .tab-page")) s.hidden = s.dataset.tab !== key;
  if (key === "capacites") renderFeatureCards();
  if (key === "progression") renderProgression();
}
/* Progression: what each level of the class and of the subclass brings, from 1 to 20; what is already gained, the level reached, what is to come. */
function renderProgression() {
  const f = $("#sheet-form"), list = $("#progression"), head = $("#progression-head");
  const cls = Object.keys(classLevels).find(n => fold(n) === fold(f.elements.classe.value.trim())), level = Math.min(20, Math.max(1, Number(f.elements.niveau.value) || 1));
  if (!cls) { head.textContent = t("progression.choose_class"); list.replaceChildren(); return; }
  const subName = f.elements.sous_classe.value.trim(), sub = Object.entries(subclassLevels).find(([n, d]) => fold(n) === fold(subName) && d.classe === cls);
  const told = classFeatures[cls] || {}, base = x => x.replace(/ \(.*\)$/, ""), rows = classLevels[cls];
  head.textContent = t("progression.head", {cls: rn(cls), sub: sub ? ", " + rn(sub[0]) : "", level}) + (sub ? "" : level >= 3 ? t("progression.no_subclass") : t("progression.subclass_at_level_3"));
  list.replaceChildren(...Array.from({ length: 20 }, (_, i) => {
    const l = i + 1, row = rows[l] || {}, before = rows[l - 1] || {}, slots = Object.entries(row.emplacements || {}), was = JSON.stringify(before.emplacements || {});
    const gains = (row.capacites || []).filter(n => !/^(Sous-classe|Capacité de sous-classe)$/.test(n)).map(n => [n, told[n] || told[base(n)] || "", ""]);
    for (const [n, effect] of sub?.[1].niveaux[l] || []) gains.push([n, effect, sub[0]]);
    if (!sub && (row.capacites || []).some(n => /^(Sous-classe|Capacité de sous-classe)$/.test(n))) gains.push([l === 3 ? t("progression.subclass_choice") : t("progression.subclass_feature"), "", ""]);
    const extra = [];
    if (l === 1 || (2 + Math.floor((l - 1) / 4)) !== (2 + Math.floor((l - 2) / 4))) extra.push(t("progression.prof_bonus", {bonus: 2 + Math.floor((l - 1) / 4)}));
    if (slots.length && JSON.stringify(row.emplacements) !== was) extra.push(t("progression.slots", {list: slots.map(([n, k]) => t("progression.slots_of_level", {count: k, level: n})).join(", ")}));
    if (row.ressources && row.ressources !== before.ressources) extra.push(rn(row.ressources));
    return el("li", { className: l < level ? "got" : l === level ? "got now" : "later" },
      el("div", { className: "plvl" }, el("b", { textContent: l }), el("small", { textContent: l === level ? t("progression.current_level") : l < level ? t("progression.acquired") : t("progression.coming") })),
      el("div", { className: "what" },
        ...(gains.length ? gains.map(([n, effect, from]) => el("p", {}, el("strong", { textContent: rn(n) }), ...(from ? [el("em", { textContent: rn(from) })] : []), ...(effect ? [el("span", { textContent: rn(effect) })] : []))) : [el("p", { className: "muted", textContent: t("progression.no_new_feature") })]),
        ...(extra.length ? [el("small", { className: "muted", textContent: extra.join(" ; ") })] : [])));
  }));
  $(".progression .now")?.scrollIntoView({ block: "center" });
}
function markTabs() {
  for (const b of $$("#sheet-tabs button")) b.classList.toggle("noted", !!$(`#tab-${b.dataset.tab} .hint:not([hidden])`));
}
/* What a character can do, as cards: the class lines are split into their features, each with its effect in one line. */
function featureList(c) {
  const out = { cards: [], resources: [] }, cls = options.classes.find(x => fold(x.nom) === fold(c.classe || ""));
  const told = (cls && classFeatures[cls.nom]) || {}, base = x => x.replace(/ \(.*\)$/, "");
  for (const line of String(c.capacites || "").split(NL).map(l => l.trim()).filter(Boolean)) {
    if (cls && line.startsWith(`Ressources de ${cls.nom} : `)) { out.resources = line.slice(`Ressources de ${cls.nom} : `.length).split(", "); continue; }
    if (cls && line.startsWith(`${cls.nom} niveau `) && line.includes(" : ")) {
      for (const name of line.slice(line.indexOf(" : ") + 3).split(", "))
        if (!["Sous-classe", "Capacité de sous-classe", "Amélioration de caractéristique", "Faveur épique"].includes(name))
          out.cards.push({ name, effect: told[name] || told[base(name)] || "", tag: cls.nom, auto: true });
      continue;
    }
    const cutAt = line.indexOf(" : "), head = cutAt > 0 ? line.slice(0, cutAt) : line, m = head.match(/^(.*?) \(([^()]*)\)$/);
    out.cards.push({ name: m ? m[1] : head, effect: cutAt > 0 ? line.slice(cutAt + 3) : "", tag: m ? m[2].replace(", à vérifier dans le livre", "") : "", line, auto: managedLine(line) });
  }
  return out;
}
/* What a feature costs to use, read in its line: "action", "bonus", "reaction", "free" (something chosen or counted, but no action taken)
   or null for what is simply always there. */
function featureCost(f) {
  const t = fold(f.effect || "");
  if (!t) return null;
  if (/^lance des sorts/.test(t)) return null;          // the way a class casts its spells: used through the spells themselves
  if (/^reaction\b|\bpar une reaction|utilise sa reaction|\(reaction\)|\ben reaction\b|(^|; )reaction (quand|pour|a \d)|: reaction\b|, reaction (quand|pour)/.test(t)) return "reaction";
  if (/^action bonus|\ben action bonus|par une action bonus|\(action bonus\)|(^|; )action bonus ?:/.test(t)) return "bonus";
  if (/^action\b|\bpar une action\b|utilise son action|au prix d'une action|\(action\)/.test(t)) return "action";
  if (/une fois par|fois par repos|par repos (long|court)|\busages?\b|utilisations?|rendus? au repos|points? de credo|points de sorcellerie|conduit divin|\bdepense\b|inspiration bardique|a sa premiere attaque|quand il (touche|attaque)|peut (choisir|remplacer|echanger|declencher)/.test(t)) return "free";
  return null;
}
const COST_KEYS = { action: "features.action", bonus: "features.bonus_action", reaction: "features.reaction", free: "features.free" };
const COST_NAMES = Object.fromEntries(Object.entries(COST_KEYS).map(([k, key]) => [k, t(key)]));
function featureLine(c, x) {              // one feature on the sheet: what it costs at a glance, its effect when opened, and a button to use it
  const cost = featureCost(x), tag = el("small", { className: "cost " + (cost || "passive"), textContent: COST_NAMES[cost] || t("features.passive") });
  if (!x.effect) return el("p", { className: "feat-line plain" }, icon(featureIcon(x)), el("span", { textContent: rn(x.name) }));
  const line = el("details", { className: "feat-line" }, el("summary", {}, icon(featureIcon(x)), el("span", { textContent: rn(x.name) }), tag), el("p", { textContent: rn(x.effect) }));
  if (!cost) return line;
  const paid = cost !== "free", early = outOfTurn(c, cost), taken = early || (paid && state.combat && !economy.has(c.nom, cost));
  const use = el("button", { type: "button", className: "feat-use", disabled: !!taken,
    textContent: early ? t("features.not_your_turn") : taken ? t("features.already_used_this_turn", {cost: COST_NAMES[cost]}) : paid ? t("features.use_costs", {cost: COST_NAMES[cost].toLowerCase()}) : t("features.use_free") });
  use.onclick = () => { line.open = false; useFeature(c, x, cost); };
  line.append(use);
  return line;
}
function useFeature(c, x, cost) {
  if (outOfTurn(c, cost)) return;
  const paid = cost !== "free";
  if (paid) economy.spend(c.nom, cost);
  if (state.combat && /^fougue/.test(fold(x.name))) economy.surge(c.nom);      // Action Surge: one more action this turn, counted on the mark
  renderTray();
  who = c.nom; say(L10N.proto("proto.use", {thing: L10N.pn(x.name), paid: paid ? ` (${L10N.proto(COST_KEYS[cost]).toLowerCase()})` : "", target: onTarget(L10N.proto("proto.on"))}));
  renderSheet();
}
function useItem(c, i, cost) {
  if (outOfTurn(c, cost)) return;
  const potion = cost === "bonus";
  economy.spend(c.nom, cost); renderTray();
  const other = target && target !== c.nom && board.pion(target)?.pj ? target : "";
  who = c.nom; say(potion ? (other ? L10N.proto("inventory.drink_to_target", {item: L10N.pn(i.nom), target: other}) : L10N.proto("inventory.drink_self", {item: L10N.pn(i.nom)})) : L10N.proto("proto.use_item", {item: L10N.pn(i.nom), target: onTarget(L10N.proto("proto.on"))}));
  renderSheet();
}
function featureIcon(f) {
  const t = fold(`${f.name} ${f.effect}`);
  if (/attaque|coup critique|frappe|degats|botte/.test(t)) return "sword";
  if (/classe d'armure|resistance|sauvegarde|defense|parade|esquive/.test(t)) return "shield";
  return spellIcon({ nom: f.name, detail: f.effect });
}
function setCapacities(lines) {             // the list is kept as lines in the sheet; every number that depends on it follows
  const box = $("#sheet-form").elements.capacites;
  box.value = lines.join(NL);
  box.dispatchEvent(new Event("input", { bubbles: true }));
}
function renderFeatureCards() {
  const f = $("#sheet-form"), list = featureList({ classe: f.elements.classe.value, capacites: f.elements.capacites.value }), box = $("#feature-cards");
  const card = x => {
    const tools = x.auto ? [] : [el("span", { className: "card-tools" },
      el("button", { type: "button", className: "quiet", textContent: t("features.edit"), ariaLabel: t("features.edit_this", {name: rn(x.name)}), onclick: () => {
        $("#own-name").value = x.tag ? `${x.name} (${x.tag})` : x.name; $("#own-effect").value = x.effect;
        setCapacities(sheetLines().filter(l => l !== x.line)); $("#own-effect").focus();
      } }),
      el("button", { type: "button", className: "quiet", textContent: t("features.remove"), ariaLabel: t("features.remove_this", {name: rn(x.name)}), onclick: () => setCapacities(sheetLines().filter(l => l !== x.line)) }))];
    return el("article", { className: "feat" + (x.auto ? " auto" : "") },
      el("strong", {}, icon(featureIcon(x)), rn(x.name)), ...(x.effect ? [el("span", { textContent: rn(x.effect) })] : []),
      el("small", { textContent: [rn(x.tag), x.auto ? t("features.follows_level") : ""].filter(Boolean).join(", ") }), ...tools);
  };
  box.replaceChildren(
    ...(list.resources.length ? [el("p", { className: "chips" }, ...list.resources.map(r => { const [k, v] = r.split(" : "); return el("span", {}, t("levelup.chip_label", {name: rn(k[0].toUpperCase() + k.slice(1))}), el("b", { textContent: v || "" })); }))] : []),
    ...(list.cards.length ? [el("div", { className: "feats" }, ...list.cards.map(card))]
      : [el("p", { className: "muted", textContent: t("features.none_yet") })]));
}
function addOwnFeature() {
  const name = $("#own-name").value.trim().replace(/ : /g, ", "), effect = $("#own-effect").value.trim();
  if (!name) { $("#own-name").focus(); return; }
  const line = effect ? `${name} : ${effect}` : name;
  if (!sheetLines().includes(line)) setCapacities([...sheetLines(), line]);
  $("#own-name").value = ""; $("#own-effect").value = "";
}
/* ---- The illustrated card: the whole picture of a character, a creature or an object, opened from wherever it shows ----
   A right click or a long press on a token, a tap on a portrait, a line of the inventory. Nothing secret on it: an enemy's card has no numbers. */
function showCard({ name, kind = "", img = "", facts = [], detail = "", iconKind = "" }) {
  const d = $("#look");
  if ($("#look-aim")) $("#look-aim").hidden = true;
  $("#look-name").textContent = rn(name);
  $("#look-kind").textContent = rn(kind); $("#look-kind").hidden = !kind;
  $("#look-art").hidden = !img && !iconKind;
  $("#look-img").hidden = !img;
  if (img) { $("#look-img").src = img; $("#look-img").alt = t("card.image_alt", {name: rn(name)}); }
  $("#look-art").classList.toggle("drawn", !img);
  $("#look-art .ico")?.remove();
  if (!img && iconKind) $("#look-art").append(icon(iconKind));
  $("#look-facts").replaceChildren(...facts.map(([k, v]) => el("span", {}, el("small", { textContent: rn(k) }), el("b", { textContent: rn(v) }))));
  $("#look-detail").textContent = rn(detail); $("#look-detail").hidden = !detail;
  if (!d.open) d.showModal();
}
function tokenCard(name) {
  const t = board.pion(name), c = characters.find(x => x.nom === name), conds = ((state.etats || {})[name] || []).join(", ");
  if (!t && !c) return;
  if (c) {
    lookBody(null);
    const hp = (state.pv || {})[name] || { pv: c.pv_max, max: c.pv_max };
    setTimeout(() => lookAim(name), 0);          // an ally can be aimed at too (a healing spell, a potion given)
    return showCard({ name, img: ART + (c.portrait || t?.img || "tok_inconnu.jpg"),
      kind: [c.jeu ? c.classe : rn(c.classe), rn(c.sous_classe), c.jeu ? c.espece : rn(c.espece), c.jeu ? gameVariant(c) : c.niveau && L10N.t("sheet.level_label", {level: c.niveau}), c.joueur && L10N.t("sheet.played_by_lower", {player: rn(c.joueur)})].filter(Boolean).join(", "),
      facts: [[L10N.t("card.hp"), `${hp.pv} / ${hp.max}`], [L10N.t("card.armor"), String(c.ca ?? "?")], [L10N.t("card.speed"), L10N.len(c.vitesse ?? 9)], ...(conds ? [[L10N.t("card.states"), conds.split(", ").map(rn).join(", ")]] : [])],
      detail: [rn(c.apparence), c.age, rn(c.taille)].filter(Boolean).join(", ") });
  }
  if (t.mort) {                            // a body: what one does with it is said from its card
    const mine = device.mine().find(x => x.nom === who), at = mine && board.pion(mine.nom), far = at ? Math.max(Math.abs(at.x - t.x), Math.abs(at.y - t.y)) * METRES : null;
    showCard({ name: L10N.t("card.body_of", {name: name}), img: ART + (t.img || "tok_inconnu.jpg"), kind: L10N.t("card.lifeless_body"), facts: far !== null ? [[L10N.t("card.distance"), L10N.t("card.distance_from", {dist: L10N.num(far), name: mine.nom})]] : [],
      detail: L10N.t("card.body_description") });
    lookAim(name);
    lookBody(name);
    return;
  }
  lookBody(null);
  const h = (state.pv || {})[name], pct = h && h.max ? h.pv / h.max : null;          // what the eye can tell, never the numbers
  const shape = pct === null ? "" : h.pv <= 0 ? L10N.t("card.shape_down") : pct >= 1 ? L10N.t("card.shape_unharmed") : pct > 0.5 ? L10N.t("card.shape_wounded") : pct > 0.25 ? L10N.t("card.shape_badly_wounded") : L10N.t("card.shape_dying");
  const mine = device.mine().find(x => x.nom === who), at = mine && board.pion(mine.nom);
  const far = at ? Math.max(Math.abs(at.x - t.x), Math.abs(at.y - t.y)) * METRES : null;
  showCard({ name, img: ART + (t.img || "tok_inconnu.jpg"), kind: t.neutre ? L10N.t("card.npc") : L10N.t("card.creature"),
    facts: [...(shape ? [[L10N.t("card.state"), shape]] : []), ...(conds ? [[L10N.t("card.effects"), conds.split(", ").map(rn).join(", ")]] : []), ...(far !== null ? [[L10N.t("card.distance"), L10N.t("card.distance_from", {dist: L10N.num(far), name: mine.nom})]] : [])],
    detail: t.neutre ? "" : L10N.t("card.creature_note") });
  lookAim(name);
}
/* The card of a body offers what one does with a body; each button tells the GM, who rules on it (distance, time, what is found). */
function lookBody(name) {
  let row = $("#look-body");
  if (!row) { row = el("div", { id: "look-body" }); $("#look-aim").before(row); }
  const can = !!name && !PROJECTOR && device.mine().length;
  $("#look").classList.toggle("body", !!name);
  row.hidden = !can;
  if (!can) return void row.replaceChildren();
  const act = (label, text) => { const b = el("button", { type: "button", textContent: label }); b.onclick = () => { $("#look").close(); say(text); }; return b; };
  row.replaceChildren(act(t("card.loot_body"), L10N.proto("card.loot_body_say", {name: name})), act(t("card.carry_body"), L10N.proto("card.carry_body_say", {name: name})), act(t("card.push_body"), L10N.proto("card.push_body_say", {name: name})), act(t("card.hide_body"), L10N.proto("card.hide_body_say", {name: name})));
}
/* The card of somebody else's token has the button that aims at it: attacks, spells and maneuvers then name it. */
function lookAim(name) {
  const b = $("#look-aim");
  if (!b) return;
  const can = !!name && !PROJECTOR && device.mine().length && !device.plays(name) && !!board.pion(name);
  b.hidden = !can;
  if (!can) return;
  b.textContent = target === name ? t("card.stop_aiming") : t("card.aim");
  b.onclick = () => { board.aimToken(target === name ? null : name); $("#look").close(); };
}
/* What it takes to use an object in a fight: a potion is drunk or given with the bonus action (2024 rules), the other things one
   uses take the action; arms and armour are not "used" this way. */
function itemCost(i) {
  const t = fold(`${i.nom} ${i.detail || ""}`);
  if (/potion|fiole|antidote|elixir|philtre/.test(t)) return "bonus";
  if (["arme", "armure", "bouclier"].includes(i.genre) || /^(epee|hache|dague|arc|arbalete|lance|masse|marteau|baton|bouclier|armure|cotte|fleches?|carreaux|munitions)\b/.test(t)) return null;
  if (i.genre === "magique" || /torche|lanterne|bougie|huile|corde|trousse|outils|kit|parchemin|baguette|sceptre|grappin|piege|billes|chausse-trapes|feu gregeois|acide|eau benite|filet|menottes|cloche|sifflet|miroir|longue-vue/.test(t)) return "action";
  return null;
}
function itemLine(c, i) {              // an object on the sheet: its card on a touch, and a button when it is something one uses
  const open = el("button", { type: "button", className: "feat-line plain item-open", title: rn(i.detail) || "" }, icon(itemIcon(i)), el("span", { textContent: i.qte > 1 ? `${rn(i.nom)} × ${i.qte}` : rn(i.nom) }));
  open.onclick = () => itemCard(i);
  const fit = trained(c, i);
  if (i.porte) $("span:last-child", open).append(el("small", { className: "worn-tag", textContent: " " + t("inventory.worn_now_tag") }));
  if (fit === false) $("span:last-child", open).append(el("small", { className: "trained no", textContent: t("sheet.not_proficient") }));
  const cost = itemCost(i);
  const mark = el("button", { type: "button", className: "item-sell" + (i.vendre ? " on" : ""), title: i.vendre ? t("inventory.marked_to_sell") : t("sheet.mark_to_sell"), ariaLabel: i.vendre ? t("inventory.unmark_sell_item", {item: rn(i.nom)}) : t("inventory.mark_sell_item", {item: rn(i.nom)}) }, icon("coin"));
  mark.setAttribute("aria-pressed", String(!!i.vendre));
  mark.onclick = async () => { await markToSell(c, i, !i.vendre); renderSheet(); };
  if (!cost) return el("div", { className: "item-row" + (i.vendre ? " selling" : "") }, open, mark);
  const early = outOfTurn(c, cost), taken = early || (state.combat && !economy.has(c.nom, cost)), potion = cost === "bonus";
  const use = el("button", { type: "button", className: "item-use " + cost, disabled: !!taken, textContent: potion ? t("inventory.drink") : t("inventory.use"),
    title: early ? notYours(c) : taken ? t("economy.spent", {name: COST_NAMES[cost]}) : potion ? t("inventory.drink_title") : t("inventory.use_object_action") });
  use.onclick = () => useItem(c, i, cost);
  return el("div", { className: "item-row" + (i.vendre ? " selling" : "") }, open, use, mark);
}
/* What kind of thing an object is, from its kind on the sheet and its name: it picks the icon and the filter of the inventory. */
const ITEM_KINDS = [
  ["munition", t("gear.kind_ammo"), "quiver", /\b(fleches?|carreaux?|billes de fronde|munitions|aiguilles de sarbacane)\b/],
  ["arme", t("gear.kind_weapons"), "bow", /\b(arc|arbalete|fronde|sarbacane|javeline|flechette)\b/],
  ["arme", t("gear.kind_weapons"), "sword", /\b(epee|rapiere|cimeterre|hache|dague|lance|masse|marteau|baton|gourdin|fleau|morgenstern|hallebarde|glaive|pique|trident|fouet|faucille|massue|coutille)\b/],
  ["armure", t("gear.kind_armor"), "shield", /\b(bouclier|targe)\b/],
  ["armure", t("gear.kind_armor"), "armor", /\b(armure|cotte|cuirasse|harnois|demi-plate|clibanion|brigandine|chemise de mailles|cuir cloute)\b/],
  ["potion", t("gear.kind_potions"), "potion", /\b(potion|fiole|antidote|elixir|philtre|huile|eau benite|feu gregeois|acide)\b/],
  ["magie", t("gear.kind_magic"), "wand", /\b(baguette|sceptre|anneau|amulette|parchemin de sort|focaliseur|orbe|cristal|grimoire|symbole sacre|sacoche a composantes)\b/],
  ["quete", t("gear.kind_quest"), "key", /\b(cle|clef|jeton|sceau|plaque|insigne|medaillon)\b/],
  ["quete", t("gear.kind_quest"), "scroll", /\b(lettre|journal|carte|livre|parchemin|note|contrat|registre|plan)\b/],
  ["lumiere", t("gear.kind_gear"), "flame", /\b(torche|lanterne|bougie|lampe|boite a amadou|briquet)\b/],
  ["vivres", t("gear.kind_gear"), "food", /\b(rations?|nourriture|pain|outre|gourde|vin|biere|viande|fromage)\b/],
  ["materiel", t("gear.kind_gear"), "rope", /\b(corde|chaine|grappin|filet)\b/],
  ["materiel", t("gear.kind_gear"), "pack", /\b(sac|sacoche|coffre|bourse|caisse|tonneau|panier|etui|carquois|sac de couchage|couverture|tente)\b/],
  ["materiel", t("gear.kind_gear"), "cloth", /\b(habits?|vetements?|tenue|cape|manteau|robe|bottes|gants|chapeau|costume)\b/],
  ["materiel", t("gear.kind_gear"), "tool", /\b(outils?|trousse|kit|pied-de-biche|marteau|pelle|pioche|instrument|jeu de|des|cartes a jouer|materiel)\b/],
  ["tresor", t("gear.kind_treasure"), "gem", /\b(gemme|joyau|bijou|perle|rubis|saphir|diamant|or|lingot|statuette|collier|bague|couronne|calice)\b/],
];
function itemKind(i) {
  const t = fold(i.nom || ""), by = { arme: ["arme", L10N.t("gear.kind_weapons"), /arc|arbalete|fronde/.test(t) ? "bow" : "sword"], armure: ["armure", L10N.t("gear.kind_armor"), "armor"], bouclier: ["armure", L10N.t("gear.kind_armor"), "shield"] }[i.genre];
  const hit = ITEM_KINDS.find(k => k[3].test(t));
  if (by && (!hit || hit[0] !== "munition")) return { id: by[0], label: by[1], icon: by[2] };
  if (hit) return { id: hit[0], label: hit[1], icon: hit[2] };
  return i.genre === "magique" ? { id: "magie", label: L10N.t("gear.kind_magic"), icon: "wand" } : { id: "materiel", label: L10N.t("gear.kind_gear"), icon: "pack" };
}
const itemIcon = i => itemKind(i).icon;
/* What a character wears and holds, and whether it is trained for it. Read in the 2024 Player's Handbook: each class's core traits
   (weapon proficiencies, armor training) and chapter 6 (armor training, one armour and one shield at a time, the Strength an armour
   asks for, weapon proficiency, the Two-Handed property). w: simple ("courante") and martial ("guerre") weapons; a: armour categories. */
const CLASS_GEAR = {
  barbare: { w: ["courante", "guerre"], a: ["legere", "intermediaire", "bouclier"] }, barde: { w: ["courante"], a: ["legere"] },
  clerc: { w: ["courante"], a: ["legere", "intermediaire", "bouclier"] }, druide: { w: ["courante"], a: ["legere", "bouclier"] },
  guerrier: { w: ["courante", "guerre"], a: ["legere", "intermediaire", "lourde", "bouclier"] }, moine: { w: ["courante", "guerre:legere"], a: [] },
  paladin: { w: ["courante", "guerre"], a: ["legere", "intermediaire", "lourde", "bouclier"] }, rodeur: { w: ["courante", "guerre"], a: ["legere", "intermediaire", "bouclier"] },
  roublard: { w: ["courante", "guerre:finesse", "guerre:legere"], a: ["legere"] }, ensorceleur: { w: ["courante"], a: [] }, occultiste: { w: ["courante"], a: ["legere"] },
  magicien: { w: ["courante"], a: [] }, artificier: { w: ["courante"], a: ["legere", "intermediaire", "bouclier"] },
};
const SLOTS = [["armure", t("inventory.slot_armor")], ["bouclier", t("inventory.slot_shield")], ["main", t("inventory.slot_hand")], ["main2", t("inventory.slot_offhand")], ["distance", t("inventory.slot_ranged")]];
function gearOf(i) {            // what the catalogue knows of an object of the sheet
  const k = catalog.find(x => fold(x.nom) === fold(i.nom)) || {}, cat = fold(k.cat || ""), text = fold(`${k.detail || ""} ${i.detail || ""}`);
  const genre = i.genre === "armure" || i.genre === "bouclier" || i.genre === "arme" ? i.genre : k.genre || i.genre;
  return { genre, cat, props: fold(k.proprietes || i.detail || ""), ca: i.ca ?? k.ca, dex: i.dex ?? k.dex, twoHands: /a deux mains/.test(fold(k.proprietes || i.detail || "")),
    force: Number((text.match(/force (\d+) requise/) || [])[1]) || 0, noisy: /desavantage en discretion/.test(text), ranged: cat.includes("distance") };
}
const slotsFor = i => { const g = gearOf(i); return g.genre === "armure" ? ["armure"] : g.genre === "bouclier" ? ["bouclier"] : g.genre === "arme" ? (g.ranged ? ["distance"] : ["main", "main2"]) : []; };
function trained(c, i) {        // true, false, or null for what needs no training
  const g = gearOf(i), rule = CLASS_GEAR[fold(c.classe || "")], more = fold(`${c.capacites || ""} ${(c.capacites_liste || []).map(x => `${x.nom} ${x.effet}`).join(" ")}`);
  if (!["arme", "armure", "bouclier"].includes(g.genre)) return null;
  if (!rule) return null;                                  // a class of the table's own: nothing is claimed
  const given = what => new RegExp(`(formation|maitrise|entrainement)[^.;\\n]*${what}`).test(more);      // « formation aux armes de guerre et aux armures lourdes »: one clause
  if (g.genre === "bouclier") return rule.a.includes("bouclier") || given("boucliers?") || /maitrise des armures legeres/.test(more);      // the feat of light armour trains for shields too
  if (g.genre === "armure") {
    const kind = g.cat.includes("lourde") ? "lourde" : g.cat.includes("intermediaire") ? "intermediaire" : "legere";
    return rule.a.includes(kind) || given(`armures? ${kind}s?`);
  }
  if (!g.cat) return null;                                 // a weapon the catalogue does not know
  if (g.cat.includes("courante")) return rule.w.includes("courante") || given("armes courantes");
  return rule.w.includes("guerre") || given("armes de guerre") || more.includes(fold(i.nom))
    || rule.w.some(w => w.startsWith("guerre:") && new RegExp(`\\b${w.slice(7)}\\b`).test(g.props));
}
const wornIn = (c, slot) => (c.inventaire || []).find(i => i.porte === slot);
function wornAC(c) {            // the armour class that what is worn gives (same sums as the sheet's form)
  const armor = wornIn(c, "armure"), shield = wornIn(c, "bouclier"), dex = (c.modificateurs || {}).DEX || 0, m = c.modificateurs || {};
  const feats = fold(c.capacites || ""), cls = fold(c.classe || ""), owns = n => (c.inventaire || []).some(i => fold(i.nom) === fold(n));
  let ca;
  if (armor) {
    const g = gearOf(armor);
    ca = Number(g.ca) + (g.dex === "oui" ? dex : g.dex === "max2" ? Math.min(dex, 2) : 0);
    if (/(^|\n)\s*defense\b/.test(feats)) ca += 1;
  } else if (cls === "barbare" && feats.includes("defense sans armure")) ca = 10 + dex + (m.CON || 0);
  else if (cls === "moine" && feats.includes("defense sans armure") && !shield) ca = 10 + dex + (m.SAG || 0);
  else ca = 10 + dex;
  if (shield && trained(c, shield) !== false) ca += Number(gearOf(shield).ca ?? 2);
  for (const n of ["Anneau de protection", "Cape de protection"]) if (owns(n)) ca += 1;
  if (!armor && !shield && owns("Bracelets de défense")) ca += 2;
  return ca;
}
function gearNotes(c) {         // what the rules say of what is worn, in plain words
  const out = [], armor = wornIn(c, "armure"), shield = wornIn(c, "bouclier"), force = (c.caracteristiques || {}).FOR || 10;
  if (armor) {
    const g = gearOf(armor);
    if (trained(c, armor) === false) out.push(t("inventory.armor_untrained", {item: rn(armor.nom)}));
    if (g.force && force < g.force) out.push(t("inventory.armor_needs_strength", {item: rn(armor.nom), str: g.force}));
    if (g.noisy) out.push(t("inventory.armor_noisy", {item: rn(armor.nom)}));
  }
  if (shield && trained(c, shield) === false) out.push(t("inventory.shield_untrained", {item: rn(shield.nom)}));
  for (const slot of ["main", "main2", "distance"]) { const w = wornIn(c, slot); if (w && trained(c, w) === false) out.push(t("inventory.weapon_untrained", {item: rn(w.nom)})); }
  return out;
}
async function wear(c, item, slot) {         // put on, take in hand, or put back in the bag (slot null); the rules of wearing are applied
  const bag = c.inventaire || [];
  if (!bag.some(i => i.porte)) {             // a sheet from before this page: its armour and its shield were worn already
    const a = bag.find(i => gearOf(i).genre === "armure" && gearOf(i).ca), sh = bag.find(i => gearOf(i).genre === "bouclier");
    if (a) a.porte = "armure";
    if (sh) sh.porte = "bouclier";
  }
  for (const i of bag) if (i === item || (slot && i.porte === slot)) delete i.porte;       // one thing per place
  if (item && slot) {
    item.porte = slot;
    const two = gearOf(item).twoHands;
    if (slot === "main" && two) for (const i of bag) if (i.porte === "main2" || i.porte === "bouclier") delete i.porte;       // both hands are taken
    if (slot === "bouclier" || slot === "main2") {
      const main = wornIn(c, "main");
      if (main && gearOf(main).twoHands) delete main.porte;
      for (const i of bag) if (i !== item && (i.porte === "bouclier" || i.porte === "main2")) delete i.porte;      // the other hand holds one thing
    }
  }
  c.ca = wornAC(c);
  if (item && slot && gearOf(item).genre === "arme" && trained(c, item) === false) {
    const k = catalog.find(x => fold(x.nom) === fold(item.nom)), m = c.modificateurs || {}, prof = Number(c.maitrise) || 2, line = (c.attaques || []).find(a => fold(a.nom) === fold(item.nom));
    const abil = k ? (k.carac === "DEX" ? m.DEX || 0 : k.carac === "finesse" ? Math.max(m.FOR || 0, m.DEX || 0) : m.FOR || 0) : null;
    if (line && abil !== null && Number(line.bonus) === abil + prof) line.bonus = signed(abil);
  }
  await putSheet(c.id, c).catch(() => null);
}
const wornOpen = {};            // per character: the place whose choices are shown
const artOf = i => `${ART}obj/${fold(i.nom).replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "")}.jpg`;          // the picture of an object of the books, when it has been painted
function gearFacts(c, i) {      // what a player weighs before taking a piece: its numbers, and what it gives on this character
  const k = catalog.find(x => fold(x.nom) === fold(i.nom)) || {}, g = gearOf(i), m = c.modificateurs || {}, fit = trained(c, i), out = [];
  if (g.genre === "arme") {
    const a = k.carac === "DEX" ? m.DEX || 0 : k.carac === "finesse" ? Math.max(m.FOR || 0, m.DEX || 0) : m.FOR || 0, hit = a + (fit === false ? 0 : c.maitrise || 2);
    const dice = String(k.degats || "").match(/^(\d+)d(\d+)/), mean = dice ? Number(dice[1]) * (Number(dice[2]) + 1) / 2 + a : undefined;      // third value: the number compared with the piece in place
    if (k.degats) out.push(["dégâts", `${k.degats}${a ? signed(a) : ""} ${rn(k.type) || ""}`.trim(), mean]);
    out.push([t("fight.hit_bonus"), signed(hit) + (fit === false ? t("inventory.not_proficient_suffix") : ""), hit]);
    if (k.proprietes) out.push([t("inventory.fact_properties"), rn(k.proprietes)]);
    if (k.botte) out.push([t("inventory.fact_mastery"), rn(k.botte)]);
    if (k.cat) out.push([t("inventory.fact_type"), rn(k.cat.replace(/^Arme /, "").replace(/^./, x => x.toUpperCase()))]);
  } else if (g.genre === "armure" || g.genre === "bouclier") {
    out.push([t("inventory.fact_ac"), g.genre === "bouclier" ? `+${g.ca ?? 2}` : "" + g.ca + (g.dex === "oui" ? " + " + t("inventory.plus_dex") : g.dex === "max2" ? " + " + t("inventory.plus_dex_capped") : "")]);
    if (k.cat) out.push([t("inventory.fact_type"), rn(k.cat)]);
    if (g.force) out.push([t("inventory.strength_required"), `${g.force}${((c.caracteristiques || {}).FOR || 10) < g.force ? L10N.t("inventory.str_missing_speed", {dist: L10N.len(3)}) : ""}`]);
    if (g.noisy) out.push([t("inventory.stealth"), t("inventory.disadvantage")]);
  } else if (i.detail) out.push(["", rn(i.detail)]);
  return out;
}
function acWith(c, item, slot) {            // the armour class this character would have with the piece in that place
  const bag = (c.inventaire || []).map(i => ({ ...i })), mine = bag[(c.inventaire || []).indexOf(item)], ghost = { ...c, inventaire: bag };
  if (!bag.some(i => i.porte)) { const a = bag.find(i => gearOf(i).genre === "armure" && gearOf(i).ca), sh = bag.find(i => gearOf(i).genre === "bouclier"); if (a) a.porte = "armure"; if (sh) sh.porte = "bouclier"; }
  for (const i of bag) if (i === mine || i.porte === slot) delete i.porte;
  if (mine) {
    mine.porte = slot;
    if (slot === "main" && gearOf(mine).twoHands) for (const i of bag) if (i.porte === "main2" || i.porte === "bouclier") delete i.porte;
    if (slot === "bouclier" || slot === "main2") for (const i of bag) if (i !== mine && ((i.porte === "main" && gearOf(i).twoHands) || i.porte === "bouclier" || i.porte === "main2")) delete i.porte;
  }
  return wornAC(ghost);
}
/* The window where a place is filled: one card per piece of the bag that fits, with its picture, its numbers on this character, whether
   he is trained for it, and what the armour class becomes. */
function openEquip(c, slot) {
  let box = $("#equip");
  if (!box) { box = el("dialog", { id: "equip" }); document.body.append(box); box.addEventListener("click", ev => { if (ev.target === box) box.close(); }); }
  const label = SLOTS.find(x => x[0] === slot)[1], bag = c.inventaire || [], now = wornIn(c, slot), can = bag.filter(i => slotsFor(i).includes(slot) && i !== now);
  const acNow = c.ca ?? wornAC(c);
  const held = now ? Object.fromEntries(gearFacts(c, now).filter(f => f[2] !== undefined).map(f => [f[0], f[2]])) : {};
  const done = async (item, where) => { box.close(); await wear(c, item, where); renderSheet(); renderTray(); if (state.carte) board.tokens(); };
  const card = (i, worn) => {
    const fit = trained(c, i), ac = worn ? null : acWith(c, i, slot), art = el("figure", { className: "equip-art" });
    const img = el("img", { alt: "", src: artOf(i) });
    img.onerror = () => { img.remove(); art.classList.add("drawn"); art.append(icon(itemIcon(i))); };
    art.append(img);
    const go = el("button", { type: "button", className: worn ? "" : "primary", textContent: worn ? t("inventory.unequip") : t("inventory.equip") });
    go.onclick = () => done(i, worn ? null : slot);
    const two = gearOf(i).twoHands && slot === "main" && (wornIn(c, "bouclier") || wornIn(c, "main2"));
    return el("article", { className: "equip-card" + (worn ? " worn" : "") + (fit === false ? " untrained" : "") }, art,
      el("div", { className: "equip-text" },
        el("h3", {}, rn(i.nom), ...(fit === null ? [] : [el("small", { className: "trained " + (fit ? "yes" : "no"), textContent: fit ? t("inventory.trained_yes") : t("inventory.trained_no") })])),
        el("dl", {}, ...gearFacts(c, i).flatMap(([k, v, n]) => {            // against the piece in place: what is gained or lost, in green or red
          const was = worn ? undefined : held[k], d = n !== undefined && was !== undefined ? n - was : 0;
          const gap = d ? [" ", el("span", { className: "equip-delta " + (d > 0 ? "up" : "down"), title: t("inventory.compared_to", {item: rn(now.nom)}),
            textContent: "[" + (d > 0 ? "+" : "−") + String(Math.abs(d)).replace(".", ",") + (k === "dégâts" ? " " + t("inventory.on_average") : "") + "]" })] : [];
          return [el("dt", { textContent: k === "dégâts" ? t("inventory.fact_damage") : k }), el("dd", {}, v, ...gap)];
        })),
        ...(ac !== null && ac !== acNow ? [el("p", { className: "equip-gain " + (ac > acNow ? "up" : "down") }, t("inventory.ac_change", {from: acNow, to: ac}) + " ",
          el("span", { className: "equip-delta " + (ac > acNow ? "up" : "down"), textContent: "[" + (ac > acNow ? "+" : "−") + Math.abs(ac - acNow) + "]" }))] : []),
        ...(two ? [el("p", { className: "equip-gain down", textContent: t("inventory.two_handed_message") })] : []),
        ...(fit === false ? [el("p", { className: "equip-gain down", textContent: gearOf(i).genre === "arme" ? t("inventory.weapon_no_proficiency") : gearOf(i).genre === "bouclier" ? t("inventory.shield_no_proficiency") : t("inventory.armor_no_proficiency") })] : []),
        go));
  };
  const close = el("button", { type: "button", textContent: t("misc.close") });
  close.onclick = () => box.close();
  box.replaceChildren(el("header", {}, el("h2", { textContent: t("inventory.equip_slot_title", {slot: label, name: c.nom}) }), close),
    ...(now ? [el("p", { className: "equip-sub", textContent: t("inventory.worn_now") }), el("div", { className: "equip-cards" }, card(now, true))] : []),
    el("p", { className: "equip-sub", textContent: can.length ? t("inventory.in_bag") : t("inventory.nothing_in_bag") }),
    el("div", { className: "equip-cards" }, ...can.map(i => card(i, false))));
  if (!box.open) box.showModal();
}
function wornBlock(c) {
  const bag = c.inventaire || [];
  if (!bag.some(i => slotsFor(i).length)) return [];
  const badge = i => { const t = trained(c, i); return t === null ? [] : [el("small", { className: "trained " + (t ? "yes" : "no"), textContent: t ? L10N.t("sheet.proficient") : L10N.t("sheet.not_proficient") })]; };
  const open = wornOpen[c.nom] || "", started = bag.some(i => i.porte);
  const parts = [el("h2", { className: "sec" }, icon("armor"), el("span", { textContent: t("inventory.what_i_wear") }), el("small", { className: "worn-ac", textContent: t("sheet.ac_short", {ac: c.ca ?? "?"}) }))];
  if (!started) parts.push(el("p", { className: "muted small worn-hint", textContent: t("inventory.worn_hint") }));
  parts.push(el("div", { className: "worn" }, ...SLOTS.map(([slot, label]) => {
    const it = wornIn(c, slot), b = el("button", { type: "button", className: "worn-slot" + (it ? " full" : "") + (open === slot ? " on" : "") },
      el("small", { textContent: label }), it ? icon(itemIcon(it)) : el("span", { className: "ico none" }), el("b", { textContent: it ? rn(it.nom) : t("inventory.choose") }), ...(it ? badge(it) : []), el("span", { className: "worn-go", ariaHidden: "true", textContent: "›" }));
    b.dataset.slot = slot;
    b.setAttribute("aria-expanded", String(open === slot));
    b.onclick = () => openEquip(c, slot);
    return b;
  })));
  const notes = gearNotes(c);
  if (notes.length) parts.push(el("ul", { className: "worn-notes" }, ...notes.map(n => el("li", { textContent: n }))));
  return parts;
}
const bagView = {};            // per character: the filter of its inventory on this screen
async function markToSell(c, i, on) {            // kept on the sheet: the list of what to sell is ready when a merchant is met
  if (on) i.vendre = true; else delete i.vendre;
  await putSheet(c.id, c).catch(() => null);
}
/* The inventory on the sheet: a filter by kind of object, each object with its icon, its button to use it and its mark "to sell". */
function bagSection(c) {
  const all = c.inventaire || [];
  if (!all.length) return [];
  const groups = [...new Map(all.map(i => { const k = itemKind(i); return [k.label, k]; })).values()], selling = all.filter(i => i.vendre);
  let view = bagView[c.nom] || "";
  if (view && view !== "$" && !groups.some(g => g.label === view) || (view === "$" && !selling.length)) view = bagView[c.nom] = "";
  const chip = (id, text) => { const b = el("button", { type: "button", className: "bag-chip" + (view === id ? " on" : ""), textContent: text }); b.setAttribute("aria-pressed", String(view === id)); b.onclick = () => { bagView[c.nom] = id; renderSheet(); }; return b; };
  const shown = all.filter(i => !view || (view === "$" ? i.vendre : itemKind(i).label === view));
  const parts = [...wornBlock(c), el("h2", { className: "sec" }, icon("pack"), el("span", { textContent: t("sheet.bag_count", {n: all.length}) }))];
  if (groups.length > 1 || selling.length) parts.push(el("div", { className: "bag-chips" }, chip("", t("sheet.all_items_2")), ...groups.map(g => chip(g.label, t("sheet.item_kind_count", {kind: g.label, count: all.filter(i => itemKind(i).label === g.label).length}))), ...(selling.length ? [chip("$", t("sheet.to_sell_count", {count: selling.length}))] : [])));
  parts.push(...shown.map(i => itemLine(c, i)));
  if (selling.length) {
    const sell = el("button", { type: "button", className: "bag-sell", textContent: t("inventory.offer_to_sell", {count: selling.length}), title: t("inventory.offer_to_sell_title") });
    sell.onclick = () => { who = c.nom; renderWho(); say(`Je voudrais vendre : ${selling.map(i => i.qte > 1 ? `${i.nom} × ${i.qte}` : i.nom).join(", ")}.`); };
    parts.push(sell);
  }
  return parts;
}
const itemCard = i => showCard({ name: i.qte > 1 ? `${rn(i.nom)} × ${i.qte}` : i.nom, kind: { arme: t("page.index.arme"), armure: t("page.index.armure"), bouclier: t("page.index.bouclier"), objet: t("inventory.kind_item"), magique: i.harmonisation ? t("inventory.kind_magic_attuned") : t("inventory.kind_magic") }[i.genre] || t("inventory.kind_item"),
  iconKind: itemIcon(i), detail: i.detail || t("sheet.no_special_rules") });
let grimoire = [];
const levelShown = n => Number(n) ? t("sheet.level_label", {level: n}) : t("spells.cantrip"), levelLabel = n => Number(n) ? `niveau ${n}` : "sort mineur";          // stored on the sheet: always French
const sheetClass = () => fold($("#sheet-form").elements.classe.value).replace(/[^a-z]/g, "");
function formCharacter() {             // the big sheet as it stands, enough of it to count its spells
  const f = $("#sheet-form");
  return { nom: f.elements.nom?.value || t("sheet.this_character"), classe: f.elements.classe?.value || "", niveau: Number(f.elements.niveau?.value) || 1, sorts_connus: $$("#spells .spell").map(r => r.spell) };
}
function renderFormOwed() {
  const host = $("#spells"), old = $("#spells-owed-form");
  if (!host) return;
  const c = formCharacter(), owed = grimoire.length ? spellsOwed(c) : null;
  const text = owed ? [owed.slots ? tn("spells.spell_slots_to_choose", owed.slots, {top: owed.top}) : "", owed.cantrips ? tn("spells.cantrips_to_pick", owed.cantrips, {cantrips: owed.cantrips}) : ""].filter(Boolean).join(", ") : "";
  if (!owed) return void old?.remove();
  if (old && old.dataset.text === text) return;
  const b = el("button", { type: "button", id: "spells-owed-form", className: "spells-owed", textContent: text });
  b.dataset.text = text;
  b.onclick = () => openSpellChoice(formCharacter(), picked => { for (const g of picked) addSpell(g); });
  if (old) old.replaceWith(b); else host.before(b);
}
function spellRow(s) {
  const fx = spellEffect(s);
  const row = el("div", { className: "item spell" }, icon(spellIcon(s)),
    el("span", { className: "item-name" }, el("strong", { textContent: rn(s.nom) }), el("small", { textContent: L10N.rspell(s.nom)?.detail || rn(s.detail) || levelShown(s.niveau) }), ...(fx ? [el("small", { className: "spell-fx", textContent: fx })] : [])),
    el("button", { type: "button", textContent: t("spells.remove"), onclick: () => row.remove() }));
  row.spell = s;
  return row;
}
function addSpell(s) {
  const rows = $$("#spells .spell");
  if (!rows.some(r => fold(r.spell.nom) === fold(s.nom))) {
    const mine = { nom: s.nom, niveau: s.niveau || 0, detail: s.detail || levelLabel(s.niveau) };
    if (s.zone) mine.zone = s.zone;
    if (s.attaque) mine.attaque = s.attaque;
    const all = [...rows.map(r => r.spell), mine].sort((a, b) => a.niveau - b.niveau || a.nom.localeCompare(b.nom, "fr"));
    $("#spells").replaceChildren(...all.map(spellRow));
  }
  $("#spell-search").value = ""; searchSpells();
}
function searchSpells() {
  const box = $("#spell-results"), k = fold($("#spell-search").value.trim()), lvl = $("#spell-level").value, cls = sheetClass();
  const browsing = lvl !== "" && k.length < 2;
  $("#spell-search").setAttribute("aria-expanded", k.length >= 2 || browsing);
  if (k.length < 2 && !browsing) { box.hidden = true; return; }
  const known = grimoire.some(s => s.classes?.some(c => fold(c) === cls));
  const only = $("#spell-mine").checked && known && !spellFeats().length;
  const rank = s => fold(s.nom).startsWith(k) ? 0 : 1;
  const hits = grimoire.filter(s => (lvl === "" || String(s.niveau) === lvl) && (!only || s.maison || s.classes.some(c => fold(c) === cls))
    && (k.length < 2 || fold(s.nom).includes(k) || fold(s.en).includes(k))).sort((a, b) => rank(a) - rank(b) || a.niveau - b.niveau || a.nom.localeCompare(b.nom, "fr"));
  box.replaceChildren(...hits.slice(0, browsing ? 60 : 8).map(s => {
    const b = el("button", { type: "button" }, el("strong", { textContent: rn(s.nom) }),
      el("small", { textContent: [s.maison ? t("spells.homebrew_spell") : "", L10N.rspell(s.nom)?.detail || rn(s.detail) || levelShown(s.niveau), s.classes?.length ? s.classes.map(rn).join(", ") : ""].filter(Boolean).join(", ") }));
    b.onclick = () => addSpell(s);
    return el("li", {}, b);
  }));
  if (!hits.length) box.replaceChildren(el("li", { className: "muted small", textContent: only
    ? t("spells.search_note_mine")
    : t("spells.search_note_other") }));
  box.hidden = false;
}
function homebrewDetail(i) {
  if (i.genre === "sort") return [levelLabel(i.niveau), i.zone_forme && i.zone_taille ? `${{ sphere: "sphère", cone: "cône", ligne: t("homebrew.shape_line"), cube: t("homebrew.shape_cube") }[i.zone_forme]} de ${i.zone_taille} m` : "", i.note].filter(Boolean).join(", ");
  const dex = { oui: " + Dex", max2: " + Dex (2 au plus)", non: "" };
  const head = i.genre === "arme" ? [`${i.degats || ""} ${i.type || ""}`.trim(), i.proprietes].filter(Boolean).join(", ")
    : i.genre === "armure" && i.ca ? `CA ${i.ca}${dex[i.dex] ?? ""}` : i.genre === "bouclier" ? `CA +${i.ca || 2}` : "";
  return [head, i.note].filter(Boolean).join(" ; ");
}
function renderHomebrew() {
  const mine = [...catalog, ...grimoire].filter(i => i.maison);
  $("#homebrew-list").replaceChildren(...mine.map(i => el("li", {},
    el("span", {}, el("strong", { textContent: i.nom }), el("small", { textContent: [i.genre === "sort" ? t("homebrew.spell_label") : "", i.detail].filter(Boolean).join(", ") })),
    el("button", { type: "button", textContent: t("sheet.delete"), onclick: async () => {
      if (!confirm(t("homebrew.delete_confirm", {name: i.nom}))) return;
      await fetch("/api/equipment/custom/" + encodeURIComponent(i.nom), { method: "DELETE" });
      await loadCatalog();
    } }))));
}

const SHEET_FIELDS = ["nom", "joueur", "niveau", "classe", "sous_classe", "espece", "historique", "age", "taille", "poids", "apparence", "ca", "pv_max", "vitesse",
  "maitrise", "initiative", "perception_passive", "sort_carac", "sort_dd", "sort_attaque", "sorts", "capacites", "equipement", "notes", "histoire", "po", "pa", "pc", "train_de_vie"];
function fillSheet(c) {
  sheetBase.form = c?.id ? ownedPart(c) : undefined;          // the purse and bag as the form shows them, sent back with the form
  current = c;
  const f = $("#sheet-form");
  f.hidden = false; $("#sheet-empty").hidden = true;
  f.reset();
  for (const k of SHEET_FIELDS) if (c[k] !== undefined && c[k] !== null) f.elements[k].value = c[k];
  for (const [k] of ABILITIES) {
    f.elements["car_" + k].value = c.caracteristiques?.[k] ?? 10;
    f.elements["save_" + k].checked = (c.sauvegardes || []).includes(k);
  }
  for (const b of $$("#skills button")) b.dataset.level = c.competences?.[b.dataset.skill] || 0;
  for (let n = 1; n <= 9; n++) f.elements["slot_" + n].value = c.emplacements?.[n] || 0;
  $("#attacks").replaceChildren(...(c.attaques || []).map(attackRow));
  $("#items").replaceChildren(...(c.inventaire || []).map(itemRow));
  $("#spells").replaceChildren(...(c.sorts_connus || []).map(spellRow));
  $("#spell-search").value = ""; $("#spell-level").value = ""; searchSpells();
  $("#item-search").value = ""; searchItems("");
  buildPortraits(c.portrait || portraits[0]);
  story.reset();
  setTimeout(buildLifestyles, 0);           // once the form holds this character's purse and choice
  $("#delete-char").hidden = !c.id;
  $("#sheet-status").textContent = "";
  updateMods();
  armorHint();
  classHint();
  calcPrev = {};
  calc(true);
  renderCharList();
  showTab(c.id ? sheetTab : "perso");
  applyEditLock();
  markTabs();
}
function readSheet() {
  const f = $("#sheet-form"), num = k => f.elements[k].value === "" ? null : Number(f.elements[k].value), txt = k => f.elements[k].value.trim();
  const c = { nom: txt("nom"), joueur: txt("joueur"), niveau: num("niveau") || 1, classe: txt("classe"), sous_classe: txt("sous_classe"),
    espece: txt("espece"), historique: txt("historique"), age: txt("age"), taille: txt("taille"), poids: txt("poids"), apparence: txt("apparence"), ca: num("ca"), pv_max: num("pv_max"), vitesse: num("vitesse"),
    maitrise: num("maitrise"), initiative: num("initiative"), perception_passive: num("perception_passive"),
    portrait: $('#portraits button[aria-pressed="true"]')?.dataset.portrait || null,
    caracteristiques: {}, modificateurs: {}, sauvegardes: [], competences: {}, attaques: [], emplacements: {},
    sort_carac: txt("sort_carac"), sort_dd: num("sort_dd"), sort_attaque: num("sort_attaque"),
    po: num("po") || 0, pa: num("pa") || 0, pc: num("pc") || 0, train_de_vie: txt("train_de_vie"),
    sorts: txt("sorts"), capacites: txt("capacites"), equipement: txt("equipement"), notes: txt("notes"), histoire: txt("histoire") };
  const feats = featureList(c);            // the same list as data, for whoever reads the saved sheet
  c.capacites_liste = feats.cards.map(x => ({ nom: x.name, effet: x.effect, origine: x.tag, auto: !!x.auto }));
  c.ressources = Object.fromEntries(feats.resources.map(r => r.split(" : ")).filter(r => r.length === 2));
  for (const [k] of ABILITIES) {
    c.caracteristiques[k] = num("car_" + k) ?? 10;
    c.modificateurs[k] = mod(c.caracteristiques[k]);
    if (f.elements["save_" + k].checked) c.sauvegardes.push(k);
  }
  for (const b of $$("#skills button")) if (Number(b.dataset.level)) c.competences[b.dataset.skill] = Number(b.dataset.level);
  for (let n = 1; n <= 9; n++) if (num("slot_" + n)) c.emplacements[n] = num("slot_" + n);
  for (const row of $$("#attacks .attack")) {
    const [nom, bonus, degats] = $$("input", row).map(i => i.value.trim());
    if (nom) c.attaques.push({ nom, bonus, degats });
  }
  c.sorts_connus = $$("#spells .spell").map(r => r.spell);
  c.inventaire = $$("#items .item:not(.spell)").map(r => ({ ...r.item, qte: Math.max(1, Number($("input", r).value) || 1) }));
  return c;
}
/* Other games this table has (data/games/, server/games.py): their ready-made characters are made here; their sheets keep the table's
   shape, so the screens show and roll them as usual, but the big form of the fifth edition must not rewrite what the game decided. */
let otherGames = [];
const gameOf = c => otherGames.find(g => g.id === c?.jeu);
const gameVariant = c => gameOf(c)?.variantes?.liste?.find(v => String(v.id) === String(c.variante))?.nom || gameOf(c)?.nom || c.jeu;
async function loadGames() {
  try { otherGames = await (await fetch("/api/games")).json(); } catch { otherGames = []; }
  $("#game-open").hidden = !otherGames.some(g => g.modeles.length);
}
function openGameChar(want) {
  const f = $("#game-form").elements, games = otherGames.filter(g => g.modeles.length);
  f.jeu.replaceChildren(...games.map(g => el("option", { value: g.id, textContent: g.nom })));
  if (typeof want === "string" && games.some(g => g.id === want)) f.jeu.value = want;
  $("#game-pick").hidden = games.length < 2;
  const fill = () => {
    const g = games.find(x => x.id === f.jeu.value) || games[0], groups = [...new Set(g.modeles.map(m => m.cadre))];
    const opt = m => el("option", { value: m.id, textContent: m.nom });
    f.modele.replaceChildren(...(groups.length > 1 ? groups.map(k => el("optgroup", { label: k || g.nom }, ...g.modeles.filter(m => m.cadre === k).map(opt))) : g.modeles.map(opt)));
    const list = g.variantes?.liste || [];
    f.variante.replaceChildren(...list.map(v => el("option", { value: v.id, textContent: v.nom })));
    $("#game-variant").hidden = !list.length;
    $("#game-variant span").textContent = g.variantes?.nom || "";
    $("#game-char h2").textContent = t("start.new_hero") + " · " + g.nom;
    about();
  };
  const about = () => {
    const g = games.find(x => x.id === f.jeu.value) || games[0], m = g.modeles.find(x => x.id === f.modele.value), list = g.variantes?.liste || [];
    $("#game-about").textContent = [m?.resume, list.find(v => String(v.id) === f.variante.value)?.resume].filter(Boolean).join(" ");
    const groups = [...new Set(g.modeles.map(x => x.cadre))];          // the same choices as faces and pills: the selects above stay the form's own values
    $("#game-faces").replaceChildren(...groups.flatMap(k => [...(groups.length > 1 ? [el("h3", { textContent: k || g.nom })] : []), el("div", { className: "face-row" }, ...g.modeles.filter(x => x.cadre === k).map(x => {
      const b = el("button", { type: "button", className: "hero-face" + (x.id === f.modele.value ? " on" : ""), title: x.resume || "" }, el("img", { alt: "", src: ART + (x.portrait || "tok_inconnu.jpg") }), el("strong", { textContent: x.nom }));
      b.setAttribute("aria-pressed", String(x.id === f.modele.value));
      b.onclick = () => { f.modele.value = x.id; about(); };
      return b;
    }))]));
    $("#game-tiers").replaceChildren(...list.map(v => {
      const b = el("button", { type: "button", className: "hero-tier" + (String(v.id) === f.variante.value ? " on" : ""), textContent: v.nom, title: v.resume || "" });
      b.setAttribute("aria-pressed", String(String(v.id) === f.variante.value));
      b.onclick = () => { f.variante.value = v.id; about(); };
      return b;
    }));
  };
  f.jeu.onchange = fill; f.modele.onchange = f.variante.onchange = about;
  f.nom.value = ""; $("#game-note").textContent = "";
  fill();
  $("#game-char").showModal();
}
async function makeGameChar(e) {
  if (e.submitter?.value !== "make") return;
  e.preventDefault();
  const f = $("#game-form").elements, nom = f.nom.value.trim();
  if (characters.some(c => fold(c.nom) === fold(nom))) return void ($("#game-note").textContent = t("sheet.name_already_exists", {name: nom}));
  const r = await fetch(`/api/games/${f.jeu.value}/characters`, { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ modele: f.modele.value, variante: f.variante.value || null, nom, joueur: f.joueur.value.trim() }) });
  if (!r.ok) return void ($("#game-note").textContent = t("games.failed"));
  const made = await r.json();
  $("#game-char").close();
  await loadCharacters();
  const c = characters.find(x => x.id === made.id);
  if (!c) return;
  if (!$("#view-sheets").hidden || state.started) return void fillSheet(c);
  device.seat = [...device.seat.filter(id => (characters.find(x => x.id === id)?.jeu || "") === (c.jeu || "")), c.id].slice(-3); device.watch = false;          // made from the screen before a game: the new hero sits down
  device.save(); followParty(); fitSeats(); renderWho(); renderSeat(); adventureCards();
}
function renderCharList() {
  $("#chars").replaceChildren(...characters.map(c => {
    const b = el("button", { type: "button", className: current?.id === c.id ? "on" : "" },
      el("img", { src: ART + (c.portrait || "tok_inconnu.jpg"), alt: "" }),
      el("strong", { textContent: c.nom }), el("small", { textContent: [c.jeu ? c.classe : rn(c.classe), c.jeu ? gameVariant(c) : c.niveau && t("sheet.level_label", {level: c.niveau}), c.joueur].filter(Boolean).join(", ") }));
    b.onclick = () => fillSheet(c);
    return el("li", {}, b);
  }));
}
/* The purse and the bag are also written by the table while the game runs (the GM's coins and loot). A screen saving a sheet it loaded
   earlier would put the old ones back: it sends them as it loaded them ("_avant"), and the server keeps its own where the player
   changed nothing. */
const sheetBase = {};
const ownedPart = c => JSON.parse(JSON.stringify({ po: c.po ?? null, pa: c.pa ?? null, pc: c.pc ?? null, inventaire: c.inventaire ?? null }));
const putSheet = (id, body, base = sheetBase[id]) => fetch("/api/characters/" + id, { method: "PUT", headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ ...body, ...(base ? { _avant: base } : {}), ...(masterCode ? { _code: masterCode } : {}) }) });
async function loadCharacters() {
  characters = (await (await fetch("/api/characters")).json()).map(withSubclassSpells);
  for (const c of characters) if (c.id) sheetBase[c.id] = ownedPart(c);
  renderCharList(); renderWho(); renderState(); hello();
}
/* The spells a subclass always has prepared (Fiend Patron, Life Domain, oaths...) are written only in the text of its feature, as the
   book lists them: "toujours préparés : Mains brûlantes, Injonction... ; au niveau 5 Boule de feu...". They are added here to the
   character's known spells, up to its level, taken from the spell list (web/spells.json), so the combat pane offers them like the
   others; they are marked "toujours" and never counted among the spells the player picks. */
function subclassSpells(c) {
  const lane = Object.entries(subclassLevels || {}).find(([n, d]) => fold(n) === fold(c.sous_classe) && fold(d.classe) === fold(c.classe))?.[1];
  if (!lane || !grimoire.length) return [];
  const level = Number(c.niveau) || 1, byLength = [...grimoire].sort((a, b) => b.nom.length - a.nom.length), out = [];
  const esc = t => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  for (const [at, rows] of Object.entries(lane.niveaux)) for (const [, text] of rows) {
    const after = String(text).split(/toujours prépar\S*/)[1];
    if (after === undefined || Number(at) > level) continue;
    for (const part of after.split(";")) {
      const m = part.match(/niveaux? (\d+)/);
      if ((m ? Number(m[1]) : Number(at)) > level) continue;
      let rest = fold(part);
      for (const sp of byLength) {
        const re = new RegExp(`(^|[^a-z0-9])${esc(fold(sp.nom))}(?![a-z0-9])`);
        if (re.test(rest)) { rest = rest.replace(re, "$1 "); out.push(sp); }
      }
    }
  }
  return out;
}
function withSubclassSpells(c) {
  const known = (c.sorts_connus || []).filter(x => !x.toujours), have = new Set(known.map(x => fold(x.nom)));
  const extra = subclassSpells(c).filter(sp => !have.has(fold(sp.nom))).map(({ classes, en, ...sp }) => ({ ...sp, toujours: true }));
  return extra.length || (c.sorts_connus || []).length !== known.length ? { ...c, sorts_connus: [...known, ...extra].sort((a, b) => a.niveau - b.niveau || a.nom.localeCompare(b.nom, "fr")) } : c;
}
function refreshSubclassSpells() {          // the spell list or the subclass data arrived after the characters
  if (!characters.length || !grimoire.length || !Object.keys(subclassLevels || {}).length) return;
  characters = characters.map(withSubclassSpells);
  renderCharList(); renderWho(); renderState();
}

/* ---------- Wiring ---------- */
function openOnly(id) {
  if (matchMedia("(min-width: 1101px)").matches && document.body.classList.contains("playing")) {      // the history is docked: only the settings open and close
    if (id === "settings") $("#settings").hidden = !$("#settings").hidden;
    return;
  }
  for (const d of ["history", "settings"]) $("#" + d).hidden = d !== id || !$("#" + d).hidden;
}
async function init() {
  if (PROJECTOR) document.body.classList.add("projector");
  device.load();
  buildSheetForm();
  [cues, portraits] = await Promise.all([fetch("/api/audio-cues").then(r => r.json()), fetch("/api/portraits").then(r => r.json())]);
  audio.resume();
  const advs = await (await fetch("/api/adventures")).json();
  adventureList = advs;
  $("#adventure").replaceChildren(...advs.map(a => el("option", { value: a.id, textContent: a.title })));
  await loadCharacters();
  await loadCampaigns();
  connect();

  $("#open-history").onclick = () => openOnly("history");
  $("#open-settings").onclick = () => openOnly("settings");
  $("#open-sheets").onclick = $("#start-sheets").onclick = () => { $("#view-sheets").hidden = false; };
  for (const b of $$("[data-close]")) b.onclick = () => { $("#" + b.dataset.close).hidden = true; };
  $("#start").onclick = () => {
    const v = $("#campaign").value, name = $("#campaign-name").value.trim();
    if (v === "+" && !name) { $("#campaign-name").focus(); $("#campaign-note").textContent = t("campaign.name_needed"); return; }
    if (ws?.readyState !== 1) { $("#campaign-note").textContent = t("campaign.not_connected_yet"); return; }
    if (characters.length && !characters.some(fitsTable)) {          // nobody to play this game: the way to make a hero is shown, not a game with the wrong sheets
      const tile = $(".seat-new"); tile?.scrollIntoView({ block: "center", behavior: "smooth" }); tile?.animate?.([{ transform: "scale(1)" }, { transform: "scale(1.18)" }, { transform: "scale(1)" }], { duration: 500, iterations: 2 });
      return;
    }
    audio.unlock();
    send({ type: "start", adventure: $("#adventure").value, campaign: v === "+" ? "" : v, campaign_name: v === "+" ? name : "" });
    $("#start").disabled = true;
  };
  $("#campaign").onchange = renderCampaign;
  $("#text-form").onsubmit = e => { e.preventDefault(); audio.unlock(); say($("#text").value); $("#text").value = ""; };
  $("#hush").onclick = () => audio.hush();
  /* With figurines on, the whole figure answers a press, not only its base; where two overlap, the one in front (web/figs.js pick). */
  for (const type of ["pointerdown", "click", "contextmenu"]) $("#board").addEventListener(type, ev => {
    if (!window.figs?.on || PROJECTOR || ev.target.closest("button:not(.token), input, select, a, label, #plan")) return;
    const was = board.figPress, near = was && type !== "pointerdown" && Math.hypot(ev.clientX - was.x, ev.clientY - was.y) < 10 && performance.now() - was.t < 1500;
    const name = near ? was.name : window.figs.pick(ev.clientX, ev.clientY), el = name && board.els.get(name);          // the click goes to the figure that was pressed (a press may stir the figures)
    if (type === "pointerdown") board.figPress = name ? { name, x: ev.clientX, y: ev.clientY, t: performance.now() } : null;
    if (!el || el.contains(ev.target)) return;
    ev.stopPropagation();
    if (type === "contextmenu") ev.preventDefault();
    el["on" + type]?.(ev);
  }, true);
  $("#board").addEventListener("pointermove", ev => {          // the hand shows over a figure
    if (!window.figs?.on || ev.pointerType !== "mouse" || board.drag) return;
    cancelAnimationFrame(board.hoverAsk);
    board.hoverAsk = requestAnimationFrame(() => { $("#board").classList.toggle("over-fig", !!window.figs.pick(ev.clientX, ev.clientY)); });
  });
  new ResizeObserver(() => { document.body.style.setProperty("--talk", $("#talk").offsetHeight + "px"); placeVoice($("#voice").classList.contains("top")); }).observe($("#talk"));
  new ResizeObserver(() => placeVoice($("#voice").classList.contains("top"))).observe($("#stage"));      // subtitles and map stay above it
  const restack = () => { stackNotices(); clearTimeout(restack.later); restack.later = setTimeout(stackNotices, 500); };          // again once their entrances have played
  for (const id of ["order", "your-turn", "turn-banner", "roll", "voice"])          // the notices over the top of the map never cover one another
    new MutationObserver(restack).observe($("#" + id), { attributes: true, attributeFilter: ["hidden", "class"], childList: true, subtree: true, characterData: true });
  new MutationObserver(restack).observe(document.body, { attributes: true, attributeFilter: ["class"] });
  addEventListener("resize", restack);
  $("#sound-wake").onclick = () => audio.unlock();
  document.addEventListener("pointerdown", () => { if (device.sound && !PROJECTOR) audio.unlock(); }, true);      // any tap brings the sound back
  for (const id of ["sound-on", "sound-on-2"]) $("#" + id).onchange = e => {
    device.sound = e.target.checked;
    if (device.sound) { audio.unlock(); audio.resume(); } else { audio.hush(); audio.stopBeds(); audio.notice(); }
    device.save(); renderSeat();
  };
  $("#change-seat").onclick = () => { $("#settings").hidden = true; seatOpen = true; renderState(); };
  $("#leave-game").onclick = () => {
    const names = device.mine().map(c => c.nom);
    if (!names.length || !confirm(t("game.leave_confirm", {names: names.join(", ")}))) return;
    send({ type: "leave", noms: names });
    device.seat = []; device.watch = true; device.save();
    $("#settings").hidden = true; renderWho(); renderSeat(); renderState();
  };
  $("#close-start").onclick = () => { seatOpen = false; if (!device.mine().length) { device.watch = true; device.save(); } renderState(); };
  $("#end-game").onclick = $("#end-top").onclick = () => {
    const camp = state.campagne;
    if (!camp) {
      $("#save-name").value = "Partie du " + new Date().toLocaleDateString("fr-FR", { day: "numeric", month: "long" });
      $("#settings").hidden = true;
      return $("#save-game").showModal();
    }
    if (!confirm(camp ? t("campaign.end_session_ask", {n: camp.seance, name: camp.nom})
      : t("campaign.end_game_confirm"))) return;
    send({ type: camp ? "end" : "reset" });
    $("#settings").hidden = true;
  };

  $("#save-form").onsubmit = e => {
    const how = e.submitter?.value, name = $("#save-name").value.trim();
    if (how === "save" && !name) { e.preventDefault(); return $("#save-name").focus(); }
    if (how === "save") send({ type: "end", campaign_name: name });
    else if (how === "drop") send({ type: "reset" });
  };

  const m = $("#mic");
  m.onpointerdown = e => { e.preventDefault(); m.setPointerCapture(e.pointerId); micStart(); };
  m.onpointerup = m.onpointercancel = micStop;
  document.addEventListener("keydown", e => {
    if (e.code === "Space" && !e.repeat && !/INPUT|TEXTAREA|SELECT|BUTTON/.test(document.activeElement.tagName) && $("#view-sheets").hidden) { e.preventDefault(); micStart(); }
  });
  document.addEventListener("keyup", e => { if (e.code === "Space") micStop(); });
  window.addEventListener("resize", () => board.light());
  $("#plan-ok").onclick = () => board.confirmPlan();
  $("#plan-cancel").onclick = () => { board.cancelPlan(); board.cancelLeap(); };
  document.addEventListener("keydown", e => { if (e.key === "Escape") { board.cancelPlan(); board.cancelAim(); board.cancelLeap(); } });
  $("#aim-ok").onclick = () => board.confirmAim();
  $("#aim-cancel").onclick = () => board.leaping ? board.cancelLeap() : board.cancelAim();
  $("#board").addEventListener("pointermove", e => { if (e.pointerType === "mouse") board.leaping ? board.leapFrom(e) : board.aimFrom(e); });
  $("#board").addEventListener("pointerdown", e => { if (board.leaping) board.leapFrom(e); else if (board.aiming && !e.target.closest("#aim")) board.aimFrom(e); });

  $$("#dice button").forEach(b => b.onclick = () => {
    const d = Number(b.dataset.d), r = 1 + Math.floor(Math.random() * d);
    $("#dice-result").replaceChildren(el("strong", { textContent: `d${d} : ${r}` }), "  ",
      el("button", { type: "button", textContent: t("dice.tell_gm"), onclick: () => say(L10N.proto("proto.die_says", {d, r})) }));
  });
  for (const [id, key] of [["vol-voice", "voice"], ["vol-music", "music"], ["vol-amb", "amb"], ["vol-sfx", "sfx"]])
    $("#" + id).oninput = e => audio.setVol(key, e.target.value / 100);
  fetch("/api/health").then(r => r.json()).then(h => { const lamp = h.lamp || { available: h.lampe?.dispo, active: h.lampe?.active }; $("#lamp-row").hidden = !lamp.available; $("#lamp-on").checked = lamp.active !== false; }).catch(() => {});
  $("#lamp-on").onchange = e => send({ type: "lamp", on: e.target.checked });          // the room's lamp: given to the game or taken back, for everybody
  for (const key of ["narrator", "fight"]) {
    const box = $("#pace-" + key);
    box.value = Math.round(VOICE_PACE[key] * 100);
    $(`#pace-${key}-value`).textContent = box.value + " %";
    box.oninput = e => setPace(key, +e.target.value);
  }

  $("#new-char").onclick = () => fillSheet({ nom: "", niveau: 1, ca: 10, pv_max: 10, vitesse: 9, maitrise: 2 });
  $("#add-attack").onclick = () => $("#attacks").append(attackRow());
  $("#item-search").oninput = e => searchItems(e.target.value);
  $("#item-search").onkeydown = e => {
    if (e.key === "Enter") { e.preventDefault(); $("#item-results button")?.click(); }
    if (e.key === "Escape") { e.target.value = ""; searchItems(""); }
  };
  $("#spell-search").oninput = searchSpells;
  $("#spell-level").onchange = searchSpells;
  $("#spell-mine").onchange = searchSpells;
  $("#spell-search").onkeydown = e => {
    if (e.key === "Enter") { e.preventDefault(); $("#spell-results button")?.click(); }
    if (e.key === "Escape") { e.target.value = ""; $("#spell-level").value = ""; searchSpells(); }
  };
  $("#ac-apply").onclick = () => { $("#sheet-form").elements.ca.value = $("#ac-hint").dataset.ca; armorHint(); };
  $("#sheet-form").addEventListener("input", e => {
    if (/^(car_DEX|car_CON|car_SAG|ca|capacites|classe)$/.test(e.target.name)) armorHint();
    if (/^(classe|sous_classe|niveau|maitrise|sort_|car_|save_|slot_|capacites)/.test(e.target.name)) classHint();
    if (e.target.name === "classe") searchSpells();
    updateMods();
    if (!/^(initiative|perception_passive|pv_max|vitesse)$/.test(e.target.name) && !e.target.closest("#attacks")) calc();      // a number typed by hand is never overwritten
    else calc(true);
  });
  $("#calc-apply").onclick = applyCalc;
  $("#quick-open").onclick = openQuick;
  $("#game-open").onclick = openGameChar;
  $("#game-form").onsubmit = makeGameChar;
  loadGames().then(() => { renderCharList(); renderSeat(); });
  $("#look-close").onclick = () => $("#look").close();
  $("#look").onclick = e => { if (e.target === $("#look")) $("#look").close(); };
  for (const b of $$("#sheet-tabs button")) b.onclick = () => showTab(b.dataset.tab);
  $("#sheet-tabs").onkeydown = e => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    const all = $$("#sheet-tabs button"), i = all.findIndex(b => b.dataset.tab === sheetTab), next = all[(i + (e.key === "ArrowRight" ? 1 : all.length - 1)) % all.length];
    showTab(next.dataset.tab); next.focus();
  };
  new MutationObserver(markTabs).observe($("#sheet-form"), { subtree: true, attributes: true, attributeFilter: ["hidden"] });
  $("#sheet-form").addEventListener("invalid", e => {            // a wrong value on a page that is not shown: go there, so the browser can say what is wrong
    const pageOf = e.target.closest(".tab-page");
    if (pageOf && pageOf.hidden) { showTab(pageOf.dataset.tab); setTimeout(() => e.target.reportValidity(), 0); }
  }, true);
  $("#sheet-form").elements.capacites.addEventListener("input", renderFeatureCards);
  $("#own-add").onclick = addOwnFeature;
  for (const id of ["own-name", "own-effect"]) $("#" + id).onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); addOwnFeature(); } };
  $("#way-close").onclick = () => $("#way").close();
  $("#way-compare").onchange = () => renderPath($("#way").pathOf, $("#way").pathPick, $("#way").pathClimb);
  $("#path-open").onclick = () => {
    const f = $("#sheet-form"), read = () => ({ nom: f.elements.nom.value.trim(), classe: f.elements.classe.value, sous_classe: f.elements.sous_classe.value, niveau: f.elements.niveau.value,
      portrait: $('#portraits button[aria-pressed="true"]')?.dataset.portrait });
    const climb = current?.id ? () => $("#levelup-open").click() : null;
    const pick = name => { f.elements.sous_classe.value = name; classHint(); $("#way-compare").checked = false; renderPath(read(), pick, climb); };
    openPath(read(), pick, climb);
  };
  $("#levelup-open").onclick = () => {
    if (!current?.id) { $("#sheet-status").textContent = t("sheet.save_before_level_up"); return; }
    openLevelUp({ ...current, ...readSheet(), id: current.id });
  };
  $("#levelup-close").onclick = () => $("#levelup").close();
  $("#levelup-form").onsubmit = e => { e.preventDefault(); applyLevelUp(); };
  $("#quick-random").onclick = () => { $("#quick-form").elements.nom.value = randomName(); };
  $("#quick-form").onsubmit = async e => {
    if (e.submitter?.value !== "make") return;
    e.preventDefault();
    const q = $("#quick-form").elements, nom = q.nom.value.trim() || randomName();
    if (characters.some(c => fold(c.nom) === fold(nom))) { q.nom.value = ""; q.nom.placeholder = t("sheet.name_already_exists", {name: nom}); return q.nom.focus(); }
    quickSheet({ nom, joueur: q.joueur.value.trim(), classe: q.classe.value, espece: q.espece.value, niveau: Number(q.niveau.value) || 1 });
    $("#quick").close();
    $("#sheet-form").requestSubmit();          // saved at once: the newcomer can sit down and play
  };
  $("#class-apply").onclick = applyClass;
  $("#feat-add").onclick = addFeat;
  $("#feat-pick").onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); addFeat(); } };
  loadOptions().then(() => { renderSheet(); renderTray(); renderFormOwed(); refreshSubclassSpells(); });
  fetch("/api/health").then(r => r.json()).then(h => { editFree = h.edit === "free" || h.edition === "libre"; applyEditLock(); }).catch(() => applyEditLock());
  new MutationObserver(() => applyEditLock()).observe($("#attacks"), { childList: true });
  new MutationObserver(() => renderFormOwed()).observe($("#spells"), { childList: true });
  new MutationObserver(() => renderGearBar()).observe($("#items"), { childList: true });
  for (const k of ["classe", "niveau"]) $("#sheet-form").elements[k]?.addEventListener("input", renderFormOwed);          // the texts of the features arrive after the first drawing of the sheet: draw it again with them
  const hb = $("#homebrew"), hf = $("#homebrew-form");
  $$("[data-open-homebrew]").forEach(b => b.onclick = () => {
    $("#homebrew-status").textContent = "";
    if (b.dataset.openHomebrew) hf.dataset.genre = hf.elements.genre.value = b.dataset.openHomebrew;
    hb.showModal();
  });
  $("#homebrew-close").onclick = () => hb.close();
  hf.elements.genre.onchange = e => { hf.dataset.genre = e.target.value; };
  hf.onsubmit = async e => {
    e.preventDefault();
    const v = k => hf.elements[k].value.trim(), genre = v("genre");
    const item = { nom: v("nom"), genre, note: v("detail") };
    if (genre === "arme") Object.assign(item, { degats: v("degats"), type: v("type"), proprietes: v("proprietes"), carac: v("carac") });
    if (genre === "armure") Object.assign(item, { ca: v("ca"), dex: v("dex") });
    if (genre === "bouclier") item.ca = v("ca") || 2;
    if (genre === "sort") Object.assign(item, { niveau: v("niveau") || 0, zone_forme: v("zone_forme"), zone_taille: v("zone_taille") });
    item.detail = homebrewDetail(item); delete item.note;
    const r = await fetch("/api/equipment/custom", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(item) });
    if (!r.ok) { $("#homebrew-status").textContent = t("homebrew.save_failed") + ((await r.json()).detail || t("homebrew.try_again")); return; }
    await loadCatalog();
    hf.reset(); hf.dataset.genre = hf.elements.genre.value = genre;
    $("#homebrew-status").textContent = t("homebrew.added_to_list", {name: item.nom});
  };
  loadCatalog();
  $("#sheet-form").onsubmit = async e => {
    e.preventDefault();
    let c = readSheet();
    const id = current?.id || slug(c.nom);
    if (current?.jeu) c = { ...current, ...Object.fromEntries(["nom", "joueur", "age", "taille", "poids", "apparence", "notes", "histoire"].map(k => [k, c[k]])) };          // the game's numbers and abilities are not this form's to rewrite
    const r = await putSheet(id, c, current?.id === id ? sheetBase.form : undefined);
    if (!r.ok) { $("#sheet-status").textContent = t("sheet.save_failed_check_name"); return; }
    current = await r.json();
    await loadCharacters();
    $("#sheet-status").textContent = state.started ? t("sheet.saved_gm_told") : t("sheet.saved");
  };
  $("#delete-char").onclick = async () => {
    if (!current?.id || !confirm(t("sheet.delete_confirm", {name: current.nom}))) return;
    await fetch("/api/characters/" + current.id, { method: "DELETE" });
    current = null; $("#sheet-form").hidden = true; $("#sheet-empty").hidden = false;
    await loadCharacters();
  };
}
init();
document.addEventListener("visibilitychange", () => { if (!document.hidden && state.carte) board.light(); });
