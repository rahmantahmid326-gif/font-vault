export interface ElectronApi {
  ping(): Promise<string>;
}

declare global {
  interface Window {
    electronApi: ElectronApi;
  }
}
