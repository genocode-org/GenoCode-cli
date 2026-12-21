// Draws the pictures in packages/cli/README.md into docs/readme/, by running the README's own
// commands on the README's flower, with the built genie, each picture 256×256:
//
//   npm run build && node docs/readme-pictures.mjs

import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const genie = join(root, "packages/cli/dist/main.js");
const out = join(root, "docs/readme");
mkdirSync(out, { recursive: true });

const readme = readFileSync(join(root, "packages/cli/README.md"), "utf8");
const flower = readme.match(/^```\n(creature Flower\n[\s\S]*?)^```$/m)?.[1];
if (!flower) throw new Error("packages/cli/README.md has no Flower");

const work = mkdtempSync(join(tmpdir(), "genie-readme-"));
const run = (...args) => execFileSync(process.execPath, [genie, ...args], { cwd: work });
try {
  writeFileSync(join(work, "Flower.genie"), flower);
  run("mutate", "--strength=0.8", "--seed=39", "Flower.genie", "Mutant.genie");
  run("breed", "--seed=2", "Flower.genie", "Mutant.genie", "Child.genie");
  run("morph", "Flower.genie", "Mutant.genie", "Between.genie");
  run("render", "--size=256", "--views=front,top", "Flower.genie", join(out, "sides.png"));
  for (const name of ["Flower", "Mutant", "Child", "Between"]) {
    run("render", "--size=256", `${name}.genie`, join(out, `${name.toLowerCase()}.png`));
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}
console.log("docs/readme: sides.png, flower.png, mutant.png, child.png, between.png");
