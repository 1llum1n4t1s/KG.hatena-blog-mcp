import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const fixturesDir = resolve(dirname(fileURLToPath(import.meta.url)), "../fixtures");

export const readFixture = (name: string): string =>
  readFileSync(resolve(fixturesDir, name), "utf-8");
