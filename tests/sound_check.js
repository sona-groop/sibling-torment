// SPDX-License-Identifier: AGPL-3.0-or-later
// Sibling Torment. Copyright (C) 2026 Carol and Josh (jhdrummer3).
// Makes every sound, checks that none clips or is silent, and writes them as WAV files.
// Run: node tests/sound_check.js [folder]
"use strict";
const TS = require("../www/sounds.js"), fs = require("fs"), path = require("path");
const out = process.argv[2]; if (out) fs.mkdirSync(out, { recursive: true });
let bad = 0, total = 0;
const check = (name, b) => {
  let peak = 0, sum = 0, nan = false; for (let i = 0; i < b.l.length; i++) { const a = Math.max(Math.abs(b.l[i]), Math.abs(b.r[i])); if (!(a === a)) nan = true; if (a > peak) peak = a; sum += b.l[i] * b.l[i]; }
  const rms = Math.sqrt(sum / b.l.length), sec = b.l.length / TS.RATE; total += sec;
  const ok = !nan && peak > 0.02 && peak <= 1.0 && rms > 0.002;
  if (!ok) bad++;
  console.log((ok ? "ok   " : "BAD  ") + name.padEnd(15) + " " + sec.toFixed(2) + " s, peak " + peak.toFixed(2) + ", loudness " + rms.toFixed(3));
  if (out) fs.writeFileSync(path.join(out, name + ".wav"), TS.wavBytes(b));
};
const t0 = Date.now();
for (const n of TS.SOUND_NAMES) check(n, TS.make(n));
check("tone_top", TS.windTone(1)); check("tone_low", TS.windTone(0));
const fmt = Buffer.from(TS.wavBytes(TS.make("click")).slice(0, 44));
console.log(TS.SOUND_NAMES.length + " sounds, " + total.toFixed(0) + " seconds. WAV: " + fmt.toString("ascii", 0, 4) + " " + fmt.readUInt16LE(22) + " channels, " + fmt.readUInt32LE(24) + " Hz, " + fmt.readUInt16LE(34) + "-bit, format " + fmt.readUInt16LE(20) + " (1 = uncompressed PCM). Made in " + (Date.now() - t0) + " ms.");
if (bad) { console.log(bad + " sounds are wrong"); process.exitCode = 1; }
