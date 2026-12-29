// SPDX-License-Identifier: AGPL-3.0-or-later
// Sibling Torment: the heart of the game. Players and sign-in, the 2000 missions, the lessons, the robots at the door, sleeping, walking through the
// mansion, searching, the science lab, the library, real-time pranks by sound, tease-offs,
// daily goals and saving. The Linux, Windows and Android apps all use this same file, and
// draw its pages the same way: every page is a list of items (see view()).
// Copyright (C) 2026 Carol and Josh (jhdrummer3).
//
// The apps call:
//   TM.newGame(store, platform)  -> G         store is the saved JSON (or null)
//   TM.start(G)                  -> events
//   TM.view(G)                   -> the page: { id, title, lines, items, back, live, scene }
//   TM.act(G, act, value, values)-> events    a button, a choice or a check box
//   TM.key(G, key)               -> events or null (a key the page does not use)
//   TM.tick(G, seconds, busy)    -> events    only while view(G).live; busy: voices still talking
// Events: { sound, pan, vol }  { tone }  { say, who, urgent }  { amb, level }  { music }  { hush }  { quit }
// G.pv changes whenever the page changes. G.dirty is true when the store should be saved.
"use strict";
var TM = (function () {
var D = TMD, VERSION = "2.1.1", NAME = "Sibling Torment", LEVELS = 2000;
var ROOM = {}; D.ROOMS.forEach(function (r) { ROOM[r.id] = r; });
var HOL = {}; D.HOLIDAYS.forEach(function (h) { HOL[h.id] = h; });

function makeRng(seed) {
  var a = (seed >>> 0) || 1;
  var r = function () { a = (a + 0x6D2B79F5) >>> 0; var t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  r.pick = function (l) { return l[Math.floor(r() * l.length)]; };
  r.shuffle = function (l) { l = l.slice(); for (var i = l.length - 1; i > 0; i--) { var j = Math.floor(r() * (i + 1)), x = l[i]; l[i] = l[j]; l[j] = x; } return l; };
  return r;
}
var rng = makeRng((Date.now() & 0x7fffffff) || 7);
function clamp(x, lo, hi) { return Math.max(lo, Math.min(hi, x)); }
function cap(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
function say(t, who, urgent) { return { say: t, who: who || "narrator", urgent: !!urgent }; }
function help(t, urgent) { return { say: t, who: "help", urgent: urgent !== false }; }
function snd(n, pan, vol) { return { sound: n, pan: pan || 0, vol: vol === undefined ? 1 : vol }; }
function list(a) { return a.length <= 1 ? (a[0] || "") : a.slice(0, -1).join(", ") + " and " + a[a.length - 1]; }
function pad(n) { return (n < 10 ? "0" : "") + n; }
function dayOf(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
function hash(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function item(id) { return D.TOOLS[id] || D.RECIPES[id] || mixItem(id) || null; }
// Any two tools mixed in the lab make something new: "the Slime and Spaghetti Tornado".
var MIX_WORDS = ["Surprise", "Explosion", "Supreme", "Tornado", "Special", "Spectacular", "Avalanche", "Deluxe"], MIXES = {};
function mixId(a, c) { return "mix:" + [a, c].sort().join("+"); }
function mixItem(id) {
  if (MIXES[id]) return MIXES[id];
  var m = /^mix:([a-z]+)\+([a-z]+)$/.exec(id || ""); if (!m) return null; var A = D.TOOLS[m[1]], B = D.TOOLS[m[2]]; if (!A || !B) return null;
  var tc = function (t) { return t.split(" ").map(cap).join(" "); };
  var nm = tc(A.short) + " and " + tc(B.short) + " " + MIX_WORDS[hash(id) % MIX_WORDS.length], cats = {};
  A.cats.concat(B.cats, ["lab"]).forEach(function (k) { if (k !== "holiday") cats[k] = 1; });
  return (MIXES[id] = { name: "the " + nm, short: "the " + nm, custom: true, cats: Object.keys(cats), style: A.style, power: Math.round((A.power + B.power) * 0.8), sound: A.sound,
    does: "You unleash the " + nm + ", " + A.short + " and " + B.short + " mixed together in the lab, all over {T}!", sam: B.sam, twin: B.twin, a: m[1], b: m[2] });
}
function itemName(id) { var t = D.TOOLS[id]; return t ? t.short : D.RECIPES[id] ? D.RECIPES[id].name : mixItem(id) ? mixItem(id).short : id; }
function itemFull(id) { var t = D.TOOLS[id]; return t ? t.name : D.RECIPES[id] ? "the " + D.RECIPES[id].name : mixItem(id) ? mixItem(id).name : id; }
var STYLE_WORDS = { timing: "timing: Space at the top of the tone", tap: "tapping: Space, fast", aim: "aiming: arrow keys for the beeps", hold: "holding: hold Space, let go at the ding" };
var CAT_WORDS = { cold: "cold", messy: "messy", tickle: "tickly", sneaky: "sneaky", colorful: "colorful", loud: "loud", food: "food", animal: "animal friends", slime: "slime", liquid: "wet", solid: "solid", imagination: "make-believe" };
function catGoal(cat) { return { food: "something to eat", animal: "help from an animal friend", slime: "slime", liquid: "something wet", solid: "something solid", imagination: "something make-believe" }[cat] || "something " + CAT_WORDS[cat]; }

// ---- Settings and players --------------------------------------------------------------------------------------
var DEFAULTS = { drillTimer: 0, drillSecs: 30, level: "easy", easySet: false, speech: true, speakMenus: null, voicesOn: true, piper: true, voiceKind: "", voices: {}, phoneVoices: {}, voiceRate: 1, rate: 1,
  describe: true, sounds: true, volume: 85, ambience: true, ambVolume: 40, music: true, pictures: true, large: false, contrast: false };
var DIFF = { easy: { name: "Easy: short sneaks, lots of time, a Next step button, and no lessons needed first", susp: 0.35, speed: 0.7, pts: 1 },
  normal: { name: "Normal: earn your license with lessons first", susp: 1, speed: 1, pts: 1 }, hard: { name: "Hard: sharp ears, quick eyes and fast timing", susp: 1.35, speed: 1.15, pts: 1.3 } };
function fillSettings(s) {
  s = s && typeof s === "object" ? s : {};
  for (var k in DEFAULTS) if (!(k in s) || (DEFAULTS[k] !== null && typeof s[k] !== typeof DEFAULTS[k])) s[k] = JSON.parse(JSON.stringify(DEFAULTS[k]));
  if ([0, 15, 30, 60].indexOf(s.drillTimer) < 0) s.drillTimer = 0;
  if ([15, 30, 60].indexOf(s.drillSecs) < 0) s.drillSecs = 30;
  if (!DIFF[s.level]) s.level = "easy";
  // Version 2.1.0 made Easy the usual way to play. Saved games on Normal move to it once; Hard stays.
  if (!s.easySet) { if (s.level === "normal") s.level = "easy"; s.easySet = true; }
  if (["piper", "reader", "system"].indexOf(s.voiceKind) < 0) s.voiceKind = s.piper === false ? "system" : "piper";
  D.ROLES.forEach(function (r) { if (!s.voices[r.id]) s.voices[r.id] = r.voice; });
  return s;
}
function newPlayer(name, pin, as, holiday) {
  return { id: "p" + Date.now().toString(36) + Math.floor(rng() * 1e6).toString(36), name: name, pin: pin || "", as: D.CHARS[as] ? as : "alice", holiday: HOL[holiday] ? holiday : "none",
    unlocked: 1, stars: {}, best: {}, points: 0, bag: {}, known: {}, read: {}, visited: {}, stats: { pranks: 0, teases: 0, made: 0, caught: 0, levels: 0 },
    daily: null, streak: 0, lastAll: "", lv: null, momHoliday: "", lessons: {}, lessonsVersion: 2, videos: [], license: {}, coins: 30, freeUpTo: 0, tutorial: { step: 0, done: false }, quest: null };
}
function fixPlayer(p) {
  if (p.lessonsVersion !== 2) { p.lessons = {}; p.lessonsVersion = 2; }
  if (p.freeUpTo === undefined) p.freeUpTo = p.unlocked > 1 ? p.unlocked : 0;
  if (!p.license) p.license = (p.unlocked > 1 || p.lv || (p.stars && Object.keys(p.stars).length)) ? { twins: "before lessons", samual: "before lessons" } : {};
  var d = newPlayer(p.name || "Player", p.pin, p.as, p.holiday);
  for (var k in d) if (!(k in p) || typeof p[k] !== typeof d[k]) p[k] = d[k];
  if (p.lv && (!ROOM[p.lv.room] || !ROOM[p.lv.tRoom])) p.lv = null;
  p.unlocked = clamp(p.unlocked | 0, 1, LEVELS);
  return p;
}
function newGame(store, plat) {
  store = store && typeof store === "object" ? store : {};
  store.settings = fillSettings(store.settings);
  store.players = store.players && typeof store.players === "object" ? store.players : {};
  for (var id in store.players) store.players[id] = fixPlayer(store.players[id]);
  plat = plat || {};
  if (store.settings.speakMenus === null) store.settings.speakMenus = !!plat.speakMenus;
  return { store: store, S: store.settings, plat: plat, P: null, page: { id: "signin" }, pv: 1, live: null, dirty: false, tease: null };
}
function today(G) { return G.plat.today ? G.plat.today() : dayOf(new Date()); }
function side(P) { return P.as === "samual" ? "samual" : "twins"; }
function holiday(G) { return HOL[(G.P && G.P.holiday) || "none"] || HOL.none; }
function rank(points) { var r = D.RANKS[0][1]; D.RANKS.forEach(function (x) { if (points >= x[0]) r = x[1]; }); return r; }
function nextRank(points) { for (var i = 0; i < D.RANKS.length; i++) if (points < D.RANKS[i][0]) return D.RANKS[i]; return null; }
function totalStars(P) { var n = 0; for (var k in P.stars) n += P.stars[k]; return n; }

// ---- The levels: ten chapters of fifteen ----------------------------------------------------------------------
var PATTERN = ["tool", "tool", "cat", "lab", "tease", "tool", "book", "combo", "cat", "lab", "defend", "score", "bot", "lab", "boss"];
var TOOL_ORDER = ["feather", "whipped", "shaving", "coloring", "water", "ice", "makeup", "shampoo", "mice", "salt", "powder", "alarm", "glitter", "sticky",
  "spider", "googly", "wrap", "whoopee", "kazoo", "string", "pie", "slime", "puppy", "balloon", "bubblewrap", "spaghetti", "frog", "squirtgun", "ducks", "jello", "cat",
  "glowslime", "balloons", "popcorn", "goose", "fizz", "foil", "pudding", "parrot", "bubbleslime", "peanuts", "marshmallows", "hamster", "lemonade", "bugs", "ketchup", "bubbles",
  "sprinkles", "onioncandy", "friend", "ghost", "dragonegg"];
var RECIPE_ORDER = ["rainbowfoam", "arctic", "bluecream", "rainbowice", "colorshampoo", "shampoomice", "saltysundae", "clownkit", "snowpillow", "tickleturbo",
  "glittercard", "spiderparade", "stickydoor", "whoopeedeluxe", "kazooalarm", "foamcannon"];
var ACT_ORDER = ["sleep", "cook", "tv", "music", "nap", "homework", "porch", "snack", "read", "lab", "phone", "games"];
function toolsFor(c) { return TOOL_ORDER.slice(0, Math.min(TOOL_ORDER.length, 6 + 2 * c)); }
function recipesFor(c) { var t = toolsFor(c); return RECIPE_ORDER.filter(function (r) { return t.indexOf(D.RECIPES[r].a) >= 0 && t.indexOf(D.RECIPES[r].b) >= 0; }); }
function catsFor(c) { var seen = {}; toolsFor(c).forEach(function (t) { D.TOOLS[t].cats.forEach(function (k) { if (CAT_WORDS[k]) seen[k] = 1; }); }); return Object.keys(seen); }
function chapterName(c) { var t = D.CHAPTERS.concat(D.THEMES), season = Math.floor(c / t.length) + 1; return t[c % t.length] + (season > 1 ? ", season " + season : ""); }
var CHAPTER_COUNT = Math.ceil(2000 / 15);
function levelDef(n) {
  n = clamp(n | 0, 1, LEVELS);
  var c = Math.floor((n - 1) / 15), k = (n - 1) % 15, r = makeRng(n * 7919 + 101), type = PATTERN[k];
  var tools = toolsFor(c), recipes = recipesFor(c), fresh = tools.slice(-2), goal = { type: type };
  if (type === "tool") goal.tool = n === 1 ? "feather" : n === 2 ? "whipped" : k === 0 ? fresh[0] : k === 1 ? fresh[1] : r.pick(tools);
  else if (type === "cat") goal.cat = r.pick(catsFor(c));
  else if (type === "lab" || type === "book" || type === "boss") {
    var newer = recipes.filter(function (x) { return recipesFor(c - 1).indexOf(x) < 0; });
    goal.recipe = (k === 3 && newer.length) ? newer[0] : (k === 9 && newer.length > 1) ? newer[1] : r.pick(recipes);
    if (type === "book") goal.book = D.BOOKS.filter(function (b) { return b.teaches === goal.recipe; })[0].id;
  } else if (type === "tease") goal.wins = 1;
  else if (type === "combo") goal.count = c >= 5 ? 3 : 2;
  else if (type === "score") goal.pts = 200 + Math.round(400 * Math.min(1, n / 1500));
  var act = ACT_ORDER[(n * 3 + c) % ACT_ORDER.length], night = type === "defend" || (n > 3 && n % 4 === 0);
  if (n === 1) act = "nap";
  if (night) act = "sleep";
  var f = Math.min(1, (n - 1) / 1500);
  return { n: n, chapter: c, part: k + 1, type: type, goal: goal, act: act, night: night, steps: 4 + Math.floor(6 * Math.min(1, (n - 1) / 1200)), alert: 0.85 + 0.8 * f,
    speed: 1 + 0.6 * f, twin: type === "boss" && c >= 1 ? "twins" : (n % 2 ? "alice" : "amy"), title: "Mission " + n + ": " + chapterName(c) + ", part " + (k + 1) };
}
// Easy: the missions stay just as short and gentle all the way to the end, and need no lessons first.
function easy(G) { return G.S.level === "easy"; }
function missionDef(G, n) {
  var d = levelDef(n); if (!easy(G)) return d;
  if (d.goal.count) d.goal.count = 2;
  if (d.goal.pts) d.goal.pts = 200;
  d.steps = 4; d.alert = 0.85; d.speed = 1;
  return d;
}
// What is being played now: a mission, or the part of the Daily Quest you are on.
function curDef(G) {
  var P = G.P, lv = P.lv, d = missionDef(G, lv.n || P.unlocked); if (!lv.quest) return d;
  d.goal = P.quest.parts[P.quest.at]; d.type = d.goal.type; d.title = questTitle(P) + ", part " + (P.quest.at + 1) + " of " + P.quest.parts.length;
  return d;
}
function targetFor(P, def) { return P.as === "samual" ? def.twin : "samual"; }
function T(G) { return D.CHARS[G.P.lv.target]; }
function fill(text, tid) {
  var c = D.CHARS[tid];
  return text.replace(/\{T\}/g, c.name).replace(/\{he\}/g, c.he).replace(/\{his\}/g, c.his).replace(/\{him\}/g, c.him)
    .replace(/\{He\}/g, cap(c.he)).replace(/\{His\}/g, cap(c.his))
    .replace(/\{love\}/g, tid === "samual" ? "I love my little sisters" : "I love my big brother");
}
function actRoom(actId, tid) { var a = D.ACTS[actId]; return a.room === "own" ? D.CHARS[tid].room : a.room; }
function actText(actId, tid) { var a = D.ACTS[actId], c = D.CHARS[tid]; return c.name + " " + (c.both ? a.both : tid === "samual" ? a.sam : a.twin); }
// Where they are, unless the words already say it: "on the porch", "in the kitchen".
function whereText(actId, tid) { var t = actText(actId, tid), r = ROOM[actRoom(actId, tid)], w = r.type === "bedroom" || r.type === "bathroom" ? r.short || r.name : r.name.replace(/^the /, "");
  if (t.toLowerCase().indexOf(w.toLowerCase()) >= 0 || (r.type === "music" && /piano|violin/.test(t))) return t; return (r.type === "porch" ? "On " : "In ") + r.name + ", " + t; }
function actSound(actId, tid) { var a = D.ACTS[actId]; return tid === "samual" ? a.sound : (a.twinSound || a.sound); }
function startLevel(G, n, free) {
  var P = G.P, def = levelDef(n), tid = targetFor(P, def);
  if (free) { tid = P.as === "samual" ? rng.pick(["alice", "amy"]) : "samual"; def = levelDef(Math.max(1, P.unlocked)); def.act = rng.pick(ACT_ORDER); }
  var tRoom = actRoom(def.act, tid);
  var me = D.CHARS[P.as].room;
  P.lv = { n: free ? 0 : def.n, free: !!free, room: me === tRoom ? "living" : me, target: tid, tAct: def.act, tRoom: tRoom, searched: {}, pranks: [], teaseWins: 0,
    read: {}, made: {}, points: 0, caught: 0, moves: 0, night: !!def.night && !free, bought: {}, defended: 0, visitor: null, botSoon: def.type === "bot" && !free };
  G.dirty = true;
  var ev = [{ hush: true }];
  var h = holiday(G);
  if (h.jingle) ev.push({ music: h.jingle });
  ev.push(say((free ? "Free play. No mission, no rules. Prank as much as you like. " : def.title + ". ") + (P.lv.night ? "It's nighttime, and the house is dark and quiet. " : "") + (def.type === "defend" && !free ? "Tonight, " + D.CHARS[tid].name + " plans to prank you in your sleep. " : whereText(def.act, tid) + ". ") + (free ? "" : "Your mission: " + goalText(G) + " " + hintText(G))));
  if (h.mom && (P.momHoliday !== h.id || rng() < 0.3)) { P.momHoliday = h.id; ev.push(say(h.mom, "mom")); ev.push(say(rng.pick(["Of course, there would be pranks anyway.", "They nodded. They smiled. They were already planning.", "Nobody listened. Nobody ever listens."]))); }
  ev.push(say(rng.pick(START_LINES[P.as]), P.as));
  return ev.concat(goRoom(G, P.lv.room, true));
}
var START_LINES = {
  alice: ["I have a plan. I always have a plan.", "Step one: find the stuff. Step two: torment Samuel. Step three: giggle.", "This will be scientifically perfect."],
  amy: ["Oh, this is gonna be so good!", "Samuel won't know what hit him!", "Let's go, let's go, let's go!"],
  samual: ["Time for some big brother payback.", "My sisters think they're sneaky. I can hear them giggling from here.", "Two sisters. One brother. Bring it on."]
};
var CAUGHT_LINES = {
  samual: ["Nice try! I heard you coming a mile away.", "I can hear you breathing. Caught you!", "Your shoes squeak. Busted!", "Ha! You can't sneak up on these ears."],
  twin: ["Samuel! I saw you!", "Busted! Mom! Samuel is pranking me again!", "Don't even think about it, mister!", "I knew you were there! I could see your shadow!"]
};

// ---- Goals --------------------------------------------------------------------------------------------------------
function goalText(G) {
  var lv = G.P.lv; if (lv.free) return "Free play: no mission.";
  var g = curDef(G).goal, t = T(G).name;
  switch (g.type) {
    case "tool": return "Prank " + t + " with " + D.TOOLS[g.tool].name + ".";
    case "cat": return "Prank " + t + " with " + catGoal(g.cat) + ".";
    case "defend": return "Go to bed in your own room, go to sleep, and catch " + t + " sneaking in to prank you.";
    case "bot": return "Answer the door when a robot rings, buy something from it, and prank " + t + " with what you bought.";
    case "lab": return "Make " + D.RECIPES[g.recipe].name + " in the science lab, and prank " + t + " with it.";
    case "book": return "Read the book " + bookById(g.book).title + " in the library, then make what it teaches and prank " + t + " with it.";
    case "tease": return "Win a tease-off against " + t + ".";
    case "combo": return "Pull off " + g.count + " different pranks on " + t + ".";
    case "score": return "Earn " + g.pts + " mischief points in this mission.";
    case "boss": return "The chapter finale! Make " + D.RECIPES[g.recipe].name + " in the lab, pull off two pranks on " + t + " with it as one of them, and win a tease-off.";
  }
  return "";
}
function where(itemId) {
  var out = [];
  D.ROOMS.forEach(function (r) { r.spots.forEach(function (s) { if (s.items.indexOf(itemId) >= 0) out.push(s.name + " in " + r.name); }); });
  return out;
}
function hintText(G) {
  var lv = G.P.lv; if (lv.free) return "";
  var nx = nextStep(G); if (nx) return "Hint: press N in a room, and the game does the next step for you. The next step: " + nx.label + ".";
  var g = curDef(G).goal, P = G.P;
  var have = function (id) { return (P.bag[id] || 0) > 0; };
  var findIt = function (id) { if (have(id)) return "You have " + itemName(id) + " in your bag."; var w = where(id); return "Look for " + itemName(id) + " in " + (w.length ? w[0] : "the house") + "."; };
  if (g.type === "tool") return "Hint: " + findIt(g.tool);
  if (g.type === "cat") { var opts = TOOL_ORDER.filter(function (x) { return D.TOOLS[x].cats.indexOf(g.cat) >= 0; }).map(itemName); return "Hint: for example " + list(opts.slice(0, 4)) + ". " + findIt(TOOL_ORDER.filter(function (x) { return D.TOOLS[x].cats.indexOf(g.cat) >= 0; })[0]); }
  if (g.type === "lab" || g.type === "boss" || g.type === "book") {
    var R = D.RECIPES[g.recipe];
    return "Hint: " + R.name + " is " + itemName(R.a) + " mixed with " + itemName(R.b) + ". " + findIt(R.a) + " " + findIt(R.b) + " The lab is in the basement.";
  }
  if (g.type === "defend") return "Hint: in your bedroom, press Z to go to sleep. Listen for footsteps creeping closer, and press Space when they are right beside your bed. Too early, and they sneak away.";
  if (g.type === "bot") return "Hint: walk around the house until the doorbell rings, then press D to answer the door. Robots sell food, slime and party things for coins. You have " + P.coins + " coins. Job Bot pays coins for jobs.";
  if (g.type === "tease") return "Hint: find " + T(G).name + ", then choose Tease. The best comebacks turn the tease right around.";
  if (g.type === "combo") return "Hint: after each prank, " + T(G).name + " goes somewhere else. Follow, and use a different tool each time.";
  if (g.type === "score") return "Hint: lab creations and sneaky, perfect pranks score the most.";
  return "";
}
function goalProgress(G) {
  var lv = G.P.lv; if (lv.free) return "";
  var g = curDef(G).goal, used = {}; lv.pranks.forEach(function (p) { used[p.item] = 1; });
  if (g.type === "combo") return "Different pranks so far: " + Object.keys(used).length + " of " + g.count + ".";
  if (g.type === "score") return "Points so far: " + lv.points + " of " + g.pts + ".";
  if (g.type === "book") return (lv.read[g.book] ? "You read the book. " : "You have not read the book yet. ") + (used[g.recipe] ? "Done!" : "");
  if (g.type === "boss") return "Lab creation used: " + (used[g.recipe] ? "yes" : "not yet") + ". Pranks: " + lv.pranks.length + " of 2. Tease-off won: " + (lv.teaseWins ? "yes" : "not yet") + ".";
  return goalDone(G) ? "Done!" : "Not done yet.";
}
function goalDone(G) {
  var lv = G.P.lv; if (!lv || lv.free) return false;
  var g = curDef(G).goal, has = function (f) { return lv.pranks.some(f); };
  switch (g.type) {
    case "tool": return has(function (p) { return p.item === g.tool; });
    case "cat": return has(function (p) { return p.cats.indexOf(g.cat) >= 0; });
    case "defend": return lv.defended >= 1;
    case "bot": return has(function (p) { return !!lv.bought[p.item]; });
    case "lab": return has(function (p) { return p.item === g.recipe; });
    case "book": return !!lv.read[g.book] && has(function (p) { return p.item === g.recipe; });
    case "tease": return lv.teaseWins >= g.wins;
    case "combo": var u = {}; lv.pranks.forEach(function (p) { u[p.item] = 1; }); return Object.keys(u).length >= g.count;
    case "score": return lv.points >= g.pts;
    case "boss": return has(function (p) { return p.item === g.recipe; }) && lv.pranks.length >= 2 && lv.teaseWins >= 1;
  }
  return false;
}
function bookById(id) { return D.BOOKS.filter(function (b) { return b.id === id; })[0]; }

// ---- Daily goals ------------------------------------------------------------------------------------------------------
function ensureDaily(G) {
  var P = G.P, d = today(G); if (!P || (P.daily && P.daily.date === d)) return;
  var r = makeRng(hash(d + P.id)), c = Math.floor((P.unlocked - 1) / 15), tool = r.pick(toolsFor(c));
  var pool = [["missions", "Finish 2 missions", 2], ["pranks", "Pull off 3 pranks", 3], ["tool:" + tool, "Prank someone with " + D.TOOLS[tool].name, 1],
    ["lab", "Make 2 things in the science lab", 2], ["tease", "Win a tease-off", 1], ["books", "Read 2 books in the library", 2], ["rooms", "Visit 12 different rooms", 12],
    ["points", "Earn 600 mischief points", 600], ["stealth", "Finish a prank before anyone gets even a little suspicious", 1], ["lesson", "Pass a lesson with " + D.TEACHERS[side(P)].name, 1], ["door", "Buy something from a robot at the front door", 1], ["coins", "Earn 30 coins doing jobs for robots", 30],
    ["defend", "Catch someone sneaking into your room while you sleep", 1]];
  if (P.holiday !== "none") pool.push(["holiday", "Use a holiday surprise from the decorations", 1]);
  P.daily = { date: d, rooms: {}, goals: r.shuffle(pool).slice(0, 3).map(function (x) { return { id: x[0], text: x[1], need: x[2], have: 0, done: false }; }), all: false };
  G.dirty = true;
}
function bump(G, id, amount) {
  ensureDaily(G); var P = G.P, ev = [];
  P.daily.goals.forEach(function (g) {
    if (g.done || g.id !== id) return;
    g.have = Math.min(g.need, g.have + (amount || 1));
    if (g.have >= g.need) { g.done = true; P.points += 100; ev.push(snd("star")); ev.push(say("Daily goal done: " + g.text + ". 100 bonus points!")); }
  });
  if (!P.daily.all && P.daily.goals.every(function (g) { return g.done; })) {
    P.daily.all = true; var y = new Date(); y.setDate(y.getDate() - 1);
    P.streak = P.lastAll === dayOf(y) ? P.streak + 1 : 1; P.lastAll = P.daily.date; P.points += 250;
    ev.push({ music: "win" }); ev.push(say("All three daily goals done! 250 more bonus points. Your streak is " + P.streak + (P.streak === 1 ? " day." : " days in a row.")));
  }
  G.dirty = true;
  return ev;
}
function dailyLines(G) {
  ensureDaily(G); var P = G.P;
  return P.daily.goals.map(function (g, i) { return (i + 1) + ". " + g.text + ": " + (g.done ? "done!" : g.have + " of " + g.need + "."); })
    .concat(["Streak: " + P.streak + (P.streak === 1 ? " day." : " days.") + " Each goal gives 100 points, and all three give 250 more."]);
}

// ---- The Daily Quest: one adventure a day, in three parts, with a reward and a streak ------------------------------------
// A quest never touches the mission you are in: that waits in quest.held while you play, and the quest waits in quest.lv.
var QUEST = { points: 300, coins: 40, week: 100 };
function questTitle(P) { return "The Daily Quest: " + P.quest.name; }
function parkQuest(P) { if (P.lv && P.lv.quest) { P.quest.lv = P.lv; P.lv = P.quest.held || null; P.quest.held = null; } }
function ensureQuest(G) {
  var P = G.P, d = today(G); if (P.quest && (P.quest.date === d || (P.lv && P.lv.quest))) return P.quest;
  var r = makeRng(hash("quest " + d)), old = P.quest || {}, tool = r.pick(TOOL_ORDER), recipe = r.pick(RECIPE_ORDER), book = D.BOOKS.filter(function (b) { return b.teaches === recipe; })[0];
  var first = r.pick([{ type: "tool", tool: tool }, { type: "cat", cat: r.pick(catsFor(99)) }, { type: "combo", count: 2 }]);
  var second = r.pick([{ type: "lab", recipe: recipe }, { type: "book", recipe: recipe, book: book.id }, { type: "tool", tool: r.pick(TOOL_ORDER.filter(function (x) { return x !== tool; })) }]);
  var third = r.pick([{ type: "tease", wins: 1 }, { type: "defend" }]);
  P.quest = { date: d, name: D.QUEST_NAMES[Math.round(Date.parse(d + "T00:00:00Z") / 864e5) % D.QUEST_NAMES.length], parts: [first, second, third], at: 0, done: false, lv: null, held: null, streak: old.streak || 0, last: old.last || "", total: old.total || 0 };
  G.dirty = true; return P.quest;
}
function dayBefore(d) { return new Date(Date.parse(d + "T00:00:00Z") - 864e5).toISOString().slice(0, 10); }
function questStreak(G) { var q = G.P.quest, d = today(G); return q.last === d || q.last === dayBefore(d) ? q.streak : 0; }
function days(n) { return n + (n === 1 ? " day" : " days"); }
function questLabel(G) { var q = G.P.quest; return "Q. Daily Quest, " + q.name + ": " + (q.done ? "done for today" : q.at || q.lv ? "part " + (q.at + 1) + " of 3" : "new today"); }
function questLines(G) {
  var q = G.P.quest, words = function (g) {
    switch (g.type) {
      case "tool": return "do a prank with " + D.TOOLS[g.tool].name; case "cat": return "do a prank with " + catGoal(g.cat); case "combo": return "do " + g.count + " different pranks";
      case "lab": return "make " + D.RECIPES[g.recipe].name + " in the lab, and do a prank with it";
      case "book": return "read " + bookById(g.book).title + ", make " + D.RECIPES[g.recipe].name + ", and do a prank with it";
      case "defend": return "go to sleep, and catch who sneaks in"; }
    return "win a tease-off"; };
  return q.parts.map(function (g, i) { return "Part " + (i + 1) + ": " + words(g) + (i < q.at || q.done ? ". Done!" : i === q.at ? ". This is next." : "."); })
    .concat([q.done ? "You finished today's quest! A new one comes tomorrow." : "Finish all three parts for " + QUEST.points + " mischief points, " + QUEST.coins + " coins and a surprise for your bag. Take your time: the quest keeps your place all day, and your mission waits for you.",
      "Quest streak: " + days(questStreak(G)) + ". Every seventh day in a row gives " + QUEST.week + " more coins. Quests finished: " + q.total + "."]);
}
function startQuest(G) {
  var P = G.P, q = ensureQuest(G); if (q.done) return act(G, "quest");
  if (!(P.lv && P.lv.quest)) { q.held = P.lv; P.lv = q.lv; q.lv = null; }
  var isNew = !P.lv; if (isNew) {
    var tid = targetFor(P, levelDef(hash(q.date) % 2 + 1)), a = makeRng(hash(q.date + "act")).pick(ACT_ORDER), tr = actRoom(a, tid), me = D.CHARS[P.as].room;
    P.lv = { n: 0, free: false, quest: true, room: me === tr ? "living" : me, target: tid, tAct: a, tRoom: tr, searched: {}, pranks: [], teaseWins: 0, read: {}, made: {}, points: 0, caught: 0, moves: 0, night: false, bought: {}, defended: 0, visitor: null, botSoon: false };
  }
  G.dirty = true;
  return [{ hush: true }, say(curDef(G).title + ". " + whereText(P.lv.tAct, P.lv.target) + ". " + goalText(G) + " " + hintText(G))].concat(goRoom(G, P.lv.room, true));
}
// A part is done: on to the next one, or the reward.
function questPart(G) {
  var P = G.P, lv = P.lv, q = P.quest, n = q.at + 1; G.dirty = true;
  if (n < q.parts.length) {
    q.at = n; lv.pranks = []; lv.teaseWins = 0; lv.read = {}; lv.defended = 0; lv.searched = {};
    var ls = ["Part " + n + " of 3 is done!", "Next: " + goalText(G), hintText(G)];
    return { id: "done", title: "Daily Quest: part " + n + " done!", lines: ls, ev: [{ music: "tease_win" }, say(ls.join(" "))] };
  }
  q.streak = q.last === dayBefore(q.date) ? q.streak + 1 : 1; q.last = q.date; q.done = true; q.total++;
  var week = q.streak % 7 === 0, gift = makeRng(hash(q.date + "gift")).pick(D.LESSON_GIFTS), coins = QUEST.coins + (week ? QUEST.week : 0);
  P.points += QUEST.points; P.coins += coins; P.bag[gift] = Math.min(9, (P.bag[gift] || 0) + 1);
  P.lv = q.held || null; q.held = q.lv = null;
  var lines = ["You finished " + q.name + "!", "Plus " + QUEST.points + " mischief points and " + coins + " coins" + (week ? ", with the bonus for seven days in a row" : "") + ". And a surprise for your bag: " + D.TOOLS[gift].name + ".", "Your quest streak is " + days(q.streak) + ". A new quest comes tomorrow."];
  return { id: "questdone", title: "Daily Quest complete!", lines: lines, ev: [{ music: "win" }, snd("stars3"), say("Daily Quest complete! " + lines.join(" "))] };
}
// ---- Pages ---------------------------------------------------------------------------------------------------------------
function go(G, id, extra) { G.page = Object.assign({ id: id }, extra || {}); G.pv++; G.live = null; return []; }
function start(G) {
  var cur = G.store.current && G.store.players[G.store.current];
  if (cur && !cur.pin) { G.P = cur; return home(G, "Welcome back, " + cur.name + "."); }
  return signin(G);
}
function signin(G, note) {
  G.P = null; go(G, "signin", { note: note || "" });
  var n = Object.keys(G.store.players).length;
  return [{ amb: null }, help((note ? note + " " : "") + "Welcome to Sibling Torment! " + (n ? "Who's playing? Choose your name, or make a new player." : "Make a new player to start."))];
}
function home(G, note) {
  var P = G.P; parkQuest(P); ensureQuest(G); ensureDaily(G); go(G, "home", { note: note || "" });
  var h = holiday(G), ev = [{ amb: null }];
  if (h.jingle) ev.push({ music: h.jingle });
  var c = D.CHARS[P.as], lv = P.lv;
  ev.push(help((note ? note + " " : "") + P.name + ", playing as " + c.name + ". " + rank(P.points) + ", " + P.points + " points. " + (tutorialFirst(P) ? "New here? Press T for the tutorial. It shows you how to play, one small step at a time. " : "") + (!licensed(P) && !easy(G) ? licenseLine(P) + " Press 1 for your next lesson." : lv ? "You are in the middle of " + (lv.free ? "free play" : "mission " + lv.n) + ". Press 1 to go back to it." : "Press 1 to play mission " + P.unlocked + ".") + (P.quest.done || tutorialFirst(P) ? "" : " Press Q for today's Daily Quest.")));
  return ev;
}
function view(G) {
  var p = G.page, P = G.P, S = G.S, b = function (label, act, key, main) { return { t: "button", label: label, act: act, key: key || null, main: !!main }; };
  var text = function (s) { return { t: "text", text: s }; };
  switch (p.id) {
    case "signin": {
      var items = Object.keys(G.store.players).map(function (id) { var x = G.store.players[id]; return b("Sign in as " + x.name + ": playing as " + D.CHARS[x.as].name + ", mission " + x.unlocked + (x.pin ? ", with a PIN" : ""), "signin:" + id); });
      items.push(b("Make a new player", "newplayer", null, !items.length));
      if (items.length > 1) items.push(b("Remove a player", "removeplayers"));
      if (G.plat.canQuit) items.push(b("Quit", "quit"));
      return { id: "signin", title: "Sibling Torment: who's playing?", lines: [p.note || "", "Twin sisters Alice and Amy, and their big brother Samuel, live in a mansion. They torment each other every single day. Sign in to play, and your progress is saved for you."].filter(Boolean), items: items };
    }
    case "pin": { var x = G.store.players[p.who];
      return { id: "pin", title: "Sign in as " + x.name, lines: [p.note || "Type your PIN, then press Enter."], items: [{ t: "entry", id: "pin", label: "PIN", secret: true, submit: "pinok" }, b("Sign in", "pinok", null, true), b("Back", "signinpage")], back: "signinpage" }; }
    case "newplayer":
      return { id: "newplayer", title: "New player", lines: [p.note || "Type your name. A PIN is not needed, but with one, nobody else can play as you."],
        items: [{ t: "entry", id: "name", label: "Your name", submit: "create" }, { t: "entry", id: "pin", label: "PIN (you may leave it empty)", secret: true, submit: "create" },
          { t: "choose", label: "Play as", options: [["alice", "Alice, a twin sister"], ["amy", "Amy, the other twin sister"], ["samual", "Samuel, the big brother, who is blind"]], value: p.as || "alice", act: "newas" },
          { t: "choose", label: "Mansion decorations", options: D.HOLIDAYS.map(function (h) { return [h.id, h.name]; }), value: p.holiday || "none", act: "newhol" },
          b("Start playing", "create", null, true), b("Back", "signinpage")], back: "signinpage" };
    case "remove": return { id: "remove", title: "Remove a player", lines: ["Choose who to remove. Their progress is deleted."], items: Object.keys(G.store.players).map(function (id) { return b("Remove " + G.store.players[id].name, "removeask:" + id); }).concat([b("Back", "signinpage")]), back: "signinpage" };
    case "removeask": return { id: "removeask", title: "Remove " + G.store.players[p.who].name + "?", lines: ["All of " + G.store.players[p.who].name + "'s missions, stars and points will be deleted. This cannot be undone."], items: [b("No, keep them", "signinpage", null, true), b("Yes, remove " + G.store.players[p.who].name, "removeyes:" + p.who)], back: "signinpage" };
    case "home": {
      var c = D.CHARS[P.as], lv = P.lv, nr = nextRank(P.points), tut = b("T. Tutorial: learn to play, one small step at a time" + (P.tutorial.done ? ", finished" : ""), "tutorial", "t", tutorialFirst(P));
      return { id: "home", title: P.name + " in Sibling Torment", lines: [p.note || "", "Playing as " + c.name + ". " + rank(P.points) + ": " + P.points + " mischief points" + (nr ? ", " + (nr[0] - P.points) + " to " + nr[1] : "") + ". Stars: " + totalStars(P) + " of " + LEVELS * 3 + ". Missions unlocked: " + P.unlocked + " of " + LEVELS + ". Coins: " + P.coins + ".", licensed(P) || easy(G) ? "" : licenseLine(P)].filter(Boolean),
        items: [tutorialFirst(P) ? tut : null, !licensed(P) && !easy(G) ? b("1. Earn your Tormenting License: " + (lessonsPassed(P) >= 40 ? "take the exam with Mom" : "lesson " + (nextLesson(P) + 1) + " of 40, with " + D.TEACHERS[side(P)].name), lessonsPassed(P) >= 40 ? "exam" : "lesson:" + nextLesson(P), "1", true)
            : lv ? b("1. Back to " + (lv.free ? "free play" : "mission " + lv.n), "resume", "1", true)
            : !missionReady(G, P.unlocked) ? b("1. Learn your next skill: lesson " + (nextLesson(P) + 1) + ", " + D.LESSONS[side(P)][nextLesson(P)].name + ". Then mission " + P.unlocked + ".", "lesson:" + nextLesson(P), "1", true)
            : b("1. Play mission " + P.unlocked + ": " + levelDef(P.unlocked).title.replace(/^Mission \d+: /, ""), "play:" + P.unlocked, "1", true),
          b(questLabel(G), "quest", "q"), tutorialFirst(P) ? null : tut, b("2. Choose a mission", "chapters", "2"),
          { t: "choose", label: "Play as", options: [["alice", "Alice"], ["amy", "Amy"], ["samual", "Samuel"]], value: P.as, act: "as" },
          { t: "choose", label: "Mansion decorations", options: D.HOLIDAYS.map(function (h) { return [h.id, h.name]; }), value: P.holiday, act: "holiday" },
          b("3. Daily goals: " + P.daily.goals.filter(function (g) { return g.done; }).length + " of 3 done", "daily", "3"),
          b("4. Free play: explore the mansion, no mission", "free", "4"), b("5. My bag, creations and recipes", "bag", "5"), b("6. Meet the family", "family", "6"),
          b("7. Settings", "settings", "7"), b("8. Help: how to play", "help", "8"),
          b("9. Lessons with " + D.TEACHERS[side(P)].name + ": " + lessonsPassed(P) + " of 1000 passed" + (licensed(P) ? ", licensed" : ""), "lessons", "9"), b("0. The Media Center: the jukebox, the sound library and prank replays", "media", "0"), b("Sign out", "signout"), G.plat.canQuit ? b("Quit", "quit") : null].filter(Boolean) };
    }
    case "chapters": { var gs = []; for (var gi = 0; gi * 10 < CHAPTER_COUNT; gi++) { var a0 = gi * 150 + 1, a1 = Math.min(LEVELS, (gi + 1) * 150); gs.push(b("Missions " + a0 + " to " + a1 + (a0 > P.unlocked ? ", locked" : ""), "chaptergroup:" + gi, null, P.unlocked >= a0 && P.unlocked <= a1)); }
      return { id: "chapters", title: "Choose a mission", lines: ["2000 missions in " + CHAPTER_COUNT + " chapters of fifteen. Finish a mission to open the next."], items: gs.concat([b("Back", "home")]), back: "home" }; }
    case "chaptergroup": return { id: "chaptergroup", title: "Missions " + (p.g * 150 + 1) + " to " + Math.min(LEVELS, (p.g + 1) * 150), lines: [],
      items: (function () { var out = []; for (var i = p.g * 10; i < Math.min(CHAPTER_COUNT, p.g * 10 + 10); i++) out.push(i); return out; })().map(function (i) { var from = i * 15 + 1, st = 0; for (var n = from; n < Math.min(LEVELS + 1, from + 15); n++) st += P.stars[n] || 0; return b("Chapter " + (i + 1) + ": " + chapterName(i) + ", missions " + from + " to " + Math.min(LEVELS, from + 14) + (from > P.unlocked ? ", locked" : ", " + st + " stars"), "chapter:" + i); }).concat([b("Back", "chapters")]), back: "chapters" };
    case "chapter": { var from = p.ch * 15 + 1, its = [];
      for (var n = from; n < Math.min(LEVELS + 1, from + 15); n++) { var d = missionDef(G, n); its.push(b(n > P.unlocked ? "Mission " + n + ", locked" : "Mission " + n + ", part " + d.part + ": " + shortGoal(d) + ". " + starWords(P.stars[n] || 0), n > P.unlocked ? "locked" : "play:" + n)); }
      return { id: "chapter", title: "Chapter " + (p.ch + 1) + ": " + chapterName(p.ch), lines: [], items: its.concat([b("Back", "chaptergroup:" + Math.floor(p.ch / 10))]), back: "chaptergroup:" + Math.floor(p.ch / 10) }; }
    case "quest": return { id: "quest", title: questTitle(P), lines: questLines(G), items: [P.quest.done ? null : b(P.quest.at || P.quest.lv ? "Keep going: part " + (P.quest.at + 1) + " of 3" : "Start the quest", "queststart", null, true), b("Back", "home", null, P.quest.done)].filter(Boolean), back: "home" };
    case "questdone": return { id: "questdone", title: p.title, lines: p.lines, items: [b(P.lv ? "Go back to where you were" : "Play mission " + P.unlocked, P.lv ? "resume" : "play:" + P.unlocked), b("Home", "home", null, true)], back: "home" };
    case "daily": return { id: "daily", title: "Daily goals for today", lines: dailyLines(G), items: [b("Back", "home", null, true)], back: "home" };
    case "bag": return { id: "bag", title: "My bag", lines: bagLines(P), items: [b("Back", P.lv && p.from === "room" ? "room" : "home", null, true)], back: P.lv && p.from === "room" ? "room" : "home" };
    case "family": return { id: "family", title: "Meet the family", lines: [D.CHARS.alice.about, D.CHARS.amy.about, D.CHARS.samual.about, "Mom, who has given up on asking for one day without pranks.", D.TEACHERS.twins.about, D.TEACHERS.samual.about, "And Wiggins, the butler, who tells the story and has seen everything."], items: [b("Back", "home", null, true)], back: "home" };
    case "help": return { id: "help", title: "How to play Sibling Torment", lines: D.HELP.split("\n\n").concat(soundGuide()), items: [P ? b("T. Tutorial: learn to play, one small step at a time", "tutorial", "t") : null, b("Back", P ? (P.lv && p.from === "room" ? "room" : "home") : "signinpage", null, true)].filter(Boolean), back: P ? (P.lv && p.from === "room" ? "room" : "home") : "signinpage" };
    case "tutorial": return tutorialView(G, b);
    case "settings": return settingsView(G, b);
    case "room": return roomView(G, b, text);
    case "walk": return walkView(G, b);
    case "mission": return { id: "mission", title: P.lv.free ? "Free play" : curDef(G).title, lines: [goalText(G), goalProgress(G), hintText(G), whereText(P.lv.tAct, P.lv.target) + "."].filter(Boolean), items: [b("Back", "room", null, true)], back: "room" };
    case "pick": return pickView(G, b);
    case "lab": return labView(G, b);
    case "mix": return mixView(G, b);
    case "books": return { id: "books", title: "The library's books", lines: [P.as === "samual" ? "Your braille shelf has a copy of every book, and you know where each one is." : "Shelves and shelves of books. These ones look useful."],
      items: D.BOOKS.map(function (bk) { return b(bk.title + ", by " + bk.by + (bk.teaches ? ": a lab recipe" : ": tips") + (P.read[bk.id] ? ", read" : ""), "read:" + bk.id); }).concat([b("Back", "room")]), back: "room" };
    case "book": { var bk = bookById(p.book);
      return { id: "book", title: bk.title, lines: [(P.as === "samual" ? "Your fingers read the braille: " : "") + bk.title + ", by " + bk.by + ".", bk.text || bk.tip, bk.teaches ? "You learned the recipe for " + D.RECIPES[bk.teaches].name + "." : ""].filter(Boolean),
        items: addNext(G, b, [b("Back to the shelves", "books", null, true), b("Back to the library", "room")]), back: "books" }; }
    case "tease": return teaseView(G, b);
    case "elevator": return elevatorView(G, b);
    case "visitor": return P.lv && P.lv.visitor ? visitorView(G, b) : { id: "visitor", title: "The front door", lines: ["Nobody is here."], items: [b("Back", "room", null, true)], back: "room" };
    case "job": case "sleeping": return liveView(G);
    case "caught": return { id: "caught", title: "Caught!", lines: [p.text], items: [b("Talk your way out: a tease-off. Win, and you keep " + itemFull(p.item), "teasecaught", null, true), b("Run away, and drop " + itemFull(p.item), "run")], back: "run" };
    case "done": return { id: "done", title: p.title, lines: p.lines, items: [b("Continue", "afterprank", null, true)], back: "afterprank" };
    case "complete": return { id: "complete", title: p.title, lines: p.lines, items: [p.next && !missionReady(G, p.next) ? b("Next: lesson " + (nextLesson(P) + 1) + " with " + teacher(P).name, "lesson:" + nextLesson(P), null, true) : null,
      p.next && missionReady(G, p.next) ? b("Next: mission " + p.next, "play:" + p.next, null, true) : null, b("Play this mission again", "play:" + p.n), b("Home", "home", null, !p.next)].filter(Boolean), back: "home" };
    case "leave": return { id: "leave", title: "Leave the mission?", lines: ["Your bag stays with you. You can come back to this mission from the home page, right where you left it, or start it again."], items: [b("Go home, and keep my place", "home", null, true), b("Give up this mission", "giveup"), b("Stay", "room")], back: "room" };
    case "prank": case "labwork": case "lesson": return liveView(G);
    case "lessons": return lessonsView(G, b);
    case "quiz": return quizView(G, b);
    case "lessondone": return { id: "lessondone", title: p.title, lines: p.lines, items: [p.exam && p.passed ? b("Home: start tormenting!", "home", null, true) : null, p.examNext ? b("Take the Tormenting Sibling Exam with Mom", "exam", null, true) : null,
      (licensed(P) || easy(G)) && !p.exam && missionReady(G, P.unlocked) && !P.lv ? b("Try it out: play mission " + P.unlocked, "play:" + P.unlocked, null, p.next === undefined) : null, p.next !== undefined ? b("Next: lesson " + (p.next + 1), "lesson:" + p.next, null, true) : null,
      p.exam && !p.passed ? b("Take the exam again", "exam") : null, p.again !== undefined ? b("Try this lesson again", "lesson:" + p.again) : null, b("Back to the lessons", "lessons", null, p.next === undefined && !p.exam)].filter(Boolean), back: "lessons" };
    case "unit": return unitView(G, b);
    case "quizstart": return { id: "quizstart", title: "Questions next", lines: [], items: [b("Start the questions", "quizgo", null, true)], back: "lessons" };
    case "media": return mediaView(G, b);
    case "jukebox": return { id: "jukebox", title: "The jukebox", lines: ["Every tune in the mansion. Choose one to play it."], items: JUKEBOX.map(function (j) { return b(j[1], "tune:" + j[0]); }).concat([b("Back", "media")]), back: "media" };
    case "soundlib": return { id: "soundlib", title: "The sound library", lines: ["Every sound you need to know. Choose one to hear it."], items: D.SOUND_LIBRARY.map(function (x) { return b(x[1], "hear:" + x[0]); }).concat([b("Back", "media")]), back: "media" };
    case "replays": return { id: "replays", title: "Prank replays", lines: [P.videos.length ? "Your latest pranks, newest first. Choose one to watch it again." : "No replays yet. Pull off a prank, and it shows up here."],
      items: P.videos.map(function (v, i) { return b((i + 1) + ". " + D.CHARS[v.as].name + " pranks " + D.CHARS[v.tid].name + " with " + itemName(v.item) + ", " + v.pts + " points", "replay:" + i); }).concat([b("Back", "media")]), back: "media" };
  }
  return { id: "x", title: NAME, lines: [], items: [b("Home", "home")] };
}
// ---- The Media Center ------------------------------------------------------------------------------------------------
var JUKEBOX = D.HOLIDAYS.filter(function (h) { return h.jingle; }).map(function (h) { return [h.jingle, "The " + h.name + " tune"]; }).concat([["win", "The mission complete fanfare"], ["tease_win", "The tease-off winner's tune"], ["lose", "The sad trombone"], ["musicbox", "The music box"]]);
function mediaView(G, b) {
  var P = G.P, from = G.page.from === "room" && P.lv ? "room" : "home";
  return { id: "media", title: "The Media Center", lines: [P.as === "samual" ? "You settle into the soft leather seat. The surround speakers hum, ready." : "The giant screen glows. The popcorn machine pops.", "Everything here is for fun. Nothing gets used up."],
    items: [b("1. The jukebox: every tune in the mansion", "jukebox", "1", true), b("2. The sound library: hear every sound and what it means", "soundlib", "2"), b("3. Prank replays: " + P.videos.length + " saved", "replays", "3"), b("Back", from)], back: from };
}
// ---- The tutorial: how to play, one small step at a time. Nothing in it can be failed ----------------------------------
function tutorialStep(G) { return clamp(G.page.step | 0, 0, D.TUTORIAL.length - 1); }
function tutorialTease(P) { return D.TEASES[side(P) === "twins" ? "atTwin" : "atSam"][0]; }
function tutorialLines(G) { var st = D.TUTORIAL[tutorialStep(G)]; return st.lines.concat(st.tease ? [(side(G.P) === "twins" ? "Samuel" : "Your sister") + " says: " + tutorialTease(G.P).t] : []); }
function tutorialTalk(G) { var i = tutorialStep(G); return say("Step " + (i + 1) + " of " + D.TUTORIAL.length + ". " + D.TUTORIAL[i].title + ". " + tutorialLines(G).join(" ")); }
function tutorialGo(G, i) { go(G, "tutorial", { step: i }); G.P.tutorial.step = i; G.dirty = true; return [{ hush: true }, tutorialTalk(G)]; }
function tutorialView(G, b) {
  var p = G.page, i = tutorialStep(G), st = D.TUTORIAL[i], last = i === D.TUTORIAL.length - 1, items = [], done = !!p.tried;
  if (st.drill) items.push(b(done ? "P. Practice again" : "P. Practice it now", "tutdrill", "p", !done));
  if (st.search) items.push(b("P. Search the toy chest", "tutsearch", "p", !done));
  if (st.tease) { var tz = tutorialTease(G.P); [["ok", tz.ok], ["good", tz.good], ["bad", tz.bad]].forEach(function (o, k) { items.push(b((k + 1) + ". " + o[1], "tuttease:" + o[0], String(k + 1), !done && k === 0)); }); }
  (st.hear || []).forEach(function (h, k) { items.push(b((k + 1) + ". Hear " + h[1], "tuthear:" + k, String(k + 1))); });
  var must = st.drill || st.search || st.tease;
  items.push(last ? b(G.P.lv ? "N. Finish, and go back to your mission" : "N. Finish, and play mission " + G.P.unlocked, "tutdone", "n", true) : b("N. Next step", "tutgo:" + (i + 1), "n", !must || done));
  if (i) items.push(b("B. Back one step", "tutgo:" + (i - 1), "b"));
  items.push(b("R. Read this step to me again", "tutread", "r"), b("Leave the tutorial. Your place is kept", "home"));
  return { id: "tutorial" + i + (done ? "done" : ""), title: "Tutorial, step " + (i + 1) + " of " + D.TUTORIAL.length + ": " + st.title, lines: (p.note ? [p.note] : []).concat(tutorialLines(G)), items: items, back: "home" };
}
// ---- Lessons, the exam and the Tormenting License -------------------------------------------------------------
// Each side (the twins, or Samuel) takes 40 lessons in order, then Mom's Tormenting Sibling Exam. Passing it gives
// that side its Tormenting License, and only then may it play the levels.
var MOM_SAYS = { pass: ["Hm. Good.", "Not bad. Not bad at all.", "Fine. That was good."], fail: ["Hmm. Sloppy.", "That would never fool anyone.", "I've seen better. From your father."] };
function lessonsPassed(P) { var n = 0, l = P.lessons[side(P)] || {}; for (var k in l) if (l[k] >= 0.6) n++; return n; }
function licensed(P) { return !!(P.license && P.license[side(P)]); }
function lessonOpen(P, i) { var l = P.lessons[side(P)] || {}; if (i >= 40 && !licensed(P)) return false; return i === 0 || l[i - 1] >= 0.6; }
var LESSON_COUNT = 1000;
// After the license, a new lesson opens for about every two missions: learn a skill, then try it out.
function lessonsNeeded(n) { return n <= 1 ? 40 : Math.min(LESSON_COUNT, 40 + Math.ceil((n - 1) * 960 / (LEVELS - 1))); }
function missionReady(G, n) { var P = G.P; return easy(G) || licensed(P) && (n <= (P.freeUpTo || 0) || lessonsPassed(P) >= lessonsNeeded(n)); }
function nextLesson(P) { var l = P.lessons[side(P)] || {}; for (var i = 0; i < LESSON_COUNT; i++) if (!(l[i] >= 0.6)) return i; return -1; }
function tutorialFirst(P) { return !P.tutorial.done && P.unlocked === 1 && !P.stats.pranks; }
function lessonsFrom(G) { var P = G.P, te = D.TEACHERS[side(P)]; return G.page.from || (P.lv && P.lv.room === te.room ? "room" : "home"); }
function licenseLine(P) { var n = lessonsPassed(P); return licensed(P) ? "You have your official Tormenting License." : n >= 40 ? "All 40 lessons passed! Now take the Tormenting Sibling Exam with Mom to get your Tormenting License." : "You need your Tormenting License before you may torment anyone: pass all 40 lessons, then Mom's Tormenting Sibling Exam. Lessons passed: " + n + " of 40."; }
function groupRange(g) { return g < 8 ? [g * 5, g * 5 + 5] : [40 + (g - 8) * 20, 40 + (g - 8) * 20 + 20]; }
function groupName(g) { var r = groupRange(g); return g < 8 ? D.UNITS[g].name : "Skills, lessons " + (r[0] + 1) + " to " + r[1]; }
var GROUPS = 8 + 960 / 20;
function lessonsView(G, b) {
  var P = G.P, sd = side(P), te = D.TEACHERS[sd], best = P.lessons[sd] || {}, from = lessonsFrom(G), items = [], nx = nextLesson(P);
  G.page.from = from;
  for (var g = 0; g < GROUPS; g++) {
    var r = groupRange(g), n = 0; for (var i = r[0]; i < r[1]; i++) if (best[i] >= 0.6) n++;
    if (g >= 8 && !lessonOpen(P, r[0]) && !(nx >= r[0] && nx < r[1])) continue;
    items.push(b((g < 8 ? (g + 1) + ". " : "") + groupName(g) + ": " + n + " of " + (r[1] - r[0]) + " passed" + (lessonOpen(P, r[0]) ? "" : ", locked"), "unit:" + g, g < 8 ? String(g + 1) : null, nx >= r[0] && nx < r[1]));
    if (g === 7) items.push(b("9. The Tormenting Sibling Exam with Mom" + (licensed(P) ? ", passed: you have your license" : lessonsPassed(P) >= 40 ? "" : ", opens after the first 40 lessons"), "exam", "9", lessonsPassed(P) >= 40 && !licensed(P)));
  }
  items.push({ t: "choose", label: "Timer for each drill", options: timerOptions(), value: String(G.S.drillTimer), act: "drilltimer" });
  items.push(b("Back", from === "room" ? "room" : "home"));
  return { id: "lessons", title: "Lessons with " + te.name, lines: [te.about, easy(G) && !licensed(P) ? "You are playing on Easy, so lessons are only for fun. You may play missions without them." : licenseLine(P), "There are 1000 lessons. The first 40 lead to Mom's exam and your Tormenting License. After that, a new skill lesson opens for about every two missions: learn it, then try it out on your sibling. Pass a lesson with 60 or more to open the next one.", easy(G) ? "On Easy, every lesson you finish is passed. If an answer is not right, you hear why, and choose again." : "", "Lessons passed: " + lessonsPassed(P) + " of 1000."].filter(Boolean), items: items, back: from === "room" ? "room" : "home" };
}
function unitView(G, b) {
  var P = G.P, sd = side(P), g = G.page.unit, best = P.lessons[sd] || {}, r = groupRange(g), items = [];
  for (var i = r[0]; i < r[1]; i++) { var l = D.LESSONS[sd][i], sc = best[i];
    items.push(b((i - r[0] + 1) + ". Lesson " + (i + 1) + ", " + l.name + (sc === undefined ? (lessonOpen(P, i) ? "" : ", locked") : sc >= 0.6 ? ", passed with " + Math.round(sc * 100) : ", best so far " + Math.round(sc * 100)), "lesson:" + i, i - r[0] < 9 ? String(i - r[0] + 1) : null, i === nextLesson(P))); }
  items.push(b("Back", "lessons"));
  return { id: "unit", title: (g < 8 ? "Unit " + (g + 1) + ": " : "") + groupName(g), lines: [], items: items, back: "lessons" };
}
function teacher(P) { return D.TEACHERS[side(P)]; }
function startLesson(G, i) {
  var P = G.P, sd = side(P), les = D.LESSONS[sd][i]; if (!les) return [];
  if (!lessonOpen(P, i)) return [snd("buzzer"), help(i >= 40 && !licensed(P) ? "Lessons after 40 open once you have your Tormenting License." : "That lesson is locked. Pass lesson " + i + " first.")];
  var te = teacher(P), ev = [{ hush: true }, { amb: ROOM[te.room].amb, level: 0.5 }], from = lessonsFrom(G);
  if (!P.lessons[sd]) ev.push(say(te.hello, te.role));
  ev.push(say("Lesson " + (i + 1) + ". " + les.name + ". " + les.say, te.role));
  if (les.quiz && !les.quiz.after) { startQuiz(G, { lesson: i, from: from }, quizItems(G, les.quiz)); return ev.concat(quizRound(G)); }
  return ev.concat(startDrills(G, { lesson: i, drills: les.drills, from: from }));
}
function startExam(G) {
  var P = G.P, sd = side(P);
  if (lessonsPassed(P) < 40) return [snd("buzzer"), help("The exam opens after all 40 lessons. You have passed " + lessonsPassed(P) + ".")];
  var drills = D.EXAM.drills.map(function (d) { return d.t === "sneak" ? Object.assign({}, d, { mode: sd === "twins" ? "ears" : "eyes" }) : d; });
  return [{ hush: true }, { amb: "amb_clock", level: 0.5 }, snd("tease_start", 0, 0.6), say(D.EXAM.hello[sd], "mom"), say("The Tormenting Sibling Exam. First, eight drills: a sneak, then every kind of prank, then the lab. Then comebacks, and the Prank Rules. You need seventy to pass.")]
    .concat(startDrills(G, { exam: true, drills: drills, from: lessonsFrom(G) }));
}
function startDrills(G, o) {
  var L = { kind: "lesson", lesson: o.lesson, exam: !!o.exam, drills: o.drills, i: -1, qs: [], phase: "intro", t: 0, rng: makeRng((Date.now() & 0x7fffffff) || 9), easy: easy(G) || o.tut !== undefined, tut: o.tut, from: o.from };
  var df = L.easy ? DIFF.easy : DIFF[G.S.level]; L.speed = 1; L.alert = df.susp;
  go(G, "lesson", { from: o.from }); G.live = L;
  return nextDrill(G, L);
}
function quizItems(G, q) {
  var sd = side(G.P), items = [], bank = D.TEASES[sd === "twins" ? "atTwin" : "atSam"], rs = D.rulesFor(sd);
  if (q.teases !== undefined) { var idx = q.exam ? rng.shuffle(bank.map(function (_, k) { return k; })).slice(0, q.teases) : [0, 1, 2].map(function (k) { return (q.from + k) % bank.length; });
    idx.forEach(function (k) { items.push({ kind: "tease", tz: bank[k] }); }); }
  if (q.rules !== undefined) (q.exam ? rng.shuffle(rs).slice(0, q.rules) : rs.slice(q.rules, q.rules + (q.n || 5))).forEach(function (r) { items.push({ kind: "rule", r: r }); });
  return items;
}
function startQuiz(G, o, items) { G.quiz = { lesson: o.lesson, exam: !!o.exam, from: o.from, items: items, round: 0, good: 0, last: "", drillScore: o.drillScore === undefined ? null : o.drillScore }; go(G, "quiz", { from: o.from }); }
function examiner(G) { return G.quiz && G.quiz.exam || (G.live && G.live.exam) ? "mom" : teacher(G.P).role; }
function examinerName(G) { return examiner(G) === "mom" ? "Mom" : teacher(G.P).name; }
function drillInstr(G, L) {
  var d = L.drills[L.i]; if (!d) return "";
  if (d.t === "sneak") return (d.mode === "ears" ? "Sneak " + d.steps + " steps with Up arrow. Move only while he snores. Freeze in the quiet." : "Sneak " + d.steps + " steps with Up arrow. Freeze when you hear the chair creak and the hm.") + (d.creaks ? " Step around squeaky boards with the opposite arrow." : "");
  return (d.name ? d.name + ". " : "") + (d.lr ? INSTR.aimLR : INSTR[d.style]);
}
function nextDrill(G, L) {
  L.i++; var d = L.drills[L.i];
  if (!d) return endDrills(G, L);
  L.phase = "intro"; L.t = 0; L.strike = null; L.d = d;
  var sp = L.speed;   // every drill, in every lesson and at every level, runs at normal speed
  L.left = G.S.drillTimer; L.warned = false;
  if (d.t === "sneak") { Object.assign(L, { mode: d.mode, need: d.steps, done: 0, susp: 0, cover: false, coverAt: 0.5, look: false, lookAt: 2.5, creak: null, creaks: d.creaks || 0, sound: d.mode === "ears" ? "snore" : "chatter", loud: d.mode === "ears" ? (L.easy ? 2.8 : 1.8) : 2.4, speed: sp }); }
  else L.strike = newStrike(d.style, { speed: sp, easy: L.easy, patient: true, rng: L.rng, lr: d.lr, len: d.lr ? 6 : d.len });
  return [say((L.drills.length > 1 ? "Drill " + (L.i + 1) + " of " + L.drills.length + ". " : "") + drillInstr(G, L) + (L.left ? " You have " + L.left + " seconds." : ""), "narrator")];
}
// The drill timer is a choice: off, or 15, 30 or 60 seconds for each drill. It only runs while the drill does.
function timerOptions() { return [["0", "No timer: take as long as you like"], ["60", "60 seconds"], ["30", "30 seconds"], ["15", "15 seconds"]]; }
function setTimer(G, secs) {
  var S = G.S, L = G.live; S.drillTimer = secs; if (secs) S.drillSecs = secs; G.dirty = true;
  if (L && L.kind === "lesson") { L.left = secs; L.warned = false; G.pv++; }
  return [help(secs ? "Timer on: " + secs + " seconds for each drill." : "Timer off. Take as long as you like.")];
}
function drillTimer(G, L, dt) {
  if (!L.left || (L.phase !== "sneak" && L.phase !== "strike")) return [];
  var was = Math.ceil(L.left); L.left = Math.max(0, L.left - dt); var now = Math.ceil(L.left), ev = [];
  if (now === 0) {   // time is up: what you did so far still counts
    var s = L.strike, q = L.phase === "sneak" ? L.done / L.need * (1 - L.susp / 100) : s.style === "tap" ? s.taps / s.need : s.style === "aim" ? s.hits / s.len : 0;
    return [snd("bell_end")].concat(drillDone(G, L, q, "Time is up!"));
  }
  if (now <= 10 && !L.warned) { L.warned = true; if (G.S.drillTimer > 10) ev.push(say("Ten seconds left.", "narrator", true)); }
  if (now < was && now <= 5) ev.push(snd("click", 0, 0.8));
  return ev;
}
function lessonTick(G, L, dt, busy) {
  var tv = drillTimer(G, L, dt); if (L.phase === "between") return tv.length ? tv : lessonTick2(G, L, dt, busy);
  return tv.concat(lessonTick2(G, L, dt, busy));
}
function lessonTick2(G, L, dt, busy) {
  if (L.phase === "intro") { if (!busy && L.t > 0.5) { L.phase = L.d.t === "sneak" ? "sneak" : "strike"; L.t = 0; } return []; }
  if (L.phase === "sneak") { var ev = sneakTick(L, dt); easySusp(L); return L.susp >= 100 ? ev.concat(drillDone(G, L, 0, "They would have caught you!")) : ev; }
  if (L.phase === "strike") { var e2 = strikeTick(L.strike, dt); return L.strike.done ? e2.concat(drillDone(G, L, L.strike.q)) : e2; }
  if (L.phase === "between") { if (!busy && L.t > 0.6) return nextDrill(G, L); return []; }
  if (L.phase === "over") { if (!busy && L.t > 0.8) { var p = L.after; G.live = null;
    if (p.id === "quizstart") { startQuiz(G, p, quizItems(G, p.exam ? Object.assign({ exam: true }, D.EXAM.quiz) : D.LESSONS[side(G.P)][p.lesson].quiz)); return quizRound(G); }
    go(G, p.id, p); return [{ amb: G.P.lv ? ROOM[G.P.lv.room].amb : null, level: 1 }].concat(p.ev || []); } }
  return [];
}
// Easy: nobody is caught in a lesson, and a drill you finish is a drill you pass.
function easySusp(L) { if (L.easy) L.susp = Math.min(L.susp, 90); }
function drillDone(G, L, q, why) {
  if (L.easy && L.tut === undefined) q = Math.max(q, L.exam ? 0.75 : 0.6);
  var who = L.exam ? "mom" : teacher(G.P).role, lines = L.exam ? MOM_SAYS : teacher(G.P);
  L.qs.push(clamp(q, 0, 1)); L.phase = "between"; L.t = 0;
  if (L.tut !== undefined) return [snd("good"), say(q >= 0.6 ? "Well done! You've got it." : "Good try. You can practice again, or just go on. You don't have to be perfect.")];
  return [snd(q >= 0.6 ? "good" : "bad"), say((why ? why + " " : "") + "You scored " + Math.round(q * 100) + ". " + rng.pick(q >= 0.6 ? lines.pass : lines.fail), who)];
}
function lessonKey(G, L, k) {
  if (L.phase === "over") return [];
  if (k === "escape" && L.tut !== undefined) { go(G, "tutorial", { step: L.tut }); return [{ hush: true }, help("Back to the tutorial.")]; }
  if (k === "escape") { G.live = null; go(G, "lessons", { from: L.from }); return [{ hush: true }, help(L.exam ? "You leave the exam. Come back any time." : "You leave the lesson. Come back any time.")]; }
  if (k === "t") return setTimer(G, G.S.drillTimer ? 0 : G.S.drillSecs);
  if (k === "r") return [{ hush: true }, say(drillInstr(G, L), "narrator", true)];
  if (k === "s") return [help((L.tut !== undefined ? "Practice" : L.exam ? "The exam" : "Lesson " + (L.lesson + 1)) + ", drill " + (L.i + 1) + " of " + L.drills.length + ". " + (L.phase === "sneak" ? (L.need - L.done) + " steps to go, " + suspWord(L.susp) + "." : "") + (L.left ? " " + Math.ceil(L.left) + " seconds left." : ""))];
  if (L.phase === "sneak") {
    if (k === "up") { var ev = stepCore(G, L); easySusp(L); if (L.susp >= 100) return ev.concat(drillDone(G, L, 0, "They would have caught you!")); if (L.done >= L.need) return ev.concat(snd("arrive", 0, 0.6), drillDone(G, L, 1 - L.susp / 100)); return ev.concat(maybeCreak(L)); }
    if (k === "left" || k === "right") { var e3 = sideKey(L, k); easySusp(L); return L.susp >= 100 ? e3.concat(drillDone(G, L, 0, "They would have caught you!")) : e3; }
    return [];
  }
  if (L.phase === "strike") { var e4 = strikeKey(L.strike, k); return L.strike.done ? e4.concat(drillDone(G, L, L.strike.q)) : e4; }
  return [];
}
// The drills are over: on to the quiz part, or the result.
function endDrills(G, L) {
  if (L.tut !== undefined) { L.phase = "over"; L.t = 0; L.after = { id: "tutorial", step: L.tut, tried: true }; return []; }
  var avg = L.qs.reduce(function (a, b) { return a + b; }, 0) / Math.max(1, L.qs.length);
  var les = L.exam ? null : D.LESSONS[side(G.P)][L.lesson], q = L.exam ? Object.assign({ exam: true }, D.EXAM.quiz) : les && les.quiz;
  L.phase = "over"; L.t = 0;
  if (q) { L.after = { id: "quizstart", drillScore: avg, lesson: L.lesson, exam: L.exam, from: L.from }; return [say("The drills are done: " + Math.round(avg * 100) + ". Now the questions.", L.exam ? "mom" : teacher(G.P).role)]; }
  var r = lessonResult(G, L.lesson, avg); L.after = r; return r.ev;
}
function lessonResult(G, i, score) {
  var P = G.P, sd = side(P), les = D.LESSONS[sd][i], te = teacher(P), best = P.lessons[sd] = P.lessons[sd] || {}, was = best[i], ev = [], lines = [];
  var passed = score >= 0.6, firstPass = passed && !(was >= 0.6);
  best[i] = Math.max(was || 0, score); G.dirty = true;
  lines.push("You scored " + Math.round(score * 100) + ". " + (passed ? "You passed!" : "You need 60 to pass. Try again!"));
  if (firstPass) {
    var gift = D.LESSON_GIFTS[i % D.LESSON_GIFTS.length]; P.points += 100; P.bag[gift] = Math.min(9, (P.bag[gift] || 0) + 1);
    lines.push("Plus 100 mischief points, and " + te.name + " gives you " + D.TOOLS[gift].name + " for your bag.");
    P.coins += 5; lines.push("And 5 coins.");
    if (i !== 39 && i < LESSON_COUNT - 1) lines.push("Lesson " + (i + 2) + " is open.");
  }
  if (passed) ev = ev.concat(bump(G, "lesson"));
  if (firstPass && i === 39) lines.push("You passed all forty lessons! " + te.name + " hands you a diploma. Now take the Tormenting Sibling Exam with Mom, to get your Tormenting License.");
  ev.unshift({ music: passed ? "tease_win" : null }, say(lines.join(" "), te.role));
    if (passed && (licensed(P) || easy(G)) && P.lv === null && missionReady(G, P.unlocked)) lines.push("Mission " + P.unlocked + " is ready for you.");
  return { id: "lessondone", title: "Lesson " + (i + 1) + ", " + les.name + (passed ? ": passed!" : ": not yet"), lines: lines, again: i, next: passed && i !== 39 && i < LESSON_COUNT - 1 && lessonOpen(P, i + 1) ? i + 1 : undefined, examNext: passed && i === 39 && !licensed(P), ev: ev };
}
function examResult(G, score) {
  var P = G.P, sd = side(P), passed = score >= 0.7, ev = [], lines = ["Your exam score: " + Math.round(score * 100) + ". " + (passed ? "You passed!" : "You need 70.")];
  if (passed) {
    var first = !P.license[sd]; P.license[sd] = today(G); G.dirty = true;
    if (first) { P.points += 500; lines.push("Plus 500 mischief points."); }
    lines.push(D.EXAM.pass[sd]);
    ev.push({ music: "win" }, snd("stars3"), say(lines[0], "narrator"), say(D.EXAM.pass[sd], "mom"), say(sd === "twins" ? "We did it! We're official!" : "Official. Licensed. Look out, sisters.", sd === "twins" ? "alice" : "samual"));
    if (sd === "twins") ev.push(say("Samuel, watch your back!", "amy"));
  } else { lines.push(D.EXAM.fail); ev.push(snd("lose"), say(lines[0] + " " + D.EXAM.fail, "mom")); }
  return { id: "lessondone", title: passed ? "You have your Tormenting License!" : "The exam: not yet", lines: lines, exam: true, passed: passed, ev: ev };
}
function quizRound(G) {
  var x = G.quiz, it = x.items[x.round], who = examiner(G); G.pv++;
  if (it.kind === "tease") { x.cur = { kind: "tease", t: it.tz.t, opts: rng.shuffle([["good", it.tz.good], ["ok", it.tz.ok], ["bad", it.tz.bad]]) }; return [say(it.tz.t, who)]; }
  x.cur = { kind: "rule", r: it.r, t: "Is this okay? " + it.r.q, opts: [["yes", "Yes, that's safe and fun"], ["no", "No, that's not okay"]] };
  return [say(x.cur.t, who)];
}
function quizView(G, b) {
  var x = G.quiz, from = x.exam ? "The exam" : "Lesson " + (x.lesson + 1);
  return { id: x.cur.again ? "quizagain" : "quiz", title: from + ": question " + (x.round + 1) + " of " + x.items.length, lines: [x.last, x.cur.kind === "tease" ? examinerName(G) + " says: " + x.cur.t : examinerName(G) + " asks: " + x.cur.t, x.cur.kind === "tease" ? "Choose the best comeback." : "Choose yes or no."].filter(Boolean),
    items: x.cur.opts.map(function (o, i) { return b((i + 1) + ". " + o[1], "quizpick:" + i, String(i + 1)); }).concat([b("Leave", "lessons")]), back: "lessons" };
}
function quizPick(G, i) {
  var x = G.quiz, o = x.cur.opts[i], who = examiner(G); if (!o) return [];
  var ev = [{ hush: true }];
  // Easy: a wrong answer is never the end. You hear why, that answer goes away, and you choose again.
  if (easy(G)) {
    var tz = x.cur.kind === "tease", wrong = tz ? o[0] === "bad" : (o[0] === "yes") !== x.cur.r.ok;
    if (wrong) {
      x.cur.opts.splice(i, 1); x.cur.again = true; G.pv++;
      x.last = (tz ? "Never just say no. That's the weakest comeback of all." : "Not quite. " + x.cur.r.why) + " Choose again.";
      return ev.concat(snd("shrug"), say(x.last, who));
    }
    if (x.cur.again || o[0] === "ok") x.good += 0.7 - (o[0] === "ok" ? 0 : 1);
  }
  if (x.cur.kind === "tease") {
    ev.push(say(o[1], G.P.as));
    if (o[0] === "good") { x.good++; x.last = "Yes! You turned it right around."; ev.push(snd("crowd_ooh"), say(rng.pick(["Yes! You turned it right around.", "Ooh, that's the one. Right back at them."]), who)); }
    else if (o[0] === "ok") { x.last = "Fine, but it doesn't bite back."; ev.push(snd("shrug"), say("That's fine, but it doesn't bite back. Turn their words around.", who)); }
    else { x.last = "Never just say no!"; ev.push(snd("buzzer"), say("Never just say no. That's the weakest comeback of all.", who)); }
  } else {
    var right = (o[0] === "yes") === x.cur.r.ok;
    if (right) x.good++;
    x.last = (right ? "Right. " : "Not quite. ") + x.cur.r.why;
    ev.push(snd(right ? "good" : "bad"), say(x.last, who));
  }
  x.round++;
  if (x.round < x.items.length) return ev.concat(quizRound(G));
  var qs = x.good / x.items.length, score = x.drillScore === null ? qs : (x.exam ? x.drillScore * 0.6 + qs * 0.4 : (x.drillScore + qs) / 2);
  var r = x.exam ? examResult(G, score) : lessonResult(G, x.lesson, score); G.quiz = null; go(G, "lessondone", r);
  return ev.concat(r.ev);
}
function starWords(n) { return n ? n + (n === 1 ? " star." : " stars.") : "Not done yet."; }
function shortGoal(d) {
  var g = d.goal;
  switch (g.type) {
    case "tool": return "use " + D.TOOLS[g.tool].short; case "cat": return catGoal(g.cat); case "lab": return "make " + D.RECIPES[g.recipe].name;
    case "defend": return "catch them sneaking in while you sleep"; case "bot": return "buy from a door robot, then prank";
    case "book": return "read and make " + D.RECIPES[g.recipe].name; case "tease": return "a tease-off"; case "combo": return g.count + " different pranks";
    case "score": return g.pts + " points"; case "boss": return "the chapter finale";
  }
  return "";
}
function soundGuide() { var g = typeof TS !== "undefined" ? TS.GUIDE : null; if (!g) return []; return ["The sounds: " + Object.keys(g).map(function (k) { return g[k]; }).join("; ") + "."]; }
function bagLines(P) {
  var tools = Object.keys(P.bag).filter(function (k) { return P.bag[k] > 0 && D.TOOLS[k]; }), made = Object.keys(P.bag).filter(function (k) { return P.bag[k] > 0 && D.RECIPES[k]; });
  var known = Object.keys(P.known).filter(function (k) { return D.RECIPES[k]; });
  return [tools.length ? "Tools: " + tools.map(function (k) { return itemName(k) + (P.bag[k] > 1 ? ", " + P.bag[k] : ""); }).join("; ") + "." : "No tools yet. Search the rooms!",
    made.length ? "Lab creations: " + made.map(function (k) { return D.RECIPES[k].name + (P.bag[k] > 1 ? ", " + P.bag[k] : ""); }).join("; ") + "." : "No lab creations yet.",
    known.length ? "Recipes you know: " + known.map(function (k) { var R = D.RECIPES[k]; return R.name + " (" + itemName(R.a) + " and " + itemName(R.b) + ")"; }).join("; ") + "." : "You don't know any recipes yet. The library's books have them, and some rooms give you ideas.",
    "Pranks pulled: " + P.stats.pranks + ". Tease-offs won: " + P.stats.teases + ". Lab creations made: " + P.stats.made + ". Times caught: " + P.stats.caught + "."];
}
function settingsView(G, b) {
  var S = G.S, pl = G.plat, items = [
    { t: "choose", label: "How hard", options: Object.keys(DIFF).map(function (k) { return [k, DIFF[k].name]; }), value: S.level, act: "set:level" },
    { t: "choose", label: "Timer for each drill in the lessons", options: timerOptions(), value: String(S.drillTimer), act: "drilltimer" },
    { t: "check", label: "Characters and the narrator speak", value: S.voicesOn, act: "set:voicesOn" },
    { t: "check", label: "The narrator describes each room you walk into", value: S.describe, act: "set:describe" }];
  items.push({ t: "choose", label: "The characters' voices", options: (pl.piper ? [["piper", "AI voices (Piper), a different voice for each character. Each downloads the first time, about 60 MB."]] : []).concat([["reader", "Your screen reader's voice"], ["system", pl.name === "android" ? "The phone's voices" : "The computer's voices"]]), value: S.voiceKind === "piper" && !pl.piper ? "system" : S.voiceKind, act: "voicekind" });
  if (pl.piperMissing) items.push({ t: "text", text: "The natural AI voices (Piper) are not installed, so your computer's voices are used. Run the Linux installer again to add them." });
  D.ROLES.forEach(function (r) {
    if (pl.piper) items.push({ t: "choose", label: r.name + ": voice", options: D.PIPER_VOICES, value: S.voices[r.id], act: "voice:" + r.id });
    else if (pl.phoneVoices && pl.phoneVoices.length) items.push({ t: "choose", label: r.name + ": voice", options: [["", "The phone's own voice"]].concat(pl.phoneVoices), value: S.phoneVoices[r.id] || "", act: "phonevoice:" + r.id });
  });
  items.push({ t: "choose", label: "How fast the characters talk", options: [["0.85", "Slow"], ["1", "Normal"], ["1.15", "Fast"], ["1.3", "Very fast"]], value: String(S.voiceRate), act: "setn:voiceRate" },
    { t: "check", label: "Sound effects", value: S.sounds, act: "set:sounds" },
    { t: "choose", label: "Sound volume", options: [["50", "Quiet"], ["70", "Medium"], ["85", "Loud"], ["100", "Loudest"]], value: String(S.volume), act: "setn:volume" },
    { t: "check", label: "Room sounds: the fire, the fridge, the crickets", value: S.ambience, act: "set:ambience" },
    { t: "choose", label: "Room sound volume", options: [["20", "Quiet"], ["40", "Medium"], ["60", "Loud"]], value: String(S.ambVolume), act: "setn:ambVolume" },
    { t: "check", label: "Holiday music", value: S.music, act: "set:music" },
    { t: "check", label: "App voice reads help and menus (turn off if your screen reader does)", value: S.speech, act: "set:speech" });
  if (pl.speakMenusOption) items.push({ t: "check", label: "Read buttons aloud as I move", value: S.speakMenus, act: "set:speakMenus" });
  items.push({ t: "check", label: "Show the pictures", value: S.pictures, act: "set:pictures" }, { t: "check", label: "Large text", value: S.large, act: "set:large" },
    { t: "check", label: "High contrast", value: S.contrast, act: "set:contrast" }, b("Back", G.P ? "home" : "signinpage"));
  return { id: "settings", title: "Settings", lines: ["Changes are saved by themselves."], items: items, back: G.P ? "home" : "signinpage" };
}

// ---- Rooms --------------------------------------------------------------------------------------------------------------
function decor(G, room) {
  var h = holiday(G); if (h.id === "none") return "";
  var arr = G.P.as === "samual" ? h.sense : h.sight, i = hash(room.id) % arr.length;
  return cap(h.short) + " decorations: " + arr[i] + ".";
}
function spotsOf(G, room) {
  var sp = room.spots.slice(), h = holiday(G);
  if (h.spot && h.spot.room === room.id) sp.push({ name: h.spot.name, items: [h.spot.item], holiday: true });
  return sp;
}
function peopleLine(G, room) {
  var lv = G.P.lv; if (lv.tRoom !== room.id) return "";
  return actText(lv.tAct, lv.target) + ".";
}
function roomDesc(G, room) { return (G.P.as === "samual" ? room.sense : room.sight); }
function goRoom(G, id, first) {
  var P = G.P, lv = P.lv, room = ROOM[id], from = ROOM[lv.room], ev = [];
  if (!first) {
    lv.moves++;
    ev.push(snd("door", 0, 0.7));
    if (from.floor !== room.floor) ev.push(snd(P.as === "samual" ? "stairs_cane" : "stairs"));
    ev.push(snd((P.as === "samual" ? "cane_" : "step_") + room.step));
  }
  if (!first) ev = ev.concat(doorbell(G));
  lv.room = id; P.visited[id] = 1; ensureDaily(G);
  if (!P.daily.rooms[id]) { P.daily.rooms[id] = 1; ev = ev.concat(bump(G, "rooms")); }
  go(G, "room");
  ev.push({ amb: room.amb, level: 1 });
  var h = holiday(G); if (h.sfx && rng() < 0.5) ev.push(snd(h.sfx, rng() * 1.2 - 0.6, 0.6));
  var words = [cap(room.name) + "."]; if (G.S.describe) { words.push(roomDesc(G, room)); var dc = decor(G, room); if (dc) words.push(dc); }
  var pl = peopleLine(G, room); if (pl) words.push(pl);
  ev.push(say(words.join(" ")));
  G.dirty = true;
  return ev;
}
function roomView(G, b, text) {
  var P = G.P, lv = P.lv, room = ROOM[lv.room], here = lv.tRoom === room.id, t = T(G).name, items = [], spots = spotsOf(G, room);
  if (here) { items.push(b("P. Prank " + t, "pick", "p", true)); items.push(b("T. Tease " + t + ": a tease-off", "teasestart", "t")); }
  if (room.lab) items.push(b("L. Use the lab bench: mix two things", "lab", "l", !here));
  if (room.books) items.push(b("L. Browse the bookshelves", "books", "l", !here));
  if (room.media) items.push(b("L. Use the Media Center: the jukebox, the sound library and prank replays", "mediaroom", "l", !here));
  if (room.school && room.school === side(P)) items.push(b("L. Take a lesson with " + D.TEACHERS[room.school].name, "lessonsroom", "l", !here));
  spots.forEach(function (s, i) { var done = lv.searched[room.id + ":" + i]; items.push(b((i + 1) + ". " + (P.as === "samual" ? "Feel around " : "Search ") + s.name + (done ? ", searched" : ""), "search:" + i, String(i + 1))); });
  if (lv.visitor) items.unshift(b("D. Answer the door: " + bot(lv.visitor.bot).name + " is waiting", "door", "d"));
  if (room.id === D.CHARS[P.as].room) items.push(b("Z. Go to sleep in your bed" + (lv.night ? ". It's nighttime." : ", for a nap"), "sleep", "z", curDef(G).type === "defend" && !lv.free));
  if (!lv.free && easy(G)) addNext(G, b, items);
  items.push(b("W. Walk to another room", "walk", "w", !here && !room.lab && !room.books && !easy(G)), b("B. My bag", "bagroom", "b"), b("M. Mission: " + (lv.free ? "free play" : shortGoal(curDef(G))), "mission", "m"),
    b("Help", "helproom"), b("Leave the mission", "leave"));
  var lines = [lv.night ? "It's nighttime. The house is dark and quiet." : "", roomDesc(G, room), room.school && room.school !== side(P) ? (room.school === "twins" ? "Grandma Rose looks up from her knitting. Only the twins take lessons here, young man. Shoo!" : "Uncle Rex waves at you. Sorry, girls. Only Samuel takes lessons here. Big brother business.") : "", decor(G, room), here ? peopleLine(G, room) : (T(G).name + " is in " + ROOM[lv.tRoom].name + ".")].filter(Boolean);
  return { id: "room", title: cap(room.name) + ", " + D.FLOORS.filter(function (f) { return f.n === room.floor; })[0].name, lines: lines, items: items, back: "leave", scene: scene(G) };
}
// Easy: one button that always does the next thing the mission needs: walk there, search, mix, sneak or tease.
function nextStep(G) {
  var P = G.P, lv = P && P.lv; if (!lv || lv.free || !easy(G)) return null;
  var g = curDef(G).goal, t = T(G).name, used = {}; lv.pranks.forEach(function (p) { used[p.item] = 1; });
  var step = function (label, a) { return { label: label, act: a }; };
  var walk = function (id) { return step("walk to " + ROOM[id].name, "go:" + id); };
  var spot = function (id) {
    var rooms = [ROOM[lv.room]].concat(D.ROOMS);
    for (var i = 0; i < rooms.length; i++) for (var j = 0; j < rooms[i].spots.length; j++) if (rooms[i].spots[j].items.indexOf(id) >= 0) return { room: rooms[i].id, i: j, name: rooms[i].spots[j].name };
    return null;
  };
  var find = function (id) { var s = spot(id); if (!s) return null; return s.room !== lv.room ? walk(s.room) : step("look in " + s.name + ", and find " + itemFull(id), "search:" + s.i); };
  var prank = function (id) { return lv.room !== lv.tRoom ? walk(lv.tRoom) : step("prank " + t + " with " + itemFull(id), "prank:" + id); };
  var tease = function () { return lv.room !== lv.tRoom ? walk(lv.tRoom) : step("tease " + t, "teasestart"); };
  var make = function (r) { var R = D.RECIPES[r];
    return P.bag[r] > 0 ? prank(r) : !(P.bag[R.a] > 0) ? find(R.a) : !(P.bag[R.b] > 0) ? find(R.b) : lv.room !== "lab" ? walk("lab") : step("make " + R.name, "make:" + r); };
  // Any prank that fits: something in the bag, then something in this room, then anything easy to find.
  var any = function (fits) {
    var bag = usable(P).filter(fits); if (bag.length) return prank(bag[0]);
    var all = TOOL_ORDER.filter(function (id) { return fits(id) && spot(id); }), here = all.filter(function (id) { return spot(id).room === lv.room; });
    return all.length ? find(here[0] || all[0]) : null; };
  switch (g.type) {
    case "tool": return P.bag[g.tool] > 0 ? prank(g.tool) : find(g.tool);
    case "cat": return any(function (id) { return item(id).cats.indexOf(g.cat) >= 0; });
    case "lab": return make(g.recipe);
    case "book": return lv.read[g.book] ? make(g.recipe) : lv.room !== "library" ? walk("library") : step("read " + bookById(g.book).title, "read:" + g.book);
    case "tease": return tease();
    case "defend": return lv.room !== D.CHARS[P.as].room ? walk(D.CHARS[P.as].room) : step("go to sleep, and catch them", "sleep");
    case "bot": { var got = Object.keys(lv.bought).filter(function (k) { return P.bag[k] > 0; })[0];
      return got ? prank(got) : lv.visitor ? step("answer the door", "door") : walk(lv.room === "porch" ? "living" : "porch"); }
    case "combo": return any(function (id) { return !used[id]; });
    case "score": return any(function () { return true; });
    case "boss": return !used[g.recipe] ? make(g.recipe) : lv.pranks.length < 2 ? any(function () { return true; }) : tease();
  }
  return null;
}
function addNext(G, b, items) {
  var n = nextStep(G); if (!n) return items;
  items.forEach(function (it) { it.main = false; });
  items.unshift(b("N. Next step: " + n.label, n.act, "n", true));
  return items;
}
function walkView(G, b) {
  var P = G.P, lv = P.lv, here = ROOM[lv.room], floor = G.page.floor === undefined ? here.floor : G.page.floor, items = [];
  D.ROOMS.forEach(function (r) { if (r.floor === floor && r.id !== here.id) items.push(b(cap(r.name) + (lv.tRoom === r.id ? ", " + T(G).name + " is here" : ""), "go:" + r.id, null, lv.tRoom === r.id)); });
  items.unshift(b("E. Take the elevator", "elevator", "e"));
  D.FLOORS.forEach(function (f) { if (f.n !== floor) items.push(b("Take the stairs to " + f.name + (lv.tRoom && ROOM[lv.tRoom].floor === f.n ? ", where " + T(G).name + " is" : ""), "floor:" + f.n)); });
  items.push(b("Stay here", "room"));
  return { id: "walk", title: "Walk: " + D.FLOORS.filter(function (f) { return f.n === floor; })[0].name, lines: [T(G).name + " is in " + ROOM[lv.tRoom].name + "."], items: items, back: "room" };
}
function search(G, i) {
  var P = G.P, lv = P.lv, room = ROOM[lv.room], s = spotsOf(G, room)[i]; if (!s) return [];
  var key = room.id + ":" + i, sam = P.as === "samual", ev = [];
  if (easy(G)) { G.pv++; if (!s.items.some(function (id) { return P.bag[id] > 0; })) delete lv.searched[key]; }
  if (lv.searched[key]) return [snd("rummage", 0, 0.4), say("You already searched " + s.name + ". Things come back for the next mission.")];
  lv.searched[key] = 1; G.dirty = true;
  ev.push(snd(/fridge|freezer|cooler/.test(s.name) ? "fridge_open" : /drawer|cabinet|desk|dresser|chest|case/.test(s.name) ? "drawer" : "rummage"));
  var found = s.items.filter(function (id) { return item(id); });
  var words = [(sam ? "You feel around " : "You search ") + s.name + "."];
  if (found.length) {
    found.forEach(function (id) { P.bag[id] = D.TOOLS[id].keep ? 1 : Math.min(9, (P.bag[id] || 0) + 1); });
    words.push("You found " + list(found.map(function (id) { return D.TOOLS[id].name; })) + "!" + (s.holiday ? " A holiday surprise!" : ""));
    ev.push(snd("found"));
  } else words.push(s.empty || "Nothing useful here.");
  if (s.idea && !P.known[s.idea]) { P.known[s.idea] = 1; var R = D.RECIPES[s.idea]; words.push("And you get an idea! " + cap(itemName(R.a)) + " mixed with " + itemName(R.b) + " in the lab would make " + R.name + "!"); ev.push(snd("idea")); }
  ev.push(say(words.join(" ")));
  return ev;
}

// ---- Choosing a prank -------------------------------------------------------------------------------------------------------
function usable(P) { return Object.keys(P.bag).filter(function (k) { return P.bag[k] > 0 && item(k); }).sort(function (a, b) { return (D.RECIPES[b] ? 1 : 0) - (D.RECIPES[a] ? 1 : 0); }); }
function pickView(G, b) {
  var P = G.P, ids = usable(P), t = T(G).name, its = ids.map(function (id) { var x = item(id); return b(cap(itemName(id)) + (P.bag[id] > 1 ? ", " + P.bag[id] + " in your bag" : "") + ": " + STYLE_WORDS[x.style], "prank:" + id); });
  return { id: "pick", title: "Prank " + t + " with what?", lines: [ids.length ? "Choose what to use. Tools get used up. Animal friends and make-believe never do." : "Your bag is empty! Search the rooms for tools first."], items: its.concat([b("Back", "room", null, !ids.length)]), back: "room" };
}

// ---- The real-time parts: sneaking, and doing it -------------------------------------------------------------------------------
var INSTR = {
  timing: "Listen to the rising tone, and press Space right at the top, when you hear the ding.",
  tap: "When you hear go, press Space as fast as you can, until the bell.",
  aim: "Press the arrow key for each beep: Left arrow for a beep on the left, Right arrow for a beep on the right, and Up arrow for a high beep in the middle.",
  aimLR: "Press Left arrow for a beep on the left, and Right arrow for a beep on the right.",
  hold: "Hold Space down, and let go right when you hear the ding. On a touch screen, press Do it once to start and once to stop."
};
function newStrike(style, o) {
  var s = { style: style, t: 0, q: 0, done: false, pen: 0, speed: o.speed, lr: !!o.lr, min: o.easy ? 0.4 : 0, slack: o.easy ? 1.4 : 0.7, patient: !!o.patient };
  if (style === "timing") { s.T = 1.7 / o.speed; s.win = o.easy ? 1.4 : 0.5 / Math.sqrt(o.speed); s.tone = -1; s.dinged = false; s.wait = 0.4; }
  if (style === "tap") { s.T = 3.2; s.need = Math.round(10 * o.speed); s.taps = 0; s.go = false; s.wait = 0.5; }
  if (style === "aim") { s.len = o.len || Math.min(6, 3 + Math.floor(o.speed * 1.5 - 1)); s.seq = []; for (var i = 0; i < s.len; i++) s.seq.push(o.lr ? (i % 2 ? 1 : -1) : o.rng.pick([-1, 0, 1])); s.i = 0; s.hits = 0; s.cueAt = 0.5; s.win = o.easy ? 3 : 1.5 / o.speed; s.cue = null; }
  if (style === "hold") { s.fill = 1.3 + o.rng() * 0.9; s.holding = false; s.h0 = 0; s.dinged = false; s.tone = -1; }
  return s;
}
function finish(s, q) { s.q = clamp(q, s.min, 1); s.done = true; }
function strikeTick(s, dt) {
  var ev = []; if (s.done) return ev; s.t += dt;
  if (s.style === "timing") {
    var t = s.t - s.wait; if (t < 0) return ev;
    var pos = t / s.T, step = Math.floor(pos * 12);
    if (pos < 1 && step > s.tone) { s.tone = step; ev.push({ tone: pos }); }
    if (pos >= 1 && !s.dinged) { s.dinged = true; ev.push(snd("ding")); }
    if (t > s.T + s.win) { s.pen += 15; finish(s, 0.1); ev.push(snd("miss")); }
  } else if (s.style === "tap") {
    if (!s.go && s.t >= s.wait) { s.go = true; s.t0 = s.t; ev.push(snd("go")); }
    if (s.go && s.t - s.t0 >= s.T) { finish(s, s.taps / s.need); ev.push(snd("bell_end")); }
  } else if (s.style === "aim") {
    if (!s.cue && s.t >= s.cueAt) { s.cue = { dir: s.seq[s.i], at: s.t }; ev.push(snd(s.cue.dir === 0 ? "beep_mid" : "beep", s.cue.dir * 0.9)); }
    if (s.cue && s.t - s.cue.at > s.win) { ev.push(snd("miss")); nextCue(s); }
  } else if (s.style === "hold") {
    if (!s.holding) { if (!s.patient && s.t > (s.min ? 15 : 8)) { finish(s, 0); ev.push(snd("miss")); } return ev; }
    var h = s.t - s.h0, st = Math.floor(h / s.fill * 12);
    if (h < s.fill && st > s.tone) { s.tone = st; ev.push({ tone: h / s.fill }); }
    if (h >= s.fill && !s.dinged) { s.dinged = true; ev.push(snd("ding")); }
    if (h > s.fill + s.slack + 0.2) { s.pen += 10; finish(s, 0.1); ev.push(snd("overflow")); }
  }
  return ev;
}
function nextCue(s) { s.i++; s.cue = null; s.cueAt = s.t + 0.5 / s.speed; if (s.i >= s.len) finish(s, s.hits / s.len); }
function strikeKey(s, k) {
  var ev = []; if (s.done) return ev;
  if (s.style === "timing" && k === "space") {
    var t = s.t - s.wait; if (t < 0) return ev;
    finish(s, t < s.T ? 1 - (s.T - t) / (s.T * 0.5) : 1 - (t - s.T) / s.win * 0.5);
  } else if (s.style === "tap" && k === "space") { if (s.go) { s.taps++; ev.push(snd("tap", rng() * 0.6 - 0.3, 0.7)); } }
  else if (s.style === "aim" && (k === "left" || k === "right" || k === "up")) {
    if (!s.cue) return ev;
    var dir = k === "left" ? -1 : k === "right" ? 1 : 0;
    if (dir === s.cue.dir) { s.hits++; ev.push(snd("good", dir * 0.6)); } else { s.pen += 8; ev.push(snd("bad")); }
    nextCue(s);
  } else if (s.style === "hold") {
    if (k === "space" && !s.holding) { s.holding = true; s.h0 = s.t; ev.push(snd("hold_start", 0, 0.5)); }
    else if ((k === "spaceUp" || k === "space") && s.holding) { var d = Math.abs(s.t - s.h0 - s.fill); finish(s, 1 - d / s.slack); }
  }
  return ev;
}
function quality(q) { return q >= 0.85 ? "Perfect!" : q >= 0.6 ? "Nicely done." : q >= 0.3 ? "Sloppy, but it works." : "Oops. That barely worked."; }

function startPrank(G, id) {
  var P = G.P, lv = P.lv, x = item(id); if (!x || !(P.bag[id] > 0)) return [];
  if (!x.keep) P.bag[id]--; G.dirty = true;
  var tid = lv.target, d = missionDef(G, lv.n || P.unlocked), df = DIFF[G.S.level];
  var L = { kind: "prank", item: id, mode: tid === "samual" ? "ears" : "eyes", phase: "intro", t: 0, need: d.steps, done: 0, susp: 0, alert: d.alert * df.susp * (tid === "twins" ? 1.2 : 1),
    speed: d.speed * df.speed, disguise: !!lv.disguise, cover: false, coverAt: 0.8, look: false, lookAt: 3, creak: null, strike: null, ev: [], said50: false, said75: false, rng: makeRng((Date.now() & 0x7fffffff) || 3), level: d.n, tname: T(G).name, sound: actSound(lv.tAct, tid), loud: D.ACTS[lv.tAct].loud * (easy(G) && tid === "samual" ? 1.5 : 1), easy: easy(G), creaks: d.n >= 3 ? (easy(G) ? 0.15 : 0.3) : 0 };
  if (lv.disguise) { L.alert *= 0.5; lv.disguise = false; }
  go(G, "prank"); G.live = L;
  var ev = [{ hush: true }, { amb: ROOM[lv.room].amb, level: 0.45 }, say(rng.pick(SNEAK_LINES[P.as]), P.as)];
  ev.push(say(sneakInstr(G, L, d.n <= 3)));
  return ev;
}
var SNEAK_LINES = { alice: ["Shh. Tiptoe time.", "Quiet as a mouse. A very sneaky mouse."], amy: ["Shh shh shh. Okay. Okay. Going.", "Sneaky Amy, activate."], samual: ["Cane folded. Ears open. Let's do this.", "They'll never hear me coming."] };
function sneakInstr(G, L, full) {
  var t = T(G).name;
  if (L.mode === "ears") return "Sneak up on " + t + ": " + L.need + " steps. " + (full ? "Samuel has amazing ears. Press Up arrow to step only while he is making noise. When it goes quiet, freeze. If a floorboard creaks on one side, step around it with the opposite arrow. " : "Move while he's noisy, freeze when it's quiet. ") + "Press R to hear this again.";
  return "Sneak up on " + t + ": " + L.need + " steps. " + (full ? "Your sisters can see you. When you hear a chair creak and someone say hm, they are looking around: freeze until they go back to what they were doing. Press Up arrow to step. If a floorboard creaks on one side, step around it with the opposite arrow. " : "Step with Up arrow, and freeze when they look around. ") + "Press R to hear this again.";
}
function suspWord(s) { return s < 25 ? "not suspicious at all" : s < 50 ? "a little suspicious" : s < 75 ? "very suspicious" : "about to catch you"; }
function liveTick(G, dt, busy) {
  var L = G.live; if (!L) return [];
  L.t += dt; var ev = [];
  if (L.kind === "lab") return labTick(G, L, dt, busy);
  if (L.kind === "lesson") return lessonTick(G, L, dt, busy);
  if (L.kind === "job") return jobTick(G, L, dt, busy);
  if (L.kind === "sleep") return sleepTick(G, L, dt, busy);
  if (L.phase === "intro") { if (!busy && L.t > 0.6) { L.phase = "sneak"; L.t = 0; L.coverAt = 0.5; } return ev; }
  if (L.phase === "sneak") return sneakTick(L, dt).concat(checkSusp(G, L));
  if (L.phase === "strikeIntro") { if (!busy && L.t > 0.3) { L.phase = "strike"; L.t = 0; } return ev; }
  if (L.phase === "strike") {
    ev = ev.concat(strikeTick(L.strike, dt));
    if (L.strike.done) ev = ev.concat(prankResult(G, L));
    return ev;
  }
  if (L.phase === "over") { if (!busy && L.t > 1.2) { var p = L.after; G.live = null; go(G, p.id, p); return [{ amb: G.P.lv ? ROOM[G.P.lv.room].amb : null, level: 1 }].concat(p.ev || []); } }
  return ev;
}
// Sneaking, the same for pranks and lessons. ears: move only in the noise. eyes: freeze while they look.
function sneakTick(L, dt) {
  var ev = [];
  if (L.mode === "ears") {
    if (!L.cover && L.t >= L.coverAt) { L.cover = true; L.coverEnd = L.t + L.loud; ev.push(snd(L.sound, 0, 0.9)); }
    if (L.cover && L.t >= L.coverEnd) { L.cover = false; L.coverAt = L.t + (0.9 + L.rng() * 1.5) / L.speed; }
  } else {
    if (L.t >= L.coverAt) { L.coverAt = L.t + L.loud + 0.2; ev.push(snd(L.sound, 0, 0.55)); }
    if (!L.look && L.t >= L.lookAt) { L.look = true; L.lookEnd = L.t + 1.5; ev.push(snd("look", L.rng() * 0.8 - 0.4)); }
    if (L.look && L.t >= L.lookEnd) { L.look = false; L.lookAt = L.t + (2.2 + L.rng() * 3) / L.speed; }
  }
  L.susp = Math.max(0, L.susp - 4 * dt);
  return ev;
}
function stepCore(G, L) {
  var ev = [];
  if (L.creak) { L.creak = null; L.susp += 28 * L.alert; ev.push(snd("creak", 0, 1)); }
  else if (L.mode === "ears") L.susp += L.cover ? 3 : 34 * L.alert;
  else L.susp += L.look ? 40 * L.alert : 3;
  L.done++;
  ev.push(snd(G.P.as === "samual" ? "tiptoe_sam" : "tiptoe", 0, 0.5)); ev.push({ tone: L.done / L.need });
  return ev;
}
function maybeCreak(L) { if (L.creaks && L.done < L.need - 1 && L.rng() < L.creaks) { L.creak = L.rng() < 0.5 ? -1 : 1; return [snd("creak_warn", L.creak * 0.9, 0.7)]; } return []; }
// Left or Right while sneaking: around a squeaky board, or onto it.
function sideKey(L, k) {
  if (L.creak && ((L.creak < 0 && k === "right") || (L.creak > 0 && k === "left"))) { L.creak = null; return [snd("sidestep", k === "left" ? -0.5 : 0.5, 0.6)]; }
  if (L.creak) { L.creak = null; L.susp += 28 * L.alert; return [snd("creak", 0, 1)]; }
  return [snd("sidestep", k === "left" ? -0.5 : 0.5, 0.5)];
}
function checkSusp(G, L) {
  var ev = [], who = L.mode === "ears" ? "samual" : (G.P.lv.target === "twins" ? "alice" : G.P.lv.target);
  if (L.susp >= 50 && !L.said50) { L.said50 = true; ev.push(say(rng.pick(["Hm? Is someone there?", "What was that?", "Hello?"]), who, true)); ev.push(snd("heartbeat", 0, 0.6)); }
  if (L.susp >= 75 && !L.said75) { L.said75 = true; ev.push(say(rng.pick(["I know someone's there.", "I'm warning you!", "Whoever that is, stop right there."]), who, true)); }
  if (L.susp >= 100) ev = ev.concat(caught(G, L));
  return ev;
}
function caught(G, L) {
  var P = G.P, lv = P.lv, tid = lv.target, who = tid === "twins" ? "amy" : tid;
  lv.caught++; P.stats.caught++; G.dirty = true;
  var line = rng.pick(CAUGHT_LINES[tid === "samual" ? "samual" : "twin"]);
  L.phase = "over"; L.t = 0;
  L.after = { id: "caught", item: L.item, text: T(G).name + " caught you! " + T(G).name + " says: " + line };
  var ev = [{ hush: true }, snd("caught"), say(line, who, true)];
  if (rng() < 0.35) ev.push(say("Kids! What is going on in there?", "mom"));
  return ev;
}
function liveKey(G, k) {
  var L = G.live; if (!L) return null;
  if (L.kind === "lesson") return lessonKey(G, L, k);
  if (L.kind === "job") return jobKey(G, L, k);
  if (L.kind === "sleep") return sleepKey(G, L, k);
  if (!G.P.lv || L.phase === "over") return [];
  if (k === "r") return [{ hush: true }, say(L.kind === "lab" ? labInstr(L) : L.phase === "sneak" || L.phase === "intro" ? sneakInstr(G, L, true) : strikeInstr(L), "narrator", true)];
  if (k === "s") return [help(L.kind === "lab" ? "Lab step " + (L.i + 1) + " of 3: " + LAB_STEPS[L.i].name + "." : L.phase === "sneak" || L.phase === "intro" ? (L.need - L.done) + " steps to go. " + T(G).name + " is " + suspWord(L.susp) + "." : "Do it now! " + T(G).name + " is " + suspWord(L.susp) + ".")];
  if (k === "escape") { var it = L.item; G.live = null; if (L.kind === "prank") { if (!item(it).keep) G.P.bag[it] = (G.P.bag[it] || 0) + 1; } else labRefund(G, L); G.dirty = true; go(G, L.kind === "lab" ? "lab" : "room"); return [{ hush: true }, { amb: ROOM[G.P.lv.room].amb, level: 1 }, help(L.kind === "lab" ? "You stop the experiment. Your things are back in your bag." : "You tiptoe away. " + cap(itemFull(it)) + " is back in your bag.")]; }
  if (L.kind === "lab") return labKey(G, L, k);
  if (L.phase === "sneak") {
    if (k === "up") return step(G, L);
    if (k === "left" || k === "right") return sideKey(L, k).concat(checkSusp(G, L));
    return [];
  }
  if (L.phase === "strike") { var ev = strikeKey(L.strike, k); if (L.strike.done) ev = ev.concat(prankResult(G, L)); return ev; }
  return [];
}
function step(G, L) {
  var ev = stepCore(G, L);
  ev = ev.concat(checkSusp(G, L)); if (L.phase !== "sneak") return ev;
  if (L.done >= L.need) {
    L.phase = "strikeIntro"; L.t = 0;
    var x = item(L.item);
    L.strike = newStrike(x.style, { speed: L.speed, easy: L.easy, rng: L.rng });
    ev.push(snd("arrive", 0, 0.6)); ev.push(say("You made it! " + strikeInstr(L), "narrator"));
  } else ev = ev.concat(maybeCreak(L));
  return ev;
}
function strikeInstr(L) { var x = item(L.item); return "Now, " + itemName(L.item) + ". " + INSTR[x.style]; }
function prankResult(G, L) {
  var P = G.P, lv = P.lv, x = item(L.item), tid = lv.target, s = L.strike, df = DIFF[G.S.level];
  L.susp += s.pen; if (L.susp >= 100) return caught(G, L);
  var hol = x.holiday ? 1.3 : 1, stealth = 1 - clamp(L.susp, 0, 100) / 100;
  var pts = Math.round(x.power * (0.5 + s.q) * (1 + 0.5 * stealth) * hol * df.pts);
  var does = (P.as === "samual" && x.doesSam) ? x.doesSam : x.does;
  var ev = [{ hush: true }, snd(x.sound), say(quality(s.q) + " " + fill(does, tid))];
  if (tid === "twins") { ev.push(say(x.twin, "alice")); ev.push(say(rng.pick(["What she said! Samuel!", "Samuel! You are so dead!", "Mom! Samuel pranked us again!"]), "amy")); }
  else ev.push(say(fill(tid === "samual" ? x.sam : x.twin, tid), tid));
  ev.push(snd("laugh_" + (P.as === "samual" ? "sam" : "twin"), 0, 0.8));
  lv.pranks.push({ item: L.item, cats: x.cats, pts: pts, q: s.q, susp: L.susp });
  P.videos.unshift({ as: P.as, tid: tid, item: L.item, pts: pts, does: fill(does, tid), react: tid === "samual" ? x.sam : x.twin, sound: x.sound, day: today(G) }); if (P.videos.length > 12) P.videos.length = 12; lv.points += pts; P.points += pts; P.stats.pranks++; G.dirty = true;
  ev = ev.concat(bump(G, "pranks"), bump(G, "points", pts), bump(G, "tool:" + L.item));
  if (x.holiday) ev = ev.concat(bump(G, "holiday"));
  if (L.susp < 25) ev = ev.concat(bump(G, "stealth"));
  // Off they go, to clean up.
  var acts = ACT_ORDER.filter(function (a) { return actRoom(a, tid) !== lv.tRoom; }), na = rng.pick(acts);
  lv.tAct = na; lv.tRoom = actRoom(na, tid);
  var lines = [quality(s.q) + " " + fill(does, tid), "Plus " + pts + " mischief points. " + (L.susp < 25 ? "Super sneaky!" : ""), T(G).name + " " + (T(G).both ? "storm" : "storms") + " off to " + ROOM[lv.tRoom].name + " to clean up."];
  L.phase = "over"; L.t = 0;
  if (goalDone(G)) L.after = completeLevel(G);
  else L.after = { id: "done", title: "Gotcha! " + pts + " points", lines: lines.concat(lv.free ? [] : [goalProgress(G)]), ev: [say(lines[2])] };
  return ev;
}
function completeLevel(G) {
  if (G.P.lv.quest) return questPart(G);
  var P = G.P, lv = P.lv, n = lv.n, ev = [];
  var qs = lv.pranks.map(function (p) { return p.q; }), avg = qs.length ? qs.reduce(function (a, b) { return a + b; }, 0) / qs.length : 1;
  var stars = 1 + (lv.caught === 0 ? 1 : 0) + (avg >= 0.7 ? 1 : 0), bonus = 100 + 25 * stars;
  P.points += bonus; P.stars[n] = Math.max(P.stars[n] || 0, stars); P.stats.levels++;
  var next = n < LEVELS ? n + 1 : null; if (next) P.unlocked = Math.max(P.unlocked, next);
  P.coins += 15;
  P.lv = null; G.dirty = true;
  ev.push({ music: "win" }, snd("stars" + stars));
  var lines = ["You earned " + stars + (stars === 1 ? " star" : " stars") + ". One for finishing" + (lv.caught === 0 ? ", one for never getting caught" : "") + (avg >= 0.7 ? ", one for pranking really well" : "") + ".",
    "Mission points: " + (lv.points + bonus) + ", with " + bonus + " for finishing. You have " + P.points + " mischief points: " + rank(P.points) + ".",
    "Plus 15 coins. You have " + P.coins + ".",
    next ? (missionReady(G, next) ? "Mission " + next + " is open." : "Mission " + next + " is open, once you learn your next skill: lesson " + (nextLesson(P) + 1) + " with " + teacher(P).name + ".") : "You finished all 2000 missions! You are a true Master of Mischief. Wiggins the butler bows."];
  ev = ev.concat(bump(G, "missions"));
  ev.push(say("Mission " + n + " complete! " + lines[0] + " " + (next ? "" : lines[2])));
  return { id: "complete", title: "Mission " + n + " complete!", lines: lines, n: n, next: next, ev: ev };
}

// ---- The science lab ------------------------------------------------------------------------------------------------
var LAB_STEPS = [{ name: "Measure", style: "hold", say: "Step one: measure. Pour it in." }, { name: "Stir", style: "aim", lr: true, say: "Step two: stir it. Left, right, left, right." }, { name: "Heat", style: "timing", say: "Step three: heat it up!" }];
function labView(G, b) {
  var P = G.P, its = [];
  Object.keys(P.known).forEach(function (r) { var R = D.RECIPES[r]; if (!R) return; var ok = P.bag[R.a] > 0 && P.bag[R.b] > 0;
    its.push(b("Make " + R.name + " from " + itemName(R.a) + " and " + itemName(R.b) + (ok ? "" : ", you need " + list([R.a, R.b].filter(function (x) { return !(P.bag[x] > 0); }).map(itemName))), ok ? "make:" + r : "need:" + r, null, ok && !its.length)); });
  addNext(G, b, its);
  its.push(b("Experiment: mix any two things", "mix"), b("Back", "room"));
  return { id: "lab", title: "The lab bench", lines: [Object.keys(P.known).length ? "Recipes you know are first. Or experiment, and maybe discover something!" : "You don't know any recipes yet. Read books in the library, or experiment."], items: its, back: "room" };
}
function mixView(G, b) {
  var P = G.P, tools = Object.keys(P.bag).filter(function (k) { return P.bag[k] > 0 && D.TOOLS[k] && !D.TOOLS[k].holiday && !D.TOOLS[k].keep; }), opts = tools.map(function (k) { return [k, cap(itemName(k))]; });
  if (tools.length < 2) return { id: "mix", title: "Experiment", lines: ["You need at least two different tools in your bag to experiment. Go search some rooms."], items: [b("Back", "lab", null, true)], back: "lab" };
  var a = tools.indexOf(G.page.a) >= 0 ? G.page.a : tools[0], c = tools.indexOf(G.page.c) >= 0 ? G.page.c : tools[1]; G.page.a = a; G.page.c = c;
  return { id: "mix", title: "Experiment", lines: ["Choose any two things to mix. Anything goes: food, slime, liquids, solids. Known recipes are the strongest, and anything else makes a brand new creation of your own. Both get used up. Animal friends never go in the lab."],
    items: [{ t: "choose", label: "First thing", options: opts, value: a, act: "mixa" }, { t: "choose", label: "Second thing", options: opts, value: c, act: "mixc" }, b("Mix them!", "mixgo", null, true), b("Back", "lab")], back: "lab" };
}
function findRecipe(a, c) { for (var r in D.RECIPES) { var R = D.RECIPES[r]; if ((R.a === a && R.b === c) || (R.a === c && R.b === a)) return r; } return null; }
function startLab(G, r, a, c) {
  var P = G.P; P.bag[a]--; P.bag[c]--; G.dirty = true;
  var L = { kind: "lab", recipe: r, used: [a, c], i: 0, phase: "intro", t: 0, q: [], strike: null, rng: makeRng((Date.now() & 0x7fffffff) || 5), easy: easy(G), speed: DIFF[G.S.level].speed };
  go(G, "labwork"); G.live = L;
  return [{ hush: true }, { amb: "amb_lab", level: 0.5 }, snd("beaker"), say("You put on your safety goggles. " + (P.known[r] ? "Time to make " + D.RECIPES[r].name + "." : "Let's see what happens when you mix " + itemName(a) + " and " + itemName(c) + "!") + " " + LAB_STEPS[0].say + " " + INSTR.hold)];
}
function labInstr(L) { var st = LAB_STEPS[L.i] || LAB_STEPS[2]; return st.say + " " + (st.lr ? INSTR.aimLR : INSTR[st.style]); }
function labRefund(G, L) { L.used.forEach(function (k) { G.P.bag[k] = (G.P.bag[k] || 0) + 1; }); }
function labTick(G, L, dt, busy) {
  var ev = [];
  if (L.phase === "intro") { if (!busy && L.t > 0.4) { var st = LAB_STEPS[L.i]; L.strike = newStrike(st.style, { speed: L.speed, easy: L.easy, rng: L.rng, lr: st.lr, len: 6 }); L.phase = "step"; L.t = 0; } return ev; }
  if (L.phase === "step") { ev = strikeTick(L.strike, dt); if (L.strike.done) ev = ev.concat(labNext(G, L)); return ev; }
  if (L.phase === "over") { if (!busy && L.t > 1.0) { var p = L.after; G.live = null; go(G, p.id, p); return [{ amb: "amb_lab", level: 1 }]; } }
  return ev;
}
function labKey(G, L, k) { if (L.phase !== "step") return []; var ev = strikeKey(L.strike, k); if (L.strike.done) ev = ev.concat(labNext(G, L)); return ev; }
function labNext(G, L) {
  L.q.push(L.strike.q); L.i++;
  var ev = [snd(["pour", "stir", "bubble"][L.i - 1] || "bubble", 0, 0.8)];
  if (L.i < 3) { L.phase = "intro"; L.t = 0; ev.push(say(quality(L.strike.q) + " " + labInstr(L))); return ev; }
  var P = G.P, avg = (L.q[0] + L.q[1] + L.q[2]) / 3, r = L.recipe, R = D.RECIPES[r] || item(r);
  L.phase = "over"; L.t = 0;
  if (avg >= 0.4) {
    var discovered = !P.known[r]; if (D.RECIPES[r]) P.known[r] = 1; P.bag[r] = Math.min(9, (P.bag[r] || 0) + 1); P.stats.made++; if (P.lv) P.lv.made[r] = 1; G.dirty = true;
    ev.push(snd("lab_success"), say((R.custom ? "A brand new creation! " : discovered ? "A discovery! " : "It worked! ") + "You made " + R.name + "! It's in your bag. " + (P.as === "samual" ? "Ha ha! Big brother science." : "Mwa ha ha ha!")));
    ev = ev.concat(bump(G, "lab"));
    L.after = { id: "lab" };
  } else {
    ev.push(snd("fizzle"), say("Fizzle! It turned into gray goo that smells like old socks. Your steps were too sloppy. Find more " + itemName(R.a) + " and " + itemName(R.b) + " and try again."));
    L.after = { id: "lab" };
  }
  return ev;
}
function liveView(G) {
  var L = G.live, b = function (label, act) { return { t: "button", label: label, act: act }; };
  if (!L) return { id: "x", title: NAME, lines: [], items: [b("Home", "home")] };
  if (L.kind === "job") return { id: "job", title: "Job: " + L.job[0], lines: ["Listen to the robot, and use the keys it asks for."], items: [b("Space: do it", "key:space"), b("Left arrow", "key:left"), b("Right arrow", "key:right"), b("Up arrow", "key:up"), b("R: repeat", "key:r"), b("Stop (Escape)", "key:escape")], live: true, back: "key:escape", scene: scene(G) };
  if (L.kind === "sleep") return { id: "sleeping", title: "Asleep in your bed", lines: ["Listen. When someone creeps right up to your bed, wake up and catch them."], items: [b("Space: wake up and catch them!", "key:space"), b("R: repeat", "key:r"), b("S: what do I hear?", "key:s"), b("Get up (Escape)", "key:escape")], live: true, back: "key:escape", scene: scene(G) };
  if (L.kind === "lesson") return { id: "lesson", title: L.tut !== undefined ? "Practice: " + D.TUTORIAL[L.tut].title : L.exam ? "The Tormenting Sibling Exam" : "Lesson " + (L.lesson + 1) + ": " + D.LESSONS[side(G.P)][L.lesson].name, lines: [L.tut !== undefined ? drillInstr(G, L) : "Listen to " + (L.exam ? "Mom" : teacher(G.P).name) + " and Wiggins, and use the keys they ask for."],
    items: [b("Up arrow: step forward", "key:up"), b("Left arrow", "key:left"), b("Right arrow", "key:right"), b("Space: do it", "key:space"), b("R: repeat", "key:r"), b("S: status", "key:s"), b("T: timer for each drill, " + (G.S.drillTimer ? "on, " + G.S.drillTimer + " seconds" : "off"), "key:t"), b(L.tut !== undefined ? "Stop practicing (Escape)" : "Leave the lesson (Escape)", "key:escape")], live: true, back: "key:escape", scene: scene(G) };
  var items = L.kind === "lab" ? [b("Space: do it", "key:space"), b("Left arrow", "key:left"), b("Right arrow", "key:right"), b("R: repeat", "key:r"), b("S: status", "key:s"), b("Stop (Escape)", "key:escape")]
    : [b("Up arrow: step forward", "key:up"), b("Left arrow: step around left", "key:left"), b("Right arrow: step around right", "key:right"), b("Space: do it", "key:space"), b("R: repeat", "key:r"), b("S: status", "key:s"), b("Sneak away (Escape)", "key:escape")];
  return { id: G.page.id, title: L.kind === "lab" ? "The lab: " + (G.P.known[L.recipe] ? D.RECIPES[L.recipe].name : "an experiment") : "Pranking " + L.tname + " with " + itemName(L.item), lines: [L.kind === "lab" ? "Listen to Wiggins, and use the keys he asks for." : "Listen, sneak, then do it."], items: items, live: true, back: "key:escape", scene: scene(G) };
}


// ---- The elevator: a talking elevator on every floor, with braille buttons -----------------------------------------
var FLOOR_ABOUT = { "-1": "the basement: the science lab and the Big Brother Academy", "0": "the ground floor: the porch, the kitchen, the Media Center and more",
  "1": "the second floor: bedrooms 1 to 10, with their bathrooms", "2": "the third floor: bedrooms 11 to 20, and the Twins' Secret Clubhouse" };
var FLOOR_SAY = { "-1": "Basement.", "0": "Ground floor.", "1": "Second floor.", "2": "Third floor." };
function elevatorView(G, b) {
  var P = G.P, here = G.page.floor, items = [];
  D.FLOORS.forEach(function (f) { if (f.n !== here) items.push(b(cap(FLOOR_ABOUT[f.n]), "ride:" + f.n, null, items.length === 0)); });
  items.push(b("Get out here", "walk"));
  return { id: "elevator", title: "The elevator", lines: [P.as === "samual" ? "Every button has braille beside it, and the elevator says each floor out loud." : "A shiny elevator with a button for every floor. It talks.", "You are on " + D.FLOORS.filter(function (f) { return f.n === here; })[0].name + "."], items: items, back: "walk" };
}
function ride(G, to) {
  var P = G.P, from = G.page.floor === undefined ? ROOM[P.lv.room].floor : G.page.floor;
  go(G, "walk", { floor: to });
  return [snd("elevator_doors", 0, 0.7), say(to > from ? "Going up." : "Going down.", "elevator"), snd("elevator_hum", 0, 0.6), snd("ding", 0, 0.6), say(FLOOR_SAY[to] + " Doors opening.", "elevator"),
    help((P.as === "samual" ? "You find the braille button and press it. " : "") + "The doors open on " + FLOOR_ABOUT[to] + ". Where to?")];
}
// ---- Robots at the front door: food, jobs and services -------------------------------------------------------------
function bot(id) { return D.BOTS.filter(function (x) { return x.id === id; })[0]; }
function doorbell(G) {
  var lv = G.P.lv, ev = [];
  if (lv.visitor) { if (--lv.visitor.left <= 0) { ev.push(snd("robot", 0.6, 0.4), say(cap(bot(lv.visitor.bot).name) + " rolls away down the street.")); lv.visitor = null; } return ev; }
  if (lv.botSoon || easyBot(G) || (lv.moves > 2 && rng() < 0.12)) {
    var pool = lv.botSoon || easyBot(G) ? D.BOTS.filter(function (x) { return x.sells; }) : D.BOTS, bt = rng.pick(pool);
    lv.visitor = { bot: bt.id, left: 8 }; lv.botSoon = false;
    ev.push(snd("doorbell"), say("Ding dong! There's a robot at the front door: " + bt.name + ". Press D to answer the door."));
  }
  return ev;
}
function answerDoor(G) {
  var P = G.P, lv = P.lv; if (!lv.visitor) return [help("Nobody is at the door right now.")];
  var bt = bot(lv.visitor.bot), ev = [];
  if (lv.room !== "porch") { ev.push(snd(P.as === "samual" ? "cane_wood" : "step_wood"), snd("door", 0, 0.7)); lv.room = "porch"; lv.moves++; }
  go(G, "visitor");
  return ev.concat([{ amb: "amb_porch", level: 0.7 }, snd("robot"), say(bt.hello, "robot")]);
}
// On Easy, in a "buy from a robot" mission, a robot always comes, and takes whatever coins you have.
function botMission(G) { var lv = G.P.lv; return easy(G) && !lv.free && curDef(G).type === "bot"; }
function easyBot(G) { var P = G.P; return botMission(G) && !Object.keys(P.lv.bought).some(function (k) { return P.bag[k] > 0; }); }
function price(G, x) { return botMission(G) ? Math.min(x[1], G.P.coins) : x[1]; }
function visitorView(G, b) {
  var P = G.P, bt = bot(P.lv.visitor.bot), items = [];
  (bt.sells || []).forEach(function (x, i) { var t = D.TOOLS[x[0]]; items.push(b("Buy " + t.name + " for " + price(G, x) + " coins", "buy:" + i, null, !items.length)); });
  (bt.jobs || []).forEach(function (x, i) { items.push(b("Job: " + x[0] + ". Pays up to " + x[2] + " coins", "job:" + i, null, !items.length)); });
  (bt.services || []).forEach(function (x, i) { items.push(b(x[1] + (x[2] ? ", " + x[2] + " coins" : ", free"), "serv:" + i, null, !items.length)); });
  var got = botMission(G) && !easyBot(G);   // Easy: you have what you need, so the next thing is to go
  if (got) { items.forEach(function (it) { it.main = false; }); items.unshift(b("N. Next step: say goodbye, and go and prank " + T(G).name, "goodbye", "n", true)); }
  else items.push(b("Say goodbye", "goodbye"));
  return { id: got ? "visitorgot" : "visitor", title: cap(bt.name) + " at the front door", lines: [bt.hello, "You have " + P.coins + " coins."], items: items, back: "goodbye" };
}
function buy(G, i) {
  var P = G.P, bt = bot(P.lv.visitor.bot), x = (bt.sells || [])[i]; if (!x) return [];
  if (P.coins < price(G, x)) return [snd("buzzer"), say("Insufficient coins. Beep. You need " + x[1] + ", and you have " + P.coins + ". Job Bot has jobs, if you want to earn some.", "robot")];
  P.coins -= price(G, x); P.bag[x[0]] = Math.min(9, (P.bag[x[0]] || 0) + 1); P.lv.bought[x[0]] = 1; G.dirty = true; G.pv++;
  return [snd("cash"), say(rng.pick(["Thank you for your business. Beep boop.", "Excellent choice, human.", "Transaction complete. Happy pranking. Safely."]), "robot"), help("You bought " + D.TOOLS[x[0]].name + ". You have " + P.coins + " coins left.")].concat(bump(G, "door"));
}
function service(G, i) {
  var P = G.P, lv = P.lv, bt = bot(lv.visitor.bot), x = (bt.services || [])[i]; if (!x) return [];
  if (P.coins < x[2]) return [snd("buzzer"), say("That costs " + x[2] + " coins, and you have " + P.coins + ".", "robot")];
  var ev = [], what = "";
  if (x[0] === "restock") { lv.searched = {}; what = "Every spot in the house is tidied and restocked."; }
  else if (x[0] === "recipe") { var un = Object.keys(D.RECIPES).filter(function (r) { return !P.known[r]; }); if (!un.length) return [say("You already know every recipe. I have nothing left to teach you. Beep. I am so proud.", "robot")];
    var r = rng.pick(un), R = D.RECIPES[r]; P.known[r] = 1; what = "Tutor Bot teaches you " + R.name + ": " + itemName(R.a) + " mixed with " + itemName(R.b) + "."; }
  else if (x[0] === "hint") what = whereText(lv.tAct, lv.target) + ". " + hintText(G);
  else if (x[0] === "disguise") { lv.disguise = true; what = "You put on quiet slippers and a fake mustache. Your next sneak makes half the noise."; }
  else if (x[0] === "mystery") { var t = rng.pick(TOOL_ORDER.filter(function (k) { return !D.TOOLS[k].keep; })); P.bag[t] = Math.min(9, (P.bag[t] || 0) + 1); lv.bought[t] = 1; what = "You open the mystery box. Inside: " + D.TOOLS[t].name + "!"; }
  else if (x[0] === "pet") { var pets = TOOL_ORDER.filter(function (k) { return D.TOOLS[k].keep && D.TOOLS[k].cats.indexOf("animal") >= 0 && !(P.bag[k] > 0); });
    if (!pets.length) return [say("All your animal friends are already with you. Remember: gentle hands, and lots of treats.", "robot")];
    var pt = rng.pick(pets); P.bag[pt] = 1; what = cap(D.TOOLS[pt].name) + " comes to visit for the day. Be gentle, and share your treats."; }
  P.coins -= x[2]; G.dirty = true; G.pv++;
  return [snd(x[2] ? "cash" : "robot"), say(what, "robot")].concat(x[2] ? bump(G, "door") : []);
}
function startJob(G, i) {
  var P = G.P, bt = bot(P.lv.visitor.bot), x = (bt.jobs || [])[i]; if (!x) return [];
  var L = { kind: "job", job: x, phase: "intro", t: 0, rng: makeRng((Date.now() & 0x7fffffff) || 11) };
  L.strike = newStrike(x[1], { speed: DIFF[G.S.level].speed, easy: easy(G), rng: L.rng });
  go(G, "job"); G.live = L;
  return [{ hush: true }, say("Job: " + x[0] + ". " + INSTR[x[1]], "robot")];
}
function jobTick(G, L, dt, busy) {
  if (L.phase === "intro") { if (!busy && L.t > 0.4) { L.phase = "strike"; L.t = 0; } return []; }
  if (L.phase === "strike") { var ev = strikeTick(L.strike, dt); return L.strike.done ? ev.concat(jobDone(G, L)) : ev; }
  if (L.phase === "over") { if (!busy && L.t > 0.8) { G.live = null; go(G, "visitor"); return []; } }
  return [];
}
function jobDone(G, L) {
  var P = G.P, pay = Math.max(2, Math.round(L.job[2] * clamp(L.strike.q * 1.15, 0.2, 1))); P.coins += pay; G.dirty = true; L.phase = "over"; L.t = 0;
  return [snd("cash"), say(quality(L.strike.q) + " Job complete. Here are " + pay + " coins. You have " + P.coins + ".", "robot")].concat(bump(G, "coins", pay));
}
function jobKey(G, L, k) {
  if (k === "escape") { G.live = null; go(G, "visitor"); return [{ hush: true }, help("You stop the job. No coins this time.")]; }
  if (k === "r") return [say(INSTR[L.job[1]], "narrator", true)];
  if (L.phase !== "strike") return [];
  var ev = strikeKey(L.strike, k); return L.strike.done ? ev.concat(jobDone(G, L)) : ev;
}
// ---- Sleeping: someone may try to prank you in your sleep. Catch them! ------------------------------------------------
var SLEEP_TOOLS = ["feather", "whipped", "popcorn", "ducks", "sprinkles", "puppy", "googly", "sticky", "shaving", "marshmallows", "peanuts", "slime"];
function startSleep(G) {
  var P = G.P, lv = P.lv, L = { kind: "sleep", phase: "falling", t: 0, dist: 9, next: 0, wakes: 0, rng: makeRng((Date.now() & 0x7fffffff) || 13), speed: DIFF[G.S.level].speed, near: easy(G) ? 4 : 2, told: !easy(G), sneaker: lv.target };
  go(G, "sleeping"); G.live = L;
  return [{ hush: true }, { amb: "amb_night", level: 0.8 }, { music: "musicbox" }, say("You climb into bed and close your eyes. " + sleepInstr(G))];
}
function sleepInstr(G) { return "Listen while you sleep. If someone creeps into your room, their footsteps get closer and closer. When they're right beside your bed, press Space to wake up and catch them. Too early, and they tiptoe away. Too late, and you get pranked! Press Escape to get up."; }
function sleepTick(G, L, dt, busy) {
  if (L.phase === "falling") { if (!busy && L.t > 1.5) { L.phase = "night"; L.t = 0; L.next = 2.5 + L.rng() * 2; return [snd("snore", 0, 0.35)]; } return []; }
  if (L.phase === "night" && L.t >= L.next) {
    L.dist--; var ev = [], vol = 0.12 + 0.88 * (1 - L.dist / 9), pan = (L.dist / 9) * 0.7;
    if (L.dist <= 0) return sleepEnd(G, L, "pranked");
    ev.push(snd(L.sneaker === "samual" ? "tiptoe_sam" : "tiptoe", pan, vol));
    if (L.sneaker !== "samual" && L.rng() < 0.25) ev.push(snd("laugh_twin", pan, vol * 0.25));
    if (L.rng() < 0.15) ev.push(snd("creak_warn", pan, vol * 0.6));
    L.next = L.t + (0.9 + L.rng() * 1.4) / L.speed + (L.rng() < 0.2 ? 2 : 0);
    if (!L.told && L.dist <= L.near) { L.told = true; L.next = L.t + 6; ev.push(say("Someone is right beside your bed! Press Space now!", "narrator", true)); }
    return ev;
  }
  if (L.phase === "over") { if (!busy && L.t > 1) { var p = L.after; G.live = null; go(G, p.id, p); return [{ amb: G.P.lv ? ROOM[G.P.lv.room].amb : null, level: 1 }].concat(p.ev || []); } }
  return [];
}
function sleepKey(G, L, k) {
  if (L.phase === "over") return [];
  if (k === "escape") return sleepEnd(G, L, "up");
  if (k === "r") return [say(sleepInstr(G), "narrator", true)];
  if (k === "s") return [help(L.phase !== "night" || L.dist > Math.max(6, L.near) ? "The house is quiet." : L.dist > L.near ? "Someone is sneaking down the hallway." : "Someone is right beside your bed!")];
  if (k !== "space" && k !== "up") return [];
  if (L.phase !== "night") return [];
  if (L.dist <= L.near) return sleepEnd(G, L, "caught");
  L.wakes++; L.told = !easy(G); L.dist = Math.min(9, L.dist + 3); L.next = L.t + 3;
  if (L.wakes >= 3) return sleepEnd(G, L, "safe");
  return [snd("sidestep"), say("You sit up. The footsteps stop. Then they tiptoe back out. Maybe they'll try again. Go back to sleep, and listen.")];
}
function sleepEnd(G, L, how) {
  var P = G.P, lv = P.lv, who = D.CHARS[L.sneaker], ev = [{ hush: true }], lines = [];
  L.phase = "over"; L.t = 0;
  if (how === "caught") {
    var pts = Math.round(120 * DIFF[G.S.level].pts); lv.defended++; lv.points += pts; P.points += pts; G.dirty = true;
    ev.push(snd("crowd_ooh"), say(L.sneaker === "samual" ? "How did you hear me? Okay. Fine. You have good ears too." : "Aah! You were awake? Run!", L.sneaker === "twins" ? "alice" : L.sneaker),
      say("Caught! You catch " + who.name + " red-handed, right beside your bed. Plus " + pts + " points."));
    lines.push("You caught " + who.name + " sneaking in. Plus " + pts + " points.");
    ev = ev.concat(bump(G, "defend"), bump(G, "points", pts));
  } else if (how === "pranked") {
    var x = D.TOOLS[rng.pick(SLEEP_TOOLS)], line = who.name + " got you with " + x.name + "!", react = fill(P.as === "samual" ? x.sam : x.twin, P.as);
    ev.push(snd(x.sound), say("Too late! " + line), say(react, P.as), snd("laugh_" + (L.sneaker === "samual" ? "sam" : "twin"), 0, 0.8));
    lines.push("Too late! " + line, "You'll get them back.");
  } else if (how === "safe") { ev.push(say("They give up for the night. You sleep like a log.")); lines.push("They gave up for the night. Nobody pranked you, but nobody got caught, either."); }
  else lines.push("You get out of bed.");
  if (how !== "up") {
    var wasNight = lv.night; lv.night = false;
    if (lv.tAct === "sleep") { var acts = ACT_ORDER.filter(function (a) { return a !== "sleep"; }); lv.tAct = rng.pick(acts); lv.tRoom = actRoom(lv.tAct, lv.target); }
    lines.push((wasNight ? "Good morning! " : "You wake up from your nap. ") + whereText(lv.tAct, lv.target) + ".");
    ev.push(snd("birds", 0, 0.6), say(lines[lines.length - 1]));
  }
  L.after = { id: "done", title: how === "caught" ? "Caught them!" : how === "pranked" ? "You got pranked!" : how === "safe" ? "A quiet night" : "Up and about", lines: lines.concat(goalDone(G) ? [] : lv.free ? [] : [goalProgress(G)]) };
  if (goalDone(G)) L.after = completeLevel(G);
  return ev;
}
// ---- Tease-offs -----------------------------------------------------------------------------------------------------
function startTease(G, from, itemId) {
  // atSam: a sister teases Samuel (you play Samuel). atTwin: Samuel teases a sister (you play a twin).
  var P = G.P, tid = P.lv.target, key = tid === "samual" ? "atTwin" : "atSam", bank = D.TEASES[key];
  G.tease = { from: from, item: itemId || null, order: rng.shuffle(bank.map(function (_, i) { return i; })), round: 0, me: 0, them: 0, bank: key, last: "" };
  go(G, "tease");
  return [{ hush: true }, snd("tease_start"), say(T(G).name + " and " + D.CHARS[P.as].name + ", face to face. It's a tease-off! First to two points wins.")].concat(teaseRound(G));
}
function teaser(G) { var tid = G.P.lv.target; return tid === "twins" ? (G.tease.round % 2 ? "amy" : "alice") : tid; }
function teaseRound(G) {
  var x = G.tease, tz = D.TEASES[x.bank][x.order[x.round % x.order.length]];
  x.cur = { t: tz.t, opts: rng.shuffle([["good", tz.good], ["ok", tz.ok], ["bad", tz.bad]]) };
  G.pv++;
  return [say(tz.t, teaser(G))];
}
function teaseView(G, b) {
  var x = G.tease, who = D.CHARS[teaser(G)].name;
  return { id: "tease", title: "Tease-off: you " + x.me + ", " + T(G).name + " " + x.them, lines: [x.last, who + " says: " + x.cur.t, "Choose your comeback."].filter(Boolean),
    items: x.cur.opts.map(function (o, i) { return b((i + 1) + ". " + o[1], "comeback:" + i, String(i + 1)); }).concat([b("Walk away", "teasequit")]), back: "teasequit" };
}
function comeback(G, i) {
  var x = G.tease, o = x.cur.opts[i]; if (!o) return [];
  var P = G.P, ev = [{ hush: true }, say(o[1], P.as)];
  if (o[0] === "good") { x.me++; x.last = "Ooh, burn! A point for you."; ev.push(snd("crowd_ooh"), say(rng.pick(["Ooh! Burn!", "Oh, snap! A point for " + D.CHARS[P.as].name + ".", "Wiggins raises an eyebrow. Well played."]))); }
  else if (o[0] === "ok" && easy(G)) { x.me++; x.last = "Not bad! A point for you."; ev.push(snd("shrug"), say(x.last)); }
  else if (easy(G)) { x.last = "Weak, but nobody scores. Try the next one. Turn the words around."; ev.push(snd("buzzer"), say(x.last)); }
  else if (o[0] === "ok") { x.last = "Not bad, but not great. Nobody scores."; ev.push(snd("shrug"), say(rng.pick(["Meh. Nobody scores.", "Not bad. Not great. No points."]))); }
  else { x.them++; x.last = "Weak! A point for " + T(G).name + "."; ev.push(snd("buzzer"), say(rng.pick(["Weak! A point for " + T(G).name + ".", "Oof. That was not a comeback. A point for " + T(G).name + "."]))); }
  x.round++;
  if (x.me >= 2 || x.them >= 2 || (x.round >= 5 && !easy(G))) return ev.concat(endTease(G));
  return ev.concat(teaseRound(G));
}
function endTease(G) {
  var x = G.tease, P = G.P, lv = P.lv, win = x.me > x.them, ev = [], after;
  if (win) {
    lv.teaseWins++; P.stats.teases++; var pts = Math.round(60 * DIFF[G.S.level].pts); lv.points += pts; P.points += pts; G.dirty = true;
    ev.push({ music: "tease_win" }, say("You win the tease-off, " + x.me + " to " + x.them + "! Plus " + pts + " points."), say(rng.pick(["Fine. You win. This time.", "Hmph. Lucky.", "I'll get you next time."]), teaser(G)));
    ev = ev.concat(bump(G, "tease"), bump(G, "points", pts));
    if (x.from === "caught" && x.item) { if (!item(x.item).keep) P.bag[x.item] = (P.bag[x.item] || 0) + 1; ev.push(say("You talked your way out, and you keep " + itemFull(x.item) + ".")); }
  } else {
    ev.push(snd("lose"), say((x.me === x.them ? "It's a draw, " : "You lose the tease-off, ") + x.me + " to " + x.them + "."), say(rng.pick(["Ha! Better luck next time!", "Too easy.", "Don't quit your day job."]), teaser(G)));
    if (x.from === "caught" && x.item) ev.push(say(cap(itemFull(x.item)) + " gets taken away. Oh well. You can find another one."));
  }
  G.tease = null;
  if (goalDone(G)) { after = completeLevel(G); go(G, "complete", after); return ev.concat(after.ev); }
  go(G, "room");
  return ev;
}

// ---- Acts: what every button, choice and check box does ----------------------------------------------------------------
function act(G, a, value, values) {
  values = values || {};
  var i = a.indexOf(":"), name = i >= 0 ? a.slice(0, i) : a, arg = i >= 0 ? a.slice(i + 1) : "", P = G.P, S = G.S;
  switch (name) {
    case "key": return key(G, arg) || [];
    case "signinpage": return signin(G);
    case "signin": { var x = G.store.players[arg]; if (!x) return signin(G); if (x.pin) { go(G, "pin", { who: arg }); return [help("Type your PIN, " + x.name + ".")]; } return signedIn(G, x); }
    case "pinok": { var y = G.store.players[G.page.who]; if (!y) return signin(G); if (String(values.pin || "").trim() === y.pin) return signedIn(G, y); go(G, "pin", { who: G.page.who, note: "That PIN is not right. Try again." }); return [snd("buzzer"), help("That PIN is not right. Try again.")]; }
    case "newplayer": go(G, "newplayer", { as: "alice", holiday: "none" }); return [help("New player. Type your name. Then choose who to play as, and the decorations.")];
    case "newas": G.page.as = value; return [help(D.CHARS[value].about, true)];
    case "newhol": G.page.holiday = value; return [];
    case "create": {
      var nm = String(values.name || "").trim().slice(0, 30);
      if (!nm) { G.page.note = "Please type your name first."; G.pv++; return [snd("buzzer"), help("Please type your name first.")]; }
      var pin = String(values.pin || "").trim().slice(0, 12), p = newPlayer(nm, pin, G.page.as, G.page.holiday);
      G.store.players[p.id] = p; G.dirty = true;
      return signedIn(G, p, "Welcome to the mansion, " + nm + "!");
    }
    case "removeplayers": go(G, "remove"); return [help("Remove a player. Choose who.")];
    case "removeask": go(G, "removeask", { who: arg }); return [help("Remove " + G.store.players[arg].name + "? This deletes their progress.")];
    case "removeyes": delete G.store.players[arg]; if (G.store.current === arg) G.store.current = null; G.dirty = true; return signin(G, "Removed.");
    case "signout": G.store.current = null; G.dirty = true; return signin(G, "Signed out. Your progress is saved.");
    case "quit": G.dirty = true; return [{ quit: true }];
    case "home": return home(G);
    case "quest": parkQuest(P); ensureQuest(G); go(G, "quest"); return [help(questTitle(P) + ". " + questLines(G).join(" "))];
    case "queststart": if (!licensed(P) && !easy(G)) return noLicense(G); return startQuest(G);
    case "tutorial": return tutorialGo(G, P.tutorial.done ? 0 : clamp(P.tutorial.step | 0, 0, D.TUTORIAL.length - 1));
    case "tutgo": return tutorialGo(G, clamp(+arg | 0, 0, D.TUTORIAL.length - 1));
    case "tutread": return [{ hush: true }, tutorialTalk(G)];
    case "tuthear": { var th = (D.TUTORIAL[tutorialStep(G)].hear || [])[+arg]; return th ? [{ hush: true }, { sound: th[0], pan: th[2] || 0, vol: 1, force: true }] : []; }
    case "tutdrill": { var ts = tutorialStep(G); return D.TUTORIAL[ts].drill ? [{ hush: true }].concat(startDrills(G, { tut: ts, drills: [D.TUTORIAL[ts].drill], from: "home" })) : []; }
    case "tutsearch": go(G, "tutorial", { step: tutorialStep(G), tried: true, note: "You found a feather!" }); return [{ hush: true }, snd("rummage"), snd("found"), say("You found a feather! In a mission, it would go in your bag. Now press N for the next step.")];
    case "tuttease": { var tw = { good: "Yes! That is the best one. It turns the words right around.", ok: "That one is okay, but it does not turn the words around. Try another, or press N to go on.", bad: "That is the weak one. The best comeback turns the words around. Try another, or press N to go on." }[arg]; if (!tw) return [];
      go(G, "tutorial", { step: tutorialStep(G), tried: true, note: tw }); return [{ hush: true }, snd(arg === "good" ? "crowd_ooh" : "shrug"), say(tw)]; }
    case "tutdone": { P.tutorial = { step: 0, done: true }; G.dirty = true; if (P.lv) return act(G, "resume"); return licensed(P) || easy(G) ? act(G, "play:" + P.unlocked) : home(G, "You finished the tutorial!"); }
    case "resume": if (!P.lv) return home(G); return [{ hush: true }].concat(goRoom(G, P.lv.room, true));
    case "play": { if (!licensed(P) && !easy(G)) return noLicense(G); var n = +arg;
      if (n >= 1 && n <= P.unlocked && !missionReady(G, n)) { var nl = nextLesson(P); return [snd("buzzer"), say("First, learn your next skill. Mission " + n + " needs " + lessonsNeeded(n) + " lessons, and you have passed " + lessonsPassed(P) + ". Lesson " + (nl + 1) + " is next.", teacher(P).role), help("Press 1 for lesson " + (nl + 1) + ".")]; } if (!(n >= 1 && n <= P.unlocked)) return [snd("buzzer"), help("That mission is locked. Finish the one before it first.")]; return startLevel(G, n); }
    case "free": if (!licensed(P) && !easy(G)) return noLicense(G); return startLevel(G, 0, true);
    case "locked": return [snd("buzzer"), help("That mission is locked. Finish the one before it first.")];
    case "chapters": go(G, "chapters"); return [help("Choose a chapter.")];
    case "chapter": { var ch = +arg; if (ch * 15 + 1 > P.unlocked) return [snd("buzzer"), help("That chapter is locked.")]; go(G, "chapter", { ch: ch }); return [help("Chapter " + (ch + 1) + ": " + chapterName(ch) + ". Choose a mission.")]; }
    case "chaptergroup": { var cg = +arg; go(G, "chaptergroup", { g: cg }); return [help("Missions " + (cg * 150 + 1) + " to " + Math.min(LEVELS, (cg + 1) * 150) + ". Choose a chapter.")]; }
    case "as": P.as = D.CHARS[value] ? value : "alice"; P.lv = null; if (P.quest) P.quest.lv = P.quest.held = null; G.dirty = true; G.pv++; return [help("You are playing as " + D.CHARS[P.as].name + ".", true), say(rng.pick(START_LINES[P.as]), P.as)];
    case "holiday": { P.holiday = HOL[value] ? value : "none"; G.dirty = true; G.pv++; var h = holiday(G);
      return [h.jingle ? { music: h.jingle } : { hush: true }, say(h.id === "none" ? "The decorations come down. Just an ordinary day in the mansion. They will still torment each other." : "Wiggins decorates the whole mansion for " + h.short + ". But no matter the day, they will torment each other.")]; }
    case "daily": go(G, "daily"); return [help("Daily goals. " + dailyLines(G).join(" "))];
    case "bag": go(G, "bag"); return [help("Your bag. " + bagLines(P).slice(0, 2).join(" "))];
    case "bagroom": go(G, "bag", { from: "room" }); return [help("Your bag. " + bagLines(P).slice(0, 3).join(" "))];
    case "family": go(G, "family"); return [help("Meet the family.")];
    case "help": go(G, "help"); return [help("Help. Read on with Tab or your screen reader. Escape goes back.")];
    case "helproom": go(G, "help", { from: "room" }); return [help("Help. Escape goes back.")];
    case "settings": go(G, "settings"); return [help("Settings. Changes are saved by themselves.")];
    case "set": S[arg] = !!value; G.dirty = true; return arg === "speech" && !value ? [{ hush: true }] : arg === "voicesOn" && value ? [say("Hello! I'm Wiggins, the butler.")] : [];
    case "setn": S[arg] = +value; G.dirty = true; return arg === "volume" ? [snd("splash")] : arg === "voiceRate" ? [say("This is how fast I talk now.")] : [];
    case "drilltimer": return setTimer(G, +value);
    case "voicekind": S.voiceKind = value; S.piper = value === "piper"; G.dirty = true; return [{ hush: true }, say(value === "reader" ? "Your screen reader now says everyone's lines." : value === "piper" ? "The AI voices are back." : "These voices now say everyone's lines.")];
    case "voice": S.voices[arg] = value; G.dirty = true; return [say(voiceSample(arg), arg)];
    case "phonevoice": S.phoneVoices[arg] = value; G.dirty = true; return [say(voiceSample(arg), arg)];
    case "room": if (!P.lv) return home(G); if (G.page.id === "visitor") P.lv.visitor = P.lv.visitor; go(G, "room"); return [help(cap(ROOM[P.lv.room].name) + ".")];
    case "elevator": { var fl = G.page.floor === undefined ? ROOM[P.lv.room].floor : G.page.floor; go(G, "elevator", { floor: fl }); return [snd("ding", 0, 0.5), snd("elevator_doors", 0, 0.6), help("The elevator. Choose a floor.")]; }
    case "ride": return ride(G, +arg);
    case "door": return answerDoor(G);
    case "buy": return buy(G, +arg);
    case "job": return startJob(G, +arg);
    case "serv": return service(G, +arg);
    case "goodbye": { var bt0 = P.lv.visitor && bot(P.lv.visitor.bot); P.lv.visitor = null; go(G, "room"); return [snd("robot", 0.5, 0.5), say(bt0 ? "Goodbye, human. Beep boop." : "You close the door.", bt0 ? "robot" : "narrator"), snd("door", 0, 0.6)]; }
    case "sleep": if (ROOM[P.lv.room].id !== D.CHARS[P.as].room) return [help("You can only sleep in your own bed.")]; return startSleep(G);
    case "walk": go(G, "walk"); return [help("Where to? " + T(G).name + " is in " + ROOM[P.lv.tRoom].name + ".")];
    case "floor": go(G, "walk", { floor: +arg }); return [snd(P.as === "samual" ? "stairs_cane" : "stairs", 0, 0.5), help("Rooms on " + D.FLOORS.filter(function (f) { return f.n === +arg; })[0].name + ".")];
    case "go": if (!ROOM[arg]) return []; return goRoom(G, arg);
    case "search": return search(G, +arg);
    case "mission": go(G, "mission"); return [say(goalText(G) + " " + goalProgress(G) + " " + hintText(G))];
    case "pick": if (P.lv.tRoom !== P.lv.room) return [help(T(G).name + " isn't here.")]; go(G, "pick"); return [help(usable(P).length ? "What will you use?" : "Your bag is empty. Search the rooms first.")];
    case "prank": return startPrank(G, arg);
    case "teasestart": if (P.lv.tRoom !== P.lv.room) return [help(T(G).name + " isn't here.")]; return startTease(G, "room");
    case "teasecaught": return startTease(G, "caught", G.page.item);
    case "run": { var it0 = item(G.page.item || ""), keep0 = it0 && it0.keep; go(G, "room"); return [snd("run"), say(keep0 ? "You run for it! " + cap(itemFull(G.page.item)) + " comes along. Friends stick together." : "You run for it! " + cap(itemFull(G.page.item || "")) + " is gone, but you got away.")]; }
    case "comeback": return comeback(G, +arg);
    case "teasequit": G.tease = null; go(G, "room"); return [say(rng.pick(["You walk away. " + T(G).name + " calls after you: Chicken!", "You walk away with your head held high. Mostly."]))];
    case "afterprank": if (!P.lv) return home(G); return goRoom(G, P.lv.room, true);
    case "lab": go(G, "lab"); return [help("The lab bench. " + (Object.keys(P.known).length ? "Your recipes are listed first." : "Experiment, or read the library's books for recipes."))];
    case "need": { var R0 = D.RECIPES[arg]; return [snd("buzzer"), help("You need " + list([R0.a, R0.b].filter(function (k) { return !(P.bag[k] > 0); }).map(function (k) { var w = where(k); return itemName(k) + (w.length ? ", try " + w[0] : ""); })) + ".")]; }
    case "make": { var R = D.RECIPES[arg]; if (!(P.bag[R.a] > 0 && P.bag[R.b] > 0)) return act(G, "need:" + arg); return startLab(G, arg, R.a, R.b); }
    case "mix": go(G, "mix", { a: null, c: null }); return [help("Experiment. Choose two things.")];
    case "mixa": G.page.a = value; return [];
    case "mixc": G.page.c = value; return [];
    case "mixgo": {
      var a1 = G.page.a, c1 = G.page.c;
      if (!a1 || !c1 || a1 === c1) return [snd("buzzer"), help("Choose two different things.")];
      if (!(P.bag[a1] > 0 && P.bag[c1] > 0)) return [snd("buzzer"), help("You don't have those.")];
      var rc = findRecipe(a1, c1); return startLab(G, rc || mixId(a1, c1), a1, c1);
    }
    case "books": go(G, "books"); return [help("The bookshelves. Choose a book to read.")];
    case "read": {
      var bk = bookById(arg); if (!bk) return [];
      var first = !P.read[arg]; P.read[arg] = 1; if (P.lv) P.lv.read[arg] = 1; if (bk.teaches) P.known[bk.teaches] = 1; G.dirty = true;
      go(G, "book", { book: arg });
      var ev = [snd(P.as === "samual" ? "braille" : "page"), say((P.as === "samual" ? "You read the braille. " : "You read. ") + bk.title + ", by " + bk.by + ". " + (bk.text || bk.tip) + (bk.teaches ? " You learned the recipe for " + D.RECIPES[bk.teaches].name + "!" : ""))];
      if (first) ev = ev.concat(bump(G, "books"));
      if (goalDone(G)) { var cpl = completeLevel(G); go(G, "complete", cpl); ev = ev.concat(cpl.ev); }
      return ev;
    }
    case "lessons": go(G, "lessons", { from: G.page.id === "room" ? "room" : G.page.from || (G.page.id === "home" ? "home" : undefined) }); return [help("Lessons with " + teacher(P).name + ". Choose one.")];
    case "lessonsroom": go(G, "lessons", { from: "room" }); return [help("Lessons with " + teacher(P).name + ". Choose one."), say(side(P) === "twins" ? "Pull up a beanbag, my darlings." : "Grab a chair, kid.", teacher(P).role)];
    case "lesson": return startLesson(G, +arg);
    case "unit": { var u = +arg; if (!(u >= 0 && u < GROUPS)) return []; go(G, "unit", { unit: u, from: lessonsFrom(G) }); return [help(groupName(u) + ".")]; }
    case "exam": return startExam(G);
    case "quizgo": { var pg = G.page; startQuiz(G, pg, quizItems(G, pg.exam ? Object.assign({ exam: true }, D.EXAM.quiz) : D.LESSONS[side(P)][pg.lesson].quiz)); return quizRound(G); }
    case "quizpick": return quizPick(G, +arg);
    case "media": go(G, "media", { from: "home" }); return [{ amb: "amb_media", level: 1 }, help("The Media Center. The jukebox, the sound library, and prank replays.")];
    case "mediaroom": go(G, "media", { from: "room" }); return [help("The Media Center. The jukebox, the sound library, and prank replays.")];
    case "jukebox": go(G, "jukebox"); return [help("The jukebox. Choose a tune.")];
    case "soundlib": go(G, "soundlib"); return [help("The sound library. Choose a sound to hear it.")];
    case "replays": go(G, "replays"); return [help(P.videos.length ? "Prank replays. Choose one." : "No replays yet.")];
    case "tune": { var j = JUKEBOX.filter(function (x) { return x[0] === arg; })[0]; return j ? [{ hush: true }, { music: arg, force: true }, help(j[1] + ".")] : []; }
    case "hear": { var h2 = D.SOUND_LIBRARY.filter(function (x) { return x[0] === arg; })[0]; return h2 ? [help(h2[1]), { sound: arg, pan: 0, vol: 1, force: true }] : []; }
    case "replay": { var v = P.videos[+arg]; if (!v) return [];
      var who = v.tid === "twins" ? "alice" : v.tid;
      return [{ hush: true }, snd("tease_start", 0, 0.5), say("Replay. " + D.CHARS[v.as].name + " against " + D.CHARS[v.tid].name + ". " + v.does), snd(v.sound), say(v.react, who), snd("laugh_" + (v.as === "samual" ? "sam" : "twin"), 0, 0.8)]; }
    case "leave": go(G, "leave"); return [help("Leave the mission? Go home and keep your place, give up, or stay.")];
    case "giveup": if (P.lv && P.lv.quest) { parkQuest(P); P.quest.lv = null; return home(G, "You left the quest. You can start this part again any time today."); } P.lv = null; G.dirty = true; return home(G, "You gave up the mission. You can play it again any time.");
  }
  return [];
}
function noLicense(G) { return [snd("buzzer"), say(side(G.P) === "twins" ? "Not so fast, girls. No tormenting your brother without a Tormenting License. Lessons first." : "Not so fast, Samuel. No tormenting your sisters without a Tormenting License. Lessons first.", "mom"), help(licenseLine(G.P))]; }
function voiceSample(role) { return { grandma: "Hello, my darlings. I'm Grandma Rose.", uncle: "Hey, kid. Uncle Rex here.", narrator: "Good evening. I am Wiggins, the butler. I have seen every prank in this house.", alice: "Hi, I'm Alice. I have a plan.", amy: "Hi! I'm Amy! Let's prank Samuel!", samual: "Hey, I'm Samuel. I can hear you sneaking.", mom: "Kids! No pranks today, please!" }[role] || "Hello."; }
function signedIn(G, p, note) {
  G.P = p; G.store.current = p.id; G.dirty = true; ensureDaily(G);
  var ev = home(G, note || "Hi, " + p.name + "!");
  ev.push(say(rng.pick(START_LINES[p.as]), p.as));
  return ev;
}

// ---- Keys ------------------------------------------------------------------------------------------------------------------------
function key(G, k) {
  var S = G.S;
  if (k === "f1") { if (G.live) return []; go(G, "help", { from: G.P && G.P.lv ? "room" : "" }); return [help("Help. Escape goes back.")]; }
  if (k === "f2") { S.speech = !S.speech; G.dirty = true; return [{ say: S.speech ? "App voice on." : "App voice off.", who: "help", urgent: true, force: true }]; }
  if (k === "f3") { S.sounds = !S.sounds; G.dirty = true; return [help(S.sounds ? "Sounds on." : "Sounds off.")]; }
  if (k === "f4") { S.ambience = !S.ambience; G.dirty = true; return [help(S.ambience ? "Room sounds on." : "Room sounds off."), { amb: S.ambience && G.P && G.P.lv ? ROOM[G.P.lv.room].amb : null, level: 1 }]; }
  if (G.live) return liveKey(G, k);
  var v = view(G);
  if (k === "escape") return v.back ? act(G, v.back) : null;
  for (var i = 0; i < v.items.length; i++) { var it = v.items[i]; if (it.t === "button" && it.key && it.key === k) return act(G, it.act); }
  return null;
}

// ---- The picture: what draw.js shows --------------------------------------------------------------------------------------------------
// What to do this very moment, in words and an arrow, for players who watch instead of listen.
function cue(G, L) {
  if (L.kind === "sleep") return L.phase !== "night" ? null : L.dist <= L.near ? { text: "Someone is beside your bed! Press Space!", go: true } : { text: "Shh. Wait...", go: false };
  if (L.phase === "sneak") {
    if (L.creak) return { text: "Squeaky board! Press the " + (L.creak < 0 ? "right" : "left") + " arrow", go: true, arrow: -L.creak };
    if (L.mode === "ears") return L.cover ? { text: "Noisy: step now! Up arrow", go: true } : { text: "Quiet: freeze!", go: false };
    return L.look ? { text: "They are looking: freeze!", go: false } : { text: "Step now! Up arrow", go: true };
  }
  var s = L.strike; if (!s || s.done || (L.phase !== "strike" && L.phase !== "step")) return null;
  if (s.style === "timing") return s.dinged ? { text: "Press Space now!", go: true } : { text: "Wait for the bar to fill...", go: false };
  if (s.style === "tap") return s.go ? { text: "Press Space, fast!", go: true } : { text: "Get ready...", go: false };
  if (s.style === "aim") return !s.cue ? { text: "Get ready...", go: false } : { text: s.cue.dir < 0 ? "Left arrow!" : s.cue.dir > 0 ? "Right arrow!" : "Up arrow!", go: true, arrow: s.cue.dir };
  return !s.holding ? { text: "Hold Space down", go: true } : s.dinged ? { text: "Let go now!", go: true } : { text: "Keep holding...", go: false };
}
function scene(G) {
  var sc = sceneBase(G), L = G.live;
  if (sc && L) { sc.live = sc.live || {}; sc.live.cue = cue(G, L); if (L.kind === "lesson" && L.left) sc.live.left = Math.ceil(L.left); }
  return sc;
}
function sceneBase(G) {
  var P = G.P, lv = P && P.lv, L = G.live;
  if (L && L.kind === "lesson") { var te = teacher(P), rm = L.exam ? ROOM.dining : ROOM[te.room], sl = { type: rm.type, name: cap(rm.name), holiday: holiday(G).id, people: [{ id: P.as, x: 0.2 }, { id: L.exam ? "mom" : te.role, x: 0.8 }] };
    if (L.d && L.d.t === "sneak") { sl.people[0].x = 0.2 + 0.5 * (L.done / L.need); sl.live = { susp: clamp(L.susp, 0, 100) / 100, steps: L.done, need: L.need, look: L.look, cover: L.cover, creak: L.creak }; } else sl.live = { lesson: true };
    if (L.strike && !L.strike.done) { var s1 = L.strike; sl.live.meter = s1.style === "timing" ? clamp((s1.t - s1.wait) / s1.T, 0, 1.3) : s1.style === "hold" ? (s1.holding ? clamp((s1.t - s1.h0) / s1.fill, 0, 1.4) : 0) : s1.style === "tap" ? clamp(s1.taps / s1.need, 0, 1) : s1.i / s1.len; sl.live.style = s1.style; }
    return sl; }
  if (!lv) return null;
  var room = ROOM[lv.room], people = [{ id: P.as, x: 0.2 }];
  if (lv.tRoom === room.id) { if (lv.target === "twins") people.push({ id: "alice", x: 0.72 }, { id: "amy", x: 0.84 }); else people.push({ id: lv.target, x: 0.78 }); }
  var sc = { type: room.type, name: cap(room.name), holiday: holiday(G).id, people: people, lab: !!room.lab, night: !!lv.night || (L && L.kind === "sleep") };
  if (L && L.kind === "prank") { people[0].x = 0.2 + 0.5 * (L.done / L.need); sc.live = { susp: clamp(L.susp, 0, 100) / 100, steps: L.done, need: L.need, phase: L.phase, look: L.look, cover: L.cover, creak: L.creak }; }
  if (L && L.kind === "lab") { sc.type = "lab"; sc.lab = true; sc.live = { lab: true, step: L.i, q: L.q }; }
  if (L && L.strike && !L.strike.done) { var s = L.strike; sc.live = sc.live || {}; sc.live.meter = s.style === "timing" ? clamp((s.t - s.wait) / s.T, 0, 1.3) : s.style === "hold" ? (s.holding ? clamp((s.t - s.h0) / s.fill, 0, 1.4) : 0) : s.style === "tap" ? clamp(s.taps / s.need, 0, 1) : s.i / s.len; sc.live.style = s.style; }
  return sc;
}

return { VERSION: VERSION, NAME: NAME, LEVELS: LEVELS, ROLES: D.ROLES, PIPER_VOICES: D.PIPER_VOICES, newGame: newGame, start: start, view: view, act: act, key: key,
  tick: liveTick, LESSONS: D.LESSONS, levelDef: levelDef, goalDone: goalDone, makeRng: makeRng, where: where, findRecipe: findRecipe, nextStep: nextStep, ROOM: ROOM, DIFF: DIFF,
  missionReady: missionReady, nextLesson: nextLesson, lessonsNeeded: lessonsNeeded,
  _test: { startLevel: startLevel, toolsFor: toolsFor, recipesFor: recipesFor, item: item } };
})();
if (typeof module !== "undefined") module.exports = TM;
