// SPDX-License-Identifier: AGPL-3.0-or-later
// Sibling Torment: makes every sound as an uncompressed 24-bit, 48,000 Hz stereo WAV file,
// in the background, so the game never has to wait. Usage: gjs makesounds.js <sound folder> <www folder>
// Copyright (C) 2026 Carol and Josh (jhdrummer3).
const { GLib } = imports.gi;
const [dir, www] = ARGV;
const [, bytes] = GLib.file_get_contents(GLib.build_filenamev([www, "sounds.js"]));
const TS = (0, eval)(new TextDecoder().decode(bytes) + "\n;TS");
GLib.mkdir_with_parents(dir, 0o755);
// The ones heard first come first.
const order = ["click", "door", "step_carpet", "cane_carpet", "step_wood", "cane_wood", "amb_house", "found", "rummage", "drawer", "snore", "beep", "beep_mid", "ding", "go", "tap", "bell_end", "creak_warn", "look", "tiptoe", "tiptoe_sam"].concat(TS.SOUND_NAMES).filter((n, i, a) => a.indexOf(n) === i);
for (const n of order) {
  const path = GLib.build_filenamev([dir, n + ".wav"]);
  if (!GLib.file_test(path, GLib.FileTest.EXISTS)) { GLib.file_set_contents(path + ".part", TS.wavBytes(TS.make(n))); GLib.rename(path + ".part", path); }
}
