// The genie command line: check, format, genes, variants, build and render, mutate, breed and morph
// creatures, find colours that jump while they morph, translate old Pop creatures, and find the
// beats in a song.

import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { basename, dirname, join } from "node:path";
import {
  breed,
  build,
  check,
  colourJumps,
  familySpread,
  MUSIC_FIELDS,
  musicRange,
  formatDiagnostic,
  formatText,
  morph,
  mulberry32,
  mutate,
  writeGenes,
  valuesOf,
  withKitBlocks,
  type CheckResult,
  type Diagnostic,
  type LineMap,
  type MusicInputs,
} from "@genocode/core";
import { banner } from "./banner.js";
import { beatsText, decodeSong, findBeats, middleTempo } from "./beats.js";
import { PopError, readPopulation } from "./pop.js";
import { translatePopulation } from "./translate.js";
import {
  describeCheck,
  describeGenes,
  describeJumps,
  describeVariants,
  readView,
  renderPng,
  SHEET_VIEWS,
  VIEWS,
} from "./tools.js";

export interface Io {
  out(text: string): void;
  err(text: string): void;
  read(path: string): string;
  /** Reads a file's bytes. Without it, files are read as text. */
  readBytes?(path: string): Uint8Array;
  write(path: string, data: string | Uint8Array): void;
  /** Standard output is a terminal that shows colour. */
  colour?: boolean;
  /**
   * Reads a song's sound as left and right samples at 44.1 kHz, throwing an Error that says what
   * went wrong. Without it, songs can't be read.
   */
  decode?(path: string): { left: Float32Array; right: Float32Array };
}

export const nodeIo: Io = {
  out: (t) => process.stdout.write(t),
  err: (t) => process.stderr.write(t),
  read: (p) => readFileSync(p, "utf8"),
  readBytes: (p) => readFileSync(p),
  write: (p, data) => writeFileSync(p, data),
  colour: process.stdout.isTTY === true && process.env["NO_COLOR"] === undefined,
  decode: decodeSong,
};

const USAGE = `Usage: genie <command> [options] <files…>

Commands:
  check <files…>              report errors and warnings, then OK and what each file
                              holds (genes, parts, variants), or how many problems
  format [--write | --check] <files…>
                              print files in the standard layout; --write saves them,
                              --check only reports files that aren't formatted
  genes <file>                list a creature's genes
  variants <file>             list a creature's variants and the genes each one sets
  build [--json] <file>       build a creature and report its shapes
  render [--size=N] [--time=T] [--beat=B] [--music=bass:0.8,mid_hit:1]
         [--variant=Name] [--view=V | --views[=V,V…]] <file> <out.png>
                              draw a creature as an N×N picture (default 512) at T seconds
                              (default 0, the rest pose), B of the way through a beat
                              (0 to 1, default 0) and with the music values given (most
                              run from 0 to 1, music.note and music.key from 0 to 360,
                              music.balance from -1 to 1; the rest are 0); --variant draws
                              one of its variants.
                              --view sees it from yaw,pitch in degrees (yaw 90 is its right
                              side, 180 the back; pitch 90 looks down from above) or a named
                              view: front, right, back, left, top, bottom, three-quarter.
                              --views draws several named views side by side, N×N each
                              (default front, right, back, top, three-quarter).
                              A pattern file is drawn as a ball wearing it
  mutate [--strength=S] [--seed=N] [--lock=a,b] <file> [out.genie]
                              a variation of a creature: about four genes move, by up to
                              S of their range (0 to 1, default 0.25), or of how far its
                              variants spread them
  breed [--seed=N] [--lock=a,b] <a> <b> [out.genie]
                              a child of two creatures, with A's code: genes with the same
                              name and kind in both are mixed, the rest keep A's values
  morph [--at=T] <a> <b> [out.genie]
                              the creature T of the way from A to B (0 to 1, default 0.5)
  bundle <file> [out.genie]   the file with the kits it uses written into it, as
                              \`kit Name { … }\` blocks holding only what it uses, so it
                              builds anywhere on its own: to share or send it
  jumps <files…>              find where colours jump while a creature morphs through its
                              variants, as blends whose hues pass opposite each other do

  beats [--out-dir=DIR] <song.mp3|wav> [out.beats]
                              find the beats in a song as the GenoCode app hears them, and
                              write the time of each, in seconds from the start, one a line.
                              The file goes next to the song as <song name>.genocode.beats,
                              or to out.beats; --out-dir puts it in the folder DIR instead,
                              and then takes several songs. The beat finder only hears what
                              has played so far, so it needs a few seconds to find the beat.
                              It hears each sound about 12 ms after it starts; that delay is
                              taken off, so each time is when the beat falls in the music.
                              Songs are read with FFmpeg, which must be installed

  translate <file.pop> [out.genie]
                              a rough GenoCode version of a DancerDNA population: one
                              creature, with the other members as variants
  --version                   print genie's version, and the versions of the GenoCode
                              language and of the renderer that draws its pictures

A creature that says \`use Sea\` finds the kit Sea in Sea.genie, in its own folder or in a
kits folder beside it.

mutate, breed and morph print the new creature, or write it to out.genie. For mutate
and breed, --seed makes the result repeatable, and --lock keeps the named genes as they
are. Creatures that say \`breed off\` can't be mutated or bred.
`;

