// SPDX-License-Identifier: AGPL-3.0-or-later
// Sibling Torment for Linux: GTK 3, run with GJS. Copyright (C) 2026 Carol and Josh (jhdrummer3).
// Twin sisters and their blind big brother prank each other in a giant mansion. The game, the
// sounds and the pictures are shared with Windows and Android (in ../www); this file draws the
// pages the game describes, plays the sounds, and speaks with the Piper AI voices.
imports.gi.versions.Gtk = "3.0";
imports.gi.versions.Gdk = "3.0";
imports.gi.versions.Atk = "1.0";
imports.gi.versions.Soup = "3.0";
const { Gtk, Gdk, GLib, Gio, Atk, Soup } = imports.gi;
const Cairo = imports.cairo;
const System = imports.system;
let Gst = null;
try { imports.gi.versions.Gst = "1.0"; Gst = imports.gi.Gst; Gst.init(null); } catch (e) { Gst = null; }

const APP_ID = "org.sona.SiblingTorment";
const HERE = GLib.path_get_dirname(System.programPath || System.programInvocationName);
const WWW = GLib.getenv("BP_WWW") || GLib.build_filenamev([HERE, "..", "www"]);
const SILENT = !!GLib.getenv("BP_SILENT");            // tests: no speech, no sound
const TEST_AUDIO = !!GLib.getenv("BP_TEST_AUDIO");    // tests: real character voices, but every sound goes to a silent output
function readText(path) { const [, bytes] = GLib.file_get_contents(path); return new TextDecoder().decode(bytes); }
const NS = (0, eval)(["data.js", "sounds.js", "game.js", "draw.js"].map(f => readText(GLib.build_filenamev([WWW, f]))).join("\n;\n") + "\n;({ TMD, TS, TM, TDR })");
const { TMD, TS, TM, TDR } = NS;
const NAME = TM.NAME;

// ---- Files -------------------------------------------------------------------------------------------
const CONFIG_DIR = GLib.build_filenamev([GLib.get_user_config_dir(), "sibling-torment"]);
const SAVE = GLib.build_filenamev([CONFIG_DIR, "save.json"]);
const DATA_DIR = GLib.build_filenamev([GLib.get_user_data_dir(), "sibling-torment"]);
const VOICE_DIR = GLib.build_filenamev([DATA_DIR, "voices"]);
const CACHE_DIR = GLib.build_filenamev([GLib.get_user_cache_dir(), "sibling-torment"]);
const SOUND_DIR = GLib.build_filenamev([CACHE_DIR, "sounds-" + TM.VERSION]);
const LINES_DIR = GLib.build_filenamev([CACHE_DIR, "lines"]);
// Saves from before the game was called Sibling Torment are read from the old folder.
const OLD_SAVE = GLib.build_filenamev([GLib.get_user_config_dir(), "tormentt", "save.json"]);
function loadSave() { for (const f of [SAVE, OLD_SAVE]) { try { return JSON.parse(readText(f)); } catch (e) { /* next */ } } return null; }
function writeSave(v) { try { GLib.mkdir_with_parents(CONFIG_DIR, 0o700); GLib.file_set_contents(SAVE + ".new", JSON.stringify(v)); GLib.rename(SAVE + ".new", SAVE); } catch (e) { /* not saved */ } }
function screenReaderRunning() { try { const [, out] = GLib.spawn_command_line_sync("pgrep -f -i -c /linda-|orca"); return parseInt(new TextDecoder().decode(out), 10) > 0; } catch (e) { return false; } }

// ---- The app voice (help and menus), and the characters when Piper is not there -------------------------
class Speaker {
  constructor() {
    this.pipe = null; this.proc = null; this.waiting = {}; this.next = 1;
    if (SILENT || TEST_AUDIO) return;
    try {
      this.proc = Gio.Subprocess.new(["python3", GLib.build_filenamev([HERE, "speak_helper.py"])], Gio.SubprocessFlags.STDIN_PIPE | Gio.SubprocessFlags.STDOUT_PIPE);
      this.pipe = this.proc.get_stdin_pipe(); this.out = new Gio.DataInputStream({ base_stream: this.proc.get_stdout_pipe() }); this.listen();
    } catch (e) { this.proc = null; }
  }
  listen() {
    this.out.read_line_async(GLib.PRIORITY_DEFAULT, null, (s, r) => {
      let line = null; try { [line] = s.read_line_finish_utf8(r); } catch (e) { line = null; }
      if (line === null) { for (const k in this.waiting) this.waiting[k](); this.waiting = {}; return; }
      const m = /^DONE (\d+)$/.exec(line); if (m && this.waiting[m[1]]) { const f = this.waiting[m[1]]; delete this.waiting[m[1]]; f(); }
      this.listen();
    });
  }
  send(line) { if (!this.pipe) return; try { this.pipe.write_all(new TextEncoder().encode(line + "\n"), null); } catch (e) { this.pipe = null; } }
  say(text, urgent, rate) { this.send("SAY " + Math.round(175 * (rate || 1)) + " " + (urgent ? 1 : 0) + " " + String(text).replace(/\s+/g, " ")); }
  // The screen reader says it (on Sona, Linda takes it from the agent speech socket). The helper falls back to the computer voice.
  reader(text, rate) {
    return new Promise(res => {
      if (!this.pipe) { GLib.timeout_add(GLib.PRIORITY_DEFAULT, SILENT ? 10 : 400, () => { res(); return false; }); return; }
      const id = String(this.next++); this.waiting[id] = res;
      this.send("READER " + id + " " + Math.round(175 * (rate || 1)) + " " + String(text).replace(/\s+/g, " "));
    });
  }
  read(text, rate, pitch) {
    return new Promise(res => {
      if (!this.pipe) { GLib.timeout_add(GLib.PRIORITY_DEFAULT, SILENT ? 10 : 400, () => { res(); return false; }); return; }
      const id = String(this.next++); this.waiting[id] = res;
      this.send("READP " + id + " " + Math.round(175 * (rate || 1)) + " " + Math.round(pitch || 0) + " " + String(text).replace(/\s+/g, " "));
    });
  }
  stop() { this.send("STOP"); }
  close() { this.stop(); if (this.proc) this.proc.force_exit(); }
}

