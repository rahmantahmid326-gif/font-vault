import { describe, expect, it } from "vitest";
import type { ParsedFontFace } from "../src/shared/types";
import { openFontDatabase } from "../src/main/db/database";
import {
  getKnownFiles,
  getOrCreateRoot,
  removeMissingFiles,
  replaceFileFonts,
} from "../src/main/db/font-repository";

const parsedFace: ParsedFontFace = {
  faceIndex: 0,
  postscriptName: "Example-Regular",
  family: "Example",
  style: "Regular",
  typoFamily: "Example",
  typoStyle: "Regular",
  fullName: "Example Regular",
  weight: 400,
  width: 5,
  italic: false,
  isVariable: false,
  axes: {},
  glyphCount: 42,
  designer: null,
  foundry: null,
  licenseText: null,
  licenseUrl: null,
  embedFlag: 8,
  hasLatin: true,
  hasBangla: false,
  hasArabic: false,
  latinCoverage: 100,
  banglaCoverage: 0,
  arabicCoverage: 0,
  status: "active",
  parseError: null,
};

describe("font repository", () => {
  it("persists root and font metadata and removes missing file rows", () => {
    const database = openFontDatabase(":memory:");
    try {
      const rootPath = "/tmp/font-vault-test";
      const rootId = getOrCreateRoot(database, rootPath);
      expect(getOrCreateRoot(database, rootPath)).toBe(rootId);

      replaceFileFonts(
        database,
        rootId,
        {
          path: `${rootPath}/regular.ttf`,
          ext: ".ttf",
          size: 1024,
          mtime: 1234,
        },
        [parsedFace],
      );

      expect(
        getKnownFiles(database, rootId).get(`${rootPath}/regular.ttf`),
      ).toEqual({
        path: `${rootPath}/regular.ttf`,
        size: 1024,
        mtime: 1234,
      });
      expect(
        database
          .prepare<
            [],
            { family: string; postscript_name: string; axes_json: string }
          >("SELECT family, postscript_name, axes_json FROM fonts")
          .get(),
      ).toEqual({
        family: "Example",
        postscript_name: "Example-Regular",
        axes_json: "{}",
      });

      removeMissingFiles(database, rootId, new Set());
      expect(getKnownFiles(database, rootId).size).toBe(0);
    } finally {
      database.close();
    }
  });
});
