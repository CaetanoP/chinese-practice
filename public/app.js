// Chinese practice: speak, get transcribed locally by whisper-server, compare pinyin, earn XP.
const { pinyin } = pinyinPro;
const $ = (id) => document.getElementById(id);
const HAN = /[\u4e00-\u9fff]/;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// ================= pinyin =================
const marks = (t) => pinyin(t, { nonZh: "consecutive" });
function syllables(text) {
  const chars = [...text].filter((c) => HAN.test(c));
  if (!chars.length) return [];
  const s = chars.join("");
  const nums = pinyin(s, { toneType: "num", type: "array" });
  const mk = pinyin(s, { type: "array" });
  return chars.map((ch, i) => {
    const m = /^([a-zü]+?)(\d?)$/.exec(nums[i] || "") || [, nums[i] || "", ""];
    return { ch, base: m[1], tone: m[2] || "0", mark: mk[i] };
  });
}
// characters with colored pinyin on top
function rubyHTML(text) {
  const syl = syllables(text);
  let k = 0;
  return [...text].map((c) => {
    if (!HAN.test(c)) return esc(c);
    const s = syl[k];
    return `<ruby data-i="${k++}" data-ch="${c}">${c}<rt class="t${s.tone}">${esc(s.mark)}</rt></ruby>`;
  }).join("");
}
function coloredPinyin(text) {
  return syllables(text).map((s) => `<span class="t${s.tone}">${esc(s.mark)}</span>`).join(" ");
}
// align heard to target (LCS on sound, ignoring tone)
function compare(target, heard) {
  const n = target.length, m = heard.length;
  const L = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      L[i][j] = target[i].base === heard[j].base ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out = target.map((t) => ({ t, h: null, state: "miss" }));
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (target[i].base === heard[j].base) {
      out[i].h = heard[j];
      out[i].state = target[i].tone === heard[j].tone ? "ok" : "tone";
      i++; j++;
    } else if (L[i + 1][j] >= L[i][j + 1]) i++;
    else j++;
  }
  // score: full point for right tone, half for right sound
  const pts = out.reduce((a, r) => a + (r.state === "ok" ? 1 : r.state === "tone" ? 0.5 : 0), 0);
  return { rows: out, pct: n ? Math.round((pts / n) * 100) : 0 };
}

// ================= text to speech =================
// Qwen3-TTS (local neural voice, tts_server.py on :8179) first; Mac voices as backup.
const TTS = "http://127.0.0.1:8179";
let slow = localStorage.getItem("cp-slow") === "1", qwenVoices = [], macVoices = [], choice = "", voiceOpts = [];
let saved = localStorage.getItem("cp-voice2") || "";
// Native Mandarin speakers in Qwen3-TTS (the others are English, Japanese, Korean or Sichuan dialect)
const QWEN_ZH = { vivian: "Vivian (female)", serena: "Serena (female)", uncle_fu: "Uncle Fu (male)", dylan: "Dylan (male, Beijing)" };
let player = null;
const voiceRank = (v) => (/premium/i.test(v.name) ? 0 : /enhanced/i.test(v.name) ? 1 : /tingting/i.test(v.name) ? 2 : 3);

// One voice for the whole app: chosen in Settings (or Practice's quick picker), saved in this browser.
function fillVoices() {
  macVoices = speechSynthesis.getVoices().filter((v) => /^zh[-_]CN/i.test(v.lang) && voiceRank(v) < 3).sort((a, b) => voiceRank(a) - voiceRank(b));
  voiceOpts = [...qwenVoices.filter((v) => QWEN_ZH[v]).map((v) => ["q:" + v, "AI · " + QWEN_ZH[v]]), ...macVoices.map((v) => ["m:" + v.name, "Mac · " + v.name])];
  if (voiceOpts.length) choice = voiceOpts.some(([val]) => val === saved) ? saved : voiceOpts[0][0];
  renderVoices();
}
const voiceName = (val) => (voiceOpts.find(([v]) => v === val) || [, "default"])[1].replace(/^(AI|Mac) · /, "");
function renderVoices() {
  const sel = $("voice");
  sel.innerHTML = "";
  voiceOpts.forEach(([val, label]) => { const o = document.createElement("option"); o.value = val; o.textContent = label; o.selected = val === choice; sel.append(o); });
  $("set-voices").innerHTML = voiceOpts.length ? voiceOpts.map(([val, label]) => {
    const ai = val.startsWith("q:"), male = /\bmale\b/.test(label) && !/female/.test(label);
    const sub = ai ? "AI voice · natural, runs on this Mac" : /premium/i.test(val) ? "Mac voice · Premium" : /enhanced/i.test(val) ? "Mac voice · Enhanced" : "Mac voice";
    return `<div class="voice-opt${val === choice ? " on" : ""}" role="radio" aria-checked="${val === choice}" tabindex="0" data-voice="${esc(val)}">
      <span class="vo-ava">${ai ? (male ? "👨" : "👩") : "🔊"}</span>
      <span class="vo-txt"><b>${esc(voiceName(val))}</b><span>${sub}</span></span>
      <button class="vo-play" data-preview="${esc(val)}" title="Hear this voice" aria-label="Hear ${esc(voiceName(val))}">▶</button></div>`;
  }).join("") : `<p class="hint">No Mandarin voice found yet.</p>`;
  $("set-voice-note").innerHTML = qwenVoices.length ? "" :
    "AI voices appear when the local Qwen3-TTS server is running (started by <code>start.sh</code>). Until then the Mac voices are used. More Mac voices: System Settings → Accessibility → Spoken Content → System voice → Manage Voices → Chinese (Mandarin).";
  $("hm-settings").textContent = `Voice: ${voiceName(choice)}${slow ? " · slow" : ""}`;
}
function setVoice(val, preview = true) {
  choice = saved = val; localStorage.setItem("cp-voice2", val);
  renderVoices();
  if (preview) speak("你好，我是你的中文老师。");
}
fetch(TTS + "/voices").then((r) => r.json()).then((j) => {
  qwenVoices = Object.keys(QWEN_ZH).filter((v) => j.voices.includes(v));
  fillVoices();
}).catch(() => {});
speechSynthesis.onvoiceschanged = fillVoices;
fillVoices();
$("voice").onchange = (e) => setVoice(e.target.value);
$("set-voices").addEventListener("click", (e) => {
  const p = e.target.closest("[data-preview]");
  if (p) { e.stopPropagation(); return speak("你好，我是你的中文老师。", undefined, p.dataset.preview); }
  const o = e.target.closest("[data-voice]");
  if (o) setVoice(o.dataset.voice);
});
$("set-voices").addEventListener("keydown", (e) => {
  const o = e.target.closest("[data-voice]");
  if (o && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); setVoice(o.dataset.voice); }
});
// speed (shared with Practice's Slow switch) and sound effects
function setSlow(on) {
  slow = on; localStorage.setItem("cp-slow", on ? "1" : "0");
  $("slow").setAttribute("aria-pressed", on);
  document.querySelectorAll("#set-speed [data-speed]").forEach((b) => b.classList.toggle("on", (b.dataset.speed === "slow") === on));
  renderVoices();
}
let sfxOn = localStorage.getItem("cp-sfx") !== "0";
$("set-speed").onclick = (e) => { const b = e.target.closest("[data-speed]"); if (b) setSlow(b.dataset.speed === "slow"); };
$("set-sfx").setAttribute("aria-pressed", sfxOn);
$("set-sfx").onclick = () => {
  sfxOn = !sfxOn; localStorage.setItem("cp-sfx", sfxOn ? "1" : "0");
  $("set-sfx").setAttribute("aria-pressed", sfxOn);
  if (sfxOn) beep([523, 659]);
};
$("set-test").onclick = () => speak("你好，我是你的中文老师。");

// Every speak() call gets a new id. Anything left over from an older call
// (a late fallback, an audio that loaded slowly) sees a stale id and stays quiet.
let speechId = 0;
function stopSpeech() {
  speechId++;
  speechSynthesis.cancel();
  if (player) {
    player.onended = player.onerror = null;
    player.pause();
    player.removeAttribute("src");
    player.load();
    player = null;
  }
  setSpeaking(false);
}
function setSpeaking(on) {
  const b = $("listen");
  if (b) b.classList.toggle("loading", on);
}
function speakMac(text, rate, name, id = speechId) {
  return new Promise((res) => {
    if (id !== speechId) return res();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "zh-CN";
    const v = macVoices.find((x) => x.name === name) || macVoices[0];
    if (v) u.voice = v;
    u.rate = rate || (slow ? 0.55 : 0.9);
    u.onend = u.onerror = res;
    speechSynthesis.speak(u);
  });
}
function speak(text, rate, voice = choice) {
  stopSpeech();
  const clean = text.replace(/\s+/g, " ").trim();
  if (voice.startsWith("q:")) {
    const isSlow = slow || (rate && rate < 0.8);
    const url = `${TTS}/tts?voice=${encodeURIComponent(voice.slice(2))}&slow=${isSlow ? 1 : 0}&text=${encodeURIComponent(clean)}`;
    const id = speechId;
    return new Promise((res) => {
      const a = new Audio(url);
      player = a;
      setSpeaking(true);
      let fellBack = false;
      const fallback = () => { // server off: use a Mac voice, once, and only if nothing newer started
        if (fellBack || id !== speechId) return res();
        fellBack = true;
        player = null;
        setSpeaking(false);
        speakMac(clean, rate, undefined, id).then(res);
      };
      a.onplaying = () => setSpeaking(false);
      a.onended = () => { if (id === speechId) { player = null; setSpeaking(false); } res(); };
      a.onerror = fallback;
      a.play().catch((e) => { if (e.name === "AbortError") res(); else fallback(); });
    });
  }
  return speakMac(clean, rate, voice.slice(2));
}

// ================= sound effects =================
let sfxCtx;
function beep(freqs, dur = 0.12, type = "sine") {
  if (!sfxOn) return;
  try {
    sfxCtx = sfxCtx || new AudioContext();
    freqs.forEach((f, i) => {
      const o = sfxCtx.createOscillator(), g = sfxCtx.createGain(), t = sfxCtx.currentTime + i * dur;
      o.type = type; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.15, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(sfxCtx.destination); o.start(t); o.stop(t + dur + 0.02);
    });
  } catch (e) {}
}
const sfx = { great: () => beep([523, 659, 784, 1047]), good: () => beep([523, 659]), miss: () => beep([300, 220], 0.15, "triangle"), level: () => beep([523, 659, 784, 1047, 1319], 0.1) };

// ================= progress (saved in this browser) =================
const LEVELS = ["新手 Beginner", "学生 Student", "好学 Keen learner", "能说 Speaker", "流利 Fluent", "大师 Master"];
const today = () => new Date().toISOString().slice(0, 10);
let S = JSON.parse(localStorage.getItem("cp-progress") || "null") || { xp: 0, streak: 0, lastDay: null, best: {}, combo: 0 };
S.dex = S.dex || {}; // per-character stats for the Collection
const save = () => localStorage.setItem("cp-progress", JSON.stringify(S));
const levelOf = (xp) => Math.floor(xp / 100) + 1;
const starsOf = (pct) => (pct >= 100 ? 3 : pct >= 80 ? 2 : pct >= 50 ? 1 : 0);
const starHTML = (n) => [0, 1, 2].map((i) => `<span class="${i < n ? "on" : ""}">★</span>`).join("");

