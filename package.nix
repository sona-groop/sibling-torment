# SPDX-License-Identifier: AGPL-3.0-or-later
# Sibling Torment. Copyright (C) 2026 Carol and Josh (jhdrummer3).
{ lib, stdenv, gjs, gtk3, gobject-introspection, wrapGAppsHook3, gst_all_1, at-spi2-core, libsoup_3, glib-networking
, gsettings-desktop-schemas, python3, espeak-ng, procps, piper-tts }:

stdenv.mkDerivation {
  pname = "sibling-torment";
  version = "2.1.3";
  src = lib.cleanSource ./.;
  nativeBuildInputs = [ wrapGAppsHook3 gobject-introspection ];
  buildInputs = [ gjs gtk3 at-spi2-core libsoup_3 glib-networking gsettings-desktop-schemas
    gst_all_1.gstreamer gst_all_1.gst-plugins-base gst_all_1.gst-plugins-good ];
  dontBuild = true;
  installPhase = ''
    runHook preInstall
    d=$out/share/sibling-torment
    mkdir -p $d/www $d/linux $out/bin
    cp www/data.js www/sounds.js www/game.js www/draw.js $d/www/
    cp linux/main.js linux/makesounds.js linux/speak_helper.py linux/app_voices.py $d/linux/
    cat > $out/bin/sibling-torment <<SH
    #!${stdenv.shell}
    exec ${gjs}/bin/gjs $d/linux/main.js "\$@"
    SH
    chmod +x $out/bin/sibling-torment
    install -Dm644 data/org.sona.SiblingTorment.desktop $out/share/applications/org.sona.SiblingTorment.desktop
    install -Dm644 data/org.sona.SiblingTorment.svg $out/share/icons/hicolor/scalable/apps/org.sona.SiblingTorment.svg
    runHook postInstall
  '';
  preFixup = ''
    gappsWrapperArgs+=(--prefix PATH : ${lib.makeBinPath [ python3 espeak-ng procps gjs ]} --set-default BP_PIPER ${piper-tts}/bin/piper)
  '';
  meta = {
    description = "Sibling Torment: twin sisters and their blind big brother prank each other in a giant mansion. An accessible audio game with 2000 missions and 2000 lessons";
    license = lib.licenses.agpl3Plus;
    mainProgram = "sibling-torment";
    platforms = lib.platforms.linux;
  };
}