// ---- Sounds: uncompressed WAV files, played with GStreamer ----------------------------------------------------
class Sounds {
  constructor(win) {
    this.win = win; this.playing = new Set(); this.amb = null; this.music = null;
    this.ok = Gst !== null && Gst.ElementFactory.find("playbin") !== null && !SILENT;
    if (this.ok) { try { this.maker = Gio.Subprocess.new(["gjs", GLib.build_filenamev([HERE, "makesounds.js"]), SOUND_DIR, WWW], Gio.SubprocessFlags.NONE); } catch (e) { this.maker = null; } }
  }
  path(name) { return GLib.build_filenamev([SOUND_DIR, name + ".wav"]); }
  has(name) { return GLib.file_test(this.path(name), GLib.FileTest.EXISTS); }
  // A sound the maker has not reached yet is made right here.
  ensure(name) { if (this.has(name)) return true; try { GLib.mkdir_with_parents(SOUND_DIR, 0o755); const p = this.path(name); GLib.file_set_contents(p + ".mine", TS.wavBytes(TS.make(name))); GLib.rename(p + ".mine", p); return true; } catch (e) { return false; } }
  bin(path, vol) {
    const pb = Gst.ElementFactory.make("playbin", null); if (!pb) return null;
    if (path) pb.set_property("uri", GLib.filename_to_uri(path, null)); pb.set_property("volume", Math.max(0, Math.min(1.5, vol)));
    if (TEST_AUDIO) { const sink = Gst.ElementFactory.make("fakesink", null); sink.set_property("sync", true); pb.set_property("audio-sink", sink); }
    return pb;
  }
  // Players are kept and used again. A new GStreamer player for every sound opens files that are
  // only closed when JavaScript gets round to freeing it, and a long game ran out of them.
  player() {
    const idle = this.idle || (this.idle = []);
    if (idle.length) return idle.pop();
    const pb = this.bin(null, 1); if (!pb) return null;
    const pano = Gst.ElementFactory.make("audiopanorama", null); if (pano) pb.set_property("audio-filter", pano);
    const ent = { pb, pano, done: null, loop: false };
    const bus = pb.get_bus(); bus.add_signal_watch();
    bus.connect("message", (_b, msg) => {
      if (msg.type !== Gst.MessageType.EOS && msg.type !== Gst.MessageType.ERROR) return;
      if (ent.loop && msg.type === Gst.MessageType.EOS) { pb.seek_simple(Gst.Format.TIME, Gst.SeekFlags.FLUSH, 0); return; }
      this.halt(pb);
    });
    pb._ent = ent; return ent;
  }
  // Stops a sound, says it is done, and puts its player back.
  halt(pb) {
    if (!pb || !pb._ent || !this.playing.has(pb)) return;
    const ent = pb._ent, done = ent.done; ent.done = null;
    pb.set_state(Gst.State.NULL); this.playing.delete(pb);
    if (this.idle.length < 24) this.idle.push(ent);
    if (done) done();
  }
  start(path, vol, done, pan, loop) {
    // At most 20 sounds at once: the oldest stops for a new one, so there are never more players than that.
    if (this.playing.size >= 20) this.halt(this.playing.values().next().value);
    const ent = this.player(); if (!ent) { if (done) done(); return null; }
    const pb = ent.pb; ent.done = done || null; ent.loop = !!loop;
    pb.set_property("uri", GLib.filename_to_uri(path, null)); pb.set_property("volume", Math.max(0, Math.min(1.5, vol)));
    if (ent.pano) ent.pano.set_property("panorama", Math.max(-1, Math.min(1, pan || 0)));
    this.playing.add(pb); pb.set_state(Gst.State.PLAYING);
    return pb;
  }
  play(name, vol, pan, force) {
    const S = this.win.S; if (!this.ok || (!S.sounds && !force) || this.playing.size > 16 || !this.ensure(name)) return;
    this.start(this.path(name), (vol === undefined ? 1 : vol) * S.volume / 100, null, pan);
  }
  playMusic(name, force) { if (!this.ok || (!this.win.S.music && !force) || !name || !this.ensure(name)) return; this.stopMusic(); this.music = this.start(this.path(name), 0.8 * this.win.S.volume / 100, () => { this.music = null; }); }
  stopMusic() { if (this.music) { const m = this.music; this.music = null; this.halt(m); } }
  // A rising tone: how far along you are.
  tone(pos) {
    if (!this.ok || !this.win.S.sounds) return;
    const band = Math.round(pos * 12), path = GLib.build_filenamev([CACHE_DIR, "tone-" + band + ".wav"]);
    if (!GLib.file_test(path, GLib.FileTest.EXISTS)) { GLib.mkdir_with_parents(CACHE_DIR, 0o700); GLib.file_set_contents(path, TS.wavBytes(TS.windTone(band / 12))); }
    this.start(path, this.win.S.volume / 100);
  }
  ambience(name, level) {
    if (!this.ok) return;
    const S = this.win.S, vol = S.ambience && name ? (level === undefined ? 1 : level) * S.ambVolume / 40 : 0;
    if (this.amb && (this.amb.name !== name || vol <= 0)) this.stopAmb();
    if (vol <= 0 || !name) return;
    if (!this.amb) { if (!this.ensure(name)) return; const pb = this.bin(this.path(name), vol); if (!pb) return;
      const bus = pb.get_bus(); bus.add_signal_watch(); bus.connect("message", (_b, msg) => { if (msg.type === Gst.MessageType.EOS) pb.seek_simple(Gst.Format.TIME, Gst.SeekFlags.FLUSH, 0); });
      this.amb = { name, pb, bus }; pb.set_state(Gst.State.PLAYING); }
    this.amb.pb.set_property("volume", vol);
  }
  stopAmb() { if (this.amb) { this.amb.pb.set_state(Gst.State.NULL); this.amb.bus.remove_signal_watch(); this.amb = null; } }
  stopAll() { for (const pb of [...this.playing]) this.halt(pb); this.stopAmb(); this.music = null; if (this.maker) this.maker.force_exit(); }
}

