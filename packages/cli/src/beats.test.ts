import { describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BEAT_RATE, beatsText, decodeSong, findBeats, middleTempo } from "./beats.js";
import { run, type Io } from "./index.js";

/** A made-up drum track: a kick (a falling low tone) or a click (a burst of noise) on each beat. */
function drums(bpm: number, seconds: number, sound: "kick" | "click", start = 0.5) {
  const samples = new Float32Array(Math.round(seconds * BEAT_RATE));
  const beats: number[] = [];
  let noise = 1;
  for (let t = start; t < seconds - 1; t += 60 / bpm) {
    beats.push(t);
    const first = Math.round(t * BEAT_RATE);
    for (let i = 0; i < BEAT_RATE / 4; i++) {
      const u = i / BEAT_RATE;
      noise = (noise * 16807) % 2147483647;
      samples[first + i]! +=
        sound === "kick"
          ? 0.8 * Math.sin(2 * Math.PI * (50 + 100 * Math.exp(-30 * u)) * u) * Math.exp(-12 * u)
          : i < 400
            ? 0.8 * ((2 * noise) / 2147483647 - 1) * Math.exp(-300 * u)
            : 0;
    }
  }
  return { samples, beats };
}

/** How far each beat found lies from the nearest real beat, in seconds, after the first `from`. */
function misses(found: number[], real: number[], from = 10): number[] {
  return found
    .filter((t) => t >= from && t <= real.at(-1)! + 0.1)
    .map((t) => Math.min(...real.map((r) => Math.abs(t - r))));
}

