import { app, BrowserWindow, dialog, ipcMain } from "electron";
import { join } from "node:path";
import { openFontDatabase } from "./db/database";
import { registerScannerIpc } from "./ipc";

function createWindow(): void {
  const window = new BrowserWindow({
    width: 1280,
    height: 800,
    show: false,
    webPreferences: {
      preload: join(__dirname, "../preload/index.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  window.webContents.on("will-navigate", (event) => event.preventDefault());
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.on("ready-to-show", () => window.show());

  if (!app.isPackaged && process.env.ELECTRON_RENDERER_URL) {
    void window.loadURL(process.env.ELECTRON_RENDERER_URL);
  } else {
    void window.loadFile(join(__dirname, "../renderer/index.html"));
  }
}

let database: ReturnType<typeof openFontDatabase> | undefined;

app
  .whenReady()
  .then(() => {
    database = openFontDatabase(
      join(app.getPath("userData"), "font-vault.sqlite"),
    );
    registerScannerIpc(database);
    ipcMain.handle("app:ping", () => "pong");
    createWindow();

    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createWindow();
      }
    });
  })
  .catch((error: unknown) => {
    const message = error instanceof Error ? error.stack ?? error.message : String(error);
    dialog.showErrorBox("Font Vault failed to start", message);
    app.quit();
  });

app.on("before-quit", () => database?.close());

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});
