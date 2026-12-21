import { readFileSync } from "node:fs";
import { check } from "@genocode/core";
import { describe, expect, it } from "vitest";
import { describeCheck, describeGenes, describeVariants } from "./tools.js";

// packages/cli/README.md is the npm page; the repository's README.md holds the same text, with
// the development notes after it.
const page = readFileSync(new URL("../README.md", import.meta.url), "utf8");
const repo = readFileSync(new URL("../../../README.md", import.meta.url), "utf8");
const flower = page.match(/^```\n(creature Flower\n[\s\S]*?)^```$/m)?.[1] ?? "";

describe("the README", () => {
  it("is the same on npm and in the repository", () => {
    const text = page.slice(page.indexOf("\n"), page.indexOf("## License\n"));
    expect(repo).toContain(text);
  });

  it("shows what genie says about its flower", () => {
    const program = check(flower);
    expect(program.ok).toBe(true);
    expect(page).toContain(`\n${describeCheck("Flower.genie", program)}\n`);
    const listed = [...describeGenes(program.genes), ...describeVariants(program)].join("\n");
    expect(page).toContain(`\n${listed}\n`);
  });
});
