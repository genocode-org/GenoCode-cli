import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { run, type Io } from "./index.js";

function memoryIo(
  files: Record<string, string>,
): Io & { stdout: string; stderr: string; files: Record<string, string> } {
  const io = {
    stdout: "",
    stderr: "",
    files,
    out: (t: string) => {
      io.stdout += t;
    },
    err: (t: string) => {
      io.stderr += t;
    },
    read: (p: string) => {
      const text = files[p];
      if (text === undefined) throw new Error("missing");
      return text;
    },
    write: (p: string, t: string | Uint8Array) => {
      files[p] = typeof t === "string" ? t : `<${t.length} bytes>`;
    },
  };
  return io;
}

const GOOD = "creature T\ngene n = 2 in 1..4 step 1  // how many\nrepeat n {\n  lay\n}\n";

describe("genie", () => {
  it("checks files and reports problems with their place", () => {
    const io = memoryIo({ "good.genie": GOOD, "bad.genie": "creature B\nforward red\n" });
    expect(run(["check", "good.genie"], io)).toBe(0);
    expect(run(["check", "good.genie", "bad.genie"], io)).toBe(1);
    expect(io.stdout).toBe(
      "good.genie: OK — creature T, 1 gene\ngood.genie: OK — creature T, 1 gene\n",
    );
    expect(io.stderr).toBe(
      "bad.genie:2:9: error: `forward` needs a number, not a colour.\nbad.genie: 1 error\n",
    );
  });

  it("formats to stdout, checks and writes", () => {
    const io = memoryIo({ "a.genie": "creature A\nforward  1+2\n" });
    expect(run(["format", "a.genie"], io)).toBe(0);
    expect(io.stdout).toBe("creature A\nforward 1 + 2\n");
    expect(run(["format", "--check", "a.genie"], io)).toBe(1);
    expect(run(["format", "--write", "a.genie"], io)).toBe(0);
    expect(io.files["a.genie"]).toBe("creature A\nforward 1 + 2\n");
    expect(run(["format", "--check", "a.genie"], io)).toBe(0);
  });

  it("bundles a creature with the kits it uses, so it checks on its own", () => {
    const sea =
      "kit Sea\n\npart tentacle(n) {\n  repeat n {\n    forward 1\n    lay\n  }\n}\n\npart fin() {\n  lay\n}\n";
    const squid = "creature Squid\nuse Sea tentacle 1\n\ntentacle(2)\n";
    const io = memoryIo({ "sea/kits/Sea.genie": sea, "sea/Squid.genie": squid });
    expect(run(["bundle", "sea/Squid.genie", "out/Squid.genie"], io)).toBe(0);
    const bundled = io.files["out/Squid.genie"]!;
    expect(bundled).toBe(
      `${squid}\nkit Sea {\n  part tentacle(n) {\n    repeat n {\n      forward 1\n      lay\n    }\n  }\n}\n`,
    );
    // Away from its kits folder, it still checks.
    expect(run(["check", "out/Squid.genie"], io)).toBe(0);
    expect(io.stderr).toBe("");

    expect(run(["bundle", "out/Squid.genie"], io)).toBe(0);
    expect(io.stdout).toContain(bundled);
    expect(io.stderr).toBe(
      "genie bundle: out/Squid.genie uses no kits from other files, so it's already on its own\n",
    );
  });

  it("finds kits beside the creature, then in a kits folder", () => {
    const kit =
      "kit Sea\n\npart tentacle(n) {\n  gene reach = 2 in 1..4\n  repeat n {\n    forward reach\n    lay\n  }\n}\n";
    const squid = "creature Squid\nuse Sea {\n  tentacle.reach = 3\n}\n\ntentacle(2)\n";
    for (const at of ["sea/Sea.genie", "sea/kits/Sea.genie"]) {
      const io = memoryIo({ "sea/Squid.genie": squid, [at]: kit });
      expect(run(["check", "sea/Squid.genie"], io)).toBe(0);
      expect(io.stdout).toBe("sea/Squid.genie: OK — creature Squid, 1 gene, uses Sea\n");
      expect(run(["genes", "sea/Squid.genie"], io)).toBe(0);
      expect(io.stdout).toContain("Sea.tentacle.reach = 3 in 1..4\n");
      expect(run(["build", "sea/Squid.genie"], io)).toBe(0);
    }
    const io = memoryIo({ "Squid.genie": squid });
    expect(run(["check", "Squid.genie"], io)).toBe(1);
    expect(io.stderr).toContain("There's no kit called `Sea`.");
  });

  it("mutates a creature's kit genes in its `use` block", () => {
    const kit = "kit Sea\n\ngene wet = 1 in 0..2\n\npart drop {\n  lay { grow wet }\n}\n";
    const io = memoryIo({ "Sea.genie": kit, "Dot.genie": "creature Dot\nuse Sea\n\ndrop\n" });
    // each gene changes at most half the time, so some seeds leave it as it is.
    const outs = [...Array(20).keys()].map((seed) => {
      expect(run(["mutate", `--seed=${seed}`, "--strength=1", "Dot.genie", "Out.genie"], io)).toBe(
        0,
      );
      return io.files["Out.genie"]!;
    });
    const changed = outs.filter((t) => t !== "creature Dot\nuse Sea\n\ndrop\n");
    expect(changed.length).toBeGreaterThan(0);
    for (const t of changed)
      expect(t).toMatch(/^creature Dot\nuse Sea \{\n  wet = [\d.]+\n\}\n\ndrop\n$/);
  });

  it("lists genes", () => {
    const io = memoryIo({ "good.genie": GOOD });
    expect(run(["genes", "good.genie"], io)).toBe(0);
    expect(io.stdout).toBe("n = 2 in 1..4 step 1 // how many\n");
  });

  it("lists variants and the genes each one sets", () => {
    const io = memoryIo({
      "good.genie": GOOD,
      "family.genie": `${GOOD}\nvariant Many { n = 4 }\n\nvariant Same {}\n`,
    });
    expect(run(["variants", "family.genie"], io)).toBe(0);
    expect(io.stdout).toBe("Many\n  n = 4\nSame\n  (sets no genes)\n");
    io.stdout = "";
    expect(run(["variants", "good.genie"], io)).toBe(0);
    expect(io.stdout).toBe("T has no variants\n");
  });

  it("finds colours that jump while a creature morphs", () => {
    // Beads shading the short way from red to a hue `gap` on, which switches sides at 180.
    const beads = (colour: string) =>
      `creature Beads\ngene gap = 150 in 0..360\nrepeat 8 as i {\n  colour ${colour}\n  lay\n  forward 1.5\n}\n\nvariant Wide {\n  gap = 210\n}\n`;
    const io = memoryIo({
      "mix.genie": beads("mix(hsv(0, 1, 1), hsv(gap, 1, 1), i / 7)"),
      "hues.genie": beads("hsv(mix(0, gap, i / 7), 1, 1)"),
      "good.genie": GOOD,
    });
    expect(run(["jumps", "mix.genie"], io)).toBe(1);
    expect(io.stdout).toBe(
      "mix.genie: Beads to Wide: colours jump once, by up to 154°, first 50% of the way\n" +
        "mix.genie: Wide to Beads: colours jump once, by up to 154°, first 50% of the way\n",
    );
    io.stdout = "";
    expect(run(["jumps", "hues.genie", "good.genie"], io)).toBe(0);
    expect(io.stdout).toBe(
      "hues.genie: no colour jumps\ngood.genie: no variants to morph through\n",
    );
  });

  it("builds creatures", () => {
    const io = memoryIo({ "good.genie": GOOD });
    expect(run(["build", "good.genie"], io)).toBe(0);
    expect(io.stdout).toBe("2 shapes: 2 balls\n");
  });

  it("renders pictures", () => {
    const io = memoryIo({ "good.genie": GOOD });
    let written: Uint8Array | undefined;
    io.write = (_p, data) => {
      written = data as Uint8Array;
    };
    expect(run(["render", "--size=32", "good.genie", "out.png"], io)).toBe(0);
    expect(Array.from(written!.slice(0, 8))).toEqual([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ]);
    expect(run(["render", "--size=3", "good.genie", "out.png"], io)).toBe(1);
    expect(run(["render", "--time=-1", "good.genie", "out.png"], io)).toBe(1);
    expect(run(["render", "good.genie"], io)).toBe(1);
  });

  it("renders a creature at a moment in time", () => {
    // Two balls that move apart as time goes by.
    const io = memoryIo({ "live.genie": "creature L\nlay\nmove (1 + 3 * time, 0, 0)\nlay\n" });
    const pictures: Uint8Array[] = [];
    io.write = (_p, data) => {
      pictures.push(data as Uint8Array);
    };
    expect(run(["render", "--size=32", "live.genie", "a.png"], io)).toBe(0);
    expect(run(["render", "--size=32", "--time=0", "live.genie", "b.png"], io)).toBe(0);
    expect(run(["render", "--size=32", "--time=1", "live.genie", "c.png"], io)).toBe(0);
    expect(pictures[0]).toEqual(pictures[1]);
    expect(pictures[2]).not.toEqual(pictures[0]);
  });

  it("renders a creature at a moment of a song", () => {
    // A ball that grows with the bass and moves along with the beat.
    const io = memoryIo({
      "song.genie": "creature S\nlay\nmove (1 + beat, 0, 0)\ngrow 1 + music.bass\nlay\n",
    });
    const pictures: Uint8Array[] = [];
    io.write = (_p, data) => {
      pictures.push(data as Uint8Array);
    };
    expect(run(["render", "--size=32", "song.genie", "a.png"], io)).toBe(0);
    expect(run(["render", "--size=32", "--music=bass:0.8", "song.genie", "b.png"], io)).toBe(0);
    expect(run(["render", "--size=32", "--beat=0.5", "song.genie", "c.png"], io)).toBe(0);
    expect(pictures[1]).not.toEqual(pictures[0]);
    expect(pictures[2]).not.toEqual(pictures[0]);
    expect(run(["render", "--beat=2", "song.genie", "d.png"], io)).toBe(1);
    expect(run(["render", "--music=bass:2", "song.genie", "d.png"], io)).toBe(1);
    expect(run(["render", "--music=drums:1", "song.genie", "d.png"], io)).toBe(1);
    expect(io.stderr).toContain("`drums` isn't a music value");
  });

  it("takes each music value within its own range", () => {
    // A ball in the colour of the note that's sounding, leaning to the side the sound comes from.
    const io = memoryIo({
      "note.genie":
        "creature N\nyaw 40 * music.balance\ncolour hsv(music.note, 1, 1)\nlay\nforward 1\nlay\n",
    });
    const pictures: Uint8Array[] = [];
    io.write = (_p, data) => {
      pictures.push(data as Uint8Array);
    };
    expect(run(["render", "--size=32", "note.genie", "a.png"], io)).toBe(0);
    expect(run(["render", "--size=32", "--music=note:240", "note.genie", "b.png"], io)).toBe(0);
    expect(run(["render", "--size=32", "--music=balance:-1", "note.genie", "c.png"], io)).toBe(0);
    expect(pictures[1]).not.toEqual(pictures[0]);
    expect(pictures[2]).not.toEqual(pictures[0]);
    expect(run(["render", "--music=note:400", "note.genie", "d.png"], io)).toBe(1);
    expect(io.stderr).toContain("give note a number from 0 to 360, as in note:288");
    expect(run(["render", "--music=balance:-2", "note.genie", "d.png"], io)).toBe(1);
    expect(io.stderr).toContain("give balance a number from -1 to 1");
    expect(run(["render", "--music=drop:1.5", "note.genie", "d.png"], io)).toBe(1);
    expect(io.stderr).toContain("give drop a number from 0 to 1, as in drop:0.8");
  });

  it("renders a creature's variant", () => {
    const io = memoryIo({
      "family.genie":
        "creature F\ngene n = 1 in 1..4 step 1\nrepeat n {\n  lay\n  move (1, 0, 0)\n}\nvariant Many {\n  n = 4\n}\n",
    });
    const pictures: Uint8Array[] = [];
    io.write = (_p, data) => {
      pictures.push(data as Uint8Array);
    };
    expect(run(["render", "--size=32", "family.genie", "a.png"], io)).toBe(0);
    expect(run(["render", "--size=32", "--variant=Many", "family.genie", "b.png"], io)).toBe(0);
    expect(pictures[1]).not.toEqual(pictures[0]);
    expect(run(["render", "--variant=Few", "family.genie", "c.png"], io)).toBe(1);
    expect(io.stderr).toBe("genie render: family.genie has no variant `Few`; it has Many\n");
  });

  it("renders a creature from other sides", () => {
    // A ball with a smaller one to its right: seen from the right, one hides the other.
    const io = memoryIo({
      "pair.genie": "creature P\ncolour red\nlay\nmove (2, 0, 0)\ncolour blue\nlay { grow 0.5 }\n",
    });
    const pictures: Uint8Array[] = [];
    io.write = (_p, data) => {
      pictures.push(data as Uint8Array);
    };
    expect(run(["render", "--size=32", "--view=0,0", "pair.genie", "a.png"], io)).toBe(0);
    expect(run(["render", "--size=32", "--view=front", "pair.genie", "b.png"], io)).toBe(0);
    expect(run(["render", "--size=32", "--view=90,0", "pair.genie", "c.png"], io)).toBe(0);
    expect(pictures[1]).toEqual(pictures[0]);
    expect(pictures[2]).not.toEqual(pictures[0]);
    for (const bad of ["--view=up", "--view=10", "--view=0,120", "--views=front,up"]) {
      expect(run(["render", bad, "pair.genie", "d.png"], io)).toBe(1);
    }
    expect(run(["render", "--view=front", "--views", "pair.genie", "d.png"], io)).toBe(1);
    expect(io.stderr).toContain("give --view or --views, not both");
  });

  it("draws several views side by side", () => {
    const io = memoryIo({ "good.genie": GOOD });
    const pictures: Uint8Array[] = [];
    io.write = (_p, data) => {
      pictures.push(data as Uint8Array);
    };
    // A PNG's width is the 4 bytes after its signature and the IHDR header.
    const width = (png: Uint8Array) => new DataView(png.buffer, png.byteOffset).getUint32(16);
    expect(run(["render", "--size=64", "--views", "good.genie", "a.png"], io)).toBe(0);
    expect(run(["render", "--size=64", "--views=front,top", "good.genie", "b.png"], io)).toBe(0);
    expect(width(pictures[0]!)).toBe(5 * 64 + 4 * 2);
    expect(width(pictures[1]!)).toBe(2 * 64 + 2);
  });

  it("renders a pattern file as a ball wearing it", () => {
    const ripples = (rings: number) =>
      `pattern Ripples\n\nvalue picture {\n  value sin(r * ${rings} * 180) * 0.5 + 0.5\n}\n`;
    const io = memoryIo({ "a.genie": ripples(8), "b.genie": ripples(16) });
    const pictures: Uint8Array[] = [];
    io.write = (_p, data) => {
      pictures.push(data as Uint8Array);
    };
    expect(run(["render", "--size=32", "a.genie", "a.png"], io)).toBe(0);
    expect(run(["render", "--size=32", "b.genie", "b.png"], io)).toBe(0);
    expect(io.stderr).toBe("");
    expect(pictures[1]).not.toEqual(pictures[0]);
  });

  it("colours the banner only for a colour terminal", () => {
    const io = memoryIo({});
    io.colour = true;
    expect(run(["help"], io)).toBe(0);
    expect(io.stdout).toContain("[38;2;");
  });

  it("prints its version and the language version, like other command lines", () => {
    const own = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as {
      version: string;
    };
    for (const flag of ["--version", "-v", "version"]) {
      const io = memoryIo({});
      expect(run([flag], io)).toBe(0);
      expect(io.stdout).toMatch(
        new RegExp(
          `^genie ${own.version.replace(/\./g, "\\.")}\nlanguage \\d+\\.\\d+\\.\\d+ \\(@genocode/core\\)\nrenderer \\d+\\.\\d+\\.\\d+ \\(@genocode/render\\)\n$`,
        ),
      );
      expect(io.stderr).toBe("");
    }
  });

  it("explains how to use it", () => {
    const io = memoryIo({});
    expect(run([], io)).toBe(1);
    expect(io.stdout).toContain("Usage: genie");
    expect(io.stdout).toContain("code, breed and share creatures");
    expect(io.stdout).not.toContain("[");
    expect(run(["check"], io)).toBe(1);
    expect(run(["check", "missing.genie"], io)).toBe(1);
    expect(io.stderr).toContain("can't read missing.genie");
  });

  it("mutates a creature, repeatably with --seed, keeping locked genes", () => {
    const source = "creature T\ngene a = 5 in 0..10\ngene b = 5 in 0..10\nlay\n";
    const io = memoryIo({ "t.genie": source });
    const args = ["mutate", "--strength=1", "--seed=7", "--lock=b", "t.genie"];
    expect(run([...args, "one.genie"], io)).toBe(0);
    expect(run([...args, "two.genie"], io)).toBe(0);
    expect(io.files["one.genie"]).toBe(io.files["two.genie"]);
    expect(io.files["one.genie"]).toMatch(/gene b = 5 +in 0..10/);
    expect(run(["check", "one.genie"], io)).toBe(0);
    expect(run(["mutate", "--strength=2", "t.genie"], io)).toBe(1);
  });

  it("breeds two creatures, with the first one's code", () => {
    const io = memoryIo({
      "a.genie": "creature A\ngene n = 0 in 0..10\nlay\n",
      "b.genie": "creature B\ngene n = 10 in 0..10\nshape cube\nlay\n",
    });
    expect(run(["breed", "--seed=1", "a.genie", "b.genie"], io)).toBe(0);
    expect(io.stdout).toMatch(/^creature A\n/);
    expect(run(["breed", "a.genie"], io)).toBe(1);
  });

  it("warns when two creatures share no genes, as the child is then the first unchanged", () => {
    const io = memoryIo({
      "a.genie": "creature A\ngene n = 0 in 0..10\nlay\n",
      "b.genie": "creature B\ngene m = 10 in 0..10\nlay\n",
      "c.genie": "creature C\ngene n = 10 in 0..10\nlay\n",
    });
    expect(run(["breed", "--seed=1", "a.genie", "b.genie"], io)).toBe(0);
    expect(io.stderr).toContain(
      "a.genie and b.genie share no genes, so the child is a.genie unchanged",
    );
    expect(io.stdout).toMatch(/gene n = 0 +in 0..10/);
    const io2 = memoryIo({ "a.genie": io.files["a.genie"]!, "c.genie": io.files["c.genie"]! });
    expect(run(["breed", "--seed=1", "a.genie", "c.genie"], io2)).toBe(0);
    expect(io2.stderr).not.toContain("share no genes");
  });

  it("mutates within the spread of a creature's variants", () => {
    const source =
      "creature T\ngene a = 5 in 0..100\ngene b = 5 in 0..100\nvariant V { a = 6 }\nlay\n";
    const io = memoryIo({ "t.genie": source });
    for (let seed = 0; seed < 20; seed++) {
      expect(run(["mutate", "--strength=1", `--seed=${seed}`, "t.genie"], io)).toBe(0);
    }
    const as = [...io.stdout.matchAll(/gene a = ([\d.]+)/g)].map((m) => Number(m[1]));
    const bs = [...io.stdout.matchAll(/gene b = ([\d.]+)/g)].map((m) => Number(m[1]));
    // a's family spreads it 1% of its range, so it moves by at most 10% (the floor); b is the same
    // in every member, so it moves by at most 10% too
    for (const v of [...as, ...bs]) expect(Math.abs(v - 5)).toBeLessThanOrEqual(10);
  });

  it("won't mutate or breed a creature that says breed off", () => {
    const io = memoryIo({
      "a.genie": "creature A\nbreed off\ngene n = 0 in 0..10\nlay\n",
      "b.genie": "creature B\ngene n = 10 in 0..10\nlay\n",
    });
    expect(run(["mutate", "a.genie"], io)).toBe(1);
    expect(io.stderr).toContain("a.genie says `breed off`");
    expect(run(["breed", "b.genie", "a.genie"], io)).toBe(1);
    expect(run(["morph", "a.genie", "b.genie"], io)).toBe(0);
  });

  it("morphs between two creatures", () => {
    const io = memoryIo({
      "a.genie": "creature A\ngene n = 0 in 0..10\nlay\n",
      "b.genie": "creature B\ngene n = 10 in 0..10\nshape cube\nlay\n",
    });
    expect(run(["morph", "--at=0.25", "a.genie", "b.genie", "m.genie"], io)).toBe(0);
    expect(io.files["m.genie"]).toBe("creature A\ngene n = 2.5 in 0..10\nlay\n");
    expect(run(["morph", "--at=0.75", "a.genie", "b.genie", "m.genie"], io)).toBe(0);
    expect(io.files["m.genie"]).toContain("creature B\ngene n = 7.5 in 0..10");
  });

  it("translates a Pop population into one creature with variants", () => {
    const genome = (v: string) =>
      `genome dancer { prog func void main(); func void main() { data num reach = [${v}]:[0]:[3]; forward(reach); lay(); } }`;
    const pop = `pop dancers {\nend\nindi dancer { ${genome("1")} }\nindi dancer { ${genome("2")} }\n}\n`;
    const io = memoryIo({ "Worm.pop": pop });
    expect(run(["translate", "Worm.pop", "Worm.genie"], io)).toBe(0);
    expect(io.files["Worm.genie"]).toContain("creature Worm\n");
    expect(io.files["Worm.genie"]).toContain("gene reach = 1 in 0..3");
    expect(io.files["Worm.genie"]).toContain("variant member_2 {\n  reach = 2\n}");
    expect(run(["check", "Worm.genie"], io)).toBe(0);
    expect(run(["translate", "missing.pop"], io)).toBe(1);
  });
});
