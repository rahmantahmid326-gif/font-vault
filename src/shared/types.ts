export type FontExtension = ".ttf" | ".otf" | ".ttc" | ".woff" | ".woff2";
export type FontStatus = "active" | "broken";

export interface FontFile {
  path: string;
  ext: FontExtension;
  size: number;
  mtime: number;
}

export interface FontAxis {
  name: string;
  min: number;
  default: number;
  max: number;
}

export interface ParsedFontFace {
  faceIndex: number;
  postscriptName: string | null;
  family: string | null;
  style: string | null;
  typoFamily: string | null;
  typoStyle: string | null;
  fullName: string | null;
  weight: number | null;
  width: number | null;
  italic: boolean | null;
  isVariable: boolean;
  axes: Record<string, FontAxis>;
  glyphCount: number | null;
  designer: string | null;
  foundry: string | null;
  licenseText: string | null;
  licenseUrl: string | null;
  embedFlag: number | null;
  hasLatin: boolean;
  hasBangla: boolean;
  hasArabic: boolean;
  latinCoverage: number;
  banglaCoverage: number;
  arabicCoverage: number;
  status: FontStatus;
  parseError: string | null;
}

export interface ScanProgress {
  rootPath: string;
  phase: "discovering" | "parsing" | "complete";
  totalFiles: number;
  processedFiles: number;
  indexedFiles: number;
  skippedFiles: number;
  skippedWithErrorCount: number;
  brokenFiles: number;
  currentPath: string | null;
}

export interface SkippedPathError {
  path: string;
  error: string;
}

export interface FontDiscoveryResult {
  files: FontFile[];
  skippedWithError: SkippedPathError[];
}

export interface ScanResult {
  rootPath: string;
  totalFiles: number;
  indexedFiles: number;
  skippedFiles: number;
  skippedWithError: SkippedPathError[];
  brokenFiles: number;
  elapsedMs: number;
}

export interface ElectronApi {
  ping(): Promise<string>;
  scanFonts(): Promise<ScanResult | null>;
  onScanProgress(callback: (progress: ScanProgress) => void): () => void;
}

declare global {
  interface Window {
    electronApi: ElectronApi;
  }
}
