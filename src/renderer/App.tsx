import { useEffect, useState } from "react";
import type { ScanProgress, ScanResult } from "../shared/types";

export default function App() {
  const [progress, setProgress] = useState<ScanProgress | null>(null);
  const [result, setResult] = useState<ScanResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isScanning, setIsScanning] = useState(false);

  useEffect(() => window.electronApi.onScanProgress(setProgress), []);

  async function handleScan(): Promise<void> {
    setIsScanning(true);
    setProgress(null);
    setResult(null);
    setError(null);
    try {
      setResult(await window.electronApi.scanFonts());
    } catch (scanError) {
      setError(
        scanError instanceof Error ? scanError.message : String(scanError),
      );
    } finally {
      setIsScanning(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-950 px-6 text-slate-100">
      <section className="w-full max-w-xl rounded-2xl border border-slate-800 bg-slate-900 p-8 shadow-xl">
        <h1 className="text-3xl font-semibold">Font Vault</h1>
        <p className="mt-2 text-slate-400">
          Select a font folder to scan and index its fonts.
        </p>
        <button
          className="mt-6 rounded-lg bg-indigo-500 px-4 py-2 font-medium text-white transition hover:bg-indigo-400 disabled:cursor-not-allowed disabled:opacity-50"
          disabled={isScanning}
          onClick={() => void handleScan()}
          type="button"
        >
          {isScanning ? "Scanning..." : "Choose folder and scan"}
        </button>

        {progress && (
          <div aria-live="polite" className="mt-6">
            <p className="text-sm text-slate-300">
              {progress.phase === "discovering"
                ? "Finding font files..."
                : `${progress.processedFiles} of ${progress.totalFiles} files processed`}
            </p>
            {progress.phase !== "discovering" && (
              <progress
                className="mt-3 h-2 w-full accent-indigo-400"
                max={Math.max(progress.totalFiles, 1)}
                value={progress.processedFiles}
              />
            )}
            {progress.currentPath && (
              <p className="mt-2 truncate text-xs text-slate-500">
                {progress.currentPath}
              </p>
            )}
            {progress.skippedWithErrorCount > 0 && (
              <p className="mt-2 text-sm text-amber-300">
                Skipped {progress.skippedWithErrorCount} paths due to errors.
              </p>
            )}
          </div>
        )}

        {result && (
          <p aria-live="polite" className="mt-6 text-sm text-slate-300">
            Indexed {result.indexedFiles} files; skipped {result.skippedFiles}
            unchanged; found {result.brokenFiles} broken; skipped{" "}
            {result.skippedWithError.length} paths with errors.
          </p>
        )}
        {result && result.skippedWithError.length > 0 && (
          <details className="mt-3 text-sm text-amber-300">
            <summary className="cursor-pointer">Show skipped paths</summary>
            <ul className="mt-2 space-y-1">
              {result.skippedWithError.map(({ path, error }) => (
                <li className="break-all" key={`${path}:${error}`}>
                  {path}: {error}
                </li>
              ))}
            </ul>
          </details>
        )}
        {error && (
          <p aria-live="assertive" className="mt-6 text-sm text-red-300">
            {error}
          </p>
        )}
      </section>
    </main>
  );
}
