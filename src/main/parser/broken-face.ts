import type { ParsedFontFace } from "../../shared/types";

export function createBrokenFontFace(
  error: unknown,
  faceIndex = 0,
): ParsedFontFace {
  return {
    faceIndex,
    postscriptName: null,
    family: null,
    style: null,
    typoFamily: null,
    typoStyle: null,
    fullName: null,
    weight: null,
    width: null,
    italic: null,
    isVariable: false,
    axes: {},
    glyphCount: null,
    designer: null,
    foundry: null,
    licenseText: null,
    licenseUrl: null,
    embedFlag: null,
    hasLatin: false,
    hasBangla: false,
    hasArabic: false,
    latinCoverage: 0,
    banglaCoverage: 0,
    arabicCoverage: 0,
    status: "broken",
    parseError: error instanceof Error ? error.message : String(error),
  };
}
