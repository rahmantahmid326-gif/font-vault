import { rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  calculateFontCoverage,
  parseFontFile,
} from "../src/main/parser/parse-font";
import {
  arabicFixturePath,
  banglaFixturePath,
  createTemporaryFontRoot,
  ttfFixturePath,
} from "./font-fixtures";

let temporaryRoot: string | undefined;

afterEach(async () => {
  if (temporaryRoot) {
    await rm(temporaryRoot, { recursive: true });
    temporaryRoot = undefined;
  }
});

describe("parseFontFile", () => {
  it("extracts metadata from a valid font", () => {
    const faces = parseFontFile(ttfFixturePath);

    expect(faces).toHaveLength(1);
    expect(faces[0]).toMatchObject({
      family: expect.any(String),
      fullName: expect.any(String),
      status: "active",
    });
    expect(faces[0].glyphCount).toBeGreaterThan(0);
    expect(faces[0].parseError).toBeNull();
  });

  it("detects Bangla and Arabic coverage in the real fixture fonts", () => {
    const banglaFaces = parseFontFile(banglaFixturePath);
    const arabicFaces = parseFontFile(arabicFixturePath);

    expect(banglaFaces[0]).toMatchObject({
      hasBangla: true,
    });
    expect(banglaFaces[0].banglaCoverage).toBeGreaterThanOrEqual(90);
    expect(arabicFaces[0]).toMatchObject({
      hasArabic: true,
    });
    expect(arabicFaces[0].arabicCoverage).toBeGreaterThanOrEqual(90);
  });

  it("returns a broken record for corrupt font data without throwing", async () => {
    temporaryRoot = await createTemporaryFontRoot();
    const corruptPath = join(temporaryRoot, "corrupt.ttf");
    await writeFile(corruptPath, Buffer.from("not a font"));

    const faces = parseFontFile(corruptPath);

    expect(faces).toHaveLength(1);
    expect(faces[0].status).toBe("broken");
    expect(faces[0].parseError).toBeTruthy();
  });
});

describe("calculateFontCoverage", () => {
  it("measures Latin, Bangla, and Arabic coverage against their required sets", () => {
    const characters = [
      ...Array.from({ length: 26 }, (_, index) => 0x0041 + index),
      ...Array.from({ length: 26 }, (_, index) => 0x0061 + index),
      ...Array.from({ length: 10 }, (_, index) => 0x0030 + index),
      ...Array.from({ length: 128 }, (_, index) => 0x0980 + index).filter(
        (codePoint) => /\p{Assigned}/u.test(String.fromCodePoint(codePoint)),
      ),
      ...Array.from({ length: 42 }, (_, index) => 0x0621 + index),
      ...Array.from({ length: 10 }, (_, index) => 0x0660 + index),
    ];

    expect(calculateFontCoverage(characters)).toEqual({
      latinCoverage: 100,
      banglaCoverage: 100,
      arabicCoverage: 100,
    });
    expect(
      calculateFontCoverage(
        characters.filter((codePoint) => codePoint !== 0x09cd),
      ).banglaCoverage,
    ).toBeLessThan(100);
  });
});
