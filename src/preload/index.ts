import { contextBridge, ipcRenderer } from "electron";
import type { ElectronApi } from "../shared/types";

const electronApi: ElectronApi = {
  ping: () => ipcRenderer.invoke("app:ping"),
};

contextBridge.exposeInMainWorld("electronApi", electronApi);