// ---- The characters' voices: Piper AI voices, one for each character ------------------------------------------------
const session = new Soup.Session({ timeout: 60, user_agent: "SiblingTorment/" + TM.VERSION });
function download(url, path) {
  return new Promise((resolve, reject) => {
    const msg = Soup.Message.new("GET", url); if (!msg) { reject(new Error("bad address")); return; }
    session.send_async(msg, GLib.PRIORITY_DEFAULT, null, (s, r) => {
      let input; try { input = s.send_finish(r); } catch (e) { reject(e); return; }
      if (msg.get_status() !== 200) { reject(new Error("HTTP " + msg.get_status())); return; }
      const file = Gio.File.new_for_path(path + ".part"); let out;
      try { out = file.replace(null, false, Gio.FileCreateFlags.REPLACE_DESTINATION, null); } catch (e) { reject(e); return; }
      const step = () => input.read_bytes_async(262144, GLib.PRIORITY_DEFAULT, null, (i, rr) => {
        let b; try { b = i.read_bytes_finish(rr); } catch (e) { reject(e); return; }
        if (b.get_size() === 0) { try { out.close(null); input.close(null); file.move(Gio.File.new_for_path(path), Gio.FileCopyFlags.OVERWRITE, null, null); resolve(path); } catch (e) { reject(e); } return; }
        try { out.write_bytes(b, null); } catch (e) { reject(e); return; }
        step();
      });
      step();
    });
  });
}
function isPiper(path) { try { const [ok, out, err] = GLib.spawn_sync(null, [path, "--help"], null, GLib.SpawnFlags.SEARCH_PATH, null); const t = new TextDecoder().decode(out) + new TextDecoder().decode(err); return ok && /--model/.test(t) && /output[-_]file/.test(t); } catch (e) { return false; } }
function findPiper() {
  const env = GLib.getenv("BP_PIPER"); if (env && GLib.file_test(env, GLib.FileTest.IS_EXECUTABLE)) return env;
  for (const app of ["sibling-torment", "tormentt", "sona-knockout", "sona-ballpark"]) { const own = GLib.build_filenamev([GLib.get_user_data_dir(), app, "piper", "piper"]); if (GLib.file_test(own, GLib.FileTest.IS_EXECUTABLE) && isPiper(own)) return own; }
  const onPath = GLib.find_program_in_path("piper"); if (onPath && isPiper(onPath)) return onPath;
  return null;
}
// Voices another of Carol and Josh's games already downloaded are used from there.
function sharedModel(voice) { for (const app of ["tormentt", "sona-knockout", "sona-ballpark"]) { const m = GLib.build_filenamev([GLib.get_user_data_dir(), app, "voices", voice + ".onnx"]); if (GLib.file_test(m, GLib.FileTest.EXISTS) && GLib.file_test(m + ".json", GLib.FileTest.EXISTS)) return m; } return null; }
// The Piper engine of 2023 (the one downloaded for Arch, Debian, Ubuntu and Fedora) refuses voice
// files that list two-letter sounds such as "aɪ", which newer voices do. It gets a copy without them.
function isOldPiper(path) { const dir = GLib.path_get_dirname(path); return ["libpiper_phonemize.so.1", "piper_phonemize.dll"].some(f => GLib.file_test(GLib.build_filenamev([dir, f]), GLib.FileTest.EXISTS)); }
function oldConfig(model) {
  const out = GLib.build_filenamev([VOICE_DIR, GLib.path_get_basename(model) + ".old.json"]);
  if (GLib.file_test(out, GLib.FileTest.EXISTS)) return out;
  const c = JSON.parse(readText(model + ".json")), m = c.phoneme_id_map || {};
  for (const k of Object.keys(m)) if ([...k].length !== 1) delete m[k];
  GLib.mkdir_with_parents(VOICE_DIR, 0o755); GLib.file_set_contents(out + ".part", JSON.stringify(c)); GLib.rename(out + ".part", out);
  return out;
}
function voiceUrl(id) { const m = /^([a-z]{2})_([A-Z]{2})-(.+)-(x_low|low|medium|high)$/.exec(id || ""); return m ? "https://huggingface.co/rhasspy/piper-voices/resolve/main/" + m[1] + "/" + m[1] + "_" + m[2] + "/" + m[3] + "/" + m[4] + "/" + id + ".onnx" : null; }
// The voices that list two-letter sounds learned "aɪ", "eɪ" and "oʊ" as one sound each. The old engine splits them,
// and then "time" sounds like "Tim". So it is asked first how it would say the line (that takes only a moment), and
// then gets these sounds, with a sign of its own for each of the two-letter ones. It gets one sentence at a time,
// each for a file of its own: a long line in one piece would need gigabytes of memory.
function soundConfig(model) {
  const out = GLib.build_filenamev([VOICE_DIR, GLib.path_get_basename(model) + ".sounds.json"]), c = JSON.parse(readText(model + ".json")), m = c.phoneme_id_map || {};
  const two = Object.keys(m).filter(k => [...k].length > 1); if (!two.length) return null;
  if (!GLib.file_test(out, GLib.FileTest.EXISTS)) {
    two.forEach((k, i) => { m[String.fromCharCode(0xE000 + i)] = m[k]; delete m[k]; }); c.phoneme_type = "text";
    GLib.mkdir_with_parents(VOICE_DIR, 0o755); GLib.file_set_contents(out + ".part", JSON.stringify(c)); GLib.rename(out + ".part", out);
  }
  return { file: out, two };
}
function joinWavs(files, out) {
  const parts = files.map(f => GLib.file_get_contents(f)[1]), n = parts.reduce((t, b) => t + b.length - 44, 0), all = new Uint8Array(44 + n), v = new DataView(all.buffer); let at = 44;
  all.set(parts[0].subarray(0, 44)); v.setUint32(4, 36 + n, true); v.setUint32(40, n, true); for (const b of parts) { all.set(b.subarray(44), at); at += b.length - 44; }
  GLib.file_set_contents(out, all);
}
function soundsOf(said, two) { const l = []; String(said || "").replace(/Converting \d+ phoneme\(s\) to ids: ([^\r\n]+)/g, (_, p) => { two.forEach((k, i) => { p = p.split(k).join(String.fromCharCode(0xE000 + i)); }); if (p.trim()) l.push(p.trim()); }); return l; }
async function runOldPiper(args, model, text) {
  const s = soundConfig(model), plain = ["--config", oldConfig(model)]; if (!s) return runPiper(args.concat(plain), text);
  const first = args.slice(), at = first.indexOf("--output_file") + 1, tmp = first[at] + ".first.wav"; first[at] = tmp; first[first.indexOf("--length_scale") + 1] = "0.05";
  const sounds = soundsOf(await runPiper(first.concat(plain, "--debug"), text).finally(() => GLib.unlink(tmp)), s.two); if (!sounds.length) return runPiper(args.concat(plain), text);
  const out = args[at], files = sounds.map((_, i) => out + "." + i + ".wav");
  try { await runPiper(args.concat("--config", s.file, "--json-input"), sounds.map((t, i) => JSON.stringify({ text: t, output_file: files[i] })).join("\n") + "\n"); joinWavs(files, out); } finally { files.forEach(f => GLib.unlink(f)); }
}
// Each Piper takes about 100 megabytes, so at most two run at once and at most four lines wait. The
// newest line goes first; older ones are dropped. Without this, lines skipped quickly piled up until
// the computer ran out of memory and the screen reader lost its speech.
const PIPER_MAX = 2, PIPER_WAIT = 4, piperJobs = [];
let piperRunning = 0;
function runPiper(args, text) { return new Promise((res, rej) => { piperJobs.push({ args, text, res, rej }); piperNext(); while (piperJobs.length > PIPER_WAIT) piperJobs.shift().rej(new Error("the line is not needed any more")); }); }
function piperNext() {
  while (piperRunning < PIPER_MAX && piperJobs.length) {
    const job = piperJobs.pop(); let proc;
    try { proc = Gio.Subprocess.new(job.args, Gio.SubprocessFlags.STDIN_PIPE | Gio.SubprocessFlags.STDOUT_SILENCE | Gio.SubprocessFlags.STDERR_PIPE); } catch (e) { job.rej(e); continue; }
    piperRunning++;
    // One that never finishes is stopped after a minute, so it cannot hold its place forever.
    let timer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 60, () => { timer = 0; proc.force_exit(); return false; });
    proc.communicate_utf8_async(job.text, null, (pr, r) => {
      if (timer) GLib.source_remove(timer);
      piperRunning--;
      try { const said = pr.communicate_utf8_finish(r)[2]; if (pr.get_successful()) job.res(said); else job.rej(new Error("piper failed")); } catch (e) { job.rej(e); }
      piperNext();
    });
  }
}
class Booth {
  constructor(win) { this.win = win; this.piper = SILENT ? null : findPiper(); this.old = !!this.piper && isOldPiper(this.piper); this.queue = []; this.playing = false; this.token = 0; this.cur = null; this.getting = {}; this.made = new Map(); this.spoken = 0; }
  role(id) { return TM.ROLES.find(r => r.id === id) || TM.ROLES[0]; }
  usePiper() { return this.voiceKind() === "piper"; }
  model(voice) {
    const m = GLib.build_filenamev([VOICE_DIR, voice + ".onnx"]);
    if (GLib.file_test(m, GLib.FileTest.EXISTS) && GLib.file_test(m + ".json", GLib.FileTest.EXISTS)) return Promise.resolve(m);
    const shared = sharedModel(voice); if (shared) return Promise.resolve(shared);
    if (this.getting[voice]) return this.getting[voice];
    const url = voiceUrl(voice); if (!url) return Promise.reject(new Error("bad voice"));
    GLib.mkdir_with_parents(VOICE_DIR, 0o755);
    this.win.status("Downloading a character's voice, about 60 megabytes. This happens only once.");
    this.getting[voice] = download(url + ".json", m + ".json").then(() => download(url, m)).then(() => { delete this.getting[voice]; return m; }, e => { delete this.getting[voice]; throw e; });
    return this.getting[voice];
  }
  // Each line is kept as a WAV file, so it is said at once the next time.
  synth(text, who) {
    const voice = this.win.S.voices[who] || this.role(who).voice, rate = this.win.S.voiceRate * this.role(who).rate;
    const key = GLib.compute_checksum_for_string(GLib.ChecksumType.SHA1, voice + "|" + rate + "|" + text + (isOldPiper(this.piper) ? "|2" : ""), -1);
    const out = GLib.build_filenamev([LINES_DIR, key + ".wav"]);
    if (GLib.file_test(out, GLib.FileTest.EXISTS)) return Promise.resolve(out);
    if (this.made.has(key)) return this.made.get(key);
    const p = this.model(voice).then(model => new Promise((res, rej) => {
      GLib.mkdir_with_parents(LINES_DIR, 0o700);
      try {
        const args = [this.piper, "--model", model, "--output_file", out + ".part.wav", "--length_scale", String(Math.round(1000 / rate) / 1000), "--sentence_silence", "0.15"];
        const line = String(text).replace(/\s+/g, " ") + "\n";
        (isOldPiper(this.piper) ? runOldPiper(args, model, line) : runPiper(args, line)).then(() => {
          GLib.rename(out + ".part.wav", out);
          const keep = GLib.getenv("BP_KEEP_WAV"); if (keep) { try { Gio.File.new_for_path(out).copy(Gio.File.new_for_path(GLib.build_filenamev([keep, (Date.now() % 1e8) + "-" + who + ".wav"])), Gio.FileCopyFlags.OVERWRITE, null, null); } catch (e) { /* tests only */ } }
          res(out);
        }).catch(rej);
      } catch (e) { rej(e); }
    })).finally(() => this.made.delete(key));
    this.made.set(key, p);
    return p;
  }
  // Urgent lines go first and cut off the rest.
  add(text, who, urgent) {
    if (!this.win.S.voicesOn) { this.win.status(text); return; }
    if (urgent) { this.queue = this.queue.filter(q => q.urgent); if (this.cur && this.curItem && !this.curItem.urgent) { const c = this.cur; this.cur = null; this.win.sounds.halt(c); } this.queue.push({ text, who, urgent: true }); }
    else { if (this.queue.length >= 6) { const i = this.queue.findIndex(q => !q.urgent); if (i >= 0) this.queue.splice(i, 1); } this.queue.push({ text, who }); }
    this.pump();
  }
  busy() { return this.playing || this.queue.length > 0; }
  // How long a line may take to say, at most. Nothing ever waits longer than this, so a voice that
  // never says it finished cannot stop the game.
  limit(text, rate) { return Math.round((2 + String(text).split(/\s+/).length * 0.5 / (rate || 1)) * 1000); }
  wait(p, ms) { return new Promise(res => { let fin = false; const id = GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => { if (!fin) { fin = true; res("late"); } return false; }); p.then(v => { if (!fin) { fin = true; GLib.source_remove(id); res(v); } }, () => { if (!fin) { fin = true; GLib.source_remove(id); res("failed"); } }); }); }
  // "piper": the AI voices. "reader": your screen reader says the lines. "system": the computer's voice.
  voiceKind() { const k = this.win.S.voiceKind; if (SILENT) return "system"; return k === "reader" ? "reader" : k === "system" || !this.piper ? "system" : "piper"; }
  async pump() {
    if (this.playing) return; this.playing = true; const my = this.token;
    while (this.queue.length && my === this.token) {
      const item = this.queue.shift(); this.curItem = item; this.win.status(item.text);
      const r = this.role(item.who), rate = this.win.S.voiceRate * r.rate, kind = this.voiceKind(), lim = this.limit(item.text, rate) + 4000;
      let said = false;
      try {
        if (kind === "piper") {
          if (this.queue[0]) this.synth(this.queue[0].text, this.queue[0].who).catch(() => {});
          // A line not made yet (the first time, or while a voice downloads) is said by the computer voice instead of keeping the game waiting.
          const path = await this.wait(this.synth(item.text, item.who), 6000);
          if (my !== this.token) break;
          if (typeof path === "string" && path !== "late" && path !== "failed") {
            await this.wait(new Promise(res => { if (!this.win.sounds.ok) { res(); return; } this.cur = this.win.sounds.start(path, Math.min(1.2, this.win.S.volume / 75), res); if (!this.cur) res(); }), lim);
            said = true;
          } else if (TEST_AUDIO) log("a voice fell back: " + path);
        } else if (kind === "reader") { await this.wait(this.win.speaker.reader(item.text, rate), lim); said = true; }
        if (!said && my === this.token) await this.wait(this.win.speaker.read(item.text, rate, Math.round((r.pitch - 1) * 120)), lim);
      } catch (e) { log("voice: " + e); }
      if (this.cur) { const c = this.cur; this.cur = null; this.win.sounds.halt(c); }
      this.spoken++;
    }
    this.cur = null; this.playing = false;
  }
  stop() { this.token++; this.queue.length = 0; if (this.cur) { const c = this.cur; this.cur = null; this.win.sounds.halt(c); } this.playing = false; this.win.speaker.stop(); }
}