function touchStreak() {
  const d = today();
  if (S.lastDay === d) return;
  const y = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
  S.streak = S.lastDay === y ? S.streak + 1 : 1;
  S.lastDay = d;
}
const GOAL = 50; // daily XP goal
function addXP(n, why) {
  const before = levelOf(S.xp);
  const metBefore = todayXP() >= GOAL;
  touchStreak();
  if (S.daily?.day !== today()) S.daily = { day: today(), xp: 0 };
  S.daily.xp += n;
  S.xp += n; save(); renderStats();
  if (!metBefore && todayXP() >= GOAL) setTimeout(() => { toast("Daily goal reached! 今天很棒！"); sfx.level(); }, 1900);
  toast(`+${n} XP${why ? " · " + why : ""}`);
  if (levelOf(S.xp) > before) levelUp(levelOf(S.xp));
}
const todayXP = () => (S.daily?.day === today() ? S.daily.xp : 0);
function renderStats() {
  const lv = levelOf(S.xp), into = S.xp % 100;
  $("lvl-num").textContent = lv;
  $("lvl-name").textContent = LEVELS[Math.min(lv - 1, LEVELS.length - 1)];
  $("xp-fill").style.width = into + "%";
  $("xp-text").textContent = `${into} / 100 XP`;
  const alive = S.lastDay === today() || S.lastDay === new Date(Date.now() - 864e5).toISOString().slice(0, 10);
  $("streak").textContent = alive ? S.streak : 0;
  const stars = PHRASES.reduce((a, p) => a + starsOf(S.best[p.zh] || 0), 0);
  $("stars-total").textContent = stars;
  // home page
  const g = todayXP();
  $("goal-text").textContent = `${Math.min(g, GOAL)} / ${GOAL} XP${g >= GOAL ? " ✓" : ""}`;
  $("goal-fill").style.width = Math.min(100, (g / GOAL) * 100) + "%";
  document.querySelector(".goal").classList.toggle("met", g >= GOAL);
  $("hm-practice").textContent = `${stars}/${PHRASES.length * 3} stars`;
  $("hm-practice-bar").style.width = (stars / (PHRASES.length * 3)) * 100 + "%";
  const db = S.dlgBest || 0;
  $("hm-dialogue").textContent = db ? (db >= DIALOGUE.length ? "Completed ✓" : `Best: ${db}/${DIALOGUE.length}`) : "Not played yet";
  $("hm-dialogue-bar").style.width = (db / DIALOGUE.length) * 100 + "%";
  { const all = dexUniverse(), got = all.filter((c) => S.dex[c]?.ok).length;
    $("hm-dex").textContent = `${got}/${all.length} characters caught`; $("hm-dex-bar").style.width = (got / all.length) * 100 + "%"; }
  $("hm-roleplay").textContent = S.rpWins ? `${S.rpWins} round${S.rpWins > 1 ? "s" : ""} played` : "Not played yet";
  { const tb = S.tyBest || {}, parts = [];
    const top = (mode) => Math.max(0, ...Object.entries(tb).filter(([k]) => k.split(":")[0] === mode).map(([, v]) => v));
    const builder = Math.max(S.pzBest || 0, S.pzBestRelaxed || 0);
    if (builder) parts.push(`Builder ${builder}`);
    if (top("spell")) parts.push(`Speller ${top("spell")}`);
    if (top("ime")) parts.push(`Keyboard ${top("ime")}`);
    $("hm-puzzle").textContent = parts.length ? "Best: " + parts.join(" · ") : "Best score: none yet"; }
}
function toast(t) {
  const el = $("toast"); el.textContent = t; el.classList.add("show");
  clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove("show"), 1800);
}
function confetti(n = 70) {
  const colors = ["#C8372D", "#C98A12", "#2E8B3A", "#2A63C7", "#D98306"];
  for (let i = 0; i < n; i++) {
    const b = document.createElement("div");
    b.className = "bit";
    b.style.left = Math.random() * 100 + "vw"; b.style.top = -20 - Math.random() * 100 + "px";
    b.style.background = colors[i % colors.length];
    b.style.setProperty("--dx", (Math.random() - 0.5) * 300 + "px");
    b.style.setProperty("--r", Math.random() * 720 + "deg");
    b.style.animationDelay = Math.random() * 0.3 + "s";
    $("fx").append(b);
    setTimeout(() => b.remove(), 2200);
  }
}
function levelUp(lv) {
  sfx.level(); confetti(120);
  const d = document.createElement("div");
  d.className = "lvlup";
  d.innerHTML = `<div><b>Level ${lv}</b>${esc(LEVELS[Math.min(lv - 1, LEVELS.length - 1)])}</div>`;
  document.body.append(d);
  setTimeout(() => d.remove(), 2200);
}

// ================= microphone =================
let ctx, stream, proc, analyser, chunks = [], sampleRate = 48000, capturing = false;
async function openMic() {
  if (stream) return;
  stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  ctx = new AudioContext();
  sampleRate = ctx.sampleRate;
  const src = ctx.createMediaStreamSource(stream);
  analyser = ctx.createAnalyser(); analyser.fftSize = 512;
  proc = ctx.createScriptProcessor(4096, 1, 1);
  proc.onaudioprocess = (e) => { if (capturing) chunks.push(new Float32Array(e.inputBuffer.getChannelData(0))); };
  src.connect(analyser); src.connect(proc); proc.connect(ctx.destination);
}
function takeSamples() {
  const len = chunks.reduce((a, c) => a + c.length, 0), all = new Float32Array(len);
  let o = 0; for (const c of chunks) { all.set(c, o); o += c.length; }
  chunks = []; return all;
}
function toWav(samples) {
  const ratio = sampleRate / 16000, n = Math.floor(samples.length / ratio);
  const buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
  const w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); w(8, "WAVE"); w(12, "fmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 16000, true); v.setUint32(28, 32000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  w(36, "data"); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) {
    const s = Math.max(-1, Math.min(1, samples[Math.floor(i * ratio)]));
    v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([buf], { type: "audio/wav" });
}
const rms = (s) => Math.sqrt(s.reduce((a, x) => a + x * x, 0) / (s.length || 1));
async function transcribe(samples, prompt) {
  const fd = new FormData();
  fd.append("file", toWav(samples), "audio.wav");
  fd.append("language", "zh");
  fd.append("response_format", "json");
  fd.append("temperature", "0");
  fd.append("prompt", prompt || "以下是普通话的句子。你好，我姓李，我是巴西人。");
  const r = await fetch("/inference", { method: "POST", body: fd });
  if (!r.ok) throw new Error("Server error " + r.status);
  const j = await r.json();
  return (j.text || "").replace(/\[.*?\]|\(.*?\)|\uFFFD/g, "").trim();
}
// level meter while recording
let meterRAF;
function meter(on) {
  $("meter").classList.toggle("on", on);
  cancelAnimationFrame(meterRAF);
  if (!on || !analyser) return;
  const data = new Uint8Array(analyser.fftSize);
  const tick = () => {
    analyser.getByteTimeDomainData(data);
    let peak = 0; for (const x of data) peak = Math.max(peak, Math.abs(x - 128));
    $("meter").firstElementChild.style.width = Math.min(100, peak * 1.6) + "%";
    meterRAF = requestAnimationFrame(tick);
  };
  tick();
}

// generic push-to-talk on a button
function recorder(btn, idleLabel, onDone) {
  let on = false;
  const start = async () => {
    if (on || capturing) return;
    stopSpeech();
    try { await openMic(); } catch (e) { toast("Microphone blocked. Allow it in the browser."); return; }
    chunks = []; capturing = on = true;
    btn.classList.add("recording"); btn.querySelector(".lbl").textContent = "Stop";
    if (btn.id === "rec") meter(true);
  };
  const stop = async () => {
    if (!on) return;
    on = capturing = false;
    btn.classList.remove("recording"); btn.querySelector(".lbl").textContent = idleLabel;
    meter(false);
    const s = takeSamples();
    if (s.length < sampleRate * 0.3) { toast("Too short. Try again."); return; }
    btn.disabled = true; btn.querySelector(".lbl").textContent = "Listening…";
    try { await onDone(s); } catch (e) { toast("Can't reach the local server. Is start.sh running?"); }
    btn.disabled = false; btn.querySelector(".lbl").textContent = idleLabel;
  };
  const cancel = () => { // stop without sending the audio to Whisper
    on = capturing = false; chunks = [];
    btn.classList.remove("recording"); btn.querySelector(".lbl").textContent = idleLabel;
    meter(false);
  };
  btn.onclick = () => (on ? stop() : start());
  return { start, stop, cancel, get on() { return on; } };
}

// ================= views =================
// Home page with a card per mode; each mode opens its own screen. The URL hash keeps your place on reload.
let view = "home";
function go(v) {
  let sub = null;
  if (v && v.startsWith("practice/")) { sub = decodeURIComponent(v.slice(9)); v = "practice"; }
  if (!$("view-" + v)) v = "home";
  if (v !== view) { stopSpeech(); if (view === "puzzle") pzPause(); }
  view = v;
  document.querySelectorAll(".view").forEach((el) => el.classList.toggle("hidden", el.id !== "view-" + v));
  if (v === "practice") openTopic(GROUPS.includes(sub) ? sub : null);
  const h = v === "practice" && topic ? "practice/" + encodeURIComponent(topic) : v;
  if (location.hash.slice(1) !== h) history.replaceState(null, "", v === "home" ? location.pathname : "#" + h);
  window.scrollTo(0, 0);
  renderStats();
  if (v === "puzzle") pzResume();
  if (v === "dex") { renderDex(); ankiSync(); }
}
document.addEventListener("click", (e) => { const t = e.target.closest("[data-go]"); if (t) go(t.dataset.go); });
window.addEventListener("hashchange", () => go(location.hash.slice(1) || "home"));

// ================= practice =================
// Practice opens on topic cards (Greeting, Nationality, ...); picking one practices only that topic's phrases.
const GROUPS = [...new Set(PHRASES.map((p) => p.group))];
const TOPIC_INFO = {
  Greeting: ["👋", "问候", "Say hello and ask how someone is"],
  Surname: ["🏷️", "姓", "Ask and say family names"],
  Nationality: ["🌎", "国籍", "Where you're from"],
  Name: ["🪪", "名字", "Ask and say your name"],
  Doubts: ["❓", "问题", "Questions that came up, answered"],
};
const ACCENTS = ["m-practice", "m-dialogue", "m-puzzle", "m-live"];
let topic = null;
let current = PHRASES[0];
const inTopic = () => PHRASES.filter((p) => p.group === topic);
const starsIn = (ps) => ps.reduce((a, p) => a + starsOf(S.best[p.zh] || 0), 0);

function renderTopics() {
  const box = $("pr-topics"); box.innerHTML = "";
  GROUPS.forEach((g, i) => {
    const ps = PHRASES.filter((p) => p.group === g);
    const [icon, zh, sub] = TOPIC_INFO[g] || ["📚", "", ps[0].en];
    const earned = starsIn(ps), max = ps.length * 3;
    const b = document.createElement("button");
    b.className = `mode-card topic ${ACCENTS[i % ACCENTS.length]}` + (earned === max ? " done" : "");
    b.innerHTML = `<span class="mode-icon emoji">${icon}</span>
      <b>${esc(g)} <span class="tz">${esc(zh)}</span></b><span class="mode-sub">${esc(sub)}</span>
      <span class="sample">${esc(ps[0].zh)}</span>
      <span class="mode-prog"><span class="mini"><span style="width:${(earned / max) * 100}%"></span></span>${ps.length} phrases · ${earned}/${max} ★${earned === max ? " · Mastered" : ""}</span>`;
    b.onclick = () => go("practice/" + encodeURIComponent(g));
    box.append(b);
  });
}
function openTopic(g) {
  topic = g;
  $("pr-topics").classList.toggle("hidden", !!g);
  $("pr-intro").classList.toggle("hidden", !!g);
  $("pr-play").classList.toggle("hidden", !g);
  const notes = (g && typeof NOTES !== "undefined" && NOTES[g]) || [];
  $("pr-notes").classList.toggle("hidden", !notes.length);
  $("pr-notes").innerHTML = notes.map((n) => `<details class="card note" open><summary>${esc(n.q)}</summary><div class="note-a">${n.a}</div></details>`).join("");
  $("all-phrases").classList.toggle("hidden", !g);
  $("phrase-panel").classList.add("hidden");
  $("all-phrases").setAttribute("aria-expanded", false);
  $("pr-title").textContent = g ? `${g} ${(TOPIC_INFO[g] || [])[1] || ""}`.trim() : "Practice";
  $("pr-back").setAttribute("aria-label", g ? "Back to topics" : "Back to home");
  if (g) { if (current.group !== g) current = inTopic()[0]; select(current); }
  else renderTopics();
}
$("pr-back").onclick = () => go(topic ? "practice" : "home");

