// SPDX-License-Identifier: AGPL-3.0-or-later
// Sibling Torment: every sound is made here, uncompressed, at 48,000 samples a second in 24-bit
// stereo. The Linux app saves them as WAV files; Windows and Android play them with Web Audio.
// Nothing is squeezed into MP3 or OGG. Every sound and tune is original.
// Copyright (C) 2026 Carol and Josh (jhdrummer3).
"use strict";
function SiblingTormentSounds() {
var RATE = 48000, PI2 = Math.PI * 2;
function buf(sec) { var n = Math.max(1, Math.ceil(sec * RATE)); return { l: new Float32Array(n), r: new Float32Array(n) }; }
var seed = 1;
function rnd() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
function noise() { return rnd() * 2 - 1; }
function put(b, i, v, pan) { if (i < 0 || i >= b.l.length) return; var p = pan || 0; b.l[i] += v * Math.min(1, 1 - p); b.r[i] += v * Math.min(1, 1 + p); }
function bandpass(f, q) {
  var w = PI2 * Math.min(f, RATE * 0.45) / RATE, a = Math.sin(w) / (2 * q), c = Math.cos(w), a0 = 1 + a;
  var b0 = a / a0, b2 = -a / a0, a1 = -2 * c / a0, a2 = (1 - a) / a0, x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  return function (x) { var y = b0 * x + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; return y; };
}
function lowpass(f) { var k = 1 - Math.exp(-PI2 * f / RATE), y = 0; return function (x) { y += k * (x - y); return y; }; }
function highpass(f) { var lp = lowpass(f); return function (x) { return x - lp(x); }; }
function mtof(m) { return 440 * Math.pow(2, (m - 69) / 12); }
function at(t) { return Math.floor(t * RATE); }
function mix(a, b2, k, off) { var o0 = at(off || 0), n = Math.max(a.l.length, b2.l.length + o0), o = buf(n / RATE); for (var i = 0; i < n; i++) { o.l[i] = (a.l[i] || 0); o.r[i] = (a.r[i] || 0); } for (var j = 0; j < b2.l.length; j++) { o.l[j + o0] += b2.l[j] * k; o.r[j + o0] += b2.r[j] * k; } return o; }
function loopify(b, fade) { var n = b.l.length, f = at(fade); for (var i = 0; i < f; i++) { var k = i / f; b.l[i] = b.l[i] * k + b.l[n - f + i] * (1 - k); b.r[i] = b.r[i] * k + b.r[n - f + i] * (1 - k); } return { l: b.l.subarray(0, n - f), r: b.r.subarray(0, n - f) }; }

// ---- Building blocks ------------------------------------------------------------------------------------------
// A burst of filtered noise. shape(t 0..1) gives the loudness.
function burst(b, t0, dur, f, q, vol, pan, shape) { var bp = bandpass(f, q), s0 = at(t0), n = at(dur); for (var i = 0; i < n; i++) { var k = i / n; put(b, s0 + i, bp(noise()) * vol * (shape ? shape(k) : Math.exp(-k * 6)), pan); } }
function sweep(b, t0, dur, f0, f1, q, vol, pan) { var s0 = at(t0), n = at(dur), bp = bandpass(f0, q); for (var i = 0; i < n; i++) { var k = i / n; if (i % 64 === 0) bp = bandpass(f0 + (f1 - f0) * k, q); put(b, s0 + i, bp(noise()) * Math.sin(Math.PI * k) * vol, pan); } }
function thump(b, t0, f, decay, vol, pan, noiseAmt) { var s0 = at(t0), n = at(Math.min(1.2, 6 / decay)), lp = lowpass(f * 4); for (var i = 0; i < n; i++) { var t = i / RATE; put(b, s0 + i, (Math.sin(PI2 * f * t * (1 - t * 0.6)) + lp(noise()) * (noiseAmt || 0.4)) * Math.exp(-t * decay) * vol, pan); } }
function click(b, t0, f, vol, pan, len) { var s0 = at(t0), n = at(len || 0.02), bp = bandpass(f, 2); for (var i = 0; i < n; i++) put(b, s0 + i, (bp(noise()) * 1.5 + noise() * 0.3) * Math.exp(-i / (n / 5)) * vol, pan); }
function tone(b, t0, dur, f, vol, pan, o) {
  o = o || {}; var s0 = at(t0), n = at(dur), ph = 0, f1 = o.to || f, atk = o.attack || 0.005, rel = o.release || 0.03;
  for (var i = 0; i < n; i++) {
    var t = i / RATE, k = i / n, fr = (o.exp ? f * Math.pow(f1 / f, k) : f + (f1 - f) * k) * (1 + (o.vib || 0) * Math.sin(PI2 * (o.vibRate || 6) * t));
    ph += PI2 * fr / RATE; var w = o.wave === "square" ? (Math.sin(ph) > 0 ? 0.6 : -0.6) : o.wave === "saw" ? ((ph / PI2) % 1) * 1.2 - 0.6 : o.wave === "tri" ? Math.asin(Math.sin(ph)) * 0.64 : Math.sin(ph);
    var e = Math.min(1, t / atk) * Math.min(1, (dur - t) / rel) * (o.decay ? Math.exp(-t * o.decay) : 1);
    put(b, s0 + i, w * e * vol, pan);
  }
}
// Instruments for the tunes.
function bell(b, t0, f, vol, pan, len) { var s0 = at(t0), n = at(len || 1.6); for (var i = 0; i < n; i++) { var t = i / RATE; put(b, s0 + i, (Math.sin(PI2 * f * t) * Math.exp(-t * 2.5) + 0.5 * Math.sin(PI2 * f * 2.76 * t) * Math.exp(-t * 5) + 0.3 * Math.sin(PI2 * f * 5.4 * t) * Math.exp(-t * 8)) * Math.min(1, i / 30) * vol, pan); } }
function box(b, t0, f, vol, pan) { var s0 = at(t0), n = at(1.2); for (var i = 0; i < n; i++) { var t = i / RATE; put(b, s0 + i, (Math.sin(PI2 * f * t) + 0.25 * Math.sin(PI2 * f * 4 * t) * Math.exp(-t * 12) + 0.1 * Math.sin(PI2 * f * 6.3 * t) * Math.exp(-t * 20)) * Math.exp(-t * 3.5) * Math.min(1, i / 20) * vol, pan); } }
function pluck(b, t0, f, vol, pan, dur, bright) {
  var N = Math.max(2, Math.round(RATE / f)), line = new Float32Array(N), s0 = at(t0), n = at(dur || 1.2), idx = 0, damp = bright || 0.5;
  for (var j = 0; j < N; j++) line[j] = noise();
  for (var i = 0; i < n; i++) { var a = line[idx], c = line[(idx + 1) % N]; line[idx] = (a * damp + c * (1 - damp)) * 0.996; put(b, s0 + i, a * vol * Math.min(1, (n - i) / 400), pan); idx = (idx + 1) % N; }
}
function piano(b, t0, f, vol, pan, dur) {
  var s0 = at(t0), n = at(dur || 1.4);
  for (var i = 0; i < n; i++) { var t = i / RATE, v = 0; for (var h = 1; h <= 6; h++) v += Math.sin(PI2 * f * h * (1 + 0.0004 * h * h) * t) * Math.exp(-t * (1.5 + h * 1.2)) / h; put(b, s0 + i, v * Math.min(1, i / 40) * Math.min(1, (n - i) / 600) * vol, pan); }
  click(b, t0, 2500, vol * 0.1, pan, 0.01);
}
function organ(b, t0, dur, f, vol, pan) { var s0 = at(t0), n = at(dur); for (var i = 0; i < n; i++) { var t = i / RATE, w = PI2 * f * t, e = Math.min(1, t / 0.02) * Math.min(1, (dur - t) / 0.05); put(b, s0 + i, (Math.sin(w) + 0.5 * Math.sin(2 * w) + 0.3 * Math.sin(3 * w) + 0.15 * Math.sin(4 * w)) * e * vol * 0.4, (pan || 0) + 0.2 * Math.sin(PI2 * 5 * t)); } }
function brass(b, t0, dur, f, vol, pan) { var s0 = at(t0), n = at(dur), y = 0, ph = 0; for (var i = 0; i < n; i++) { var t = i / RATE, e = Math.min(1, t / 0.04) * Math.min(1, (dur - t) / 0.06), fc = 400 + 3000 * Math.min(1, t / 0.08) * (0.6 + 0.4 * e), k = 1 - Math.exp(-PI2 * fc / RATE); ph += PI2 * f * (1 + 0.004 * Math.sin(PI2 * 5.5 * t)) / RATE; y += k * ((((ph / PI2) % 1) * 2 - 1) - y); put(b, s0 + i, y * e * vol, pan); } }
function bow(b, t0, dur, f, vol, pan, scratch) {
  var s0 = at(t0), n = at(dur), body = bandpass(1100, 1.2), body2 = bandpass(2800, 2), ph = 0;
  for (var i = 0; i < n; i++) { var t = i / RATE, e = Math.min(1, t / 0.08) * Math.min(1, (dur - t) / 0.06), fr = f * (1 + 0.006 * Math.sin(PI2 * 5.8 * t) * Math.min(1, t / 0.3)) * (scratch ? 1 + 0.02 * noise() : 1);
    ph += PI2 * fr / RATE; var saw = ((ph / PI2) % 1) * 2 - 1 + (scratch ? noise() * 0.25 : noise() * 0.04); put(b, s0 + i, (body(saw) * 1.6 + body2(saw) * 0.8 + saw * 0.15) * e * vol, pan); }
}
function marimba(b, t0, f, vol, pan) { var s0 = at(t0), n = at(0.6); for (var i = 0; i < n; i++) { var t = i / RATE; put(b, s0 + i, (Math.sin(PI2 * f * t) * Math.exp(-t * 7) + 0.3 * Math.sin(PI2 * f * 4 * t) * Math.exp(-t * 25)) * Math.min(1, i / 15) * vol, pan); } }
// Notes: [midi or [chord], beats, instrument]. Plays a tune.
function tune(notes, tempo, inst, vol, tail, pan) {
  var beat = 60 / tempo, total = 0; notes.forEach(function (x) { total += x[1]; });
  var b = buf(total * beat + (tail || 1)), t = 0;
  notes.forEach(function (x) {
    var ms = x[0] === null ? [] : Array.isArray(x[0]) ? x[0] : [x[0]], d = x[1] * beat, ins = x[2] || inst;
    ms.forEach(function (m) { var f = mtof(m), v = vol / Math.sqrt(ms.length);
      if (ins === "bell") bell(b, t, f, v * 0.5, pan); else if (ins === "box") box(b, t, f, v * 0.5, pan); else if (ins === "pluck") pluck(b, t, f, v * 0.5, pan, Math.max(0.6, d * 1.5)); else if (ins === "harp") pluck(b, t, f, v * 0.45, pan, 1.6, 0.35);
      else if (ins === "piano") piano(b, t, f, v * 0.5, pan, Math.max(0.5, d * 1.3)); else if (ins === "organ") organ(b, t, d * 0.95, f, v, pan); else if (ins === "brass") brass(b, t, d * 0.92, f, v * 0.35, pan);
      else if (ins === "bow") bow(b, t, d * 0.95, f, v * 0.3, pan); else if (ins === "marimba") marimba(b, t, f, v * 0.6, pan);
      else if (ins === "bassoon") tone(b, t, d * 0.7, f, v * 0.3, pan, { wave: "square", release: 0.04 }); else tone(b, t, d * 0.9, f, v * 0.4, pan); });
    t += d;
  });
  return b;
}
// A voice-like sound: a buzzing source shaped by the mouth (formants). Used for hums, giggles,
// "hm?", snores, laughs and babble. vowel: [F1, F2, F3].
var VOW = { a: [800, 1200, 2500], e: [450, 1900, 2600], i: [300, 2300, 3000], o: [500, 850, 2400], u: [350, 750, 2300], m: [260, 1100, 2300], uh: [600, 1300, 2400] };
function voice(b, t0, dur, f0, vowel, vol, pan, o) {
  o = o || {}; var V = VOW[vowel] || vowel, s0 = at(t0), n = at(dur), ph = 0, f1 = o.to || f0;
  var F = V.map(function (f, k) { return bandpass(f * (o.size || 1), k === 0 ? 5 : 8); }), g = [1, 0.6, 0.3], h = highpass(150);
  for (var i = 0; i < n; i++) {
    var t = i / RATE, k = i / n, fr = (f0 + (f1 - f0) * k) * (1 + (o.vib || 0.01) * Math.sin(PI2 * 5.5 * t)), e = Math.min(1, t / (o.attack || 0.03)) * Math.min(1, (dur - t) / (o.release || 0.05));
    ph += fr / RATE; var src = (ph % 1) * 2 - 1, br = noise() * (o.breath || 0.08);
    if (o.flutter) src *= 0.6 + 0.4 * Math.sin(PI2 * o.flutter * t);
    var v = 0; for (var j = 0; j < 3; j++) v += F[j](src + br) * g[j];
    put(b, s0 + i, h(v) * e * vol, pan);
  }
}
function babble(b, t0, dur, f0, vol, pan, fast) {
  var t = t0, end = t0 + dur, vs = ["a", "e", "i", "o", "u", "uh"];
  while (t < end - 0.1) { var d = (fast ? 0.05 : 0.09) + rnd() * (fast ? 0.06 : 0.14), f = f0 * (0.85 + rnd() * 0.35); voice(b, t, d, f, vs[Math.floor(rnd() * vs.length)], vol * (0.6 + rnd() * 0.4), pan, { to: f * (0.9 + rnd() * 0.2), attack: 0.01, release: 0.02 }); if (rnd() < 0.3) burst(b, t + d, 0.03, 4500, 2, vol * 0.3, pan); t += d + (rnd() < 0.2 ? 0.12 : 0.015); }
}
function giggle(b, t0, f0, vol, pan, count) { for (var k = 0; k < (count || 4); k++) { var t = t0 + k * 0.16; burst(b, t, 0.04, 2500, 1, vol * 0.25, pan, function (x) { return Math.sin(Math.PI * x); }); voice(b, t + 0.03, 0.1, f0 * (1.1 - k * 0.04), "i", vol, pan, { to: f0 * (0.95 - k * 0.04), breath: 0.25, attack: 0.01 }); } }
function laugh(b, t0, f0, vol, pan, count) { for (var k = 0; k < (count || 4); k++) { var t = t0 + k * 0.2; burst(b, t, 0.05, 1800, 1, vol * 0.3, pan, function (x) { return Math.sin(Math.PI * x); }); voice(b, t + 0.04, 0.13, f0 * (1.15 - k * 0.05), "a", vol, pan, { to: f0 * (1 - k * 0.05), breath: 0.2 }); } }

// ---- Feet, canes, doors ---------------------------------------------------------------------------------------------------
var SURF = { wood: [110, 1400, 0.8], tile: [160, 3200, 0.9], carpet: [80, 600, 0.35], stone: [120, 2200, 0.75] };
function footstep(b, t0, surf, vol, pan) { var s = SURF[surf]; thump(b, t0, s[0], 30, vol * 0.8, pan, 0.6); burst(b, t0 + 0.005, 0.07, s[1], 1.5, vol * s[2], pan); if (surf === "wood" && rnd() < 0.3) sweep(b, t0 + 0.04, 0.12, 400, 700, 12, vol * 0.15, pan); }
function caneTap(b, t0, surf, vol, pan) { var f = { wood: 3000, tile: 4800, carpet: 1600, stone: 3800 }[surf]; click(b, t0, f, vol * (surf === "carpet" ? 0.4 : 1), pan, 0.03); if (surf !== "carpet") tone(b, t0, 0.06, f * 1.3, vol * 0.08, pan, { decay: 60 }); }
function walk(surf, cane, steps) { var b = buf(steps * 0.42 + 0.4); for (var k = 0; k < steps; k++) { var p = k % 2 ? 0.25 : -0.25; if (cane && k % 2 === 0) caneTap(b, k * 0.42 + 0.05, surf, 0.5, 0.35); footstep(b, k * 0.42 + 0.12, surf, 0.55, p); } return b; }
function creakSound(len, f, vol) { var b = buf(len + 0.1), s = 0, bp = bandpass(f, 10), bp2 = bandpass(f * 2.1, 14); for (var i = 0; i < at(len); i++) { var t = i / RATE, rate = 40 + 30 * Math.sin(PI2 * t / len * 1.3) + 15 * noise(); s += rate / RATE; var pulse = (s % 1) < 0.08 ? 1 : 0; s %= 4; var v = bp(pulse + noise() * 0.05) * 3 + bp2(pulse) * 1.5; put(b, i, v * Math.sin(Math.PI * t / len) * vol, 0); } return b; }
function door() { var b = creakSound(0.5, 600, 0.5); click(b, 0.55, 1800, 0.6, 0, 0.03); thump(b, 0.6, 90, 25, 0.5, 0); return b; }
function stairs(cane) { var b = buf(2.4); for (var k = 0; k < 6; k++) { if (cane) caneTap(b, k * 0.33, "wood", 0.45, 0.3); footstep(b, k * 0.33 + 0.08, "wood", 0.5 + k * 0.03, k % 2 ? 0.2 : -0.2); } return b; }

// ---- The activities: the noise each person makes ---------------------------------------------------------------------------
function snore() { var b = buf(1.9), lp = lowpass(500); for (var i = 0; i < b.l.length; i++) { var t = i / RATE, inh = t < 1.1 ? Math.sin(Math.PI * t / 1.1) : 0, rasp = 0.55 + 0.45 * Math.sin(PI2 * 34 * t); put(b, i, lp(noise()) * inh * rasp * 1.8, 0); } voice(b, 1.15, 0.6, 85, "uh", 0.4, 0, { to: 70, breath: 0.6, flutter: 20 }); return b; }
function pianoPhrase() { var b = buf(2.2), ns = [60, 64, 67, 72, 71, 67, 69, 65]; ns.forEach(function (m, k) { piano(b, k * 0.24, mtof(m), 0.35, -0.2 + k * 0.05, 1.0); }); piano(b, 0, mtof(48), 0.3, -0.3, 2); piano(b, 0.96, mtof(53), 0.3, -0.3, 1.2); return b; }
function violinPractice() { var b = buf(2.1); [[69, 0.5], [71, 0.45], [72.4, 0.5], [74, 0.6]].reduce(function (t, x) { bow(b, t, x[1], mtof(x[0]), 0.35, 0.1, x[0] % 1 !== 0); return t + x[1]; }, 0); return b; }
function tv() { var b = buf(2.3); babble(b, 0, 2.2, 130, 0.35, -0.1); tone(b, 0, 2.2, 220, 0.03, 0.1, { vib: 0.02 }); burst(b, 0.8, 0.4, 3000, 0.7, 0.08, 0, function (x) { return Math.sin(Math.PI * x); }); for (var k = 0; k < 6; k++) burst(b, 1.4 + k * 0.08, 0.06, 1500, 1, 0.15, 0.3); return b; }
function sizzle() { var b = buf(2.3), hp = highpass(2500); for (var i = 0; i < b.l.length; i++) { var t = i / RATE, e = Math.min(1, t / 0.1) * Math.min(1, (2.3 - t) / 0.2); put(b, i, hp(noise()) * (0.25 + (rnd() < 0.002 ? 2 : 0)) * e, Math.sin(t) * 0.2); } for (var k = 0; k < 40; k++) click(b, rnd() * 2.2, 3000 + rnd() * 4000, 0.3, rnd() - 0.5, 0.008); return b; }
function typing(fast) { var b = buf(2.1); for (var k = 0; k < 26; k++) click(b, k * 0.075 + rnd() * 0.02, 2000 + rnd() * 1500, 0.4, 0.2, 0.015); if (fast) babble(b, 0.1, 1.9, 125, 0.22, -0.3, true); return b; }
function pages() { var b = buf(1.1); sweep(b, 0.05, 0.35, 1500, 5000, 0.8, 0.35, 0.2); sweep(b, 0.5, 0.25, 4000, 2000, 0.8, 0.2, -0.1); return b; }
function swing() { var b = mix(creakSound(0.6, 450, 0.35), creakSound(0.5, 380, 0.3), 1, 0.8); chirps(b, 0, 1.6, 0.06); return b; }
function chirps(b, t0, dur, vol) { for (var t = t0; t < t0 + dur; t += 0.5 + rnd() * 0.4) { var f = 4200 + rnd() * 500, p = rnd() * 1.6 - 0.8; for (var k = 0; k < 3; k++) tone(b, t + k * 0.05, 0.03, f, vol, p, { attack: 0.003, release: 0.01 }); } }
function clinkMunch() { var b = buf(1.5); glass(b, 0.05, 2400, 0.4, -0.2); glass(b, 0.6, 2700, 0.3, 0.1); for (var k = 0; k < 4; k++) burst(b, 0.2 + k * 0.25, 0.1, 900, 1, 0.25, 0, function (x) { return Math.sin(Math.PI * x); }); return b; }
function glass(b, t0, f, vol, pan) { var s0 = at(t0), n = at(0.7); for (var i = 0; i < n; i++) { var t = i / RATE; put(b, s0 + i, (Math.sin(PI2 * f * t) + 0.6 * Math.sin(PI2 * f * 2.32 * t) * Math.exp(-t * 8) + 0.4 * Math.sin(PI2 * f * 3.9 * t) * Math.exp(-t * 14)) * Math.exp(-t * 6) * vol, pan); } click(b, t0, f * 1.5, vol * 0.4, pan, 0.005); }
function bubbles(dur, vol) { var b = buf(dur); for (var t = 0; t < dur - 0.1; t += 0.03 + rnd() * 0.09) { var f = 300 + rnd() * 900; tone(b, t, 0.04 + rnd() * 0.04, f, vol * (0.4 + rnd() * 0.6), rnd() - 0.5, { to: f * 2.2, exp: true, attack: 0.002, release: 0.01 }); } var lp = lowpass(200); for (var i = 0; i < b.l.length; i++) put(b, i, lp(noise()) * vol * 0.8, 0); return b; }
function headphones() { var b = buf(2.5), hp = highpass(1200), tmp = tune([[72, 0.5], [74, 0.5], [76, 0.5], [79, 1], [76, 0.5], [74, 0.5], [72, 1]], 200, "square", 1, 0.2); for (var i = 0; i < Math.min(b.l.length, tmp.l.length); i++) { var v = hp(tmp.l[i]) * 0.6; b.l[i] += v; b.r[i] += v; } for (var k = 0; k < 10; k++) click(b, k * 0.25, 5000, 0.12, 0, 0.01); return b; }
function chatter() { var b = buf(2.5); babble(b, 0, 1.4, 280, 0.35, 0.1); giggle(b, 1.5, 420, 0.3, 0.1, 4); return b; }

// ---- Room sounds, looped -----------------------------------------------------------------------------------------------
function roomTone(b, vol, f) { var lp = lowpass(f || 300); for (var i = 0; i < b.l.length; i++) { var v = lp(noise()) * vol; b.l[i] += v; b.r[i] += lp(noise()) * vol; } }
var AMB = {
  amb_porch: function () { var b = buf(10); roomTone(b, 0.25, 500); chirps(b, 0, 9.8, 0.05); for (var t = 0.3; t < 9.5; t += 1.6 + rnd()) { var f = 2600 + rnd() * 600; tone(b, t, 0.25, f, 0.03, rnd() - 0.5, { to: f * 1.2, attack: 0.05, release: 0.1 }); } return loopify(b, 1); },
  amb_fire: function () { var b = buf(10), lp = lowpass(150); for (var i = 0; i < b.l.length; i++) { var v = lp(noise()) * 0.9; b.l[i] += v; b.r[i] += v * 0.9; } for (var k = 0; k < 90; k++) click(b, rnd() * 9.8, 1500 + rnd() * 3000, 0.15 + rnd() * 0.3, rnd() * 0.8 - 0.6, 0.006 + rnd() * 0.01); return loopify(b, 1); },
  amb_clock: function () { var b = buf(10); roomTone(b, 0.12, 250); for (var t = 0; t < 10; t += 1) { click(b, t, 3500, 0.25, 0.5, 0.012); click(b, t + 0.5, 2800, 0.2, 0.5, 0.012); thump(b, t, 900, 200, 0.05, 0.5); } return b; },
  amb_fridge: function () { var b = buf(8); for (var i = 0; i < b.l.length; i++) { var t = i / RATE, v = (Math.sin(PI2 * 60 * t) * 0.5 + Math.sin(PI2 * 120 * t) * 0.3 + Math.sin(PI2 * 180 * t) * 0.1) * (0.8 + 0.2 * Math.sin(PI2 * 0.3 * t)) * 0.12; b.l[i] += v; b.r[i] += v * 0.7; } roomTone(b, 0.1, 400); return loopify(b, 0.5); },
  amb_quiet: function () { var b = buf(8); roomTone(b, 0.12, 200); return loopify(b, 1); },
  amb_house: function () { var b = buf(10); roomTone(b, 0.15, 180); for (var t = 2; t < 9; t += 3.5) creakSound(0.3, 300, 0.05).l.forEach(function (v, i) { put(b, at(t) + i, v, -0.6); }); return loopify(b, 1); },
  amb_drip: function () { var b = buf(8); roomTone(b, 0.1, 300); for (var t = 0.4; t < 7.6; t += 0.9 + rnd() * 0.8) { tone(b, t, 0.05, 900 + rnd() * 300, 0.25, 0.3, { to: 2000, exp: true, attack: 0.001, release: 0.02 }); tone(b, t + 0.12, 0.04, 1200, 0.06, -0.2, { to: 2400, exp: true, attack: 0.001, release: 0.02 }); } return loopify(b, 0.5); },
  amb_media: function () { var b = buf(10); roomTone(b, 0.1, 250); for (var i = 0; i < b.l.length; i++) { var t = i / RATE; put(b, i, Math.sin(PI2 * 50 * t) * 0.02 + Math.sin(PI2 * 15734 * t) * 0.004, 0); } var lp = lowpass(180); for (var j = 0; j < b.l.length; j++) { var t2 = j / RATE; put(b, j, lp(noise()) * (0.5 + 0.5 * Math.sin(PI2 * 0.21 * t2)) * 0.6, Math.sin(PI2 * 0.05 * t2) * 0.5); } for (var k = 0; k < 12; k++) click(b, 0.4 + k * 0.8 + rnd() * 0.3, 1800, 0.08, rnd() * 1.6 - 0.8, 0.01); return loopify(b, 1); },
  amb_lab: function () { var b = bubbles(10, 0.15); for (var i = 0; i < b.l.length; i++) { var t = i / RATE; put(b, i, Math.sin(PI2 * 100 * t) * 0.04, 0); } return loopify(b, 1); }
};

// ---- Prank tools -------------------------------------------------------------------------------------------------------------
function hissSound(dur, vol) { var b = buf(dur + 0.1), hp = highpass(3000), lp = lowpass(9000); for (var i = 0; i < at(dur); i++) { var t = i / RATE; put(b, i, lp(hp(noise())) * Math.min(1, t / 0.03) * Math.min(1, (dur - t) / 0.08) * vol, 0); } return b; }
function splash() { var b = buf(1.4); burst(b, 0, 0.5, 900, 0.6, 1.0, 0, function (x) { return Math.exp(-x * 4); }); burst(b, 0, 0.35, 3000, 0.7, 0.6, 0.2); for (var k = 0; k < 18; k++) { var t = 0.1 + rnd() * 1.0, f = 700 + rnd() * 1400; tone(b, t, 0.04, f, 0.15, rnd() - 0.5, { to: f * 2, exp: true, attack: 0.001, release: 0.01 }); } return b; }
function squeaks(b, t0, count) { for (var k = 0; k < count; k++) { var t = t0 + k * 0.18 + rnd() * 0.05, f = 3000 + rnd() * 1200; tone(b, t, 0.09, f, 0.25, rnd() * 1.4 - 0.7, { to: f * 1.3, vib: 0.05, vibRate: 40, attack: 0.005, release: 0.02 }); } }
var TOOLS = {
  feather: function () { var b = buf(1.4); for (var k = 0; k < 4; k++) sweep(b, k * 0.3, 0.28, 2500, 6000, 1.2, 0.35, k % 2 ? 0.3 : -0.3); return b; },
  whip: function () { var b = buf(1.8); for (var k = 0; k < 6; k++) click(b, k * 0.08, 2500, 0.4, 0, 0.015); var h = hissSound(0.8, 0.7); voice(h, 0, 0.8, 180, "u", 0.06, 0, { breath: 1 }); return mix(b, h, 1, 0.6); },
  hiss: function () { return hissSound(1.3, 0.7); },
  drip: function () { var b = buf(1.2); for (var k = 0; k < 3; k++) tone(b, 0.1 + k * 0.32, 0.08, 700, 0.5, 0, { to: 1800, exp: true, attack: 0.001, release: 0.02 }); return b; },
  brush: function () { var b = buf(1.5); for (var k = 0; k < 4; k++) burst(b, k * 0.33, 0.3, 2000, 0.7, 0.4, k % 2 ? 0.2 : -0.2, function (x) { return Math.sin(Math.PI * x); }); return b; },
  squirt: function () { var b = buf(0.8); burst(b, 0, 0.25, 1200, 1.5, 0.8, 0, function (x) { return Math.min(1, x * 20) * Math.exp(-x * 3); }); tone(b, 0, 0.25, 500, 0.15, 0, { to: 300 }); burst(b, 0.3, 0.2, 600, 1, 0.4, 0); return b; },
  squeak: function () { var b = buf(2.0); for (var k = 0; k < 10; k++) click(b, k * 0.04, 3000, 0.25, -0.4, 0.008); squeaks(b, 0.45, 7); for (var j = 0; j < 30; j++) click(b, 0.4 + j * 0.045, 4500, 0.12, Math.sin(j) * 0.6, 0.005); return b; },
  clink: function () { var b = buf(1.5); [0, 0.3, 0.55].forEach(function (t, k) { glass(b, t, 3200 + k * 400, 0.35, k * 0.3 - 0.3); }); return b; },
  whoopee: function () { var b = buf(1.4); voice(b, 0, 1.2, 110, [500, 900, 2000], 1.0, 0, { to: 70, flutter: 28, breath: 0.4, attack: 0.02, release: 0.15, vib: 0.04 }); return b; },
  scuttle: function () { var b = buf(1.0); for (var k = 0; k < 24; k++) click(b, k * 0.035 + rnd() * 0.01, 3500 + rnd() * 1500, 0.3, -0.5 + k / 24, 0.006); return b; },
  sparkle: function () { var b = buf(1.8); for (var k = 0; k < 30; k++) { var f = 3000 + rnd() * 5000; tone(b, rnd() * 1.2, 0.3, f, 0.06, rnd() * 1.6 - 0.8, { decay: 10, attack: 0.001 }); } return b; },
  rustle: function () { var b = buf(1.2); for (var k = 0; k < 8; k++) burst(b, k * 0.13, 0.09, 3000 + rnd() * 2000, 1, 0.4, rnd() - 0.5); return b; },
  crinkle: function () { var b = buf(1.2), hp = highpass(2500); for (var k = 0; k < 120; k++) click(b, rnd() * 1.0, 4000 + rnd() * 5000, 0.2 + rnd() * 0.3, rnd() - 0.5, 0.004); return b; },
  shake: function () { var b = buf(1.0); for (var k = 0; k < 4; k++) burst(b, k * 0.2, 0.12, 6000, 1, 0.5, 0, function (x) { return Math.sin(Math.PI * x); }); return b; },
  puff: function () { var b = buf(1.0); burst(b, 0, 0.6, 400, 0.5, 1.0, 0, function (x) { return Math.min(1, x * 30) * Math.exp(-x * 5); }); return b; },
  alarm: function () { var b = buf(1.8); for (var i = 0; i < at(1.6); i++) { var t = i / RATE, am = (Math.floor(t * 28) % 2) ? 1 : 0.3; put(b, i, (Math.sin(PI2 * 2400 * t) + 0.5 * Math.sin(PI2 * 2400 * 2.7 * t)) * am * 0.3, 0); } return b; },
  kazoo: function () { var b = buf(1.9), ns = [67, 72, 71, 72, 74, 72]; ns.forEach(function (m, k) { voice(b, k * 0.28, 0.26, mtof(m - 12), [450, 1400, 3200], 0.7, 0, { flutter: 90, breath: 0.15, attack: 0.01, release: 0.03 }); }); return b; },
  pop: function () { var b = buf(1.2); for (var k = 0; k < 5; k++) { tone(b, k * 0.2, 0.04, 400, 0.5, k * 0.3 - 0.6, { to: 1200, exp: true, attack: 0.001, release: 0.01 }); click(b, k * 0.2, 1500, 0.4, k * 0.3 - 0.6, 0.01); } return b; },
  string: function () { var b = hissSound(0.9, 0.5); for (var k = 0; k < 6; k++) burst(b, 0.2 + k * 0.12, 0.05, 700, 1.5, 0.4, rnd() - 0.5); return b; },
  popper: function () { var b = buf(1.6); burst(b, 0, 0.15, 2000, 0.4, 1.4, 0, function (x) { return Math.exp(-x * 12); }); thump(b, 0, 80, 20, 0.7, 0); for (var k = 0; k < 40; k++) burst(b, 0.15 + rnd() * 1.2, 0.03, 4000 + rnd() * 3000, 1, 0.12, rnd() * 1.6 - 0.8); return b; },
  boing: function () { var b = buf(1.2); for (var i = 0; i < at(1.0); i++) { var t = i / RATE, f = 220 + 160 * Math.sin(PI2 * 9 * t) * Math.exp(-t * 3); put(b, i, Math.sin(PI2 * f * t) * Math.exp(-t * 3) * 0.6, 0); } return b; },
  squish: function () { var b = buf(1.0), lp = lowpass(700); for (var i = 0; i < at(0.7); i++) { var t = i / RATE; put(b, i, lp(noise()) * Math.sin(Math.PI * t / 0.7) * (1 + 0.6 * Math.sin(PI2 * 18 * t)) * 2.2, 0); } tone(b, 0.1, 0.4, 300, 0.12, 0, { to: 120 }); return b; },
  creepy: function () { var b = buf(2.0); tone(b, 0, 1.8, 600, 0.3, 0, { to: 900, vib: 0.03, vibRate: 6, attack: 0.3, release: 0.4 }); for (var k = 0; k < 8; k++) click(b, 1.0 + k * 0.06, 1200 + rnd() * 800, 0.3, 0.3, 0.02); return b; },
  jingle: function () { var b = buf(1.8); for (var k = 0; k < 14; k++) { var t = k * 0.11 + rnd() * 0.03; [1, 1.5, 2.2].forEach(function (m) { tone(b, t, 0.5, 2800 * m + rnd() * 200, 0.07, Math.sin(k) * 0.5, { decay: 9, attack: 0.001 }); }); } return b; }
};

// ---- Game sounds ------------------------------------------------------------------------------------------------------------
function chime(notes, vol) { var b = buf(notes.length * 0.12 + 1.5); notes.forEach(function (m, k) { bell(b, k * 0.12, mtof(m), vol || 0.4, 0); }); return b; }
var GAME = {
  click: function () { var b = buf(0.04); click(b, 0, 2000, 0.5, 0, 0.01); return b; },
  door: door, stairs: function () { return stairs(false); }, stairs_cane: function () { return stairs(true); },
  step_wood: function () { return walk("wood", false, 4); }, step_tile: function () { return walk("tile", false, 4); }, step_carpet: function () { return walk("carpet", false, 4); }, step_stone: function () { return walk("stone", false, 4); },
  cane_wood: function () { return walk("wood", true, 4); }, cane_tile: function () { return walk("tile", true, 4); }, cane_carpet: function () { return walk("carpet", true, 4); }, cane_stone: function () { return walk("stone", true, 4); },
  tiptoe: function () { var b = buf(0.3); footstep(b, 0, "carpet", 0.35, 0); return b; },
  tiptoe_sam: function () { var b = buf(0.3); footstep(b, 0, "carpet", 0.3, 0.1); return b; },
  rummage: function () { var b = buf(1.0); for (var k = 0; k < 7; k++) burst(b, k * 0.12, 0.1, 1500 + rnd() * 2500, 1, 0.45, rnd() - 0.5); thump(b, 0.5, 140, 40, 0.3, 0.2); return b; },
  drawer: function () { var b = buf(0.9); sweep(b, 0, 0.45, 600, 1200, 3, 0.6, 0); thump(b, 0.47, 120, 30, 0.6, 0); click(b, 0.47, 1500, 0.4, 0, 0.02); return b; },
  fridge_open: function () { var b = buf(1.2); burst(b, 0, 0.15, 300, 0.7, 0.9, 0); glass(b, 0.35, 2600, 0.25, 0.3); for (var i = 0; i < at(1.0); i++) put(b, i, Math.sin(PI2 * 120 * i / RATE) * 0.05, 0); return b; },
  found: function () { return chime([79, 84], 0.45); }, idea: function () { return chime([72, 76, 79, 84, 88], 0.3); }, star: function () { return chime([84, 91], 0.35); },
  stars1: function () { return chime([84], 0.5); }, stars2: function () { return chime([84, 88], 0.5); }, stars3: function () { return chime([84, 88, 91], 0.5); },
  ding: function () { var b = buf(1.0); bell(b, 0, 1568, 0.5, 0, 0.9); return b; },
  bell_end: function () { var b = buf(1.2); bell(b, 0, 1318, 0.45, 0, 0.6); bell(b, 0.25, 1318, 0.45, 0, 0.8); return b; },
  go: function () { var b = buf(0.4); tone(b, 0, 0.25, 1200, 0.5, 0, { to: 1800, attack: 0.01 }); return b; },
  beep: function () { var b = buf(0.2); tone(b, 0, 0.14, 880, 0.55, 0, { attack: 0.005, release: 0.03 }); return b; },
  beep_mid: function () { var b = buf(0.2); tone(b, 0, 0.14, 1600, 0.55, 0, { attack: 0.005, release: 0.03 }); return b; },
  tap: function () { var b = buf(0.08); click(b, 0, 3000, 0.5, 0, 0.02); return b; },
  good: function () { var b = buf(0.2); tone(b, 0, 0.1, 1320, 0.4, 0, { to: 1760 }); return b; },
  bad: function () { var b = buf(0.3); tone(b, 0, 0.2, 200, 0.5, 0, { wave: "square", to: 150 }); return b; },
  miss: function () { var b = buf(0.6); tone(b, 0, 0.45, 500, 0.4, 0, { to: 180, wave: "tri" }); return b; },
  hold_start: function () { var b = buf(0.3); sweep(b, 0, 0.25, 600, 1500, 1.5, 0.4, 0); return b; },
  overflow: function () { var b = bubbles(0.8, 0.5); burst(b, 0, 0.6, 500, 0.8, 0.6, 0, function (x) { return Math.sin(Math.PI * x); }); return b; },
  sidestep: function () { var b = buf(0.3); sweep(b, 0, 0.2, 800, 1800, 1.5, 0.35, 0); return b; },
  creak: function () { return creakSound(0.7, 500, 1.0); },
  creak_warn: function () { return creakSound(0.3, 700, 0.6); },
  look: function () { var b = creakSound(0.3, 420, 0.5); voice(b, 0.3, 0.4, 260, "m", 0.8, 0, { to: 340, breath: 0.1 }); return b; },
  arrive: function () { var b = buf(0.6); tone(b, 0, 0.4, 700, 0.15, 0, { to: 1050, attack: 0.05, release: 0.2 }); return b; },
  heartbeat: function () { var b = buf(1.6); [0, 0.25, 0.8, 1.05].forEach(function (t, k) { thump(b, t, k % 2 ? 50 : 60, 22, 0.9, 0, 0.1); }); return b; },
  caught: function () { var b = buf(2.2); brass(b, 0, 0.35, mtof(43), 0.35, 0); brass(b, 0.45, 1.4, mtof(42), 0.4, 0); brass(b, 0.45, 1.4, mtof(49), 0.25, 0); burst(b, 0.45, 1.2, 6000, 0.6, 0.3, 0, function (x) { return Math.exp(-x * 3); }); return b; },
  laugh_twin: function () { var b = buf(1.2); giggle(b, 0, 430, 0.5, -0.15, 5); return b; },
  laugh_sam: function () { var b = buf(1.2); laugh(b, 0, 140, 0.55, 0.15, 4); return b; },
  beaker: function () { var b = buf(1.0); glass(b, 0, 3100, 0.4, -0.2); glass(b, 0.18, 3600, 0.35, 0.2); return b; },
  pour: function () { var b = buf(1.3), lp = lowpass(1500); for (var i = 0; i < at(1.1); i++) { var t = i / RATE; put(b, i, lp(noise()) * (0.7 + 0.3 * Math.sin(PI2 * 13 * t)) * Math.sin(Math.PI * t / 1.1) * 1.5, 0); } var bb = bubbles(1.1, 0.25); return mix(b, bb, 1, 0); },
  stir: function () { var b = buf(1.2); for (var k = 0; k < 5; k++) glass(b, k * 0.2, 2900 + (k % 2) * 300, 0.2, k % 2 ? 0.3 : -0.3); return b; },
  bubble: function () { return bubbles(2.0, 0.45); },
  lab_success: function () { var b = buf(2.2); burst(b, 0, 0.5, 300, 0.5, 1.0, 0, function (x) { return Math.min(1, x * 30) * Math.exp(-x * 5); }); var c = chime([72, 76, 79, 84, 88, 91], 0.35); return mix(b, c, 1, 0.3); },
  fizzle: function () { var b = hissSound(1.0, 0.35); for (var k = 0; k < 40; k++) click(b, rnd() * 0.9, 5000, 0.2, rnd() - 0.5, 0.004); tone(b, 0.2, 0.8, 500, 0.25, 0, { to: 120, wave: "tri" }); return b; },
  braille: function () { var b = buf(1.0); for (var k = 0; k < 3; k++) burst(b, k * 0.28, 0.25, 2500, 0.6, 0.18, 0.1, function (x) { return Math.sin(Math.PI * x); }); return mix(b, pages(), 0.6, 0.4); },
  page: function () { return pages(); },
  splash: splash,
  tease_start: function () { var b = buf(1.6); for (var k = 0; k < 24; k++) thump(b, k * 0.045, 180, 40, 0.25 + k * 0.012, 0, 0.8); thump(b, 1.1, 90, 12, 0.8, 0); burst(b, 1.1, 0.5, 7000, 0.5, 0.35, 0); return b; },
  crowd_ooh: function () { var b = buf(1.3); for (var v = 0; v < 6; v++) voice(b, rnd() * 0.1, 1.0, 180 + rnd() * 200, "u", 0.18, rnd() * 1.2 - 0.6, { to: 150 + rnd() * 150, attack: 0.15, release: 0.3, breath: 0.3 }); return b; },
  shrug: function () { var b = buf(0.8); voice(b, 0, 0.3, 200, "e", 0.4, 0); voice(b, 0.32, 0.35, 170, "e", 0.4, 0, { to: 150 }); return b; },
  buzzer: function () { var b = buf(0.5); tone(b, 0, 0.4, 140, 0.4, 0, { wave: "square" }); tone(b, 0, 0.4, 147, 0.3, 0, { wave: "square" }); return b; },
  lose: function () { return tune([[55, 1, "brass"], [54, 1, "brass"], [53, 1, "brass"], [52, 3, "brass"]], 110, "brass", 1, 0.6); },
  run: function () { var b = buf(1.8); for (var k = 0; k < 8; k++) footstep(b, k * 0.2, "wood", 0.6 - k * 0.06, -0.6 + k * 0.18); return b; },
  win: function () { return tune([[[67, 72, 76], 0.5], [[67, 72, 76], 0.5], [[69, 74, 77], 0.5], [[72, 76, 79], 1.5], [[71, 74, 79], 0.5], [[72, 76, 84], 2]], 140, "brass", 1, 1); },
  tease_win: function () { return tune([[[72, 76], 0.5], [[74, 77], 0.5], [[76, 79, 84], 1.5]], 150, "brass", 1, 0.8); },
  // Holiday touches, heard now and then as you walk in.
  musicbox: function () { return tune([[79, 1], [76, 1], [77, 1], [74, 2]], 160, "box", 0.8, 0.8); },
  coins: function () { var b = buf(1.2); for (var k = 0; k < 7; k++) glass(b, k * 0.1 + rnd() * 0.04, 3800 + rnd() * 900, 0.18, rnd() - 0.5); return b; },
  birds: function () { var b = buf(1.8); for (var k = 0; k < 7; k++) { var f = 2800 + rnd() * 1500, t = k * 0.22; tone(b, t, 0.12, f, 0.12, -0.5 + rnd(), { to: f * (rnd() < 0.5 ? 1.4 : 0.7), vib: 0.03, vibRate: 30 }); } return b; },
  owl: function () { var b = buf(1.8); [0, 0.5, 0.75].forEach(function (t, k) { voice(b, t, k ? 0.2 : 0.4, 380, "u", 0.5, -0.4, { to: k ? 360 : 330, breath: 0.3, attack: 0.04 }); }); return b; },
  timer: function () { var b = buf(1.6); for (var k = 0; k < 6; k++) click(b, k * 0.15, 3000, 0.25, 0.3, 0.01); bell(b, 0.95, 2093, 0.4, 0.3, 0.6); return b; },
  sleigh: function () { return TOOLS.jingle(); }
};
// The tunes: one for each holiday. Every one is new.
var TUNES = {
  j_newyear: function () { var b = tune([[[72, 76, 79], 0.5], [null, 0.25], [[72, 76, 79], 0.25], [[74, 77, 81], 0.5], [[76, 79, 84], 0.5], [[74, 77, 81], 0.5], [[72, 76, 79], 0.5], [[77, 81, 84], 1], [[79, 83, 86], 1.5]], 132, "brass", 1, 0.8); var p = TOOLS.popper(); return mix(b, p, 0.6, 2.4); },
  j_valentine: function () { return tune([[76, 1], [79, 0.5], [77, 0.5], [76, 1], [72, 1], [74, 1.5], [76, 0.5], [77, 1], [76, 3]], 150, "box", 1, 1.2); },
  j_stpatrick: function () { return tune([[74, 0.5], [76, 0.25], [78, 0.25], [79, 0.5], [78, 0.25], [76, 0.25], [74, 0.5], [71, 0.5], [74, 0.5], [76, 0.25], [78, 0.25], [79, 0.5], [81, 0.5], [79, 1]], 180, "bow", 1, 0.8); },
  j_aprilfools: function () { var b = tune([[48, 0.5], [null, 0.25], [50, 0.25], [52, 0.5], [47, 0.5], [48, 0.5], [55, 0.5], [43, 1]], 150, "bassoon", 1, 0.4); return mix(b, TOOLS.boing(), 0.8, 2.0); },
  j_easter: function () { return tune([[72, 0.5], [76, 0.5], [79, 0.5], [76, 0.5], [77, 0.5], [81, 0.5], [79, 1], [76, 0.5], [74, 0.5], [72, 1.5]], 150, "marimba", 1, 0.8); },
  j_mothers: function () { return tune([[60, 0.5], [64, 0.5], [67, 0.5], [72, 0.5], [76, 1], [74, 0.5], [72, 0.5], [71, 1], [72, 2]], 110, "harp", 1, 1.5); },
  j_fathers: function () { return tune([[[43, 50], 1, "organ"], [46, 0.5, "pluck"], [47, 0.5, "pluck"], [[43, 50, 53], 1, "organ"], [55, 0.5, "pluck"], [53, 0.5, "pluck"], [[48, 55], 2, "organ"]], 120, "organ", 1, 0.8); },
  j_halloween: function () { var b = tune([[[57, 60, 64], 1], [[56, 59, 64], 1], [[57, 60, 65], 1], [[52, 56, 59], 2]], 80, "organ", 1, 1); return mix(b, TOOLS.creepy(), 0.5, 1.5); },
  j_thanksgiving: function () { return tune([[67, 0.5], [69, 0.5], [71, 1], [74, 0.5], [71, 0.5], [69, 1], [67, 0.5], [64, 0.5], [67, 2]], 120, "pluck", 1, 1.2); },
  j_christmas: function () { var b = tune([[79, 0.5], [76, 0.5], [77, 0.5], [79, 0.5], [84, 1], [83, 0.5], [81, 0.5], [79, 2]], 140, "bell", 1, 1.2); return mix(b, TOOLS.jingle(), 0.5, 0); }
};
var MAKERS = {};
[AMB, TOOLS, GAME, TUNES].forEach(function (g) { for (var k in g) MAKERS[k] = g[k]; });
MAKERS.snore = snore; MAKERS.piano = pianoPhrase; MAKERS.violin = violinPractice; MAKERS.tv = tv; MAKERS.sizzle = sizzle; MAKERS.typing = function () { return typing(true); };
// Samuel's audio game: blips panned all around and a little tune. The twins' dance game: a beat and stomps.
MAKERS.videogame = function () { var b = buf(2.3), t2 = tune([[72, 0.5], [76, 0.5], [79, 0.5], [76, 0.5], [77, 1], [74, 1]], 240, "square", 0.6, 0.2); b = mix(b, t2, 0.5, 0); for (var k = 0; k < 9; k++) { var f = 600 + rnd() * 900, p = Math.sin(k * 1.7); tone(b, k * 0.24, 0.08, f, 0.25, p, { to: f * 1.5, wave: "square", attack: 0.002, release: 0.02 }); } tone(b, 2.0, 0.2, 1200, 0.2, 0, { to: 2400, wave: "tri" }); return b; };
MAKERS.dancegame = function () { var b = buf(2.3), t2 = tune([[64, 0.5], [67, 0.5], [71, 0.5], [67, 0.5], [64, 0.5], [67, 0.5], [72, 1]], 220, "square", 0.5, 0.2); b = mix(b, t2, 0.45, 0); for (var k = 0; k < 8; k++) { thump(b, k * 0.27, 60, 25, 0.6, 0, 0.3); if (k % 2) footstep(b, k * 0.27 + 0.13, "wood", 0.6, k % 4 === 1 ? -0.4 : 0.4); } giggle(b, 1.8, 440, 0.25, 0.2, 2); return b; };
// Animal friends, and the new tools.
MAKERS.bark = function () { var b = buf(1.0); [0, 0.3].forEach(function (t) { burst(b, t, 0.03, 1500, 1, 0.3, 0); voice(b, t + 0.01, 0.14, 420, [700, 1300, 2600], 0.9, 0, { to: 300, breath: 0.4, attack: 0.005, release: 0.03 }); }); return b; };
MAKERS.meow = function () { var b = buf(1.0); voice(b, 0, 0.7, 520, "i", 0.6, 0.1, { to: 700, breath: 0.2, attack: 0.05 }); voice(b, 0.35, 0.4, 700, "u", 0.5, 0.1, { to: 450, breath: 0.2 }); return b; };
MAKERS.parrot = function () { var b = buf(1.8); voice(b, 0, 0.25, 900, "a", 0.6, 0.2, { to: 1300, breath: 0.6, flutter: 40 }); babble(b, 0.35, 1.2, 520, 0.5, 0.2, true); voice(b, 1.55, 0.2, 1100, "a", 0.5, 0.2, { to: 800, breath: 0.6 }); return b; };
MAKERS.ribbit = function () { var b = buf(0.9); [0, 0.4].forEach(function (t) { voice(b, t, 0.22, 180, "i", 0.7, -0.1, { to: 120, flutter: 55, breath: 0.1 }); }); return b; };
MAKERS.honk = function () { var b = buf(1.3); [0, 0.45].forEach(function (t) { voice(b, t, 0.35, 330, [600, 1500, 2800], 0.9, 0.2, { to: 300, flutter: 22, breath: 0.3, attack: 0.01 }); }); return b; };
MAKERS.hamster = function () { var b = buf(1.4); for (var k = 0; k < 16; k++) click(b, k * 0.07, 2200, 0.15, -0.5 + k / 16, 0.01); thump(b, 1.15, 160, 40, 0.4, 0.5, 0.3); squeaks(b, 0.3, 3); return b; };
MAKERS.quack = function () { var b = buf(1.3); for (var k = 0; k < 4; k++) tone(b, k * 0.28 + rnd() * 0.05, 0.16, 1800 + rnd() * 400, 0.35, rnd() - 0.5, { to: 1300, vib: 0.06, vibRate: 35 }); return b; };
MAKERS.splat = function () { var b = buf(0.9), lp = lowpass(900); for (var i = 0; i < at(0.5); i++) { var t = i / RATE; put(b, i, lp(noise()) * Math.min(1, t * 200) * Math.exp(-t * 7) * 2.4, 0); } thump(b, 0, 90, 22, 0.6, 0, 0.6); return b; };
MAKERS.balloonpop = function () { var b = buf(1.0); burst(b, 0, 0.08, 2500, 0.5, 1.4, 0, function (x) { return Math.exp(-x * 10); }); burst(b, 0.05, 0.6, 900, 0.6, 0.5, 0, function (x) { return Math.exp(-x * 4); }); return b; };
MAKERS.bubblewrap = function () { var b = buf(1.4); for (var k = 0; k < 18; k++) { var t = k * 0.07 + rnd() * 0.03; burst(b, t, 0.02, 2000 + rnd() * 1500, 0.8, 0.6, rnd() - 0.5, function (x) { return Math.exp(-x * 8); }); } return b; };
// The front door and the robots.
MAKERS.doorbell = function () { var b = buf(2.0); bell(b, 0, mtof(76), 0.5, 0, 1.2); bell(b, 0.45, mtof(72), 0.5, 0, 1.5); return b; };
MAKERS.robot = function () { var b = buf(1.2); tone(b, 0, 0.35, 300, 0.25, 0, { to: 600, wave: "saw" }); for (var k = 0; k < 4; k++) tone(b, 0.4 + k * 0.12, 0.08, 900 + k * 300, 0.25, 0, { wave: "square" }); tone(b, 0.9, 0.25, 600, 0.2, 0, { to: 250, wave: "saw" }); return b; };
MAKERS.cash = function () { var b = buf(1.2); click(b, 0, 2500, 0.5, 0, 0.02); bell(b, 0.05, 2637, 0.4, 0, 0.8); for (var k = 0; k < 4; k++) glass(b, 0.25 + k * 0.07, 3600 + rnd() * 800, 0.15, rnd() - 0.5); return b; };
// The talking elevator.
MAKERS.elevator_doors = function () { var b = buf(1.2); sweep(b, 0, 0.9, 300, 700, 2, 0.4, 0); thump(b, 0.95, 120, 40, 0.4, 0, 0.4); return b; };
MAKERS.elevator_hum = function () { var b = buf(2.2); for (var i = 0; i < b.l.length; i++) { var t = i / RATE, e = Math.min(1, t / 0.4) * Math.min(1, (2.2 - t) / 0.4); put(b, i, (Math.sin(PI2 * 90 * t) * 0.3 + Math.sin(PI2 * 180 * t) * 0.1) * e, 0); } roomTone(b, 0.08, 300); return b; };
// Night: crickets outside, a ticking clock, and a sleeping house.
AMB.amb_night = function () { var b = buf(10); roomTone(b, 0.1, 160); chirps(b, 0, 9.8, 0.035); for (var t = 0; t < 10; t += 1) click(b, t, 3200, 0.12, -0.5, 0.01); return loopify(b, 1); };
MAKERS.amb_night = AMB.amb_night;
MAKERS.pages = pages; MAKERS.swing = swing; MAKERS.clink_eat = clinkMunch; MAKERS.bubble = GAME.bubble; MAKERS.headphones = headphones; MAKERS.chatter = chatter;
var SOUND_NAMES = Object.keys(MAKERS);
var LEVEL = { amb_night: 0.2, elevator_hum: 0.45, amb_media: 0.22, videogame: 0.65, dancegame: 0.7, click: 0.3, tiptoe: 0.25, tiptoe_sam: 0.22, amb_porch: 0.25, amb_fire: 0.3, amb_clock: 0.25, amb_fridge: 0.22, amb_quiet: 0.1, amb_house: 0.12, amb_drip: 0.25, amb_lab: 0.28,
  beep: 0.7, beep_mid: 0.7, ding: 0.75, creak_warn: 0.6, look: 0.75, snore: 0.75, pages: 0.6, swing: 0.65, typing: 0.65, headphones: 0.55, chatter: 0.7, tv: 0.7, sizzle: 0.6 };
var GUIDE = { creak_warn: "a quiet creak on one side: a squeaky floorboard ahead, step around it the other way", creak: "a loud creak: you stepped on the squeaky board",
  look: "a chair creaks and someone says hm: your sisters are looking around, freeze", heartbeat: "they are getting suspicious", ding: "now: let go, or press Space",
  go: "start tapping", bell_end: "time's up", beep: "a beep on the left or right: press that arrow", beep_mid: "a high beep in the middle: press Up arrow",
  found: "you found something", idea: "you got an idea for a lab recipe", caught: "you got caught", door: "a door", stairs: "the stairs", cane_wood: "Samuel's cane, tapping as he walks",
  snore: "snoring: move now, while it's loud", piano: "Samuel's piano", fizzle: "a lab mix went wrong", lab_success: "a lab creation worked" };
function normalize(b, peak) { var m = 0; for (var i = 0; i < b.l.length; i++) m = Math.max(m, Math.abs(b.l[i]), Math.abs(b.r[i])); if (m > 0) { var k = peak / m; for (var j = 0; j < b.l.length; j++) { b.l[j] *= k; b.r[j] *= k; } } return b; }
function make(name) { seed = 12345 + name.length * 977 + name.charCodeAt(0) * 31; var b = (MAKERS[name] || MAKERS.click)(); return normalize(b, LEVEL[name] || 0.8); }
function windTone(pos) { var b = buf(0.08), f = 330 * Math.pow(2, pos * 2); for (var i = 0; i < b.l.length; i++) { var t = i / RATE; put(b, i, Math.sin(PI2 * f * t) * Math.min(1, t / 0.005) * Math.min(1, (0.08 - t) * 60) * 0.3, 0); } return b; }
function wavBytes(b) {
  var n = b.l.length, out = new Uint8Array(44 + n * 6), v = new DataView(out.buffer);
  var w = function (o, s) { for (var i = 0; i < s.length; i++) out[o + i] = s.charCodeAt(i); };
  w(0, "RIFF"); v.setUint32(4, 36 + n * 6, true); w(8, "WAVE"); w(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true);
  v.setUint32(24, RATE, true); v.setUint32(28, RATE * 6, true); v.setUint16(32, 6, true); v.setUint16(34, 24, true); w(36, "data"); v.setUint32(40, n * 6, true);
  for (var i = 0, o = 44; i < n; i++) for (var c = 0; c < 2; c++) { var x = Math.max(-1, Math.min(1, (c ? b.r : b.l)[i])), s = Math.round(x * 8388607); if (s < 0) s += 16777216; out[o++] = s & 255; out[o++] = (s >> 8) & 255; out[o++] = (s >> 16) & 255; }
  return out;
}
var LOOPS = Object.keys(AMB);
return { RATE: RATE, SOUND_NAMES: SOUND_NAMES, LOOPS: LOOPS, GUIDE: GUIDE, make: make, windTone: windTone, wavBytes: wavBytes };
}
var TS = SiblingTormentSounds();
if (typeof module !== "undefined") module.exports = TS;