// Cairo pen for the pictures.
function cairoPen(cr) {
  const set = c => cr.setSourceRGB(c[0], c[1], c[2]);
  return {
    rect(x, y, w, h, c) { set(c); cr.rectangle(x, y, w, h); cr.fill(); },
    circle(x, y, r, c) { set(c); cr.newSubPath(); cr.arc(x, y, Math.max(0.5, r), 0, 2 * Math.PI); cr.fill(); },
    ring(x, y, r, c, w) { set(c); cr.setLineWidth(w || 2); cr.newSubPath(); cr.arc(x, y, Math.max(0.5, r), 0, 2 * Math.PI); cr.stroke(); },
    line(x1, y1, x2, y2, c, w) { set(c); cr.setLineWidth(w || 2); cr.setLineCap(Cairo.LineCap.ROUND); cr.moveTo(x1, y1); cr.lineTo(x2, y2); cr.stroke(); },
    poly(pts, c) { set(c); cr.moveTo(pts[0][0], pts[0][1]); for (const p of pts.slice(1)) cr.lineTo(p[0], p[1]); cr.closePath(); cr.fill(); },
    text(s, x, y, size, c, align) { set(c); cr.selectFontFace("Sans", Cairo.FontSlant.NORMAL, Cairo.FontWeight.BOLD); cr.setFontSize(Math.max(8, size)); const ext = cr.textExtents(s); cr.moveTo(align === "center" ? x - ext.width / 2 : x, y); cr.showText(s); }
  };
}