function renderPhrases() {
  const box = $("phrases"); box.innerHTML = "";
  inTopic().forEach((p) => {
    const b = document.createElement("button");
    b.className = "phrase" + (p === current ? " sel" : "");
    b.innerHTML = `<span><span class="z">${esc(p.zh)}</span><span class="p">${esc(marks(p.zh))}</span></span><span class="stars">${starHTML(starsOf(S.best[p.zh] || 0))}</span>`;
    b.onclick = () => { select(p); $("phrase-panel").classList.add("hidden"); $("all-phrases").setAttribute("aria-expanded", false); };
    box.append(b);
  });
}
function select(p) {
  current = p;
  const ps = PHRASES.filter((x) => x.group === p.group);
  $("t-zh").innerHTML = rubyHTML(p.zh);
  $("t-en").textContent = p.en;
  $("t-group").textContent = `${ps.indexOf(p) + 1} / ${ps.length}`;
  $("t-stars").innerHTML = starHTML(starsOf(S.best[p.zh] || 0));
  $("result").innerHTML = "";
  renderPhrases();
}
const step1 = (d) => { const ps = inTopic(); if (ps.length) select(ps[(ps.indexOf(current) + d + ps.length) % ps.length]); };
$("prev").onclick = () => step1(-1);
$("next").onclick = () => step1(1);
$("all-phrases").onclick = () => {
  const open = $("phrase-panel").classList.toggle("hidden") === false;
  $("all-phrases").setAttribute("aria-expanded", open);
};
document.addEventListener("keydown", (e) => {
  if (view !== "practice" || !topic || e.target.closest("input,textarea,select")) return;
  if (e.key === "ArrowLeft") step1(-1); else if (e.key === "ArrowRight") step1(1);
});
$("t-zh").onclick = (e) => { const r = e.target.closest("ruby"); if (r) speak(r.dataset.ch, 0.6); };
$("listen").onclick = () => speak(current.zh);
$("slow").onclick = () => setSlow(!slow);
setSlow(slow);

const practiceRec = recorder($("rec"), "Record", async (s) => {
  const text = await transcribe(s, "以下是普通话的句子。" + current.zh);
  showResult(text);
});

const VERDICTS = [[100, "完美！Perfect!"], [80, "很好！Great!"], [50, "不错 Not bad"], [0, "再来！Try again"]];
function showResult(text) {
  const { rows, pct } = compare(syllables(current.zh), syllables(text));
  const prevBest = S.best[current.zh] || 0, prevStars = starsOf(prevBest);
  const color = pct >= 80 ? "var(--ok)" : pct >= 50 ? "var(--gold)" : "var(--bad)";
  // highlight characters in the big phrase
  document.querySelectorAll("#t-zh ruby").forEach((r) => { r.className = "hit-" + rows[+r.dataset.i].state; });
  const r = $("result");
  r.innerHTML = `<div class="res">
    <div class="ring" style="--p:${pct};--c:${color}"><b>${pct}</b></div>
    <div>
      <div class="verdict">${VERDICTS.find(([m]) => pct >= m)[1]}</div>
      <div class="heard"><span class="lab">Whisper heard:</span> ${esc(text || "(nothing)")}</div>
      <div class="small">${text ? coloredPinyin(text) : ""}</div>
      <div class="syls"></div>
      <div class="small">Green: sound and tone right · Yellow: right sound, other tone · Red: not heard. Click a tile to hear it.</div>
    </div></div>`;
  const box = r.querySelector(".syls");
  rows.forEach(({ t, h, state }) => {
    const d = document.createElement("div");
    d.className = "syl " + state;
    d.innerHTML = `<div class="h">${esc(t.ch)}</div><div class="s">${esc(t.mark)}${state === "tone" ? " ≠ " + esc(h.mark) : ""}</div>`;
    d.onclick = () => speak(t.ch, 0.6);
    box.append(d);
  });

  logDex(current.zh, rows, text, "Practice");
  // game logic
  if (pct >= 80) S.combo = (S.combo || 0) + 1; else S.combo = 0;
  let xp = Math.round(pct / 10);
  const reasons = [];
  if (pct > prevBest) { S.best[current.zh] = pct; }
  const newStars = starsOf(Math.max(pct, prevBest)) - prevStars;
  if (newStars > 0) { xp += newStars * 10; reasons.push(`${newStars} new star${newStars > 1 ? "s" : ""}`); }
  if (S.combo >= 3) { xp += 5; reasons.push(`combo x${S.combo}`); }
  save();
  if (pct >= 100) { sfx.great(); confetti(); } else if (pct >= 80) sfx.good(); else if (pct < 50) sfx.miss();
  if (xp > 0) addXP(xp, reasons.join(", "));
  $("t-stars").innerHTML = starHTML(starsOf(S.best[current.zh] || 0));
  renderPhrases(); renderStats();
}

document.addEventListener("keydown", (e) => {
  if (e.code !== "Space" || e.repeat || e.target.closest("input,textarea")) return;
  e.preventDefault();
  if (view === "practice" && topic) practiceRec.start(); else if (chats[view]?.active()) chats[view].rec.start();
});
document.addEventListener("keyup", (e) => {
  if (e.code !== "Space") return;
  e.preventDefault();
  if (practiceRec.on) practiceRec.stop();
  Object.values(chats).forEach((c) => c.rec.on && c.rec.stop());
});

// ================= chat engine (Dialogue and Role-play) =================
// The teacher asks, you answer out loud; the answer must match exactly. Retries allowed, hint available.
const AVATAR = { t: ["👩‍🏫", "王老师 Teacher Wang"], u: ["👨", "You"] };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// Strict check: what you said must be exactly one of the expected answers
// (same syllables, same tones, nothing missing, nothing extra). Punctuation doesn't count.
// A Latin word in the answer (a name like Silva) may come back as 1-4 syllables (see WILD_BLOCK).
const WILD_BLOCK = new Set([...ROLEPLAY.surnames, ...ROLEPLAY.given].map((x) => x.zh).join("") + "我你不是叫姓人吗");
function exactAnswer(answer, text) {
  const want = [];
  answer.split(/([A-Za-z]+)/).forEach((part) => {
    if (/^[A-Za-z]+$/.test(part)) want.push("*" + part.toLowerCase());
    else syllables(part).forEach((x) => want.push(x.base + x.tone));
  });
  const heard = syllables(text), got = heard.map((x) => x.base + x.tone);
  // a Latin name stands for 1-4 syllables, but never a Chinese name the teacher may guess (李, 王明…) or a sentence word
  const notName = (k) => WILD_BLOCK.has(heard[k].ch);
  const latin = (text.match(/[A-Za-z]+/g) || []).map((w) => w.toLowerCase()); // Whisper may write the name in Latin letters
  const memo = new Map();
  const match = (i, j) => {
    const key = i + "," + j;
    if (memo.has(key)) return memo.get(key);
    let ok;
    if (i === want.length) ok = j === got.length;
    else if (want[i][0] === "*") { ok = latin.includes(want[i].slice(1)) && match(i + 1, j); for (let k = 1; k <= 4 && j + k <= got.length && !ok && !notName(j + k - 1); k++) ok = match(i + 1, j + k); }
    else ok = j < got.length && want[i] === got[j] && match(i + 1, j + 1);
    memo.set(key, ok);
    return ok;
  };
  return match(0, 0);
}
const chats = {}; // view name -> chat, so Space can record in whichever chat is open
function makeChat(view, root, opts) {
  const el = {};
  ["chat", "dots", "empty", "start", "rec", "hint", "repeat", "reset", "total"].forEach((k) => (el[k] = root.querySelector(".c-" + k)));
  let script = [], step = 0, tries = 0, hinted = false, earned = 0, live = false, run = 0;
  const playBtns = [el.rec, el.hint, el.repeat, el.reset];

  function bubble(cls, html) {
    const b = document.createElement("div");
    b.className = "bub " + cls; b.innerHTML = html;
    const who = AVATAR[cls.split(" ")[0]];
    if (who) { // teacher and student messages get a face next to them
      const row = document.createElement("div");
      row.className = "msg " + cls.split(" ")[0];
      row.innerHTML = `<span class="avatar" title="${who[1]}">${who[0]}</span>`;
      row.append(b);
      el.chat.append(row);
    } else el.chat.append(b);
    el.chat.scrollTop = el.chat.scrollHeight;
    return b;
  }
  // "typing…" dots while the teacher prepares a question or while Whisper reads your answer
  function typing(cls) {
    const b = bubble(cls + " typing", "<span></span><span></span><span></span>");
    return () => (b.closest(".msg") || b).remove();
  }
  function progress() {
    const n = live || step ? script.length : opts.length();
    el.total.textContent = opts.length();
    el.dots.innerHTML = Array.from({ length: n }, (_, i) => `<i class="${i < step ? "done" : i === step && live ? "now" : ""}"></i>`).join("");
    el.empty.classList.toggle("hidden", live || step > 0);
    el.chat.classList.toggle("hidden", !live && step === 0);
  }
  async function ask() {
    const d = script[step];
    tries = 0; hinted = false;
    const r = run, done = typing("t");
    await wait(650); done();
    if (r !== run) return;
    const b = bubble("t", `<div class="z">${esc(d.q)} <button class="say" title="Listen"><svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9zM16 8a5 5 0 0 1 0 8"/></svg></button></div><div class="p">${coloredPinyin(d.q)}</div><div class="e">${esc(d.qen)}</div>`);
    b.querySelector(".say").onclick = () => speak(d.q);
    await speak(d.q);
  }
  function reset() {
    stopSpeech();
    if (rec.on) rec.cancel();
    run++;
    el.chat.innerHTML = ""; step = 0; earned = 0; live = false; progress();
    playBtns.forEach((x) => x.classList.add("hidden"));
    el.start.textContent = opts.startLabel || "Start conversation"; el.start.classList.remove("hidden");
    opts.onReset?.();
  }
  async function start() {
    run++;
    script = opts.script();
    el.chat.innerHTML = ""; step = 0; earned = 0; live = true; progress();
    el.start.classList.add("hidden");
    playBtns.forEach((x) => x.classList.remove("hidden"));
    bubble("sys", "王老师 joined the chat");
    await ask();
  }
  el.reset.onclick = reset;
  el.start.onclick = start;
  el.repeat.onclick = () => speak(script[step].q);
  el.hint.onclick = () => {
    if (hinted) return;
    hinted = true;
    const a = script[step].answers[0];
    bubble("sys hint", `<span class="hl">💡 Say this</span><div class="z">${esc(a)}</div><div class="p">${coloredPinyin(a)}</div>`);
    speak(a, 0.7);
  };
  const rec = recorder(el.rec, "Answer", async (s) => {
    const d = script[step], r = run;
    const done = typing("u");
    const text = await transcribe(s, "以下是普通话的对话。" + d.q + d.answers.join("")).finally(done);
    if (r !== run) return; // chat was reset while Whisper was listening
    const pass = d.answers.some((a) => exactAnswer(a, text));
    const best = d.answers.map((a) => ({ a, ...compare(syllables(a), syllables(text)) })).sort((x, y) => y.pct - x.pct)[0];
    const said = syllables(text).length, want = syllables(best.a).length;
    logDex(best.a, best.rows, text, opts.dexMode);
    const why = pass ? "Correct" : !said ? "Nothing heard · try again"
      : best.pct >= 100 && said > want ? "Extra words · say only the answer"
      : `${best.rows.filter((x) => x.state === "ok").length}/${want} syllables right · say it exactly`;
    bubble("u" + (pass ? " pass" : ""), `<div class="z">${esc(text || "…")}</div><div class="p">${text ? coloredPinyin(text) : ""}</div><div class="verdict">${pass ? "✓" : "✗"} ${why}</div>`);
    tries++;
    if (!pass) {
      sfx.miss();
      if (tries >= 2 && !hinted) bubble("sys", "Tip: click Hint to see and hear the answer.");
      return;
    }
    const xp = (hinted ? 5 : 15) + (tries === 1 ? 5 : 0);
    earned += xp;
    sfx.great();
    step++; progress();
    opts.onStep?.(step, script.length);
    if (step < script.length) {
      bubble("sys good", ["很好！", "对！", "不错！", "太棒了！"][step % 4] + ` <b>+${xp} XP</b>`);
      addXP(xp);
      await ask();
    } else {
      const bonus = 30;
      addXP(xp + bonus, opts.doneLabel || "dialogue complete");
      const w = document.createElement("div");
      w.className = "win"; w.innerHTML = `<b>太棒了！${opts.winText || "Dialogue complete"}</b>+${earned + bonus} XP (including +${bonus} finish bonus)`;
      el.chat.append(w); el.chat.scrollTop = el.chat.scrollHeight;
      confetti(140); sfx.level();
      playBtns.forEach((x) => x.classList.add("hidden"));
      live = false; progress();
      el.start.textContent = opts.againLabel || "Play again"; el.start.classList.remove("hidden");
      opts.onFinish?.();
    }
  });
  const chat = { rec, reset, start, active: () => !el.rec.classList.contains("hidden") };
  chats[view] = chat;
  setTimeout(progress);
  return chat;
}

