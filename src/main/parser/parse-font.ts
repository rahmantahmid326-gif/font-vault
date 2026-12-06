import { openSync } from "fontkit";
import type { Font, FontCollection } from "fontkit";
import type { FontAxis, ParsedFontFace } from "../../shared/types";

const ASSIGNED_CHARACTER = /\p{Assigned}/u;
const MIN_LANGUAGE_COVERAGE = 90;

function isFontCollection(
  result: Font | FontCollection,
): result is FontCollection {
  return "fonts" in result && Array.isArray(result.fonts);
}

function measureCoverage(
  characterSet: Set<number>,
  start: number,
  end: number,
  assignedOnly = false,
): number {
  let required = 0;
  let present = 0;

  for (let codePoint = start; codePoint <= end; codePoint += 1) {
    if (
      assignedOnly &&
      !ASSIGNED_CHARACTER.test(String.fromCodePoint(codePoint))
    ) {
      continue;
    }

    required += 1;
    if (characterSet.has(codePoint)) {
      present += 1;
    }
  }

  return required === 0 ? 0 : (present / required) * 100;
}

function measureLatinCoverage(characterSet: Set<number>): number {
  const required = [
    ...Array.from({ length: 26 }, (_, index) => 0x0041 + index),
    ...Array.from({ length: 26 }, (_, index) => 0x0061 + index),
    ...Array.from({ length: 10 }, (_, index) => 0x0030 + index),
  ];
  const present = required.filter((codePoint) => characterSet.has(codePoint));
  return (present.length / required.length) * 100;
}

function getEmbedFlag(font: Font): number | null {
  const fsType = font["OS/2"]?.fsType;
  if (!fsType) {
    return null;
  }

  return (
    (fsType.noEmbedding ? 0x0002 : 0) |
    (fsType.viewOnly ? 0x0004 : 0) |
    (fsType.editable ? 0x0008 : 0) |
    (fsType.noSubsetting ? 0x0100 : 0) |
    (fsType.bitmapOnly ? 0x0200 : 0)
  );
}

function parseFace(font: Font, faceIndex: number): ParsedFontFace {
  const os2 = font["OS/2"];
  const characterSet = new Set(font.characterSet);
  const { latinCoverage, banglaCoverage, arabicCoverage } =
    calculateFontCoverage(characterSet);
  const axes: Record<string, FontAxis> = {};
  for (const [tag, axis] of Object.entries(font.variationAxes)) {
    if (
      axis &&
      typeof axis.name === "string" &&
      typeof axis.min === "number" &&
      typeof axis.default === "number" &&
      typeof axis.max === "number"
    ) {
      axes[tag] = {
        name: axis.name,
        min: axis.min,
        default: axis.default,
        max: axis.max,
      };
    }
  }

  return {
    faceIndex,
    postscriptName: font.postscriptName || null,
    family: font.familyName || null,
    style: font.subfamilyName || null,
    typoFamily:
      font.getName("preferredFamily", "en") || font.familyName || null,
    typoStyle:
      font.getName("preferredSubfamily", "en") || font.subfamilyName || null,
    fullName: font.fullName || null,
    weight: os2?.usWeightClass ?? null,
    width: os2?.usWidthClass ?? null,
    italic: os2
      ? os2.fsSelection.italic || os2.fsSelection.oblique
      : font.italicAngle !== 0,
    isVariable: Object.keys(axes).length > 0,
    axes,
    glyphCount: font.numGlyphs,
    designer: font.getName("designer", "en"),
    foundry: font.getName("manufacturer", "en"),
    licenseText: font.getName("license", "en"),
    licenseUrl: font.getName("licenseURL", "en"),
    embedFlag: getEmbedFlag(font),
    hasLatin: latinCoverage === 100,
    hasBangla:
      banglaCoverage >= MIN_LANGUAGE_COVERAGE && characterSet.has(0x09cd),
    hasArabic: arabicCoverage >= MIN_LANGUAGE_COVERAGE,
    latinCoverage,
    banglaCoverage,
    arabicCoverage,
    status: "active",
    parseError: null,
  };
}

function brokenFace(error: unknown): ParsedFontFace {
  return {
    faceIndex: 0,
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

export function parseFontFile(path: string): ParsedFontFace[] {
  try {
    const result = openSync(path);
    const fonts = isFontCollection(result) ? result.fonts : [result];
    if (fonts.length === 0) {
      return [brokenFace(new Error("Font collection contains no faces"))];
    }
    return fonts.map((font, faceIndex) => parseFace(font, faceIndex));
  } catch (error) {
    return [brokenFace(error)];
  }
}

export function calculateFontCoverage(characterSet: Iterable<number>): {
  latinCoverage: number;
  banglaCoverage: number;
  arabicCoverage: number;
} {
  const characters = new Set(characterSet);
  const arabicLetters = measureCoverage(characters, 0x0621, 0x064a);
  const arabicDigits = measureCoverage(characters, 0x0660, 0x0669);

  return {
    latinCoverage: measureLatinCoverage(characters),
    banglaCoverage: measureCoverage(characters, 0x0980, 0x09ff, true),
    arabicCoverage: (arabicLetters * 42 + arabicDigits * 10) / 52,
  };
}