/** The version in a package.json file, or "unknown" if it can't be read. */
function versionIn(file: string | URL): string {
  try {
    return (JSON.parse(readFileSync(file, "utf8")) as { version?: string }).version ?? "unknown";
  } catch {
    return "unknown";
  }
}

/** genie's version, and those of the language (@genocode/core) and renderer (@genocode/render) it uses. */
export function versions(): { genie: string; core: string; render: string } {
  // Neither package exports its package.json: find it next to the code it does export.
  const require = createRequire(import.meta.url);
  const of = (name: string): string => {
    try {
      return versionIn(join(dirname(require.resolve(name)), "..", "package.json"));
    } catch {
      return "unknown";
    }
  };
  return {
    genie: versionIn(new URL("../package.json", import.meta.url)),
    core: of("@genocode/core"),
    render: of("@genocode/render"),
  };
}

/**
 * Where a file finds the kits it uses (docs/LANGUAGE.md section 3.1): `Name.genie` in its own
 * folder, then in a `kits` folder beside it.
 */
export function kitsBeside(io: Io, file: string): (name: string) => string | undefined {
  const folder = dirname(file);
  return (name) => {
    for (const path of [join(folder, `${name}.genie`), join(folder, "kits", `${name}.genie`)]) {
      try {
        return io.read(path);
      } catch {
        // not here: try the next place
      }
    }
    return undefined;
  };
}

function report(io: Io, file: string, lines: LineMap, diagnostics: Diagnostic[]): boolean {
  for (const d of diagnostics) io.err(formatDiagnostic(d, lines, file) + "\n");
  return !diagnostics.some((d) => d.severity === "error");
}

/**
 * Reads `--music`, such as `bass:0.8,note:90`, into music values. Returns what's wrong, if
 * anything is.
 */
export function readMusic(text: string): Partial<MusicInputs> | string {
  const music: Partial<MusicInputs> = {};
  for (const item of text.split(",").filter(Boolean)) {
    const [field, value, extra] = item.split(":");
    if (!(MUSIC_FIELDS as readonly string[]).includes(field!)) {
      return `\`${field}\` isn't a music value; they are ${MUSIC_FIELDS.join(", ")}`;
    }
    // Most music values run from 0 to 1; a few (the note's hue, the balance) have their own range.
    const [least, most] = musicRange(field as keyof MusicInputs);
    const n = Number(value);
    if (value === undefined || value === "" || extra !== undefined || !(n >= least && n <= most)) {
      return `give ${field} a number from ${least} to ${most}, as in ${field}:${0.8 * most}`;
    }
    music[field as keyof MusicInputs] = n;
  }
  return music;
}

