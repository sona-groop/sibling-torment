; SPDX-License-Identifier: AGPL-3.0-or-later
; Copyright (C) 2026 Carol and Josh (jhdrummer3).
Unicode true
!include "MUI2.nsh"
Name "Sibling Torment"
OutFile "${OUT}"
InstallDir "$LOCALAPPDATA\Programs\Sibling Torment"
RequestExecutionLevel user
SetCompressor /SOLID lzma
!define UKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\SiblingTorment"
!define MUI_ICON "${SRC}/resources/app/icon.ico"
!insertmacro MUI_PAGE_LICENSE "${SRC}/LICENSE-SIBLING-TORMENT.txt"
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN "$INSTDIR\SiblingTorment.exe"
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"
Section
  SetOutPath "$INSTDIR"
  File /r "${SRC}/*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortcut "$SMPROGRAMS\Sibling Torment.lnk" "$INSTDIR\SiblingTorment.exe" "" "$INSTDIR\resources\app\icon.ico"
  CreateShortcut "$DESKTOP\Sibling Torment.lnk" "$INSTDIR\SiblingTorment.exe" "" "$INSTDIR\resources\app\icon.ico"
  WriteRegStr HKCU "${UKEY}" "DisplayName" "Sibling Torment"
  WriteRegStr HKCU "${UKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UKEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
SectionEnd
Section "Uninstall"
  Delete "$SMPROGRAMS\Sibling Torment.lnk"
  Delete "$DESKTOP\Sibling Torment.lnk"
  RMDir /r "$LOCALAPPDATA\Programs\Sibling Torment"
  DeleteRegKey HKCU "${UKEY}"
SectionEnd
