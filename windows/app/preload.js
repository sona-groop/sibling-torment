// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Carol and Josh (jhdrummer3).
// Sibling Torment for Windows: the only things the window may ask of Windows.
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("AppHost", {
  platform: "windows",
  call: (method, args) => ipcRenderer.invoke("host", method, args),
  on: fn => ipcRenderer.on("host-event", (_e, data) => fn(data)),
  screenReader: () => ipcRenderer.sendSync("reader"),
  test: ipcRenderer.sendSync("test")
});
