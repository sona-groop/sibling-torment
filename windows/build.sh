#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-or-later
# Copyright (C) 2026 Carol and Josh (jhdrummer3).
# Build the Windows version on Linux:
#   nix-shell -p curl unzip zip nsis librsvg imagemagick --run windows/build.sh
# Makes windows/build/SiblingTorment-Setup.exe and SiblingTorment-Windows.zip, with the
# Piper voice engine inside. The character voices are downloaded by the game the first time.
set -euo pipefail
cd "$(dirname "$0")"
EV=45.4.1   # Electron version
URL=https://github.com/electron/electron/releases/download/v$EV
ZIP=electron-v$EV-win32-x64.zip
PIPER_ZIP=piper_windows_amd64.zip
PIPER_URL=https://github.com/rhasspy/piper/releases/download/2023.11.14-2/$PIPER_ZIP
PIPER_SUM=f3c58906402b24f3a96d92145f58acba6d86c9b5db896d207f78dc80811efcea
VERSION=$(sed -n 's/.*"version": "\([^"]*\)".*/\1/p' app/package.json)
mkdir -p cache; rm -rf build; mkdir -p build/SiblingTorment
[ -f cache/$ZIP ] || { curl -fL --retry 3 -o cache/$ZIP.part $URL/$ZIP; mv cache/$ZIP.part cache/$ZIP; }
curl -fsSL -o cache/SHASUMS256.txt $URL/SHASUMS256.txt
(cd cache && grep -F "*$ZIP" SHASUMS256.txt | sha256sum -c -)
[ -f cache/$PIPER_ZIP ] || { curl -fL --retry 3 -o cache/$PIPER_ZIP.part $PIPER_URL; mv cache/$PIPER_ZIP.part cache/$PIPER_ZIP; }
echo "$PIPER_SUM  cache/$PIPER_ZIP" | sha256sum -c -
D=build/SiblingTorment
unzip -q cache/$ZIP -d $D
mv $D/electron.exe $D/SiblingTorment.exe
mv $D/LICENSE $D/LICENSE.electron.txt
rm -f $D/resources/default_app.asar
cp ../LICENSE $D/LICENSE-SIBLING-TORMENT.txt
unzip -q cache/$PIPER_ZIP -d $D/resources
cp -r app $D/resources/app
cp -rL ../www $D/resources/app/www
rsvg-convert -w 256 -h 256 ../data/org.sona.SiblingTorment.svg -o build/icon.png
magick build/icon.png -define icon:auto-resize=256,64,48,32,16 $D/resources/app/icon.ico
(cd build && zip -qr9 SiblingTorment-Windows.zip SiblingTorment)
makensis -V2 -DSRC=build/SiblingTorment -DOUT=build/SiblingTorment-Setup.exe -DVERSION=$VERSION -NOCD installer.nsi
ls -l build
