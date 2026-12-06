import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const fixturesDirectory = join(process.cwd(), "tests", "fixtures");

export const ttfFixturePath = join(fixturesDirectory, "latin-regular.ttf");
export const otfFixturePath = join(fixturesDirectory, "latin-regular.otf");
export const banglaFixturePath = join(
  fixturesDirectory,
  "bangla-mina-regular.ttf",
);
export const arabicFixturePath = join(
  fixturesDirectory,
  "arabic-noto-naskh.ttf",
);

export async function createTemporaryFontRoot(): Promise<string> {
  return mkdtemp(join(tmpdir(), "font-vault-m1-"));
}