// ================= dialogue (fixed script) =================
makeChat("dialogue", $("dlg-box"), {
  dexMode: "Dialogue",
  script: () => DIALOGUE,
  length: () => DIALOGUE.length,
  onStep: (n) => { S.dlgBest = Math.max(S.dlgBest || 0, n); save(); },
});

// ================= role-play (you, with random questions) =================
// You answer as yourself (ROLEPLAY.me); every round draws different questions and different wrong guesses
// from the teacher, and each question has exactly one right answer about you.
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const ME = ROLEPLAY.me;
$("rp-card").innerHTML = `<div class="rp-flag">${ME.land.flag}</div>
  <div class="rp-info"><span class="rp-label">You</span>
    <div class="rp-name"><span class="z">${esc(ME.given)} ${esc(ME.surname)}</span></div>
    <div class="rp-facts"><span>姓 <b>${esc(ME.surname)}</b></span><span>名字 <b>${esc(ME.given)}</b></span><span>${esc(ME.land.zh)}人 <b>${esc(ME.land.en)}</b></span></div>
  </div>`;
function roleplayScript() {
  const R = ROLEPLAY, land = ME.land;
  const sur = pick(R.surnames), name = sur.zh + pick(R.given).zh, otherLand = pick(R.countries.filter((x) => x.zh !== land.zh));
  const surnameQ = pick([
    { q: "你贵姓？", qen: "What's your surname? (polite)", answers: [`我姓 ${ME.surname}。`] },
    { q: "你姓什么？", qen: "What's your surname?", answers: [`我姓 ${ME.surname}。`] },
    { q: `你姓${sur.zh}吗？`, qen: `Is your surname ${sur.en}?`, answers: [`我不姓${sur.zh}，我姓 ${ME.surname}。`] },
  ]);
  const nameQ = pick([
    { q: "你叫什么名字？", qen: "What's your name?", answers: [`我叫 ${ME.given}。`] },
    { q: `你叫${name}吗？`, qen: `Is your name ${name}?`, answers: [`我不叫${name}，我叫 ${ME.given}。`] },
  ]);
  const landQ = pick([
    { q: `你是${land.zh}人吗？`, qen: `Are you ${land.en}?`, answers: [`我是${land.zh}人。`] },
    { q: `你是${otherLand.zh}人吗？`, qen: `Are you ${otherLand.en}?`, answers: [`我不是${otherLand.zh}人，我是${land.zh}人。`] },
    { q: "你是哪国人？", qen: "Which country are you from?", answers: [`我是${land.zh}人。`] },
  ]);
  const howQ = { q: "你好吗？", qen: "How are you?", answers: ["我很好。"] };
  return [{ q: "你好！", qen: "Hello!", answers: ["你好！"] }, ...shuffle([surnameQ, nameQ, landQ, howQ])];
}
makeChat("roleplay", $("rp-box"), {
  dexMode: "Role-play",
  script: roleplayScript,
  length: () => 5,
  startLabel: "Start role-play",
  againLabel: "New questions",
  winText: "Role-play complete",
  doneLabel: "role-play complete",
  onFinish: () => { S.rpWins = (S.rpWins || 0) + 1; save(); },
});

// ================= collection (per-character stats) =================
// Every spoken attempt (Practice, Dialogue, Role-play) records, for each character of the target sentence:
// right (sound + tone), wrong tone (and which tone you said), or not heard, split by the sentence it was in.
function logDex(target, rows, text, mode) {
  if (!syllables(text).length) return; // nothing heard: don't count it against every character
  const day = today();
  rows.forEach(({ t, h, state }) => {
    const d = (S.dex[t.ch] ||= { ok: 0, tone: 0, miss: 0, ctx: {} });
    d[state]++; d.last = day;
    const c = (d.ctx[target] ||= { ok: 0, tone: 0, miss: 0, mark: t.mark, modes: {}, heard: {} });
    c[state]++; c.mark = t.mark; c.modes[mode] = (c.modes[mode] || 0) + 1;
    if (state === "tone") c.heard[h.mark] = (c.heard[h.mark] || 0) + 1;
  });
  save();
}
// ---- Anki (read-only, through the AnkiConnect add-on on 127.0.0.1:8765) ----
// Words you've studied in Anki (cards that aren't new) join the Collection: their characters show up as
// "seen", and each card's detail lists the Anki words containing it with reviews, lapses and interval.
const ANKI = "http://127.0.0.1:8765";
let anki = JSON.parse(localStorage.getItem("cp-anki") || "null"); // { synced, words: [...] }
let ankiOnline = false;
const ankiCall = (action, params = {}) =>
  fetch(ANKI, { method: "POST", body: JSON.stringify({ action, version: 6, params }) })
    .then((r) => r.json()).then((j) => { if (j.error) throw new Error(j.error); return j.result; });
const stripHTML = (h) => { const d = document.createElement("div"); d.innerHTML = (h || "").replace(/<br\s*\/?>/gi, "; "); return d.textContent.replace(/(;\s*)+/g, "; ").replace(/^[;\s]+|[;\s]+$/g, ""); };
async function ankiSync() {
  $("anki-status").textContent = "Syncing with Anki…";
  try {
    const ids = await ankiCall("findCards", { query: "-is:new" });
    const info = ids.length ? await ankiCall("cardsInfo", { cards: ids }) : [];
    const byWord = new Map();
    info.forEach((c) => {
      const f = c.fields || {}, val = (k) => f[k]?.value || "";
      const zhField = f.Simplified ? "Simplified" : Object.keys(f).find((k) => HAN.test(stripHTML(val(k))));
      if (!zhField) return;
      const zh = [...stripHTML(val(zhField))].filter((ch) => HAN.test(ch)).join("");
      if (!zh) return;
      const w = byWord.get(zh) || { zh, py: stripHTML(val("Pinyin")), en: stripHTML(val("Meaning") || val("Translation") || val("English")),
        deck: c.deckName, reps: 0, lapses: 0, interval: 0, learning: false };
      w.reps += c.reps; w.lapses += c.lapses; w.interval = Math.max(w.interval, c.interval);
      w.learning ||= c.type === 1 || c.type === 3;
      byWord.set(zh, w);
    });
    anki = { synced: Date.now(), words: [...byWord.values()] };
    localStorage.setItem("cp-anki", JSON.stringify(anki));
    ankiOnline = true;
  } catch (e) {
    ankiOnline = false;
  }
  if (view === "dex") renderDex();
  renderStats();
}
const ankiStage = (w) => (w.learning || w.interval < 1 ? ["learning", "Learning"] : w.interval >= 21 ? ["mature", "Mature"] : ["young", "Young"]);
const ankiWordsWith = (c) => (anki?.words || []).filter((w) => w.zh.includes(c));
function ankiChar(c) { // summary for one character across its Anki words
  const ws = ankiWordsWith(c);
  if (!ws.length) return null;
  const reps = ws.reduce((a, w) => a + w.reps, 0), lapses = ws.reduce((a, w) => a + w.lapses, 0);
  const best = ws.reduce((a, w) => (w.interval > a.interval ? w : a), ws[0]);
  return { ws, reps, lapses, retention: reps ? Math.round((1 - lapses / reps) * 100) : 0, stage: ankiStage(best) };
}
function ankiAgo(t) {
  const m = Math.round((Date.now() - t) / 60000);
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
}
function renderAnkiBar() {
  const n = anki?.words.length || 0;
  const mature = n ? anki.words.filter((w) => ankiStage(w)[0] === "mature").length : 0;
  $("anki-status").innerHTML = anki
    ? `<b>${n}</b> studied word${n === 1 ? "" : "s"} from Anki · ${mature} mature · synced ${ankiAgo(anki.synced)}${ankiOnline ? "" : " · <span class='anki-off'>Anki not open</span>"}`
    : ankiOnline ? "Connected" : "Open Anki (with the AnkiConnect add-on) and press Sync to bring your studied words in.";
}

