import { contextBridge, ipcRenderer } from "electron";
import type { IpcRendererEvent } from "electron";
import type { ElectronApi, ScanProgress } from "../shared/types";

const electronApi: ElectronApi = {
  ping: () => ipcRenderer.invoke("app:ping"),
  scanFonts: () => ipcRenderer.invoke("fonts:scan"),
  onScanProgress: (callback) => {
    const listener = (_event: IpcRendererEvent, progress: ScanProgress): void =>
      callback(progress);
    ipcRenderer.on("fonts:scan-progress", listener);
    return () => ipcRenderer.removeListener("fonts:scan-progress", listener);
  },
};

contextBridge.exposeInMainWorld("electronApi", electronApi);
