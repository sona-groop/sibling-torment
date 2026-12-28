# SPDX-License-Identifier: AGPL-3.0-or-later
# Copyright (C) 2026 Carol and Josh (jhdrummer3).
# The Android tools needed to build Sibling Torment for Android.
let
  pkgs = import <nixpkgs> {
    config = { allowUnfree = true; android_sdk.accept_license = true; };
  };
  android = pkgs.androidenv.composeAndroidPackages {
    platformVersions = [ "35" ];
    buildToolsVersions = [ "35.0.0" ];
    includeEmulator = false;
    includeSystemImages = false;
    includeNDK = false;
  };
in pkgs.mkShell {
  packages = [ pkgs.python3 pkgs.zip pkgs.jdk17 android.androidsdk ];
  ANDROID_HOME = "${android.androidsdk}/libexec/android-sdk";
}