describe("genie beats", () => {
  for (const [bpm, sound] of [
    [120, "kick"],
    [90, "kick"],
    [140, "kick"],
    [100, "click"],
    [128, "click"],
  ] as const) {
    it(`finds kicks and clicks within 20 ms: ${bpm} a minute, ${sound}s`, () => {
      const { samples, beats } = drums(bpm, 40, sound, 0.37);
      const found = findBeats(samples);
      const off = misses(found, beats);
      // Every real beat after the first 10 seconds is found, once, and close.
      expect(off.length).toBe(beats.filter((t) => t >= 10).length);
      expect(Math.max(...off)).toBeLessThan(0.02);
      expect(middleTempo(found)).toBeCloseTo(bpm, 0);
    });
  }

  it("times beats when they fall in the music, not when they are heard", () => {
    const { samples, beats } = drums(120, 40, "kick");
    const found = findBeats(samples).filter((t) => t >= 10 && t <= beats.at(-1)!);
    const signed = found.map((t) => {
      const near = beats.reduce((a, b) => (Math.abs(b - t) < Math.abs(a - t) ? b : a));
      return t - near;
    });
    const mean = signed.reduce((a, b) => a + b, 0) / signed.length;
    expect(Math.abs(mean)).toBeLessThan(0.01);
  });

  it("finds no beat in silence", () => {
    expect(findBeats(new Float32Array(20 * BEAT_RATE))).toEqual([]);
  });

  it("writes one time a line, to the millisecond", () => {
    expect(beatsText([0.5, 1.0004, 12.3456])).toBe("0.500\n1.000\n12.346\n");
    expect(middleTempo([1, 1.5, 2, 2.5])).toBe(120);
    expect(middleTempo([1])).toBeUndefined();
  });

  function songIo(songs: Record<string, Float32Array>) {
    const io = {
      stdout: "",
      stderr: "",
      files: {} as Record<string, string>,
      out: (t: string) => void (io.stdout += t),
      err: (t: string) => void (io.stderr += t),
      read: () => {
        throw new Error("missing");
      },
      write: (p: string, t: string | Uint8Array) => {
        if (p.startsWith("missing/")) throw new Error("no folder");
        io.files[p] = String(t);
      },
      decode: (p: string) => {
        const s = songs[p];
        if (s === undefined) throw new Error("no such file");
        return { left: s, right: s };
      },
    } satisfies Io & Record<string, unknown>;
    return io;
  }

  it("writes next to the song, to a file given, or into --out-dir", () => {
    const { samples } = drums(120, 20, "kick");
    const io = songIo({ "music/My Song.mp3": samples, "music/Other.wav": samples });
    expect(run(["beats", "music/My Song.mp3"], io)).toBe(0);
    expect(io.files["music/My Song.genocode.beats"]).toMatch(/^\d+\.\d{3}\n/);
    expect(io.stdout).toMatch(
      /^music\/My Song\.mp3: \d+ beats, about 120 a minute, written to music\/My Song\.genocode\.beats\n$/,
    );

    expect(run(["beats", "music/My Song.mp3", "out.beats"], io)).toBe(0);
    expect(io.files["out.beats"]).toBe(io.files["music/My Song.genocode.beats"]);

    for (const args of [["--out-dir", "study"], ["--out-dir=study"]]) {
      io.files = {};
      expect(run(["beats", ...args, "music/My Song.mp3", "music/Other.wav"], io)).toBe(0);
      expect(Object.keys(io.files).sort()).toEqual([
        "study/My Song.genocode.beats",
        "study/Other.genocode.beats",
      ]);
    }
  });

  it("says what is wrong in plain words", () => {
    const io = songIo({ "a.mp3": new Float32Array(BEAT_RATE) });
    expect(run(["beats", "nothing.mp3"], io)).toBe(1);
    expect(io.stderr).toBe("genie beats: can't read nothing.mp3: no such file\n");
    io.stderr = "";
    expect(run(["beats", "a.mp3", "b.mp3", "c.mp3"], io)).toBe(1);
    expect(io.stderr).toMatch(/--out-dir=DIR to find the beats in several songs/);
    io.stderr = "";
    expect(run(["beats", "--out-dir=missing", "a.mp3"], io)).toBe(1);
    expect(io.stderr).toBe(
      "genie beats: can't write missing/a.genocode.beats: does its folder exist?\n",
    );
    io.stderr = "";
    expect(run(["beats", "a.mp3"], io)).toBe(0);
    expect(io.stdout).toBe("a.mp3: no beat found, so a.genocode.beats is empty\n");
  });

  const ffmpeg = spawnSync("ffmpeg", ["-version"]).status === 0;
  it.skipIf(!ffmpeg)("reads a real sound file with FFmpeg, at any sample rate", () => {
    const folder = mkdtempSync(join(tmpdir(), "genie-beats-"));
    try {
      // 120 kicks a minute, as a 16-bit mono WAV at 48 kHz: FFmpeg turns it into 44.1 kHz stereo.
      const { samples: at44, beats } = drums(120, 30, "kick");
      const rate = 48000;
      const n = Math.floor((at44.length * rate) / BEAT_RATE);
      const wav = Buffer.alloc(44 + 2 * n);
      wav.write("RIFF", 0);
      wav.writeUInt32LE(36 + 2 * n, 4);
      wav.write("WAVEfmt ", 8);
      wav.writeUInt32LE(16, 16);
      wav.writeUInt16LE(1, 20);
      wav.writeUInt16LE(1, 22);
      wav.writeUInt32LE(rate, 24);
      wav.writeUInt32LE(2 * rate, 28);
      wav.writeUInt16LE(2, 32);
      wav.writeUInt16LE(16, 34);
      wav.write("data", 36);
      wav.writeUInt32LE(2 * n, 40);
      for (let i = 0; i < n; i++) {
        const s = at44[Math.floor((i * BEAT_RATE) / rate)]!;
        wav.writeInt16LE(Math.round(Math.max(-1, Math.min(1, s)) * 32767), 44 + 2 * i);
      }
      const song = join(folder, "Kicks.wav");
      writeFileSync(song, wav);
      const { left, right } = decodeSong(song);
      expect(Math.abs(left.length - at44.length)).toBeLessThan(BEAT_RATE / 100);
      expect(right).toEqual(left);

      expect(
        run(["beats", song], { ...songIo({}), decode: decodeSong, write: writeFileSync }),
      ).toBe(0);
      const found = readFileSync(join(folder, "Kicks.genocode.beats"), "utf8")
        .trim()
        .split("\n")
        .map(Number);
      expect(Math.max(...misses(found, beats))).toBeLessThan(0.02);

      expect(() => decodeSong(join(folder, "nothing.mp3"))).toThrow(
        /FFmpeg couldn't read it as sound/,
      );
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });
});
