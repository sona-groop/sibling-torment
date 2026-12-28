// SPDX-License-Identifier: AGPL-3.0-or-later
// Sibling Torment: the pictures, drawn with a small "pen" that the Linux app (Cairo) and the web app
// (canvas) both provide: rect, circle, ring, line, poly, text.
// Pictures are only for sighted players: everything in them is also spoken.
// Copyright (C) 2026 Carol and Josh (jhdrummer3). All drawings are original.
"use strict";
var TDR = (function () {
var WHITE = [1, 1, 1], INK = [0.08, 0.06, 0.1], GOLD = [1, 0.82, 0.1], RED = [0.86, 0.15, 0.2], GREEN = [0.2, 0.7, 0.3], SKIN = [0.95, 0.8, 0.66];
var LOOK = {
  porch: { wall: [0.55, 0.78, 0.95], floor: [0.55, 0.38, 0.22] }, living: { wall: [0.93, 0.86, 0.74], floor: [0.6, 0.4, 0.25] },
  dining: { wall: [0.82, 0.7, 0.62], floor: [0.5, 0.33, 0.2] }, kitchen: { wall: [0.95, 0.95, 0.9], floor: [0.85, 0.85, 0.88] },
  den: { wall: [0.72, 0.55, 0.4], floor: [0.45, 0.25, 0.2] }, office: { wall: [0.8, 0.85, 0.82], floor: [0.35, 0.4, 0.5] },
  library: { wall: [0.45, 0.3, 0.22], floor: [0.5, 0.15, 0.15] }, music: { wall: [0.25, 0.22, 0.4], floor: [0.55, 0.38, 0.25] },
  bathroom: { wall: [0.75, 0.9, 0.95], floor: [0.92, 0.92, 0.95] }, lab: { wall: [0.85, 0.9, 0.85], floor: [0.6, 0.62, 0.65] },
  bedroom: { wall: [0.85, 0.8, 0.92], floor: [0.7, 0.6, 0.75] }, media: { wall: [0.12, 0.1, 0.2], floor: [0.35, 0.1, 0.15] },
  clubhouse: { wall: [0.98, 0.8, 0.9], floor: [0.7, 0.5, 0.35] }, academy: { wall: [0.6, 0.62, 0.58], floor: [0.45, 0.35, 0.25] }
};
var HCOL = { newyear: [GOLD, [0.8, 0.8, 0.85]], valentine: [[0.95, 0.4, 0.6], RED], stpatrick: [GREEN, GOLD], aprilfools: [[1, 0.6, 0.1], [0.4, 0.6, 1]], easter: [[0.75, 0.6, 0.95], [0.6, 0.9, 0.7]],
  mothers: [[1, 0.6, 0.75], [0.95, 0.9, 0.4]], fathers: [[0.2, 0.35, 0.7], [0.6, 0.6, 0.65]], halloween: [[1, 0.5, 0.05], INK], thanksgiving: [[0.8, 0.4, 0.1], [0.75, 0.55, 0.2]], christmas: [RED, GREEN] };
function furniture(p, type, w, h, fy) {
  var s = h / 480, brown = [0.4, 0.25, 0.15], soft = [0.6, 0.3, 0.35];
  switch (type) {
    case "kitchen": p.rect(w * 0.05, fy - 190 * s, 90 * s, 190 * s, [0.85, 0.87, 0.9]); p.rect(w * 0.05 + 95 * s, fy - 190 * s, 90 * s, 190 * s, [0.85, 0.87, 0.9]); p.rect(w * 0.45, fy - 90 * s, 260 * s, 90 * s, [0.75, 0.6, 0.45]); p.rect(w * 0.45 + 20 * s, fy - 96 * s, 60 * s, 8 * s, INK); break;
    case "living": case "den": p.rect(w * 0.35, fy - 80 * s, 300 * s, 70 * s, soft); p.rect(w * 0.35, fy - 120 * s, 300 * s, 45 * s, [0.5, 0.25, 0.3]); p.rect(w * 0.05, fy - 160 * s, 120 * s, 160 * s, [0.6, 0.55, 0.5]); p.rect(w * 0.05 + 25 * s, fy - 90 * s, 70 * s, 90 * s, INK); p.circle(w * 0.05 + 60 * s, fy - 30 * s, 22 * s, [1, 0.5, 0.1]); break;
    case "dining": p.rect(w * 0.2, fy - 90 * s, w * 0.6, 18 * s, brown); for (var i = 0; i < 6; i++) p.rect(w * 0.22 + i * w * 0.1, fy - 120 * s, 14 * s, 120 * s, brown); break;
    case "office": p.rect(w * 0.4, fy - 90 * s, 280 * s, 16 * s, brown); p.rect(w * 0.45, fy - 160 * s, 100 * s, 66 * s, INK); p.rect(w * 0.6, fy - 160 * s, 100 * s, 66 * s, INK); break;
    case "library": for (var j = 0; j < 5; j++) for (var k = 0; k < 18; k++) p.rect(w * 0.04 + k * w * 0.05, 40 * s + j * 60 * s, w * 0.04, 50 * s, [[0.6, 0.15, 0.15], [0.15, 0.3, 0.6], [0.2, 0.5, 0.3], [0.7, 0.6, 0.2]][(j + k) % 4]); break;
    case "music": p.poly([[w * 0.5, fy - 120 * s], [w * 0.5 + 260 * s, fy - 120 * s], [w * 0.5 + 300 * s, fy - 60 * s], [w * 0.5, fy - 60 * s]], INK); for (var m = 0; m < 14; m++) p.rect(w * 0.5 + 10 * s + m * 16 * s, fy - 75 * s, 12 * s, 14 * s, WHITE); break;
    case "bathroom": p.rect(w * 0.55, fy - 70 * s, 260 * s, 70 * s, WHITE); p.rect(w * 0.1, fy - 110 * s, 80 * s, 110 * s, WHITE); p.rect(w * 0.1 + 10 * s, fy - 220 * s, 60 * s, 90 * s, [0.7, 0.85, 0.95]); break;
    case "lab": p.rect(w * 0.3, fy - 90 * s, w * 0.5, 16 * s, [0.3, 0.3, 0.35]); [[0.35, [0.3, 0.8, 0.4]], [0.45, [0.8, 0.3, 0.8]], [0.55, [0.3, 0.5, 0.95]], [0.65, [0.95, 0.6, 0.2]]].forEach(function (b) { p.rect(w * b[0], fy - 140 * s, 30 * s, 50 * s, b[1]); p.rect(w * b[0] + 10 * s, fy - 160 * s, 10 * s, 22 * s, [0.8, 0.85, 0.9]); }); p.circle(w * 0.85, fy - 150 * s, 18 * s, RED); break;
    case "porch": p.rect(0, fy - 150 * s, w, 10 * s, WHITE); for (var q = 0; q < 12; q++) p.rect(q * w / 12, fy - 150 * s, 8 * s, 150 * s, WHITE); p.rect(w * 0.55, fy - 110 * s, 200 * s, 14 * s, brown); p.line(w * 0.56, fy - 230 * s, w * 0.56, fy - 110 * s, [0.5, 0.5, 0.5], 3); p.line(w * 0.55 + 196 * s, fy - 230 * s, w * 0.55 + 196 * s, fy - 110 * s, [0.5, 0.5, 0.5], 3); break;
    case "media": p.rect(w * 0.15, 50 * s, w * 0.7, 170 * s, [0.2, 0.3, 0.6]); p.rect(w * 0.17, 60 * s, w * 0.66, 150 * s, [0.4, 0.7, 0.95]); for (var r = 0; r < 4; r++) p.rect(w * 0.25 + r * w * 0.13, fy - 60 * s, w * 0.1, 60 * s, [0.5, 0.1, 0.15]); p.rect(w * 0.88, fy - 140 * s, 50 * s, 140 * s, RED); p.rect(w * 0.88, fy - 160 * s, 50 * s, 30 * s, [1, 1, 0.8]); break;
    case "clubhouse": for (var c2 = 0; c2 < 10; c2++) p.circle(w * (0.05 + c2 * 0.1), 50 * s + (c2 % 2) * 10 * s, 6 * s, [[1, 0.9, 0.3], [1, 0.5, 0.7], [0.5, 0.8, 1]][c2 % 3]); p.rect(w * 0.3, 90 * s, w * 0.4, 110 * s, [0.15, 0.3, 0.2]); p.text("NO BROTHERS ALLOWED", w * 0.5, 150 * s, 22 * s, WHITE, "center"); p.circle(w * 0.15, fy - 30 * s, 40 * s, [0.6, 0.3, 0.8]); p.circle(w * 0.6, fy - 30 * s, 40 * s, [0.2, 0.7, 0.6]); break;
    case "academy": p.rect(w * 0.3, 80 * s, w * 0.4, 120 * s, [0.1, 0.15, 0.12]); p.text("BIG BROTHER ACADEMY", w * 0.5, 145 * s, 22 * s, WHITE, "center"); p.rect(w * 0.08, fy - 150 * s, 60 * s, 12 * s, [0.5, 0.4, 0.3]); p.poly([[w * 0.08 + 15 * s, fy - 150 * s], [w * 0.08 + 45 * s, fy - 150 * s], [w * 0.08 + 38 * s, fy - 190 * s], [w * 0.08 + 22 * s, fy - 190 * s]], GOLD); break;
    default: p.rect(w * 0.5, fy - 80 * s, 300 * s, 80 * s, [0.95, 0.95, 1]); p.rect(w * 0.5, fy - 130 * s, 40 * s, 130 * s, brown); p.rect(w * 0.5 + 40 * s, fy - 100 * s, 70 * s, 30 * s, WHITE); p.rect(w * 0.1, fy - 150 * s, 100 * s, 150 * s, brown);
  }
}
function decorate(p, hol, w, h) {
  var c = HCOL[hol]; if (!c) return; var s = h / 480;
  for (var i = 0; i < 9; i++) { var x = w * (0.05 + i * 0.11), y = 30 * s + (i % 2) * 18 * s, col = c[i % 2];
    if (hol === "halloween") { p.circle(x, h * 0.86, 16 * s, [1, 0.5, 0.05]); p.rect(x - 2 * s, h * 0.86 - 22 * s, 4 * s, 8 * s, GREEN); p.poly([[x, y], [x - 16 * s, y - 6 * s], [x - 8 * s, y + 6 * s]], INK); p.poly([[x, y], [x + 16 * s, y - 6 * s], [x + 8 * s, y + 6 * s]], INK); }
    else if (hol === "valentine") { p.circle(x - 6 * s, y, 8 * s, col); p.circle(x + 6 * s, y, 8 * s, col); p.poly([[x - 14 * s, y + 2 * s], [x + 14 * s, y + 2 * s], [x, y + 18 * s]], col); }
    else if (hol === "stpatrick") { p.circle(x, y - 7 * s, 7 * s, GREEN); p.circle(x - 7 * s, y + 3 * s, 7 * s, GREEN); p.circle(x + 7 * s, y + 3 * s, 7 * s, GREEN); p.line(x, y + 6 * s, x + 4 * s, y + 18 * s, GREEN, 3); }
    else if (hol === "easter") { p.circle(x, h * 0.9, 10 * s, col); p.circle(x, h * 0.9 - 6 * s, 8 * s, col); p.line(x - 10 * s, y, x + 10 * s, y, c[1], 4); }
    else if (hol === "christmas") { p.circle(x, y, 7 * s, i % 3 ? GOLD : RED); p.line(x - w * 0.055, y - 6 * s, x + w * 0.055, y - 6 * s, GREEN, 5); }
    else if (hol === "newyear") { p.circle(x, y + 10 * s, 14 * s, col); p.line(x, y + 24 * s, x, y + 60 * s, WHITE, 1); }
    else if (hol === "thanksgiving") { p.poly([[x, y - 10 * s], [x + 10 * s, y], [x, y + 10 * s], [x - 10 * s, y]], i % 2 ? [0.8, 0.4, 0.1] : [0.9, 0.7, 0.2]); }
    else { p.poly([[x, y - 10 * s], [x + 12 * s, y + 10 * s], [x - 12 * s, y + 10 * s]], col); }
  }
  if (hol === "christmas") { p.poly([[w * 0.92, h * 0.35], [w * 0.99, h * 0.8], [w * 0.85, h * 0.8]], GREEN); p.circle(w * 0.92, h * 0.34, 7 * s, GOLD); }
}
function person(p, id, x, fy, s, look) {
  var col = { alice: [0.62, 0.36, 0.86], amy: [0.1, 0.68, 0.66], samual: [0.95, 0.55, 0.15], grandma: [0.8, 0.3, 0.45], uncle: [0.25, 0.45, 0.3], mom: [0.2, 0.5, 0.85] }[id] || [0.5, 0.5, 0.5], tall = id === "samual" || id === "uncle" ? 1.15 : 1;
  var hy = fy - 170 * s * tall;
  p.rect(x - 9 * s, fy - 70 * s * tall, 7 * s, 70 * s * tall, [0.2, 0.25, 0.45]); p.rect(x + 2 * s, fy - 70 * s * tall, 7 * s, 70 * s * tall, [0.2, 0.25, 0.45]);
  p.rect(x - 20 * s, hy + 22 * s, 40 * s, 82 * s * tall, col);
  p.circle(x, hy, 22 * s, SKIN);
  if (id === "samual") { p.rect(x - 18 * s, hy - 6 * s, 36 * s, 10 * s, INK); p.line(x + 22 * s, hy + 60 * s, x + 50 * s, fy, WHITE, 4 * s); p.line(x + 46 * s, fy - 14 * s, x + 50 * s, fy, RED, 4 * s); p.rect(x - 22 * s, hy - 24 * s, 44 * s, 10 * s, [0.35, 0.2, 0.1]); }
  else if (id === "grandma" || id === "uncle" || id === "mom") { p.circle(x - 6 * s, hy - 3 * s, 3 * s, INK); p.circle(x + 6 * s, hy - 3 * s, 3 * s, INK); if (id === "mom") { p.rect(x - 24 * s, hy - 22 * s, 48 * s, 14 * s, [0.5, 0.3, 0.15]); p.circle(x - 26 * s, hy + 4 * s, 10 * s, [0.5, 0.3, 0.15]); p.circle(x + 26 * s, hy + 4 * s, 10 * s, [0.5, 0.3, 0.15]); } else if (id === "grandma") { p.circle(x, hy - 22 * s, 14 * s, [0.85, 0.85, 0.9]); p.ring(x - 7 * s, hy - 3 * s, 6 * s, INK, 1.5); p.ring(x + 7 * s, hy - 3 * s, 6 * s, INK, 1.5); } else { p.rect(x - 22 * s, hy - 24 * s, 44 * s, 8 * s, [0.3, 0.3, 0.3]); p.rect(x - 10 * s, hy + 8 * s, 20 * s, 6 * s, [0.35, 0.2, 0.1]); } }
  else { p.circle(x - 6 * s, hy - 3 * s, 3 * s, INK); p.circle(x + 6 * s, hy - 3 * s, 3 * s, INK); p.rect(x - 24 * s, hy - 22 * s, 48 * s, 12 * s, id === "alice" ? [0.85, 0.65, 0.2] : [0.45, 0.25, 0.1]); p.circle(x + (id === "alice" ? 26 : -26) * s, hy - 6 * s, 9 * s, id === "alice" ? [0.85, 0.65, 0.2] : [0.45, 0.25, 0.1]); }
  if (look) { p.ring(x, hy - 50 * s, 12 * s, GOLD, 3); p.circle(x, hy - 50 * s, 5 * s, INK); }
  p.text({ samual: "Samuel", alice: "Alice", amy: "Amy", grandma: "Grandma Rose", uncle: "Uncle Rex", mom: "Mom" }[id] || "", x, fy + 22 * s, 18 * s, WHITE, "center");
}
function bar(p, x, y, w, label, v, c, s) { p.text(label, x, y - 6 * s, 16 * s, WHITE); p.rect(x, y, w, 14 * s, [0.15, 0.15, 0.2]); p.rect(x, y, w * Math.max(0, Math.min(1, v)), 14 * s, c); }
function scene(p, sc, w, h, contrast) {
  if (!sc) return;
  var look = LOOK[sc.type] || LOOK.bedroom, s = h / 480, fy = h * 0.82;
  if (sc.night && !contrast) { var dim = function (c) { return [c[0] * 0.3, c[1] * 0.3, c[2] * 0.45]; }; look = { wall: dim(look.wall), floor: dim(look.floor) }; }
  p.rect(0, 0, w, h, contrast ? [0, 0, 0] : look.wall); p.rect(0, fy, w, h - fy, contrast ? [0.15, 0.15, 0.15] : look.floor);
  if (!contrast) furniture(p, sc.type, w, h, fy);
  decorate(p, sc.holiday, w, h);
  if (sc.night) { p.circle(w * 0.9, h * 0.15, 26 * s, [1, 1, 0.85]); p.circle(w * 0.9 + 10 * s, h * 0.15 - 6 * s, 22 * s, contrast ? [0, 0, 0] : look.wall); }
  var L = sc.live;
  sc.people.forEach(function (pp, i) { person(p, pp.id, w * pp.x, fy, s, L && i > 0 && L.look); });
  p.rect(0, 0, w, 34 * s, [0, 0, 0]); p.text(sc.name, 12 * s, 24 * s, 20 * s, contrast ? [1, 0.87, 0] : WHITE);
  if (!L) return;
  var bx = w * 0.6, by = h * 0.12;
  if (L.lab) { ["Measure", "Stir", "Heat"].forEach(function (n, i) { p.text(n + (L.q[i] !== undefined ? ": " + Math.round(L.q[i] * 100) + "%" : ""), w * 0.05, by + 50 * s + i * 26 * s, 18 * s, i === L.step ? GOLD : WHITE); }); }
  else if (L.need) {
    bar(p, bx, by + 20 * s, w * 0.35, "Suspicion", L.susp, L.susp > 0.75 ? RED : L.susp > 0.5 ? [1, 0.6, 0.1] : GREEN, s);
    bar(p, bx, by + 66 * s, w * 0.35, "Steps: " + L.steps + " of " + L.need, L.steps / L.need, [0.3, 0.6, 1], s);
    if (L.cover) for (var k = 1; k <= 3; k++) p.ring(w * 0.78, fy - 200 * s, 18 * s * k, [1, 1, 1], 2);
    if (L.creak) p.text("Creak!", L.creak < 0 ? w * 0.08 : w * 0.4, fy - 20 * s, 22 * s, RED);
  }
  if (L.meter !== undefined) { bar(p, bx, by + 112 * s, w * 0.35, L.style === "tap" ? "Taps" : L.style === "aim" ? "Beeps" : "Now!", L.meter, GOLD, s); p.line(bx + w * 0.35, by + 106 * s, bx + w * 0.35, by + 130 * s, WHITE, 2); }
}
function canvasPen(ctx) {
  var css = function (c) { return "rgb(" + Math.round(c[0] * 255) + "," + Math.round(c[1] * 255) + "," + Math.round(c[2] * 255) + ")"; };
  return {
    rect: function (x, y, w, h, c) { ctx.fillStyle = css(c); ctx.fillRect(x, y, w, h); },
    circle: function (x, y, r, c) { ctx.fillStyle = css(c); ctx.beginPath(); ctx.arc(x, y, Math.max(0.5, r), 0, 2 * Math.PI); ctx.fill(); },
    ring: function (x, y, r, c, w) { ctx.strokeStyle = css(c); ctx.lineWidth = w || 2; ctx.beginPath(); ctx.arc(x, y, Math.max(0.5, r), 0, 2 * Math.PI); ctx.stroke(); },
    line: function (x1, y1, x2, y2, c, w) { ctx.strokeStyle = css(c); ctx.lineWidth = w || 2; ctx.lineCap = "round"; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); },
    poly: function (pts, c) { ctx.fillStyle = css(c); ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]); ctx.closePath(); ctx.fill(); },
    text: function (s, x, y, size, c, align) { ctx.fillStyle = css(c); ctx.font = "bold " + Math.max(8, size) + "px sans-serif"; ctx.textAlign = align === "center" ? "center" : "left"; ctx.fillText(s, x, y); }
  };
}
return { scene: scene, canvasPen: canvasPen };
})();
if (typeof module !== "undefined") module.exports = TDR;
