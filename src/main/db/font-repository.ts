import { randomUUID } from "node:crypto";
import { isAbsolute, relative, sep } from "node:path";
import type {
  FontExtension,
  FontFile,
  FontStatus,
  ParsedFontFace,
} from "../../shared/types";
import type { FontDatabase } from "./database";

interface RootRow {
  id: string;
}

interface StoredFile {
  path: string;
  size: number;
  mtime: number;
}

interface FontInsert {
  path: string;
  rootId: string;
  faceIndex: number;
  ext: FontExtension;
  size: number;
  mtime: number;
  postscriptName: string | null;
  family: string | null;
  style: string | null;
  typoFamily: string | null;
  typoStyle: string | null;
  fullName: string | null;
  weight: number | null;
  width: number | null;
  italic: number | null;
  isVariable: number;
  axesJson: string;
  glyphCount: number | null;
  designer: string | null;
  foundry: string | null;
  licenseText: string | null;
  licenseUrl: string | null;
  embedFlag: number | null;
  hasLatin: number;
  hasBangla: number;
  hasArabic: number;
  latinCoverage: number;
  banglaCoverage: number;
  arabicCoverage: number;
  status: FontStatus;
  parseError: string | null;
}

export interface ParsedFileBatch {
  file: FontFile;
  faces: ParsedFontFace[];
}

const DATABASE_BATCH_SIZE = 200;

const insertFontSql = `
  INSERT INTO fonts (
    path, root_id, face_index, ext, size, mtime, postscript_name, family,
    style, typo_family, typo_style, full_name, weight, width, italic,
    is_variable, axes_json, glyph_count, designer, foundry, license_text,
    license_url, embed_flag, has_latin, has_bangla, has_arabic,
    latin_coverage, bangla_coverage, arabic_coverage, status, parse_error
  ) VALUES (
    @path, @rootId, @faceIndex, @ext, @size, @mtime, @postscriptName,
    @family, @style, @typoFamily, @typoStyle, @fullName, @weight, @width,
    @italic, @isVariable, @axesJson, @glyphCount, @designer, @foundry,
    @licenseText, @licenseUrl, @embedFlag, @hasLatin, @hasBangla, @hasArabic,
    @latinCoverage, @banglaCoverage, @arabicCoverage, @status, @parseError
  )
`;

export function getOrCreateRoot(
  database: FontDatabase,
  rootPath: string,
): string {
  const existing = database
    .prepare<[string], RootRow>("SELECT id FROM roots WHERE path = ?")
    .get(rootPath);
  if (existing) {
    return existing.id;
  }

  const id = randomUUID();
  database
    .prepare<[string, string]>("INSERT INTO roots (id, path) VALUES (?, ?)")
    .run(id, rootPath);
  return id;
}

export function getKnownFiles(
  database: FontDatabase,
  rootId: string,
): Map<string, StoredFile> {
  const rows = database
    .prepare<[string], StoredFile>(
      `SELECT path, size, mtime FROM fonts
       WHERE root_id = ?
       GROUP BY path`,
    )
    .all(rootId);

  return new Map(rows.map((row) => [row.path, row]));
}

function toFontInsert(
  rootId: string,
  file: FontFile,
  face: ParsedFontFace,
): FontInsert {
  return {
    path: file.path,
    rootId,
    faceIndex: face.faceIndex,
    ext: file.ext,
    size: file.size,
    mtime: file.mtime,
    postscriptName: face.postscriptName,
    family: face.family,
    style: face.style,
    typoFamily: face.typoFamily,
    typoStyle: face.typoStyle,
    fullName: face.fullName,
    weight: face.weight,
    width: face.width,
    italic: face.italic === null ? null : Number(face.italic),
    isVariable: Number(face.isVariable),
    axesJson: JSON.stringify(face.axes),
    glyphCount: face.glyphCount,
    designer: face.designer,
    foundry: face.foundry,
    licenseText: face.licenseText,
    licenseUrl: face.licenseUrl,
    embedFlag: face.embedFlag,
    hasLatin: Number(face.hasLatin),
    hasBangla: Number(face.hasBangla),
    hasArabic: Number(face.hasArabic),
    latinCoverage: face.latinCoverage,
    banglaCoverage: face.banglaCoverage,
    arabicCoverage: face.arabicCoverage,
    status: face.status,
    parseError: face.parseError,
  };
}

export function replaceFilesFonts(
  database: FontDatabase,
  rootId: string,
  parsedFiles: ParsedFileBatch[],
): void {
  const removeExisting = database.prepare<[string, string]>(
    "DELETE FROM fonts WHERE root_id = ? AND path = ?",
  );
  const insertFont = database.prepare<[FontInsert], void>(insertFontSql);

  for (
    let offset = 0;
    offset < parsedFiles.length;
    offset += DATABASE_BATCH_SIZE
  ) {
    const batch = parsedFiles.slice(offset, offset + DATABASE_BATCH_SIZE);
    database.transaction(() => {
      for (const { file, faces } of batch) {
        removeExisting.run(rootId, file.path);
        for (const face of faces) {
          insertFont.run(toFontInsert(rootId, file, face));
        }
      }
    })();
  }
}

export function replaceFileFonts(
  database: FontDatabase,
  rootId: string,
  file: FontFile,
  faces: ParsedFontFace[],
): void {
  replaceFilesFonts(database, rootId, [{ file, faces }]);
}

function isWithinSkippedPath(path: string, skippedPath: string): boolean {
  const pathFromSkippedRoot = relative(skippedPath, path);
  return (
    pathFromSkippedRoot === "" ||
    (pathFromSkippedRoot !== ".." &&
      !pathFromSkippedRoot.startsWith(`..${sep}`) &&
      !isAbsolute(pathFromSkippedRoot))
  );
}

export function removeMissingFiles(
  database: FontDatabase,
  rootId: string,
  currentPaths: Set<string>,
  skippedPaths: string[],
): void {
  const existingPaths = database
    .prepare<[string], { path: string }>(
      "SELECT DISTINCT path FROM fonts WHERE root_id = ?",
    )
    .all(rootId);
  const removePath = database.prepare<[string, string]>(
    "DELETE FROM fonts WHERE root_id = ? AND path = ?",
  );
  const missingPaths = existingPaths
    .map(({ path }) => path)
    .filter(
      (path) =>
        !currentPaths.has(path) &&
        !skippedPaths.some((skippedPath) =>
          isWithinSkippedPath(path, skippedPath),
        ),
    );

  for (
    let offset = 0;
    offset < missingPaths.length;
    offset += DATABASE_BATCH_SIZE
  ) {
    const batch = missingPaths.slice(offset, offset + DATABASE_BATCH_SIZE);
    database.transaction(() => {
      for (const path of batch) {
        removePath.run(rootId, path);
      }
    })();
  }
}

export function finishRootScan(database: FontDatabase, rootId: string): void {
  database
    .prepare<[string, string]>("UPDATE roots SET last_scan_at = ? WHERE id = ?")
    .run(new Date().toISOString(), rootId);
}