/** Runs the command line and returns the exit code. */
export function run(argv: string[], io: Io = nodeIo): number {
  const [command, ...given] = argv;
  // `--out-dir DIR` may also be written `--out-dir=DIR`.
  const rest = given.flatMap((a, i) =>
    a === "--out-dir" && i + 1 < given.length
      ? []
      : given[i - 1] === "--out-dir"
        ? [`--out-dir=${a}`]
        : [a],
  );
  const flags = new Set(rest.filter((a) => a.startsWith("--")).map((a) => a.split("=")[0]!));
  const option = (name: string): string | undefined =>
    rest.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
  const files = rest.filter((a) => !a.startsWith("--"));
  const checkFile = (file: string, text: string): CheckResult =>
    check(text, { kits: kitsBeside(io, file) });
  const read = (file: string): string | undefined => {
    try {
      return io.read(file);
    } catch {
      io.err(`genie: can't read ${file}\n`);
      return undefined;
    }
  };

  if (command === undefined || command === "help" || command === "--help") {
    io.out(`${banner(io.colour ?? false)}
${USAGE}`);
    return command === undefined ? 1 : 0;
  }
  if (command === "--version" || command === "-v" || command === "version") {
    const v = versions();
    io.out(
      `genie ${v.genie}\nlanguage ${v.core} (@genocode/core)\nrenderer ${v.render} (@genocode/render)\n`,
    );
    return 0;
  }
  if (files.length === 0) {
    io.err(`genie ${command}: no files given\n\n${USAGE}`);
    return 1;
  }

  switch (command) {
    case "check": {
      let ok = true;
      for (const file of files) {
        const text = read(file);
        if (text === undefined) {
          ok = false;
          continue;
        }
        const result = checkFile(file, text);
        if (report(io, file, result.lines, result.diagnostics)) {
          io.out(describeCheck(file, result) + "\n");
        } else {
          io.err(describeCheck(file, result) + "\n");
          ok = false;
        }
      }
      return ok ? 0 : 1;
    }

    case "format": {
      let ok = true;
      for (const file of files) {
        const text = read(file);
        if (text === undefined) {
          ok = false;
          continue;
        }
        const result = formatText(text);
        if (result.text === undefined) {
          report(io, file, checkFile(file, text).lines, result.diagnostics);
          ok = false;
          continue;
        }
        if (flags.has("--check")) {
          if (result.text !== text) {
            io.err(`${file}: not formatted\n`);
            ok = false;
          }
        } else if (flags.has("--write")) {
          if (result.text !== text) io.write(file, result.text);
        } else {
          io.out(result.text);
        }
      }
      return ok ? 0 : 1;
    }

    case "genes": {
      const file = files[0]!;
      const text = read(file);
      if (text === undefined) return 1;
      const result = checkFile(file, text);
      if (!report(io, file, result.lines, result.diagnostics)) return 1;
      for (const line of describeGenes(result.genes)) io.out(line + "\n");
      return 0;
    }

    case "variants": {
      const file = files[0]!;
      const text = read(file);
      if (text === undefined) return 1;
      const result = checkFile(file, text);
      if (!report(io, file, result.lines, result.diagnostics)) return 1;
      const lines = describeVariants(result);
      if (lines.length === 0) io.out(`${result.file.name || file} has no variants\n`);
      for (const line of lines) io.out(line + "\n");
      return 0;
    }

    case "jumps": {
      let clean = true;
      for (const file of files) {
        const text = read(file);
        if (text === undefined) return 1;
        const result = checkFile(file, text);
        if (!report(io, file, result.lines, result.diagnostics)) return 1;
        if (result.variants.length === 0) {
          io.out(`${file}: no variants to morph through\n`);
          continue;
        }
        const lines = describeJumps(result, colourJumps(result));
        if (lines.length === 0) io.out(`${file}: no colour jumps\n`);
        for (const line of lines) io.out(`${file}: ${line}\n`);
        clean &&= lines.length === 0;
      }
      return clean ? 0 : 1;
    }

    case "build": {
      const file = files[0]!;
      const text = read(file);
      if (text === undefined) return 1;
      const result = checkFile(file, text);
      if (!report(io, file, result.lines, result.diagnostics)) return 1;
      const built = build(result);
      report(io, file, result.lines, built.diagnostics);
      for (const line of built.printed) io.out(line + "\n");
      if (flags.has("--json")) {
        io.out(JSON.stringify(built.shapes) + "\n");
      } else {
        const counts = new Map<string, number>();
        for (const s of built.shapes) counts.set(s.shape, (counts.get(s.shape) ?? 0) + 1);
        const summary = [...counts].map(([k, n]) => `${n} ${k}${n === 1 ? "" : "s"}`).join(", ");
        io.out(
          `${built.shapes.length} shape${built.shapes.length === 1 ? "" : "s"}${summary ? `: ${summary}` : ""}\n`,
        );
      }
      return built.ok ? 0 : 1;
    }

    case "render": {
      const [file, out] = files;
      if (out === undefined) {
        io.err(`genie render: give a creature file and the picture to write\n\n${USAGE}`);
        return 1;
      }
      const size = Number(option("size") ?? 512);
      if (!Number.isInteger(size) || size < 16 || size > 8192) {
        io.err("genie render: --size must be a whole number from 16 to 8192\n");
        return 1;
      }
      const time = Number(option("time") ?? 0);
      if (!Number.isFinite(time) || time < 0) {
        io.err("genie render: --time must be a number of seconds, 0 or more\n");
        return 1;
      }
      const beat = Number(option("beat") ?? 0);
      if (!(beat >= 0 && beat <= 1)) {
        io.err("genie render: --beat must be a number from 0 to 1\n");
        return 1;
      }
      const music = readMusic(option("music") ?? "");
      if (typeof music === "string") {
        io.err(`genie render: --music: ${music}\n`);
        return 1;
      }
      const one = option("view");
      const several = flags.has("--views") ? (option("views") ?? SHEET_VIEWS.join(",")) : undefined;
      if (one !== undefined && several !== undefined) {
        io.err("genie render: give --view or --views, not both\n");
        return 1;
      }
      const views = [];
      for (const v of one !== undefined ? [one] : (several?.split(",") ?? [])) {
        const view = one !== undefined ? readView(v) : VIEWS[v];
        if (view === undefined) {
          io.err(
            `genie render: --views: \`${v}\` isn't a view; they are ${Object.keys(VIEWS).join(", ")}\n`,
          );
          return 1;
        }
        if (typeof view === "string") {
          io.err(`genie render: --view: ${view}\n`);
          return 1;
        }
        views.push(view);
      }
      if (size * views.length > 16384) {
        io.err(
          `genie render: ${views.length} views of ${size}×${size} make too wide a picture; give a smaller --size\n`,
        );
        return 1;
      }
      const text = read(file!);
      if (text === undefined) return 1;
      const result = checkFile(file!, text);
      if (!report(io, file!, result.lines, result.diagnostics)) return 1;
      const name = option("variant");
      const variant = name === undefined ? undefined : result.variants.find((v) => v.name === name);
      if (name !== undefined && !variant) {
        const names = result.variants.map((v) => v.name);
        io.err(
          `genie render: ${file} has no variant \`${name}\`` +
            (names.length > 0 ? `; it has ${names.join(", ")}\n` : "; it has none\n"),
        );
        return 1;
      }
      const { png, built } = renderPng(result, {
        size,
        time,
        beat,
        music,
        genes: variant?.values,
        ...(views.length > 0 ? { views } : {}),
      });
      report(io, file!, result.lines, built.diagnostics);
      io.write(out, png);
      return built.ok ? 0 : 1;
    }

    case "mutate":
    case "breed":
    case "morph": {
      const inputs = command === "mutate" ? 1 : 2;
      if (files.length < inputs) {
        io.err(
          `genie ${command}: give ${inputs === 1 ? "a creature file" : "two creature files"}\n\n${USAGE}`,
        );
        return 1;
      }
      const out = files[inputs];
      const strength = Number(option("strength") ?? 0.25);
      if (!(strength >= 0 && strength <= 1)) {
        io.err("genie mutate: --strength must be a number from 0 to 1\n");
        return 1;
      }
      const at = Number(option("at") ?? 0.5);
      if (!(at >= 0 && at <= 1)) {
        io.err("genie morph: --at must be a number from 0 to 1\n");
        return 1;
      }
      const seed = option("seed");
      if (seed !== undefined && !/^\d+$/.test(seed)) {
        io.err(`genie ${command}: --seed must be a whole number\n`);
        return 1;
      }
      const random = seed === undefined ? Math.random : mulberry32(Number(seed));
      const locked = new Set(option("lock")?.split(",").filter(Boolean));

      const programs: CheckResult[] = [];
      for (const file of files.slice(0, inputs)) {
        const text = read(file);
        if (text === undefined) return 1;
        const result = checkFile(file, text);
        if (!report(io, file, result.lines, result.diagnostics)) return 1;
        if (command !== "morph" && !result.breedable) {
          io.err(
            `genie ${command}: ${file} says \`breed off\`: its children don't keep its look\n`,
          );
          return 1;
        }
        programs.push(result);
      }
      const [a, b] = programs as [CheckResult, CheckResult | undefined];
      let program = a;
      let values;
      if (command === "mutate") {
        const family = [undefined, ...a.variants.map((v) => v.values)];
        const spread =
          family.length > 1
            ? familySpread(
                a.genes,
                family.map((v) => valuesOf(a.genes, v)),
              )
            : undefined;
        values = mutate(a.genes, undefined, { strength, random, locked, spread });
      } else if (command === "breed") {
        // B passes on only the genes it shares with A by full name and kind.
        const kinds = new Map(b!.genes.map((g) => [g.fullName, g.kind]));
        if (!a.genes.some((g) => kinds.get(g.fullName) === g.kind)) {
          io.err(
            `genie breed: warning: ${files[0]} and ${files[1]} share no genes, so the child is ${files[0]} unchanged\n`,
          );
        }
        values = breed({ genes: a.genes }, { genes: b!.genes }, { random, locked });
      } else {
        const m = morph({ genes: a.genes }, { genes: b!.genes }, at);
        if (m.from === "b") program = b!;
        values = m.values;
      }
      const text = writeGenes(program, values);
      if (out === undefined) io.out(text);
      else io.write(out, text);
      return 0;
    }

    case "bundle": {
      const [file, out] = files as [string | undefined, string | undefined];
      if (file === undefined) {
        io.err(`genie bundle: give a file\n\n${USAGE}`);
        return 1;
      }
      const text = read(file);
      if (text === undefined) return 1;
      const result = checkFile(file, text);
      if (!report(io, file, result.lines, result.diagnostics)) return 1;
      const bundled = withKitBlocks(result);
      if (bundled === text) {
        io.err(`genie bundle: ${file} uses no kits from other files, so it's already on its own\n`);
      }
      if (out === undefined) io.out(bundled);
      else io.write(out, bundled);
      return 0;
    }

    case "beats": {
      const folder = option("out-dir");
      if (flags.has("--out-dir") && !folder) {
        io.err(`genie beats: give the folder to write into, as in --out-dir=beats\n`);
        return 1;
      }
      if (folder === undefined && files.length > 2) {
        io.err(
          `genie beats: give one song and where to write its beats, or --out-dir=DIR to find the beats in several songs\n`,
        );
        return 1;
      }
      if (io.decode === undefined) {
        io.err("genie beats: songs can't be read here\n");
        return 1;
      }
      const songs = folder === undefined ? files.slice(0, 1) : files;
      let ok = true;
      for (const song of songs) {
        const name = basename(song).replace(/\.[^.]+$/, "");
        const out =
          folder !== undefined
            ? join(folder, `${name}.genocode.beats`)
            : (files[1] ?? join(dirname(song), `${name}.genocode.beats`));
        let sound;
        try {
          sound = io.decode(song);
        } catch (e) {
          io.err(`genie beats: can't read ${song}: ${(e as Error).message}\n`);
          ok = false;
          continue;
        }
        const beats = findBeats(sound.left, sound.right);
        try {
          io.write(out, beatsText(beats));
        } catch {
          io.err(`genie beats: can't write ${out}: does its folder exist?\n`);
          ok = false;
          continue;
        }
        const tempo = middleTempo(beats);
        io.out(
          beats.length === 0
            ? `${song}: no beat found, so ${out} is empty\n`
            : `${song}: ${beats.length} beat${beats.length === 1 ? "" : "s"}${tempo === undefined ? "" : `, about ${Math.round(tempo)} a minute`}, written to ${out}\n`,
        );
      }
      return ok ? 0 : 1;
    }

    case "translate": {
      const [file, out] = files as [string, string | undefined];
      let bytes: Uint8Array;
      try {
        bytes = io.readBytes ? io.readBytes(file) : new TextEncoder().encode(io.read(file));
      } catch {
        io.err(`genie: can't read ${file}\n`);
        return 1;
      }
      const base = file.split(/[\\/]/).pop()!;
      let translation;
      try {
        const population = readPopulation(bytes);
        translation = translatePopulation(base.replace(/\.\w+$/, ""), population.genomes, base);
      } catch (e) {
        if (!(e instanceof PopError)) throw e;
        io.err(`genie translate: ${file}: ${e.message}\n`);
        return 1;
      }
      for (const w of translation.warnings) io.err(`${file}: ${w}\n`);
      const result = check(translation.text);
      const problems = result.diagnostics.length;
      if (problems > 0) {
        io.err(
          `${file}: the translation has ${problems} problem${problems === 1 ? "" : "s"} to fix by hand:\n`,
        );
        report(io, out ?? "(output)", result.lines, result.diagnostics);
      }
      if (out === undefined) io.out(translation.text);
      else io.write(out, translation.text);
      return 0;
    }

    default:
      io.err(`genie: unknown command \`${command}\`\n\n${USAGE}`);
      return 1;
  }
}