// ---- The window: draws whatever page the game describes ---------------------------------------------------------------
const LIVE_KEYS = { Up: "up", Down: "down", Left: "left", Right: "right", space: "space", Return: "space", KP_Enter: "space", r: "r", s: "s", t: "t", Escape: "escape" };
class Win {
  constructor(app) {
    this.app = app;
    this.plat = { name: "linux", voiceChoice: true, piper: false, piperMissing: false, canQuit: true, speakMenusOption: true, speakMenus: !screenReaderRunning() };
    this.G = TM.newGame(loadSave(), this.plat); this.S = this.G.S;
    if (SILENT) { this.S.sounds = false; this.S.music = false; this.S.ambience = false; }
    this.speaker = new Speaker(); this.sounds = new Sounds(this); this.booth = new Booth(this);
    this.plat.piper = !!this.booth.piper; this.plat.piperMissing = !this.booth.piper && !SILENT;
    this.timer = 0; this.shownPv = 0; this.shownId = ""; this.widgets = []; this.entries = {}; this.held = new Set();
    this.win = new Gtk.ApplicationWindow({ application: app, title: NAME, default_width: 980, default_height: 860 });
    this.css = new Gtk.CssProvider();
    Gtk.StyleContext.add_provider_for_screen(Gdk.Screen.get_default(), this.css, Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION);
    const outer = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL });
    this.stack = new Gtk.Stack({ vexpand: true });
    this.statusLabel = new Gtk.Label({ label: "", wrap: true, xalign: 0, margin: 8, selectable: true, lines: 3, ellipsize: 3 });
    this.statusLabel.get_style_context().add_class("status");
    outer.pack_start(this.stack, true, true, 0); outer.pack_start(this.statusLabel, false, false, 0);
    this.win.add(outer);
    this.win.connect("key-press-event", (_w, ev) => this.onKey(ev, true));
    this.win.connect("key-release-event", (_w, ev) => this.onKey(ev, false));
    this.win.connect("set-focus", (_w, widget) => this.onFocus(widget));
    this.win.connect("delete-event", () => { this.quit(); return false; });
    this.applyStyle();
    this.run(TM.start(this.G));
    this.win.show_all();
  }
  persist() { this.G.dirty = false; writeSave(this.G.store); }
  status(t) { this.statusLabel.set_text(t); }
  say(text, urgent, force) { if (!text) return; this.status(text); if (this.S.speech || force) this.speaker.say(text, urgent, this.S.rate); }
  name(w, name, desc) { const acc = w.get_accessible(); if (acc) { if (name) Atk.Object.prototype.set_name.call(acc, name); if (desc) Atk.Object.prototype.set_description.call(acc, desc); } return w; }
  applyStyle() {
    const S = this.S, size = S.large ? 24 : 17;
    const colors = S.contrast
      ? "window, scrolledwindow, viewport, box, label { background: #000; color: #fff; } button, combobox button, entry { background: #000; color: #ffde00; border: 3px solid #ffde00; } button:focus { background: #ffde00; color: #000; } button label { background: transparent; color: inherit; }"
      : "window, viewport { background: #f6f3fb; color: #1d1530; } button { background: #fff; border: 2px solid #6d28d9; border-radius: 12px; } button:focus { background: #efe7fd; outline: 4px solid #1d4ed8; } .status { background: #e9e1f8; } .main { background: #6d28d9; } .main:focus { background: #3b0f87; } .main label { color: #fff; }";
    this.css.load_from_data(`* { font-size: ${size}px; } .title { font-size: ${size + 10}px; font-weight: bold; } button { padding: 8px; } ${colors}`);
  }
  // ---- Events from the game
  run(evs) {
    for (const e of evs || []) {
      if (e.hush) { this.booth.stop(); this.speaker.stop(); }
      if (e.sound) this.sounds.play(e.sound, e.vol, e.pan, e.force);
      if (e.tone !== undefined) this.sounds.tone(e.tone);
      if (e.amb !== undefined) this.sounds.ambience(e.amb, e.level);
      if (e.music) this.sounds.playMusic(e.music, e.force);
      if (e.say) { if (e.who === "help") this.say(e.say, e.urgent, e.force); else this.booth.add(e.say, e.who, e.urgent); }
      if (e.quit) { GLib.idle_add(GLib.PRIORITY_DEFAULT, () => { this.quit(); return false; }); }
    }
    if (this.G.dirty) this.persist();
    if (this.styled !== this.S.large + "," + this.S.contrast) { this.styled = this.S.large + "," + this.S.contrast; this.applyStyle(); }
    if (this.G.pv !== this.shownPv) this.render(); else if (this.area) this.area.queue_draw();
  }
  act(a, value) { this.run(TM.act(this.G, a, value, this.values())); }
  values() { const v = {}; for (const id in this.entries) v[id] = this.entries[id].get_text(); return v; }
  // ---- Pages
  render() {
    const v = TM.view(this.G), same = v.id === this.shownId, focused = this.win.get_focus(), was = same ? this.widgets.indexOf(focused) : -1;
    this.shownPv = this.G.pv; this.shownId = v.id; this.view = v; this.widgets = []; this.entries = {}; this.area = null;
    const box = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL, spacing: 8, margin: 16 });
    const title = new Gtk.Label({ label: v.title, wrap: true, xalign: 0 }); title.get_style_context().add_class("title"); box.pack_start(title, false, false, 0);
    if (v.scene && this.S.pictures) {
      const da = new Gtk.DrawingArea({ height_request: 420, hexpand: true });
      da.connect("draw", (_w, cr) => { const sc = TM.view(this.G).scene; if (sc) TDR.scene(cairoPen(cr), sc, da.get_allocated_width(), da.get_allocated_height(), this.S.contrast); cr.$dispose(); return false; });
      box.pack_start(da, false, false, 0); this.area = da;
    }
    const labels = [];
    for (const t of v.lines || []) { const l = new Gtk.Label({ label: t, wrap: true, xalign: 0, selectable: true, can_focus: true }); this.name(l, t); box.pack_start(l, false, false, 0); labels.push(l); }
    const holder = v.live ? new Gtk.FlowBox({ selection_mode: Gtk.SelectionMode.NONE, max_children_per_line: 4, min_children_per_line: 2, homogeneous: true }) : new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL, spacing: 6 });
    let focus = null;
    v.items.forEach((it, i) => {
      let node = null, target = null;
      if (it.t === "button") {
        const b = new Gtk.Button({ label: it.label }); b.get_child().set_line_wrap(true); b.get_child().set_xalign(v.live ? 0.5 : 0);
        b.connect("clicked", () => { this.sounds.play("click", 0.4); this.act(it.act); });
        this.name(b, it.label, it.key ? "Key " + (it.key.length === 1 ? it.key.toUpperCase() : it.key) : null);
        if (it.main) { b.get_style_context().add_class("main"); if (!focus) focus = b; }
        node = target = b;
      } else if (it.t === "text") { node = target = new Gtk.Label({ label: it.text, wrap: true, xalign: 0, selectable: true, can_focus: true }); this.name(node, it.text); labels.push(node); }
      else if (it.t === "check") { const c = new Gtk.CheckButton({ label: it.label, active: !!it.value }); this.name(c, it.label); c.connect("toggled", () => this.act(it.act, c.get_active())); node = target = c; }
      else if (it.t === "choose") {
        const row = new Gtk.Box({ spacing: 8 }), combo = new Gtk.ComboBoxText(), l = new Gtk.Label({ label: it.label + ":", xalign: 0 });
        for (const [id, text] of it.options) combo.append(String(id), text);
        if (!combo.set_active_id(String(it.value))) combo.set_active(0);
        l.set_mnemonic_widget(combo); this.name(combo, it.label);
        // Ask for the list's accessible parts now, so a screen reader hears its first entry (LESSONS.md).
        try { const pa = combo.get_popup_accessible(); const menu = pa && pa.get_widget ? pa.get_widget() : null; if (menu) { menu.get_accessible(); menu.get_children().forEach(c => c.get_accessible()); } } catch (e) { /* older GTK */ }
        combo.connect("changed", () => this.act(it.act, combo.get_active_id()));
        row.pack_start(l, false, false, 0); row.pack_start(combo, false, false, 0); node = row; target = combo;
      } else if (it.t === "entry") {
        const row = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL, spacing: 4 }), e = new Gtk.Entry({ max_length: 30, visibility: !it.secret }), l = new Gtk.Label({ label: it.label, xalign: 0 });
        l.set_mnemonic_widget(e); this.name(e, it.label); if (it.secret) e.set_input_purpose(Gtk.InputPurpose.PIN);
        if (it.submit) e.connect("activate", () => this.act(it.submit));
        this.entries[it.id] = e; row.pack_start(l, false, false, 0); row.pack_start(e, false, false, 0); node = row; target = e; if (!focus) focus = e;
      }
      this.widgets[i] = target;
      if (node) holder.add(node);
    });
    box.pack_start(holder, false, false, 0);
    const scroll = new Gtk.ScrolledWindow({ hscrollbar_policy: Gtk.PolicyType.NEVER }); scroll.add(box);
    const old = this.stack.get_children(); this.stack.add_named(scroll, v.id + Date.now()); scroll.show_all(); this.stack.set_visible_child(scroll);
    for (const c of old) this.stack.remove(c);
    this.win.set_title(v.title + " - " + NAME);
    if (was >= 0 && this.widgets[was]) focus = this.widgets[was];
    if (!focus) focus = this.widgets.find(w => w instanceof Gtk.Button) || title;
    this.quiet = true; focus.grab_focus(); this.quiet = false;
    // GTK selects all of a selectable label's text when it is shown; nobody asked for that.
    GLib.idle_add(GLib.PRIORITY_DEFAULT, () => { for (const l of labels) { try { l.select_region(0, 0); } catch (e) { /* gone */ } } return false; });
    if (v.live && !this.timer) { this.last = GLib.get_monotonic_time(); this.timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 15, () => this.tick()); }
  }
  tick() {
    if (!this.view || !this.view.live || !this.G.live) { this.timer = 0; return false; }
    const now = GLib.get_monotonic_time(), dt = Math.min(0.1, (now - this.last) / 1e6); this.last = now;
    // An error must never stop the game's clock: it is written to the log, and the game goes on.
    try { this.run(TM.tick(this.G, dt, this.booth.busy())); }
    catch (e) { this.errors = (this.errors || 0) + 1; logError(e, "game tick"); if (this.errors > 50) { this.timer = 0; this.say("Sorry, something went wrong. Your progress is saved.", true); return false; } }
    return true;
  }
  onFocus(w) {
    if (!w || this.quiet || !this.S.speech || !this.S.speakMenus || (this.view && this.view.live)) return;
    w = w.get_ancestor(Gtk.ComboBoxText) || w;   // in a list, GTK gives the focus to a nameless button inside it
    const acc = w.get_accessible(); let t = acc ? Atk.Object.prototype.get_name.call(acc) || "" : "";
    if (w instanceof Gtk.CheckButton) t += w.get_active() ? ", on" : ", off";
    if (w instanceof Gtk.ComboBoxText) t += ", " + (w.get_active_text() || "");
    if (t) this.speaker.say(t, true, this.S.rate);
  }
  // ---- Keys
  onKey(ev, down) {
    const name = Gdk.keyval_name(ev.get_keyval()[1]) || "", live = !!(this.view && this.view.live);
    if (!down) { this.held.delete(name); if (live && name === "space") { this.run(TM.key(this.G, "spaceUp")); return true; } return false; }
    if (ev.get_state()[1] & (Gdk.ModifierType.CONTROL_MASK | Gdk.ModifierType.MOD1_MASK)) return false;
    const fkey = /^F[1-4]$/.test(name) ? name.toLowerCase() : null;
    let k = fkey;
    if (!k && live) { k = LIVE_KEYS[name.length === 1 ? name.toLowerCase() : name] || null; if (!k) return false; if (this.held.has(name)) return true; this.held.add(name); }
    if (!k) {
      if (name === "Escape") k = "escape";
      else { if (this.win.get_focus() instanceof Gtk.Entry) return false; if (name.length !== 1) return false; k = name.toLowerCase(); }
    }
    const evs = TM.key(this.G, k);
    if (evs) { this.run(evs); return true; }
    return false;
  }
  quit() { if (this.timer) GLib.source_remove(this.timer); this.timer = 0; this.booth.stop(); this.sounds.stopAll(); this.speaker.close(); this.persist(); this.win.destroy(); }
}

