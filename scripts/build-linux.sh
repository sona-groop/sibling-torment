#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-or-later
# Sibling Torment for Linux: build and install it for your user, with a menu entry.
# Copyright (C) 2026 Carol and Josh (jhdrummer3).
#
# From a copy of the source:   bash scripts/build-linux.sh
# Or download and install the newest version in one step:
#   curl -fsSL https://raw.githubusercontent.com/sona-groop/sibling-torment/main/scripts/build-linux.sh | bash
#
# With Nix (Sona, NixOS) it builds with Nix and adds it to your Nix profile; the
# AI voice engine for the characters (Piper) comes with it.
# Elsewhere (Arch, Debian, Ubuntu, Fedora) it installs what the game needs with the
# system's own package manager, asking for your password with sudo only when something
# is missing. Then it copies the game into ~/.local/share/sibling-torment-program and puts
# the Piper voice engine (about 26 MB) into ~/.local/share/sibling-torment/piper.
# The character voices themselves (60 to 120 MB each) are downloaded by the game the first time.
# Your settings are not touched.
set -euo pipefail

REPO=sona-groop/sibling-torment
APP=sibling-torment
DATA=${XDG_DATA_HOME:-$HOME/.local/share}
BIN=$HOME/.local/bin
PIPER_REL=https://github.com/rhasspy/piper/releases/download/2023.11.14-2
say() { printf '%s\n' "$*"; }
die() { say "Error: $*" >&2; exit 1; }

case "$(uname -s)" in
  Linux) ;;
  *) die "this script is for Linux. Windows has SiblingTorment-Setup.exe on the GitHub release page." ;;
esac

# Run from a copy of the source? Then install that copy; else download it.
HERE=$(dirname "${BASH_SOURCE[0]:-/nonexistent/x}")
WORK=""
if [ -f "$HERE/../www/game.js" ]; then
  SRC=$(cd "$HERE/.." && pwd)
