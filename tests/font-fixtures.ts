import { existsSync } from "node:fs";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const ttfCandidates = [
  "/System/Library/Fonts/Supplemental/Arial.ttf",
  "/System/Library/Fonts/SFNS.ttf",
  "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
  "C:/Windows/Fonts/arial.ttf",
];

export const ttfFixturePath = ttfCandidates.find(existsSync);
export const otfFixturePath = [
  "/System/Library/Fonts/Supplemental/STIXGeneral.otf",
  "/System/Library/Fonts/LastResort.otf",
].find(existsSync);
export const ttcFixturePath = [
  "/System/Library/Fonts/AppleSDGothicNeo.ttc",
].find(existsSync);

export async function createTemporaryFontRoot(): Promise<string> {
  return mkdtemp(join(tmpdir(), "font-vault-m1-"));
}