// A check for tests: sign in, play level 1 through the window's own buttons, the lab, a tease-off and every page.
async function selfTest(w) {
  const G = w.G, must = (ok, what) => { if (!ok) throw new Error(what); };
  const pause = ms => new Promise(r => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => { r(); return false; }));
  const shots = GLib.getenv("BP_SHOTS");
  const shot = async name => { if (!shots) return; await pause(300); while (Gtk.events_pending()) Gtk.main_iteration(); const gw = w.win.get_window(), pb = Gdk.pixbuf_get_from_window(gw, 0, 0, gw.get_width(), gw.get_height()); if (pb) pb.savev(GLib.build_filenamev([shots, name + ".png"]), "png", [], []); };
  const press = re => { const b = w.widgets.find(x => x instanceof Gtk.Button && re.test(x.get_label())); must(b, "button " + re + " on " + w.view.id); b.clicked(); };
  const calls = parseInt(GLib.getenv("BP_SELFTEST_CALLS") || "0", 10);
  const fast = () => { if (!calls) w.booth.stop(); };
  must(w.S.level === "easy", "starts on Easy");
  press(/Make a new player/); w.entries.name.set_text("Test Kid"); press(/Start playing/); must(G.P && G.P.name === "Test Kid", "player made"); await shot("l1-home");
  const livePlay = async () => { let last = 0; for (let i = 0; i < 60000 && G.live; i++) { const L = G.live, s = L.strike; fast();
      if (L.phase === "sneak") { if (L.creak) w.run(TM.key(G, L.creak < 0 ? "right" : "left")); else if (((L.mode === "ears" && L.cover && L.coverEnd - L.t > 0.15) || (L.mode === "eyes" && !L.look && L.lookAt - L.t > 0.2)) && L.t - last > 0.3) { last = L.t; w.run(TM.key(G, "up")); } }
      if (s && !s.done && L.phase === "strike") { if (s.style === "timing" && s.t - s.wait >= s.T) w.run(TM.key(G, "space")); if (s.style === "tap" && s.go) w.run(TM.key(G, "space")); if (s.style === "aim" && s.cue && s.t - s.cue.at > 0.1) w.run(TM.key(G, s.cue.dir < 0 ? "left" : s.cue.dir > 0 ? "right" : "up")); if (s.style === "hold") { if (!s.holding) w.run(TM.key(G, "space")); else if (s.t - s.h0 >= s.fill) w.run(TM.key(G, "spaceUp")); } }
      if (s && s.cue && !w.cueShot) { w.cueShot = true; await shot("l0-arrow"); }
      await pause(12); } for (let i = 0; i < 3000 && G.live; i++) { fast(); await pause(20); } };
  // The tutorial, and mission 1 on Easy, pressing only the highlighted button, as a new player would.
  const hot = () => { const i = w.view.items.findIndex(x => x.main); must(i >= 0, "a highlighted button on " + w.view.id); if (!w.view.live) must(w.win.get_focus() === w.widgets[i], "the highlighted button has the focus on " + w.view.id); w.widgets[i].clicked(); };
  hot(); must(w.view.id === "tutorial0", "the tutorial opens"); await shot("l0-tutorial");
  for (let i = 0; i < 80 && /^tutorial/.test(w.view.id); i++) { hot(); fast(); if (G.live) { const st = G.live.tut; for (let k = 0; k < 400 && G.live && G.live.phase === "intro"; k++) { fast(); await pause(12); } await shot("l0-practice" + st); await livePlay(); } }
  must(G.P.tutorial.done && w.view.id === "room", "tutorial finished: " + w.view.id); await shot("l0-easyroom");
  for (let i = 0; i < 20 && w.view.id !== "complete"; i++) { hot(); fast(); if (G.live) await livePlay(); }
  must(w.view.id === "complete" && G.P.unlocked === 2, "mission 1 on Easy, by the Next step button: " + w.view.id);
  w.act("home"); press(/^Q\. Daily Quest/); must(w.view.id === "quest", "the quest page"); await shot("l0-quest");
  for (let i = 0; i < 80 && w.view.id !== "questdone"; i++) { if (w.view.id === "tease") press(/^1\. /); else hot(); fast(); if (G.live) { if (G.live.kind === "sleep") { for (let k = 0; k < 6000 && G.live; k++) { fast(); if (G.live.told) w.run(TM.key(G, "space")); await pause(12); } } else await livePlay(); } }
  must(w.view.id === "questdone" && G.P.quest.done, "Daily Quest finished: " + w.view.id); await shot("l0-questdone");
  w.act("home"); G.P.unlocked = 1; G.P.stats.pranks = 0; w.S.level = "normal"; w.act("home");
  // No tormenting without a license: lesson 1 through the window, then (with the other lessons marked passed) Mom's exam.
  must(!w.widgets.some(x => x instanceof Gtk.Button && /^1\. Play mission/.test(x.get_label())), "levels are locked before the license");
  press(/^1\. Earn your Tormenting License/); must(w.view.live, "lesson 1 is live"); await pause(300); await shot("l1b-lesson");
  { const i = w.widgets.findIndex(x => x instanceof Gtk.Button && /^T: timer for each drill, off/.test(x.get_label())); must(i >= 0, "a timer button"); w.widgets[i].grab_focus(); w.widgets[i].clicked(); must(G.live.left === 30 && /on, 30 seconds/.test(w.widgets[i].get_label()) && w.win.get_focus() === w.widgets[i], "the timer turns on, and the focus stays"); for (let k = 0; k < 400 && G.live.phase === "intro"; k++) { fast(); await pause(12); } await pause(100); await shot("l0-timer"); }
  await livePlay(); must(w.view.id === "lessondone" && G.P.lessons.twins[0] >= 0.6, "passed lesson 1: " + w.view.id);
  for (let i = 0; i < 60; i++) G.P.lessons.twins[i] = 1;
  w.act("lessons"); press(/^9\. The Tormenting Sibling Exam/); await livePlay();
  for (let r = 0; r < 12 && w.view.id === "quiz"; r++) { const c = G.quiz.cur, k = c.kind === "tease" ? c.opts.findIndex(o => o[0] === "good") : (c.r.ok ? 0 : 1); press(new RegExp("^" + (k + 1) + "\\. ")); fast(); if (calls) for (let i = 0; i < 600 && w.booth.busy(); i++) await pause(50); }
  must(G.P.license.twins, "passed the exam: " + w.view.title); await shot("l1c-license");
  press(/^Home: start tormenting/);
  press(/^1\. Play mission 1/); must(w.view.id === "room", "in a room"); await shot("l2-room");
  if (calls) for (let i = 0; i < 2400 && w.booth.spoken < calls; i++) await pause(50);
  fast();
  for (const r of TMD.ROOMS) for (let i = 0; i < r.spots.length; i++) if (r.spots[i].items.indexOf("feather") >= 0 && !(G.P.bag.feather > 0)) { w.act("go:" + r.id); w.act("search:" + i); }
  must(G.P.bag.feather > 0, "found a feather");
  w.act("go:" + G.P.lv.tRoom); press(/^P\. Prank/); press(/^Feather/); must(w.view.live, "pranking"); await pause(300); await shot("l3-prank");
  let last = 0;
  for (let i = 0; i < 4000 && G.live; i++) {
    const L = G.live; fast();
    if (L.phase === "sneak" && L.creak) w.run(TM.key(G, L.creak < 0 ? "right" : "left"));
    else if (L.phase === "sneak" && L.cover && L.coverEnd - L.t > 0.15 && L.t - last > 0.3) { last = L.t; w.run(TM.key(G, "up")); }
    if (L.strike && L.phase === "strike" && L.strike.go) w.run(TM.key(G, "space"));
    await pause(12);
  }
  for (let i = 0; i < 300 && w.view.id !== "complete"; i++) { fast(); await pause(20); }
  must(w.view.id === "complete", "level 1 complete: " + w.view.id); await shot("l4-complete");
  // The lab: Rainbow Foam.
  press(/^Next: mission 2/); fast(); G.P.bag.shaving = 1; G.P.bag.coloring = 1; G.P.known.rainbowfoam = 1; w.act("go:lab"); press(/^L\. Use the lab bench/); press(/^Make Rainbow Foam/);
  must(w.view.live, "lab work"); await pause(300); await shot("l5-lab");
  for (let i = 0; i < 4000 && G.live; i++) {
    const L = G.live, s = L.strike; fast();
    if (s && !s.done && L.phase === "step") { if (s.style === "hold") { if (!s.holding) w.run(TM.key(G, "space")); else if (s.t - s.h0 >= s.fill) w.run(TM.key(G, "spaceUp")); } if (s.style === "aim" && s.cue) w.run(TM.key(G, s.cue.dir < 0 ? "left" : "right")); if (s.style === "timing" && s.t - s.wait >= s.T) w.run(TM.key(G, "space")); }
    await pause(12);
  }
  for (let i = 0; i < 200 && w.view.id !== "lab"; i++) { fast(); await pause(20); }
  must(G.P.bag.rainbowfoam > 0, "made Rainbow Foam");
  // A tease-off.
  w.act("go:" + G.P.lv.tRoom); press(/^T\. Tease/); await shot("l6-tease");
  for (let i = 0; i < 6 && w.view.id === "tease"; i++) { const k = G.tease.cur.opts.findIndex(o => o[0] === "good"); press(new RegExp("^" + (k + 1) + "\\. ")); fast(); }
  must(G.P.stats.teases >= 1, "won a tease-off");
  w.act("holiday", "halloween"); w.act("go:porch"); await shot("l7-halloween");
  // The talking elevator, through the window's buttons.
  w.act("walk"); press(/^E\. Take the elevator/); press(/^The third floor/); must(w.view.id === "walk" && G.page.floor === 2, "the elevator went up: " + w.view.id); fast();
  // The lessons pages: units of five.
  w.act("home"); press(/^9\. Lessons with Grandma Rose/); press(/^3\. Quick fingers/); must(w.view.id === "unit" && w.widgets.length === 6, "a unit page"); await shot("l8-unit");
  w.act("home"); press(/^0\. The Media Center/); press(/^1\. The jukebox/); press(/Halloween tune/); await shot("l9-media"); fast();
  for (const a of ["home", "chapters", "chapter:0", "daily", "bag", "family", "help", "settings", "home"]) w.act(a);
  must(GLib.file_test(SAVE, GLib.FileTest.EXISTS), "saved");
  print("SELFTEST OK level " + G.P.unlocked + ", " + G.P.points + " points, " + w.booth.spoken + " lines spoken");
  w.quit();
}
const app = new Gtk.Application({ application_id: APP_ID, flags: Gio.ApplicationFlags.FLAGS_NONE });
let main = null;
app.connect("activate", () => {
  if (main) { main.win.present(); return; }
  main = new Win(app);
  if (GLib.getenv("BP_SELFTEST")) GLib.timeout_add(GLib.PRIORITY_DEFAULT, 400, () => { selfTest(main).catch(e => { print("SELFTEST FAILED " + e + "\n" + e.stack); main.quit(); }); return false; });
});
app.run([System.programInvocationName].concat(ARGV));
