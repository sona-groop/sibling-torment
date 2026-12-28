#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-or-later
# Copyright (C) 2026 Carol and Josh (jhdrummer3).
# Builds the Linux download for a release: dist/SiblingTorment-Linux.tar.gz
# and dist/SiblingTorment-Linux-Installer.sh.
#   bash scripts/make-linux-download.sh [TAG]     (default: the newest tag)
# The download holds the app's code from TAG. The starter "sibling-torment" at the top runs it.
set -euo pipefail
cd "$(dirname "$0")/.."
TAG=${1:-$(git describe --tags --abbrev=0)}
OUT=dist; mkdir -p "$OUT"
W=$(mktemp -d); trap 'rm -rf "$W"' EXIT
git archive --prefix=SiblingTorment/ "$TAG" | tar x -C "$W"
# Only the starter and the .sh scripts may be marked as programs.
find "$W/SiblingTorment" -type f -exec chmod a-x {} +
chmod +x "$W/SiblingTorment/sibling-torment" "$W/SiblingTorment"/scripts/*.sh
tar czf "$OUT/SiblingTorment-Linux.tar.gz" --owner=0 --group=0 --sort=name -C "$W" SiblingTorment
cp scripts/linux-installer.sh "$OUT/SiblingTorment-Linux-Installer.sh"
echo "Made $OUT/SiblingTorment-Linux.tar.gz and $OUT/SiblingTorment-Linux-Installer.sh from $TAG."
