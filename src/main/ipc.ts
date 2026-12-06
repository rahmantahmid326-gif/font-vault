import { dialog, ipcMain } from "electron";
import type { FontDatabase } from "./db/database";
import { parseFilesInWorkers } from "./scanner/parse-with-workers";
import { scanRoot } from "./scanner/scan-service";

let scanInProgress = false;

export function registerScannerIpc(database: FontDatabase): void {
  ipcMain.handle("fonts:scan", async (event) => {
    if (scanInProgress) {
      throw new Error("A font scan is already in progress");
    }

    scanInProgress = true;
    try {
      const selection = await dialog.showOpenDialog({
        title: "Choose a font folder",
        properties: ["openDirectory"],
      });
      if (selection.canceled || selection.filePaths.length === 0) {
        return null;
      }

      return await scanRoot(
        database,
        selection.filePaths[0],
        (progress) => {
          if (!event.sender.isDestroyed()) {
            event.sender.send("fonts:scan-progress", progress);
          }
        },
        parseFilesInWorkers,
      );
    } finally {
      scanInProgress = false;
    }
  });
}