// Every character the app can ask you to say, numbered in the order it first appears
function dexUniverse() {
  const texts = [...PHRASES.map((p) => p.zh), ...DIALOGUE.flatMap((d) => [d.q, ...d.answers]),
    "我姓我不姓你贵姓什么吗我叫我不叫名字我是我不是人哪国很好",
    ...ROLEPLAY.surnames.map((x) => x.zh), ...ROLEPLAY.given.map((x) => x.zh), ...ROLEPLAY.countries.map((x) => x.zh)];
  const seen = new Set();
  texts.join("").split("").forEach((c) => HAN.test(c) && seen.add(c));
  Object.keys(S.dex).forEach((c) => seen.add(c));
  (anki?.words || []).forEach((w) => [...w.zh].forEach((c) => seen.add(c)));
  return [...seen];
}
const dexTries = (d) => d ? d.ok + d.tone + d.miss : 0;
const dexAcc = (d) => (dexTries(d) ? Math.round(((d.ok + d.tone * 0.5) / dexTries(d)) * 100) : 0);
function dexRank(d, c) {
  if (!d || !d.ok) return dexTries(d) ? ["seen", "Seen", "Tried but never said right yet"]
    : ankiWordsWith(c).length ? ["seen", "Seen in Anki", "Studied in Anki, not said out loud yet"] : ["unseen", "Not yet", "Never said"];
  const a = dexAcc(d);
  if (d.ok >= 10 && a >= 90) return ["gold", "Gold", "10+ right, 90%+ accuracy"];
  if (d.ok >= 5 && a >= 70) return ["silver", "Silver", "5+ right, 70%+ accuracy"];
  return ["bronze", "Bronze", "Said right at least once"];
}
let dexFilter = "all", dexSort = "num";
function renderDex() {
  renderAnkiBar();
  const all = dexUniverse();
  const caught = all.filter((c) => S.dex[c]?.ok);
  const tot = all.reduce((a, c) => { const d = S.dex[c]; if (d) { a.ok += d.ok; a.tone += d.tone; a.miss += d.miss; } return a; }, { ok: 0, tone: 0, miss: 0 });
  const said = tot.ok + tot.tone + tot.miss;
  const worst = all.filter((c) => dexTries(S.dex[c]) >= 2 && dexAcc(S.dex[c]) < 100).sort((a, b) => dexAcc(S.dex[a]) - dexAcc(S.dex[b])).slice(0, 5);
  $("dex-summary").innerHTML = `
    <div class="dx-stat"><b>${caught.length}<small>/${all.length}</small></b><span>caught</span><div class="mini"><span style="width:${(caught.length / all.length) * 100}%"></span></div></div>
    <div class="dx-stat"><b>${said ? dexAcc(tot) + "%" : "–"}</b><span>accuracy</span></div>
    <div class="dx-stat"><b>${said}</b><span>syllables said</span></div>
    <div class="dx-stat"><b>${said ? Math.round((tot.tone / said) * 100) + "%" : "–"}</b><span>wrong tone</span></div>
    <div class="dx-worst"><span>Needs work</span>${worst.length ? worst.map((c) => `<button class="dx-chip" data-ch="${c}">${c}<small>${dexAcc(S.dex[c])}%</small></button>`).join("") : `<em>Say a few phrases first</em>`}</div>`;
  let list = all.map((c, i) => ({ c, i, d: S.dex[c] }));
  if (dexFilter === "caught") list = list.filter((x) => x.d?.ok);
  if (dexFilter === "missing") list = list.filter((x) => !x.d?.ok);
  if (dexFilter === "anki") list = list.filter((x) => ankiWordsWith(x.c).length);
  if (dexFilter === "work") list = list.filter((x) => dexTries(x.d) && dexAcc(x.d) < 100).sort((a, b) => dexAcc(a.d) - dexAcc(b.d));
  if (dexSort === "worst") list.sort((a, b) => (dexTries(b.d) ? 1 : 0) - (dexTries(a.d) ? 1 : 0) || dexAcc(a.d) - dexAcc(b.d));
  if (dexSort === "most") list.sort((a, b) => dexTries(b.d) - dexTries(a.d));
  $("dex-grid").innerHTML = list.length ? list.map(({ c, i, d }) => {
    const [rk] = dexRank(d, c), n = dexTries(d), ak = ankiChar(c);
    return `<button class="dx-card ${rk}" data-ch="${c}">
      <span class="dx-num">#${String(i + 1).padStart(3, "0")}</span><span class="dx-medal"></span>
      <span class="dx-ch">${rk === "unseen" ? "?" : c}</span>
      <span class="dx-py">${rk === "unseen" ? "&nbsp;" : coloredPinyin(c)}</span>
      <span class="dx-acc">${n ? `<span class="mini"><span style="width:${dexAcc(d)}%"></span></span>${dexAcc(d)}%` : "not said yet"}</span>
      ${ak ? `<span class="dx-anki ${ak.stage[0]}" title="Anki: ${ak.ws.length} word(s), ${ak.stage[1]}">Anki · ${ak.stage[1]}</span>` : ""}
    </button>`;
  }).join("") : `<p class="dx-empty">Nothing here yet.</p>`;
}
function openDex(c) {
  const d = S.dex[c], [rk, rname, rwhy] = dexRank(d, c), n = dexTries(d), ak = ankiChar(c);
  const all = dexUniverse();
  const ctx = d ? Object.entries(d.ctx).sort((a, b) => dexTries(b[1]) - dexTries(a[1])) : [];
  const bar = (x) => { const t = dexTries(x) || 1; return `<div class="dx-bar"><i class="ok" style="width:${(x.ok / t) * 100}%"></i><i class="tone" style="width:${(x.tone / t) * 100}%"></i><i class="miss" style="width:${(x.miss / t) * 100}%"></i></div>`; };
  $("dex-detail").innerHTML = `<div class="dx-modal" role="dialog" aria-label="${c}">
    <button class="dx-close icon-btn" aria-label="Close">✕</button>
    <div class="dx-top">
      <div class="dx-big ${rk}">${c}</div>
      <div><span class="dx-num">#${String(all.indexOf(c) + 1).padStart(3, "0")}</span>
        <div class="dx-bigpy">${coloredPinyin(c)} <button class="say dx-say" title="Listen"><svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9zM16 8a5 5 0 0 1 0 8"/></svg></button></div>
        <span class="dx-rank ${rk}" title="${rwhy}">${rname}</span> <span class="dx-why">${rwhy}</span></div>
    </div>
    ${n ? `<div class="dx-nums"><div><b>${dexAcc(d)}%</b>accuracy</div><div><b class="t-ok">${d.ok}</b>right</div><div><b class="t-tone">${d.tone}</b>wrong tone</div><div><b class="t-miss">${d.miss}</b>not heard</div></div>${bar(d)}
    <h3>In each sentence</h3>
    <div class="dx-ctx">${ctx.map(([zh, x]) => {
      const heard = Object.entries(x.heard).sort((a, b) => b[1] - a[1]).map(([m, k]) => `${esc(m)} ×${k}`).join(", ");
      return `<div class="dx-row"><div class="dx-sent"><span>${esc(zh).replaceAll(c, `<mark>${c}</mark>`)}</span><small>${esc(x.mark)} here · ${Object.keys(x.modes).join(", ")}</small>${heard ? `<small class="dx-heard">you said ${heard} instead of ${esc(x.mark)}</small>` : ""}</div>
        <div class="dx-rstat"><b>${dexAcc(x)}%</b><small>${dexTries(x)} tries</small>${bar(x)}</div></div>`;
    }).join("")}</div>` : `<p class="dx-empty">You haven't said this character out loud yet.${PHRASES.some((p) => p.zh.includes(c)) ? " Practice it in: " + esc(PHRASES.filter((p) => p.zh.includes(c)).map((p) => p.zh).join("  ")) : ""}</p>`}
    ${ak ? `<h3>In Anki</h3>
    <div class="dx-nums"><div><b>${ak.ws.length}</b>word${ak.ws.length > 1 ? "s" : ""}</div><div><b>${ak.reps}</b>reviews</div><div><b class="t-miss">${ak.lapses}</b>lapses</div><div><b>${ak.retention}%</b>retention</div></div>
    <div class="dx-ctx">${ak.ws.map((w) => { const [sk, sn] = ankiStage(w); return `<div class="dx-row">
      <div class="dx-sent"><span>${esc(w.zh).replaceAll(c, `<mark>${c}</mark>`)} <small class="dx-wpy">${esc(w.py)}</small></span><small>${esc(w.en.slice(0, 90))}</small><small>${esc(w.deck)}</small></div>
      <div class="dx-rstat"><span class="dx-anki ${sk}">${sn}</span><small>${w.reps} reviews · ${w.lapses} lapses</small><small>interval ${w.interval} d</small></div></div>`; }).join("")}</div>` : ""}
  </div>`;
  $("dex-detail").classList.remove("hidden");
  $("dex-detail").querySelector(".dx-close").onclick = closeDex;
  $("dex-detail").querySelector(".dx-say").onclick = () => speak(c, 0.6);
}
const closeDex = () => $("dex-detail").classList.add("hidden");
$("dex-detail").onclick = (e) => { if (e.target === $("dex-detail")) closeDex(); };
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeDex(); });
$("view-dex").addEventListener("click", (e) => {
  const ch = e.target.closest("[data-ch]"); if (ch) return openDex(ch.dataset.ch);
  const f = e.target.closest("[data-filter]");
  if (f) { dexFilter = f.dataset.filter; document.querySelectorAll("[data-filter]").forEach((b) => b.classList.toggle("on", b === f)); renderDex(); }
});
$("anki-sync").onclick = ankiSync;
$("dex-sort").onchange = (e) => { dexSort = e.target.value; renderDex(); };

// ================= puzzle game =================
// A round = 5 sentences. English on top; tap the Chinese tiles into order (a few tiles don't belong).
// 45 s each, 3 hearts (a wrong Check, a skip or a timeout costs one), combo for first-try solves in a row.
const PZ_ROUND = 5, PZ_TIME = 45, PZ_HEARTS = 3;
const shuffle = (a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
function pzTokens(zh) { // Han characters one by one (with pinyin in context), Latin names as one tile, no punctuation
  const syl = syllables(zh);
  let k = 0;
  return (zh.match(/[A-Za-z]+|[\u4e00-\u9fff]/g) || []).map((t) =>
    HAN.test(t) ? { t, s: syl[k++] } : { t, s: null });
}
let pz = null, game = null, pzTick = null;
S.solved = S.solved || {};

// The Puzzle screen opens on a menu: Sentence builder, Pinyin speller, Chinese keyboard.
const PZ_SCREENS = ["pz-menu", "pz-start", "pz-game", "pz-end", "ty-start", "ty-game", "ty-end"];
const PZ_TITLES = { builder: "Sentence builder", spell: "Pinyin speller", ime: "Chinese keyboard" };
function pzScreen(name, title) { // name like "pz-menu" or "ty-game"
  if (!name.includes("-")) name = "pz-" + name;
  PZ_SCREENS.forEach((id) => $(id).classList.toggle("hidden", id !== name));
  if (title !== undefined) $("pz-title").textContent = title;
}
function pzMenu() {
  pzStop(); tyStop();
  { const parts = [S.pzBest && `⏱ ${S.pzBest}`, S.pzBestRelaxed && `🍵 ${S.pzBestRelaxed}`].filter(Boolean);
    $("pm-builder").textContent = parts.length ? `Best: ${parts.join(" · ")}` : "Best: none yet"; }
  const tb = S.tyBest || {}, NAMES = { time: "⏱", lives: "♥", zen: "🍵" };
  for (const mode of ["spell", "ime"]) {
    const parts = ["time", "lives", "zen"].filter((st) => tb[tyBestKey(mode, st)]).map((st) => `${NAMES[st]} ${tb[tyBestKey(mode, st)]}`);
    $("pm-" + mode).textContent = parts.length ? `Best: ${parts.join(" · ")}` : "Best: none yet";
  }
  pzScreen("pz-menu", "Puzzle");
}
let pzStyle = localStorage.getItem("cp-pz-style") || "time"; // "time" (45 s a sentence) or "relaxed" (no clock)
function pzShowStart() {
  document.querySelectorAll("#pz-style [data-style]").forEach((b) => b.classList.toggle("on", b.dataset.style === pzStyle));
  const relaxed = pzStyle === "relaxed";
  $("pz-rules").innerHTML = [
    relaxed ? `<b>${PZ_ROUND}</b> sentences a round, <b>no clock</b>: take your time` : `<b>${PZ_ROUND}</b> sentences a round, <b>${PZ_TIME} s</b> each`,
    `<b>${PZ_HEARTS}</b> hearts: a wrong answer${relaxed ? " or a skip" : ", a skip or running out of time"} costs one`,
    "Solve on the first try in a row to build a <b>combo</b> (up to ×3)",
  ].map((r) => `<li>${r}</li>`).join("");
  const best = relaxed ? S.pzBestRelaxed : S.pzBest;
  $("pz-best").textContent = best ? `Your best in this style: ${best} points` : "";
  pzScreen("start", PZ_TITLES.builder);
}
$("pz-style").onclick = (e) => {
  const b = e.target.closest("[data-style]");
  if (!b) return;
  pzStyle = b.dataset.style; localStorage.setItem("cp-pz-style", pzStyle); pzShowStart();
};
function pzStop() { if (game && !game.over) { game.over = true; pzTimer(false); } }
document.addEventListener("click", (e) => {
  const c = e.target.closest("[data-pz]");
  if (c) return c.dataset.pz === "builder" ? pzShowStart() : tyShowStart(c.dataset.pz);
  if (e.target.closest("[data-pz-menu]")) pzMenu();
});
$("pz-back").onclick = () => ($("pz-menu").classList.contains("hidden") ? pzMenu() : go("home"));
function pzStartRound() {
  stopSpeech();
  game = { relaxed: pzStyle === "relaxed", deck: shuffle(PHRASES).slice(0, PZ_ROUND), i: 0, hearts: PZ_HEARTS, score: 0, combo: 0, bestCombo: 0, solved: 0, firstTry: 0, over: false };
  pzScreen("game");
  pzNew();
}
function pzNew() {
  const phrase = game.deck[game.i];
  const tokens = pzTokens(phrase.zh);
  const inPhrase = new Set(tokens.map((x) => x.t));
  const pool = [...new Set(PHRASES.flatMap((p) => [...p.zh].filter((c) => HAN.test(c) && !inPhrase.has(c))))];
  const extra = shuffle(pool).slice(0, tokens.length <= 3 ? 2 : 3).map((t) => ({ t, s: syllables(t)[0] }));
  pz = { phrase, tokens, tiles: shuffle([...tokens, ...extra]).map((x, i) => ({ ...x, id: i })), picked: [], tries: 0, done: false, left: PZ_TIME };
  $("pz-en").textContent = phrase.en;
  $("pz-msg").innerHTML = "";
  $("pz-next").textContent = "Skip";
  $("pz-check").classList.remove("hidden");
  $("pz-clear").classList.remove("hidden");
  $("pz-answer").className = "pz-answer";
  pzRender(); pzHud(); pzTimer(true);
}
function pzTimer(on) {
  clearInterval(pzTick);
  $("pz-timer").parentElement.classList.toggle("hidden", !!game?.relaxed);
  if (!on || game.relaxed) return;
  const t0 = Date.now(), start = pz.left;
  pzTick = setInterval(() => {
    pz.left = Math.max(0, start - (Date.now() - t0) / 1000);
    $("pz-timer").style.width = (pz.left / PZ_TIME) * 100 + "%";
    $("pz-timer").classList.toggle("low", pz.left <= 10);
    if (pz.left <= 0) pzFail("Time's up!");
  }, 250);
}
function pzPause() { if (game && !game.over && pz && !pz.done) pzTimer(false); if (tyRunning()) tyTimer(false); }
function pzResume() {
  if (game && !game.over && pz && !pz.done && !$("pz-game").classList.contains("hidden")) pzTimer(true);
  if (tyRunning()) { tyTimer(true); $("ty-input").focus(); }
}
function pzHud() {
  $("pz-hearts").innerHTML = [...Array(PZ_HEARTS)].map((_, i) => `<span class="${i < game.hearts ? "" : "lost"}">♥</span>`).join("");
  $("pz-round").textContent = `${Math.min(game.i + 1, PZ_ROUND)} / ${PZ_ROUND}`;
  $("pz-score").textContent = game.score;
  const c = $("pz-combo");
  c.textContent = game.combo >= 2 ? `Combo ×${pzMult()}` : "";
}
const pzMult = () => Math.min(3, 1 + 0.5 * Math.max(0, game.combo - 1));
function tileHTML(x) {
  const py = x.s ? `<span class="tp t${x.s.tone}">${esc(x.s.mark)}</span>` : "";
  return `${esc(x.t)}${py}`;
}
function pzRender() {
  const ans = $("pz-answer"), bank = $("pz-bank");
  ans.innerHTML = ""; bank.innerHTML = "";
  pz.picked.forEach((id, pos) => {
    const x = pz.tiles[id], b = document.createElement("button");
    b.className = "tile" + (x.s ? "" : " latin"); b.innerHTML = tileHTML(x);
    b.onclick = () => { if (pz.done) return; pz.picked.splice(pos, 1); pzClearMarks(); pzRender(); };
    ans.append(b);
  });
  pz.tiles.forEach((x) => {
    const b = document.createElement("button");
    b.className = "tile" + (x.s ? "" : " latin") + (pz.picked.includes(x.id) ? " used" : "");
    b.innerHTML = tileHTML(x);
    b.onclick = () => {
      if (pz.done || pz.picked.includes(x.id)) return;
      pz.picked.push(x.id); pzClearMarks(); pzRender();
    };
    bank.append(b);
  });
}
function pzClearMarks() { $("pz-answer").className = "pz-answer"; if (!pz.done) $("pz-msg").innerHTML = ""; }
function floatText(t) {
  const f = document.createElement("div");
  f.className = "flt"; f.textContent = t;
  f.style.right = "28px"; f.style.top = "18px";
  $("pz-game").append(f); setTimeout(() => f.remove(), 1000);
}
function pzReveal(html) {
  pz.done = true; pzTimer(false);
  $("pz-check").classList.add("hidden"); $("pz-clear").classList.add("hidden");
  $("pz-next").textContent = game.i + 1 >= PZ_ROUND || game.hearts <= 0 ? "See results" : "Next";
  $("pz-msg").innerHTML = html + `<div class="z">${esc(pz.phrase.zh)}</div><div>${coloredPinyin(pz.phrase.zh)}</div>`;
  speak(pz.phrase.zh);
}
function pzLoseHeart() {
  game.hearts--; game.combo = 0; sfx.miss(); pzHud();
  const h = $("pz-hearts"); h.classList.remove("pop"); void h.offsetWidth;
}
function pzFail(why) { // timeout or skip: lose a heart, show the answer
  if (pz.done) return;
  pzLoseHeart();
  $("pz-answer").className = "pz-answer wrong";
  pzReveal(`<div class="small">${esc(why)} The answer was:</div>`);
}
$("pz-go").onclick = pzStartRound;
$("pz-again").onclick = pzStartRound;
$("pz-clear").onclick = () => { if (pz.done) return; pz.picked = []; pzClearMarks(); pzRender(); };
$("pz-next").onclick = () => {
  if (!pz.done) return pzFail("Skipped.");
  stopSpeech();
  game.i++;
  if (game.i >= PZ_ROUND || game.hearts <= 0) pzEnd(); else pzNew();
};
$("pz-check").onclick = () => {
  if (pz.done) return;
  const got = pz.picked.map((id) => pz.tiles[id].t), want = pz.tokens.map((x) => x.t);
  if (!got.length) return;
  pz.tries++;
  const right = got.length === want.length && got.every((t, i) => t === want[i]);
  if (!right) {
    pzLoseHeart();
    const ans = $("pz-answer");
    ans.className = "pz-answer"; void ans.offsetWidth; ans.className = "pz-answer wrong";
    [...ans.children].forEach((b, i) => b.classList.toggle("bad", got[i] !== want[i]));
    if (game.hearts <= 0) return pzReveal(`<div class="small">Out of hearts. The answer was:</div>`);
    const n = got.filter((t, i) => t === want[i]).length;
    $("pz-msg").innerHTML = `<span class="small">${n}/${want.length} in the right place${got.length !== want.length ? ` · the answer has ${want.length} tiles` : ""}. Tap a red tile to take it out.</span>`;
    return;
  }
  // solved
  game.solved++;
  if (pz.tries === 1) { game.combo++; game.firstTry++; } else game.combo = 0;
  game.bestCombo = Math.max(game.bestCombo, game.combo);
  const pts = Math.round((100 + (game.relaxed ? 0 : Math.round(pz.left) * 2)) * pzMult());
  game.score += pts;
  floatText(`+${pts}`);
  const first = !S.solved[pz.phrase.zh];
  S.solved[pz.phrase.zh] = true; save();
  $("pz-answer").className = "pz-answer right";
  pz.tries === 1 ? sfx.great() : sfx.good();
  if (game.combo >= 2) { const c = $("pz-combo"); c.classList.remove("pop"); void c.offsetWidth; c.classList.add("pop"); }
  pzHud();
  pzReveal(first ? `<div class="small">New phrase solved!</div>` : "");
};
function pzEnd() {
  game.over = true; pzTimer(false);
  const won = game.hearts > 0;
  const bk = game.relaxed ? "pzBestRelaxed" : "pzBest";
  const best = game.score > (S[bk] || 0);
  if (best) S[bk] = game.score;
  save();
  $("pz-end-title").textContent = !won ? "Out of hearts 💔" : game.solved === PZ_ROUND && game.firstTry === PZ_ROUND ? "Perfect round! 完美！" : "Round complete! 很好！";
  $("pz-final").textContent = game.score;
  $("pz-end-stats").innerHTML = `<span><b>${game.solved}/${PZ_ROUND}</b>solved</span><span><b>${game.firstTry}</b>first try</span><span><b>×${Math.min(3, 1 + 0.5 * Math.max(0, game.bestCombo - 1))}</b>best combo</span>${best && game.score ? `<span><b>New best!</b>record</span>` : ""}`;
  pzScreen("end");
  const xp = Math.round(game.score / 40);
  if (won) { confetti(game.firstTry === PZ_ROUND ? 140 : 70); sfx.level(); }
  if (xp > 0) addXP(xp, "puzzle round");
}
// Pinyin help switch (remembered in this browser)
function pzPinyin(on) {
  $("pz-pinyin").setAttribute("aria-pressed", on);
  document.querySelectorAll(".puzzle").forEach((el) => el.classList.toggle("py-on", on));
  localStorage.setItem("cp-pz-pinyin", on ? "1" : "0");
}
$("pz-pinyin").onclick = () => pzPinyin($("pz-pinyin").getAttribute("aria-pressed") !== "true");
pzPinyin(localStorage.getItem("cp-pz-pinyin") === "1");

// ================= typing puzzles =================
// Two time-attack games that teach typing Chinese on a pinyin keyboard:
//  spell: the characters are shown; type each syllable's pinyin plus its tone number (ni3hao3, v for ü, 5 or nothing for neutral).
//  ime:   only the English is shown; type pinyin and pick the character from the candidate bar (Space = first, 1-9),
//         just like the macOS / phone pinyin keyboard. Same-sound characters are the trap.
// Every right syllable scores; a streak of right syllables raises the multiplier; a mistake resets it.
const TY = {
  spell: { time: 60, icon: "声", name: "Pinyin speller",
    rules: ["Pinyin plus a <b>tone number</b>: <b>ni3hao3</b> · <b>v</b> for ü · neutral tone needs no number",
      "Right syllables in a row raise the <b>combo</b> (up to ×3)", "<kbd>Tab</kbd> shows the pinyin (resets the combo)"],
    example: `<span class="ty-ex-zh">你好</span><span class="ty-ex-arrow">→</span><kbd>n</kbd><kbd>i</kbd><kbd>3</kbd><kbd>h</kbd><kbd>a</kbd><kbd>o</kbd><kbd>3</kbd>`,
    keys: "Type pinyin + tone number · <kbd>Tab</kbd> hint · <kbd>Backspace</kbd> fix · Pinyin switch shows the spelling without tones" },
  ime: { time: 90, icon: "键", name: "Chinese keyboard",
    rules: ["Type the pinyin (no tones), then pick the character: <kbd>Space</kbd> takes the first, <kbd>1</kbd>–<kbd>9</kbd> the others",
      "Careful: many characters share a sound. Pick the wrong one and the combo resets", "Pro move: type a whole word (<b>nihao</b>) to get it in one go · <kbd>Tab</kbd> hint"],
    example: `<span class="ty-ex-en">Hello!</span><span class="ty-ex-arrow">→</span><kbd>n</kbd><kbd>i</kbd><kbd>h</kbd><kbd>a</kbd><kbd>o</kbd><kbd>Space</kbd><span class="ty-ex-arrow">→</span><span class="ty-ex-zh">你好</span>`,
    keys: "<kbd>Space</kbd> first candidate · <kbd>1</kbd>–<kbd>9</kbd> pick · <kbd>Esc</kbd> clear · <kbd>Tab</kbd> hint · Pinyin switch shows the pinyin" },
};
// Characters by sound, most common first: the candidate bar of the Chinese keyboard.
// Characters from your phrases are added automatically, so new phrases just work.
const HOMOPHONES = {
  ni: "你呢尼泥拟逆腻", hao: "好号豪毫耗浩", ma: "吗妈马码骂麻", gui: "贵归鬼柜跪规", xing: "姓行星性兴醒型",
  shen: "什身深神审甚肾", me: "么", wo: "我握窝卧沃", bu: "不部步布补捕", li: "李里理力立利离礼",
  shi: "是时事十市师使世识实", mei: "美没每妹梅媒", guo: "国过果锅郭", ren: "人认任仁忍", ba: "吧八巴爸把拔",
  xi: "西喜系洗习希息", jiao: "叫教脚交角较", ming: "名明命鸣", zi: "字子自资紫", wang: "王网往忘望",
  zhang: "张长章涨掌", chen: "陈晨沉臣趁", liu: "刘六流留柳", hua: "华话花化画", wen: "文问闻温稳",
  jing: "静经京精境", zhong: "中种重钟众", ying: "英应影赢硬", fa: "法发罚", de: "的得德地", na: "那拿哪呐",
  ta: "他她它塔", shuo: "说硕", men: "们门闷", ke: "可课客刻", le: "了乐", zai: "在再载", you: "有又友右油",
  yi: "一以已意衣医", ge: "个哥歌各", zhe: "这着者", hen: "很恨狠", dou: "都豆斗", jia: "家加假价",
  ai: "爱哎矮", xie: "谢写些鞋", qing: "请清青情轻", nan: "男南难", nü: "女", lü: "绿旅律",
};
const tyNorm = (b) => b.replace(/ü/g, "v");
const citation = (c) => syllables(c)[0];
const TY_INDEX = (() => { // pinyin (v for ü) -> characters, in candidate order
  const m = new Map();
  const add = (base, c) => { base = tyNorm(base); if (!m.has(base)) m.set(base, []); if (!m.get(base).includes(c)) m.get(base).push(c); };
  for (const [b, cs] of Object.entries(HOMOPHONES)) for (const c of cs) add(b, c);
  for (const p of PHRASES) for (const s of syllables(p.zh)) { add(s.base, s.ch); add(citation(s.ch).base, s.ch); }
  return m;
})();
let ty = null, tyTick = null;
// Play styles: time attack (the clock), 3 hearts (no clock, mistakes cost a heart), zen (no clock, no hearts, 10 sentences)
const TY_HEARTS = 3, TY_ZEN = 10;
let tyStyle = localStorage.getItem("cp-ty-style") || "time";
const tyBestKey = (mode, style) => (style === "time" ? mode : `${mode}:${style}`);
function tyStyleRule(mode, style) {
  const unit = mode === "ime" ? "characters" : "syllables";
  if (style === "lives") return `<b>${TY_HEARTS} hearts</b>, no clock: every mistake or skip costs one. How far can you go?`;
  if (style === "zen") return `<b>${TY_ZEN} sentences</b>, no clock, no hearts: take your time`;
  return `<b>${TY[mode].time} s</b>: type as many ${unit} as you can`;
}
function tyShowRules() {
  const mode = ty.mode, m = TY[mode];
  document.querySelectorAll("#ty-style [data-style]").forEach((b) => b.classList.toggle("on", b.dataset.style === tyStyle));
  $("ty-rules").innerHTML = [tyStyleRule(mode, tyStyle), ...m.rules].map((r) => `<li>${r}</li>`).join("");
  const best = (S.tyBest || {})[tyBestKey(mode, tyStyle)];
  $("ty-best").textContent = best ? `Your best in this style: ${best} points` : "";
}
$("ty-style").onclick = (e) => {
  const b = e.target.closest("[data-style]");
  if (!b) return;
  tyStyle = b.dataset.style; localStorage.setItem("cp-ty-style", tyStyle);
  tyShowRules(); $("ty-go").focus();
};

function tyShowStart(mode) {
  const m = TY[mode];
  pzStop(); tyStop();
  ty = { mode };
  $("ty-icon").textContent = m.icon; $("ty-name").textContent = m.name;
  $("ty-example").innerHTML = m.example;
  tyShowRules();
  $("ty-keys").innerHTML = m.keys;
  pzScreen("ty-start", m.name);
  $("ty-go").focus();
}
function tyTokens(zh) { // Han characters (with context and dictionary tone), Latin names typed for you
  const syl = syllables(zh);
  let k = 0;
  return (zh.match(/[A-Za-z]+|[\u4e00-\u9fff]/g) || []).map((t) => {
    if (!HAN.test(t)) return { t, latin: true, done: true };
    const s = syl[k++], c = citation(t);
    const tones = new Set([s.tone, c.tone].map((x) => x || "0"));
    return { t, s, base: tyNorm(s.base), tones, done: false, miss: 0, shown: false };
  });
}
function tyStart() {
  const mode = ty.mode;
  stopSpeech();
  ty = { mode, style: tyStyle, deck: [], phrase: null, toks: [], i: 0, buf: "", swallow: "", score: 0, streak: 0, bestStreak: 0,
    right: 0, wrong: 0, phrases: 0, clean: true, left: TY[mode].time, used: 0, hearts: TY_HEARTS, over: false, missed: new Map(), cands: [] };
  $("ty-timer").style.width = ty.style === "zen" ? "0%" : "100%";
  $("ty-timer").parentElement.classList.toggle("hidden", ty.style === "lives"); // zen uses the bar for progress
  $("ty-timer").classList.remove("low");
  pzScreen("ty-game", TY[mode].name);
  tyNext();
  tyHud(); tyTimer(true);
  $("ty-input").focus();
}
function tyNext() {
  if (!ty.deck.length) ty.deck = shuffle(PHRASES.filter((p) => HAN.test(p.zh)));
  ty.phrase = ty.deck.pop();
  ty.toks = tyTokens(ty.phrase.zh);
  ty.buf = ""; ty.swallow = ""; ty.clean = true;
  $("ty-en").textContent = ty.phrase.en;
  $("ty-msg").innerHTML = "";
  tyAdvance(); tyRender();
}
function tyAdvance() { // move to the next token still to type
  ty.i = ty.toks.findIndex((x) => !x.done);
}
function tyTimer(on) {
  clearInterval(tyTick);
  if (!on) return;
  const t0 = Date.now(), start = ty.used, total = TY[ty.mode].time;
  tyTick = setInterval(() => { // counts time played in every style; only time attack ends on it
    ty.used = start + (Date.now() - t0) / 1000;
    if (ty.style !== "time") return;
    ty.left = Math.max(0, total - ty.used);
    $("ty-timer").style.width = (ty.left / total) * 100 + "%";
    $("ty-timer").classList.toggle("low", ty.left <= 10);
    $("ty-time").textContent = Math.ceil(ty.left);
    if (ty.left <= 0) tyEnd();
  }, 200);
}
function tyStop() { if (ty && ty.deck && !ty.over) { ty.over = true; tyTimer(false); } }
const tyRunning = () => ty && ty.deck && !ty.over && !$("ty-game").classList.contains("hidden");
const tyMult = () => Math.min(3, 1 + 0.5 * Math.floor(ty.streak / 5));
function tyHud() {
  $("ty-score").textContent = ty.score;
  $("ty-count").textContent = `${ty.phrases} sentence${ty.phrases === 1 ? "" : "s"} · ${ty.right} ${ty.mode === "ime" ? "characters" : "syllables"}`;
  $("ty-combo").textContent = tyMult() > 1 ? `Combo ×${tyMult()}` : ty.streak >= 2 ? `${ty.streak} in a row` : "";
  const t = $("ty-time");
  if (ty.style === "lives") t.innerHTML = `<span class="hearts">${[...Array(TY_HEARTS)].map((_, i) => `<span class="${i < ty.hearts ? "" : "lost"}">♥</span>`).join("")}</span>`;
  else if (ty.style === "zen") t.textContent = `${Math.min(ty.phrases + 1, TY_ZEN)} / ${TY_ZEN}`;
  else t.textContent = Math.ceil(ty.left);
  if (ty.style === "zen") $("ty-timer").style.width = (ty.phrases / TY_ZEN) * 100 + "%";
}
function tyLoseHeart() { // 3 hearts style: returns true when the round is over
  if (ty.style !== "lives") return false;
  ty.hearts--;
  if (ty.hearts > 0) return false;
  ty.pause = true; tyTimer(false);
  setTimeout(() => { if (ty.deck && !ty.over) tyEnd(); }, 900);
  return true;
}
function tyRender() {
  const ime = ty.mode === "ime";
  $("ty-target").innerHTML = ty.toks.map((x, i) => {
    if (x.latin) return `<span class="cell latin done"><span class="cp"></span><span class="cz">${esc(x.t)}</span></span>`;
    const cur = i === ty.i;
    let top = "";
    if (x.done || x.shown) top = `<span class="t${x.s.tone}">${esc(x.s.mark)}</span>`;
    else if (cur && !ime && ty.buf) top = `<span class="typed">${esc(ty.buf)}</span>`;
    else top = `<span class="hint-py ${ime ? "t" + x.s.tone : ""}">${esc(ime ? x.s.mark : x.s.base)}</span>`;
    const zh = ime && !x.done ? "<span class=\"blank\"></span>" : esc(x.t);
    return `<span class="cell${x.done ? " done" : ""}${cur ? " cur" : ""}" data-i="${i}"><span class="cp">${top}</span><span class="cz">${zh}</span></span>`;
  }).join("");
  $("ty-input").value = ty.buf;
  $("ty-input").placeholder = ime ? "type pinyin…" : "type pinyin + tone…";
  if (ime) tyCands();
}
// candidate bar: a whole-word match first (if your letters spell the next characters), then same-sound characters,
// then the characters for the first syllable you typed (picking one keeps the rest of your letters), then completions.
function tyCands() {
  const buf = ty.buf.replace(/'/g, ""), out = [], seen = new Set();
  const push = (text, consume) => { if (!seen.has(text) && out.length < 9) { seen.add(text); out.push({ text, consume }); } };
  if (buf) {
    // whole word: the next k characters of the sentence, if you spelled exactly their sounds
    let acc = "", text = "";
    for (let j = ty.i; j >= 0 && j < ty.toks.length && !ty.toks[j].latin; j++) {
      acc += ty.toks[j].base; text += ty.toks[j].t;
      if (acc === buf && text.length >= 2) push(text, ty.buf.length);
      if (acc.length >= buf.length) break;
    }
    (TY_INDEX.get(buf) || []).forEach((c) => push(c, ty.buf.length));
    if (!TY_INDEX.has(buf)) { // longest syllable at the start of what you typed
      for (let n = Math.min(6, buf.length - 1); n >= 1; n--) {
        const head = buf.slice(0, n);
        if (TY_INDEX.has(head)) { TY_INDEX.get(head).forEach((c) => push(c, ty.buf.indexOf(head) + n)); break; }
      }
    }
    for (const [b, cs] of TY_INDEX) if (b !== buf && b.startsWith(buf)) cs.slice(0, 2).forEach((c) => push(c, ty.buf.length));
  }
  ty.cands = out;
  $("ty-input").classList.toggle("nomatch", !!buf && !out.length);
  $("ty-cands").innerHTML = out.map((c, k) => `<button class="cand" data-k="${k}"><i>${k + 1}</i>${esc(c.text)}</button>`).join("");
}
function tyFlash(msg) {
  const t = $("ty-target");
  t.classList.remove("wrong"); void t.offsetWidth; t.classList.add("wrong");
  if (msg) $("ty-msg").innerHTML = `<span class="small bad-msg">${msg}</span>`;
}
function tyMistake(msg) {
  const x = ty.toks[ty.i];
  ty.wrong++; ty.streak = 0; ty.clean = false; sfx.miss();
  if (x) { x.miss++; ty.missed.set(x.t, x); if (x.miss >= 2) x.shown = true; }
  const out = tyLoseHeart();
  tyFlash(out ? `${msg}<br>Out of hearts! It was <b>${esc(ty.phrase.zh)}</b> · ${coloredPinyin(ty.phrase.zh)}` : msg); tyHud(); tyRender();
}
function tyGood(n) { // n characters/syllables typed right
  for (let k = 0; k < n; k++) {
    ty.streak++; ty.right++;
    ty.score += Math.round(10 * tyMult());
  }
  ty.bestStreak = Math.max(ty.bestStreak, ty.streak);
  if (ty.streak && ty.streak % 5 === 0 && tyMult() > 1) { const c = $("ty-combo"); c.classList.remove("pop"); void c.offsetWidth; c.classList.add("pop"); }
  $("ty-msg").innerHTML = "";
  tyAdvance();
  if (ty.i < 0) return tyPhraseDone();
  tyHud(); tyRender();
}
function tyPhraseDone() {
  ty.phrases++;
  const bonus = ty.clean ? 30 : 0;
  ty.score += bonus;
  tyHud(); tyRender();
  ty.clean ? sfx.great() : sfx.good();
  const f = document.createElement("div");
  f.className = "flt"; f.textContent = ty.clean ? `Clean! +${bonus}` : "✓";
  f.style.right = "28px"; f.style.top = "18px";
  $("ty-game").append(f); setTimeout(() => f.remove(), 1000);
  $("ty-target").classList.add("right");
  speak(ty.phrase.zh);
  ty.pause = true;
  const last = ty.style === "zen" && ty.phrases >= TY_ZEN;
  setTimeout(() => { if (!tyRunning()) return; ty.pause = false; $("ty-target").classList.remove("right"); last ? tyEnd() : tyNext(); }, last ? 1200 : 650);
}
function tyHint() {
  const x = ty.toks[ty.i];
  if (!x || x.shown) return;
  x.shown = true; ty.streak = 0; ty.clean = false;
  tyHud(); tyRender();
}
// Pinyin speller: one key at a time against the current syllable
function tySpellKey(c) {
  if (ty.swallow && ty.swallow.includes(c)) { ty.swallow = ""; return; }
  ty.swallow = "";
  const x = ty.toks[ty.i];
  if (c === " " || c === "'") { if (!ty.buf) return; c = " "; }
  if (/[0-5 ]/.test(c)) {
    if (ty.buf !== x.base) return tyMistake(ty.buf ? `Not finished: <b>${esc(ty.buf)}…</b> isn't the whole syllable yet` : "Type the letters first, then the tone number");
    const tone = c === "5" || c === " " ? "0" : c;
    if (!x.tones.has(tone)) return tyMistake(c === " " ? "This syllable needs a tone number" : `Not tone ${c}. ${tyToneTip(x)}`);
    ty.buf = ""; x.done = true;
    return tyGood(1);
  }
  const nb = ty.buf + c;
  if (!x.base.startsWith(nb)) return tyMistake(`<b>${esc(nb)}</b> doesn't spell ${esc(x.t)}${x.miss >= 1 ? ` · it's <b>${esc(x.base)}</b>` : ""}`);
  ty.buf = nb;
  if (nb === x.base && x.tones.has("0")) { // neutral tone: done without a number; eat a 0/5 typed out of habit
    ty.buf = ""; x.done = true;
    ty.swallow = "05" + [...x.tones].join("");
    return tyGood(1);
  }
  tyRender();
}
function tyToneTip(x) {
  const names = { 1: "high and flat ¯", 2: "rising ˊ", 3: "dipping ˇ", 4: "falling ˋ", 0: "neutral" };
  return x.miss >= 1 ? `It's <b>${esc(x.s.mark)}</b>, ${names[x.s.tone]}.` : "Listen to it in your head and try again.";
}
// Chinese keyboard: letters build the pinyin, Space/digits pick a candidate
function tyImeKey(c) {
  if (/^[a-zv']$/.test(c)) { if (ty.buf.length < 30) ty.buf += c; $("ty-msg").innerHTML = ""; return tyRender(); }
  if (c === " " || /^[1-9]$/.test(c)) {
    const k = c === " " ? 0 : +c - 1;
    if (ty.cands[k]) tyPick(ty.cands[k]);
  }
}
function tyPick(cand) {
  const want = ty.toks.slice(ty.i).map((x) => x.t);
  const ok = [...cand.text].every((ch, j) => want[j] === ch && !ty.toks[ty.i + j].latin);
  if (!ok) {
    const x = ty.toks[ty.i], got = citation(cand.text[0]);
    const same = tyNorm(got.base) === x.base;
    return tyMistake(same
      ? `同音字! <b>${esc(cand.text[0])}</b> has the right sound but it's the wrong character. Try another candidate.`
      : `<b>${esc(cand.text)}</b> isn't next${x.miss >= 1 ? ` · the next sound is <b>${esc(x.s.mark)}</b>` : ""}.`);
  }
  [...cand.text].forEach((_, j) => { ty.toks[ty.i + j].done = true; });
  ty.buf = ty.buf.slice(cand.consume).replace(/^'+/, "");
  tyGood(cand.text.length);
}
$("ty-input").addEventListener("keydown", (e) => {
  if (!tyRunning() || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === "Tab") { e.preventDefault(); return tyHint(); }
  if (ty.pause) { e.preventDefault(); return; }
  if (e.key === "Backspace") { e.preventDefault(); ty.buf = ty.buf.slice(0, -1); ty.swallow = ""; return tyRender(); }
  if (e.key === "Escape") { e.preventDefault(); ty.buf = ""; return tyRender(); }
});
// typed text arrives as input events (keys, paste, other keyboards): feed it one character at a time
$("ty-input").addEventListener("beforeinput", (e) => {
  e.preventDefault();
  if (!tyRunning() || ty.pause) return;
  if (e.inputType.startsWith("delete")) { ty.buf = ty.buf.slice(0, -1); ty.swallow = ""; return tyRender(); }
  tyFeed(e.data || "");
});
$("ty-input").addEventListener("input", (e) => { // fallback for text that skipped beforeinput
  const v = e.target.value;
  if (!tyRunning()) return;
  const extra = v.startsWith(ty.buf) ? v.slice(ty.buf.length) : "";
  e.target.value = ty.buf;
  if (!ty.pause) tyFeed(extra);
});
function tyFeed(text) {
  for (const ch of text.toLowerCase().replace(/ü/g, "v")) {
    if (!/^[a-z0-9 ']$/.test(ch) || !tyRunning() || ty.pause) continue;
    ty.mode === "ime" ? tyImeKey(ch) : tySpellKey(ch);
  }
}
$("ty-cands").onclick = (e) => { const b = e.target.closest(".cand"); if (b && tyRunning() && !ty.pause) tyPick(ty.cands[+b.dataset.k]); $("ty-input").focus(); };
$("ty-game").addEventListener("click", (e) => { if (!e.target.closest("button")) $("ty-input").focus(); });
$("ty-skip").onclick = () => {
  if (!tyRunning() || ty.pause) return;
  ty.streak = 0;
  const msg = `<span class="small">Skipped: ${esc(ty.phrase.zh)} · ${coloredPinyin(ty.phrase.zh)}</span>`;
  if (tyLoseHeart()) { tyHud(); $("ty-msg").innerHTML = msg + `<br><span class="small bad-msg">Out of hearts!</span>`; return; }
  if (ty.style === "zen") ty.phrases++; // a skipped sentence still counts toward the 10
  if (ty.style === "zen" && ty.phrases >= TY_ZEN) return tyEnd();
  tyHud(); tyNext(); $("ty-msg").innerHTML = msg;
  $("ty-input").focus();
};
$("ty-stop").onclick = () => { if (tyRunning()) tyEnd(); };
$("ty-go").onclick = tyStart;
$("ty-again").onclick = tyStart;
document.addEventListener("keydown", (e) => {
  if (view !== "puzzle" || e.key !== "Enter" || e.target.closest("input,textarea,select")) return;
  if (!$("ty-start").classList.contains("hidden") || !$("ty-end").classList.contains("hidden")) { e.preventDefault(); tyStart(); }
});
function tyEnd() {
  if (ty.over) return;
  ty.over = true; tyTimer(false);
  const used = Math.max(1, ty.used), key = tyBestKey(ty.mode, ty.style);
  const acc = ty.right + ty.wrong ? Math.round((ty.right / (ty.right + ty.wrong)) * 100) : 0;
  const perMin = Math.round((ty.right / used) * 60);
  S.tyBest = S.tyBest || {};
  const best = ty.score > (S.tyBest[key] || 0);
  if (best) S.tyBest[key] = ty.score;
  save();
  const done = ty.style === "lives" ? (ty.hearts <= 0 ? "Out of hearts 💔" : "Round over") : ty.style === "zen" ? "Session complete! 很好！" : "Time's up! 很好！";
  $("ty-end-title").textContent = ty.score && acc === 100 && ty.right >= 10 ? "Flawless! 完美！" : ty.score && best ? "New record! 太棒了！" : done;
  $("ty-final").textContent = ty.score;
  const unit = ty.mode === "ime" ? "characters" : "syllables";
  const mm = Math.floor(used / 60), ss = String(Math.round(used % 60)).padStart(2, "0");
  $("ty-end-stats").innerHTML = `<span><b>${ty.right}</b>${unit}</span>${ty.style === "time" ? "" : `<span><b>${ty.phrases}</b>sentences</span><span><b>${mm}:${ss}</b>time</span>`}<span><b>${perMin}</b>per minute</span><span><b>${acc}%</b>accuracy</span><span><b>${ty.bestStreak}</b>best streak</span>${best && ty.score ? `<span><b>New best!</b>record</span>` : ""}`;
  const missed = [...ty.missed.values()];
  $("ty-review").innerHTML = missed.length
    ? `<div class="small">Practice these:</div><div class="ty-miss">${missed.map((x) => `<button class="miss-chip" data-say="${esc(x.t)}"><b>${esc(x.t)}</b><span class="t${x.s.tone}">${esc(x.s.mark)}</span></button>`).join("")}</div>`
    : "";
  pzScreen("ty-end");
  if (ty.score && (best || acc === 100)) { confetti(best ? 120 : 70); sfx.level(); }
  const xp = Math.round(ty.score / 40);
  if (xp > 0) addXP(xp, "typing round");
  renderStats();
  $("ty-again").focus();
}
$("ty-review").onclick = (e) => { const b = e.target.closest("[data-say]"); if (b) speak(b.dataset.say, 0.6); };
pzMenu();

// ================= live captions =================
let live = false, liveTimer = null, busy = false;
async function liveTick() {
  if (busy) return;
  const s = takeSamples();
  if (s.length < sampleRate || rms(s) < 0.008) return;
  busy = true;
  try { const text = await transcribe(s); if (text && HAN.test(text)) addCaption(text); }
  catch (e) { setStatus("Server not reachable", "bad"); }
  busy = false;
}
function addCaption(text) {
  const clean = (t) => [...t].filter((c) => HAN.test(c)).join("");
  const hit = PHRASES.find((p) => clean(p.zh).length >= 2 && clean(text).includes(clean(p.zh)));
  const d = document.createElement("div");
  d.className = "cap" + (hit ? " match" : "");
  d.innerHTML = `<div class="words"><div class="z">${esc(text)}</div><div class="p">${coloredPinyin(text)}</div></div>
    <div class="tr">${translatorOn ? '<span class="small">Translating…</span>' : ""}</div>
    ${hit ? `<div class="m">Matches: ${esc(hit.en)}</div>` : ""}`;
  $("captions").prepend(d);
  if (translatorOn) translate(text).then((t) => showTranslation(d, t)).catch(() => { d.querySelector(".tr").innerHTML = '<span class="small">Translation failed.</span>'; });
}

// ================= translation (local Qwen3-4B via llama-server on :8180) =================
const LLM = "http://127.0.0.1:8180";
let translatorOn = false, trQueue = Promise.resolve();
// The browser splits the sentence into words (so no character is ever lost);
// the model only translates the sentence and gives one meaning per word.
const segmenter = new Intl.Segmenter("zh", { granularity: "word" });
function splitWords(text) {
  const syl = syllables(text); // pinyin from the whole sentence, so tone changes like 不是 bú shì stay right
  let k = 0;
  return [...segmenter.segment(text)].filter((s) => HAN.test(s.segment)).map((s) => {
    const n = [...s.segment].filter((c) => HAN.test(c)).length;
    const py = syl.slice(k, k + n); k += n;
    return { zh: s.segment, py };
  });
}
function translate(text) {
  const words = splitWords(text);
  const schema = {
    type: "object",
    properties: {
      en: { type: "string" },
      glosses: { type: "array", items: { type: "string" }, minItems: words.length, maxItems: words.length },
    },
    required: ["en", "glosses"],
  };
  // one at a time, so captions don't pile up on the model
  const job = trQueue.then(async () => {
    const r = await fetch(LLM + "/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        temperature: 0,
        max_tokens: 400,
        response_format: { type: "json_schema", json_schema: { name: "translation", schema } },
        messages: [
          { role: "system", content: "You translate spoken Mandarin Chinese for a beginner learner. Put a natural English translation of the sentence in \"en\". In \"glosses\", give the short English meaning (1-4 words) of each listed word as used in this sentence, in the same order. Reply with JSON only." },
          { role: "user", content: `Sentence: ${text}\nWords: ${JSON.stringify(words.map((w) => w.zh))}` },
        ],
      }),
    });
    if (!r.ok) throw new Error("translator " + r.status);
    const j = await r.json();
    const raw = (j.choices?.[0]?.message?.content || "").replace(/<think>[\s\S]*?<\/think>/g, "").trim();
    const out = JSON.parse(raw);
    return { en: out.en, words: words.map((w, i) => ({ ...w, en: (out.glosses || [])[i] || "" })) };
  });
  trQueue = job.catch(() => {});
  return job;
}
function showTranslation(card, t) {
  const words = t.words || [];
  if (words.length) {
    card.querySelector(".words").innerHTML = words.map((w) =>
      `<div class="word"><div class="wz">${esc(w.zh)}</div><div class="wp">${w.py.map((s) => `<span class="t${s.tone}">${esc(s.mark)}</span>`).join(" ")}</div><div class="we">${esc(w.en)}</div></div>`).join("");
    card.querySelectorAll(".word").forEach((el, i) => (el.onclick = () => speak(words[i].zh, 0.7)));
  }
  card.querySelector(".tr").textContent = t.en || "";
}
fetch(LLM + "/health").then((r) => r.ok && (translatorOn = true)).catch(() => {}).finally(() => {
  $("tr-status").textContent = translatorOn ? "English translation on." : "Translation off (translator model not running).";
  $("hm-live").textContent = translatorOn ? "English translation on" : "Translation off";
});
$("live").onclick = async () => {
  if (!live) {
    try { await openMic(); } catch (e) { toast("Microphone blocked. Allow it in the browser."); return; }
    chunks = []; live = capturing = true;
    $("live").textContent = "Stop"; $("live").classList.add("primary");
    liveTimer = setInterval(liveTick, 4000);
  } else {
    live = capturing = false; clearInterval(liveTimer); chunks = [];
    $("live").textContent = "Start"; $("live").classList.remove("primary");
  }
};

// ================= boot =================
function setStatus(t, cls) { const s = $("status"); s.textContent = t; s.className = "status " + (cls || ""); }
fetch("/inference", { method: "OPTIONS" }).then(() => setStatus("● Local Whisper ready", "ok")).catch(() => setStatus("● Server off: run ./start.sh", "bad"));

go(location.hash.slice(1) || "home");