else
  WORK=$(mktemp -d "${TMPDIR:-/tmp}/sibling-torment-build.XXXXXX")
  trap 'rm -rf "$WORK"' EXIT
  say "Downloading Sibling Torment from GitHub (less than 1 MB; it makes its own sounds)."
  curl -fsSL --retry 3 "https://github.com/$REPO/archive/refs/heads/main.tar.gz" | tar xz -C "$WORK"
  SRC=$(echo "$WORK"/*/); SRC=${SRC%/}
fi

if command -v nix-build >/dev/null && [ -z "${BP_NO_NIX:-}" ]; then
  say "Nix found. Building with Nix. The first time, this downloads the Piper voice engine too."
  OUT=$(nix-build -Q "$SRC" --no-out-link)
  NIX="nix --extra-experimental-features nix-command"
  if [ -f "$HOME/.nix-profile/manifest.json" ] && command -v nix >/dev/null; then
    $NIX profile remove "$APP" >/dev/null 2>&1 || true
    $NIX profile add "$OUT" 2>/dev/null || $NIX profile install "$OUT"
  else
    nix-env -i "$OUT" >/dev/null
  fi
  say "Installed. Open Sibling Torment from the menu, or run: $APP"
  exit 0
fi

gi_ok() {
  gjs -c 'imports.gi.versions.Gtk = "3.0"; imports.gi.Gtk; imports.gi.versions.Gst = "1.0"; imports.gi.Gst; imports.gi.versions.Soup = "3.0"; imports.gi.Soup;' >/dev/null 2>&1
}
tls_ok() { [ -n "$(ls /usr/lib*/gio/modules/libgiognutls.so /usr/lib/*/gio/modules/libgiognutls.so 2>/dev/null | head -1)" ]; }
needs_packages() {
  command -v gjs >/dev/null 2>&1 && gi_ok && tls_ok && command -v python3 >/dev/null 2>&1 && return 1
  return 0
}
# Install what it needs from the system's own packages, only when something is missing.
# It asks for your password only when there is a terminal to type it in, so Daily Updater never waits.
if needs_packages; then
  family=$( [ -r /etc/os-release ] && . /etc/os-release; echo " ${ID:-} ${ID_LIKE:-} " )
  case $family in
    *" arch "*) pm="pacman -Sy --needed --noconfirm"; pkgs="gjs gtk3 libsoup3 glib-networking gst-plugins-base gst-plugins-good python espeak-ng speech-dispatcher" ;;
    *" debian "*|*" ubuntu "*) pm="apt-get install -y"; pkgs="gjs gir1.2-gtk-3.0 gir1.2-soup-3.0 glib-networking gir1.2-gstreamer-1.0 gstreamer1.0-plugins-base gstreamer1.0-plugins-good python3 espeak-ng speech-dispatcher" ;;
    *" fedora "*|*" rhel "*) pm="dnf install -y"; pkgs="gjs gtk3 libsoup3 glib-networking gstreamer1-plugins-base gstreamer1-plugins-good python3 espeak-ng speech-dispatcher" ;;
    *) pm="" ;;
  esac
  if [ -n "$pm" ]; then
    say "Installing what Sibling Torment needs from your system's packages: $pkgs"
    su=""
    if [ "$(id -u)" != 0 ]; then
      if { true </dev/tty; } 2>/dev/null; then say "This needs your password."; su=sudo; else su="sudo -n"; fi
    fi
    case $pm in apt-get*) $su apt-get update -qq || true ;; esac
    # shellcheck disable=SC2086
    $su $pm $pkgs || say "Could not install them by itself; the list below says what to install."
  fi
fi
say "Checking what the app needs."
command -v gjs >/dev/null || die "GJS is missing. On Debian or Ubuntu: sudo apt install gjs. On Fedora: sudo dnf install gjs. On Arch: sudo pacman -S gjs."
missing=()
gjs -c 'imports.gi.versions.Gtk = "3.0"; imports.gi.Gtk;' 2>/dev/null || missing+=("GTK 3")
gjs -c 'imports.gi.versions.Gst = "1.0"; imports.gi.Gst;' 2>/dev/null || missing+=("GStreamer")
gjs -c 'imports.gi.versions.Soup = "3.0"; imports.gi.Soup;' 2>/dev/null || missing+=("libsoup 3")
tls_ok || missing+=("glib-networking (for secure web connections)")
command -v python3 >/dev/null || missing+=("python3 (for the app voice)")
if [ ${#missing[@]} -gt 0 ]; then
  say "These are missing: ${missing[*]}"
  say "On Debian or Ubuntu: sudo apt install gjs gir1.2-gtk-3.0 gir1.2-soup-3.0 glib-networking gir1.2-gstreamer-1.0 gstreamer1.0-plugins-good python3 espeak-ng speech-dispatcher"
  say "On Fedora: sudo dnf install gjs gtk3 libsoup3 glib-networking gstreamer1-plugins-good python3 espeak-ng speech-dispatcher"
  say "On Arch: sudo pacman -S gjs gtk3 libsoup3 glib-networking gst-plugins-good python espeak-ng speech-dispatcher"
  die "install them, then run this script again."
fi
command -v espeak-ng >/dev/null || command -v spd-say >/dev/null || say "Note: no computer voice found. Install espeak-ng or speech-dispatcher to hear the app's short messages."

D=$DATA/sibling-torment-program
say "Installing into $D."
rm -rf "$D.new"
mkdir -p "$D.new/www" "$D.new/linux" "$BIN" "$DATA/applications" "$DATA/icons/hicolor/scalable/apps"
cp "$SRC"/www/data.js "$SRC"/www/sounds.js "$SRC"/www/game.js "$SRC"/www/draw.js "$D.new/www/"
cp "$SRC"/linux/main.js "$SRC"/linux/makesounds.js "$SRC"/linux/speak_helper.py "$SRC"/linux/app_voices.py "$D.new/linux/"
cp "$SRC/LICENSE" "$D.new/"
rm -rf "$D"; mv "$D.new" "$D"
cat > "$BIN/$APP" <<SH
#!/bin/sh
exec gjs "$D/linux/main.js" "\$@"
SH
chmod +x "$BIN/$APP"
cp "$SRC/data/org.sona.SiblingTorment.svg" "$DATA/icons/hicolor/scalable/apps/"
sed "s|^Exec=.*|Exec=$BIN/$APP|" "$SRC/data/org.sona.SiblingTorment.desktop" > "$DATA/applications/org.sona.SiblingTorment.desktop"
command -v update-desktop-database >/dev/null && update-desktop-database "$DATA/applications" 2>/dev/null || true

# The Piper voice engine, for the AI character voices.
P=$DATA/sibling-torment/piper
if [ -x "$P/piper" ] && "$P/piper" --help >/dev/null 2>&1; then
  say "The Piper voice engine is already there."
else
  case "$(uname -m)" in
    x86_64) arch=x86_64; sum=a50cb45f355b7af1f6d758c1b360717877ba0a398cc8cbe6d2a7a3a26e225992 ;;
    aarch64|arm64) arch=aarch64; sum=fea0fd2d87c54dbc7078d0f878289f404bd4d6eea6e7444a77835d1537ab88eb ;;
    armv7l) arch=armv7l; sum=c6946fcd57c705ed1d4666ea880f80ba0bbbd14de62ecbdd13460baf3bac8e37 ;;
    *) arch="" ;;
  esac
  if [ -z "$arch" ]; then
    say "There is no Piper voice engine for this kind of computer, so your computer's own voice will speak for the characters."
  else
    say "Downloading the Piper voice engine (about 26 MB)."
    T=$(mktemp -d "${TMPDIR:-/tmp}/sibling-torment-piper.XXXXXX")
    if curl -fsSL --retry 3 -o "$T/piper.tgz" "$PIPER_REL/piper_linux_$arch.tar.gz" && echo "$sum  $T/piper.tgz" | sha256sum -c - >/dev/null 2>&1; then
      mkdir -p "$DATA/sibling-torment"; rm -rf "$P"; tar xzf "$T/piper.tgz" -C "$DATA/sibling-torment"
      if "$P/piper" --help >/dev/null 2>&1; then say "The Piper voice engine is ready."
      else rm -rf "$P"; say "The Piper voice engine does not run on this computer, so your computer's own voice will speak for the characters."; fi
    else
      say "Could not download the Piper voice engine. Your computer's own voice will speak for the characters. Run this script again later to add it."
    fi
    rm -rf "$T"
  fi
fi
say "Installed. Open Sibling Torment from the menu, or run: $BIN/$APP"
case ":$PATH:" in *":$BIN:"*) ;; *) say "Note: $BIN is not on your PATH, so use the full path above or the menu." ;; esac
