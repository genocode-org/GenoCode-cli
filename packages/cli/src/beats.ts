// Finding the beats in a song for `genie beats`: the song is decoded by FFmpeg and played through
// @genocode/music's analyser the way the GenoCode app hears a file, and the beat clock's beats
// are written down as times in the music.

import { spawnSync } from "node:child_process";
import { HOP, MusicAnalyser } from "@genocode/music";

/** The sample rate the app listens at: its audio runs at 44.1 kHz, whatever the file's own rate. */
export const BEAT_RATE = 44100;

/**
 * How late the analyser hears a sound, in seconds: it dates each measurement at the end of the
 * 2,048 samples it looks at and compares it with the one two measurements before, so a drum
 * shows in its onsets about one measurement step (512 samples, 11.6 ms) after it starts. The
 * beat clock is set by those onsets, so its beats come that much late too. Measured on made-up
 * kicks and clicks from 70 to 160 a minute, the clock ran 13 ms late on average (4 to 23 ms).
 */
export const BEAT_DELAY = HOP / BEAT_RATE;

/** Samples the app's audio hands the analyser at a time. */
const CHUNK = 128;

/**
 * The beats the app's beat clock finds in a song, as seconds from the song's start, earliest
 * first. `left` and `right` hold samples at BEAT_RATE (−1..1); mono music can leave out `right`.
 *
 * The clock only hears what has played so far: it needs a few seconds before it finds a beat,
 * and from then on it keeps a steady beat that follows the music. A beat is listed where the
 * clock puts it, not when the clock is next asked, and BEAT_DELAY is taken off.
 */
export function findBeats(left: Float32Array, right: Float32Array = left): number[] {
  const analyser = new MusicAnalyser(BEAT_RATE);
  const beats: number[] = [];
  let last = 0;
  for (let i = 0; i < left.length; i += CHUNK) {
    const end = Math.min(i + CHUNK, left.length);
    analyser.push(left.subarray(i, end), right.subarray(i, end));
    const bpm = analyser.tempo;
    const at = bpm === undefined ? 0 : analyser.beat();
    // The position in the beat falls back towards 0 as a beat passes. A small step back is the
    // clock being nudged, not a beat.
    if (bpm !== undefined && at < last - 0.5) {
      const time = analyser.time - (at * 60) / bpm - BEAT_DELAY;
      if (time > (beats.at(-1) ?? -Infinity)) beats.push(time);
    }
    last = at;
  }
  return beats;
}

/** The beats as a .beats file: one time in seconds a line, to the millisecond. */
export function beatsText(beats: readonly number[]): string {
  return beats.map((t) => `${t.toFixed(3)}\n`).join("");
}

/** The middle time between beats, as beats a minute, or undefined with fewer than two beats. */
export function middleTempo(beats: readonly number[]): number | undefined {
  const gaps = beats
    .slice(1)
    .map((t, i) => t - beats[i]!)
    .sort((a, b) => a - b);
  return gaps.length === 0 ? undefined : 60 / gaps[gaps.length >> 1]!;
}

/** The longest song FFmpeg's output is read for: 2 GiB of samples is about 100 minutes. */
const MOST_BYTES = 2 ** 31 - 1;

/**
 * Decodes a song with FFmpeg into its left and right samples at BEAT_RATE. Mono songs give the
 * same samples twice. Throws an Error that says what went wrong in plain words.
 */
export function decodeSong(path: string): { left: Float32Array; right: Float32Array } {
  const run = spawnSync(
    "ffmpeg",
    [
      "-nostdin",
      "-v",
      "error",
      "-i",
      path,
      "-vn",
      "-f",
      "f32le",
      "-ac",
      "2",
      "-ar",
      String(BEAT_RATE),
      "-",
    ],
    { maxBuffer: MOST_BYTES },
  );
  if (run.error) {
    const code = (run.error as NodeJS.ErrnoException).code;
    if (code === "ENOENT") {
      throw new Error("FFmpeg isn't installed, or isn't on the PATH: genie needs it to read songs");
    }
    if (code === "ENOBUFS")
      throw new Error("the song is too long: give one under about 100 minutes");
    throw run.error;
  }
  if (run.status !== 0) {
    const why = run.stderr.toString().trim().split("\n").at(-1) ?? "";
    throw new Error(`FFmpeg couldn't read it as sound${why ? `: ${why}` : ""}`);
  }
  const bytes = run.stdout;
  const samples = new Float32Array(bytes.byteLength >> 3);
  const left = new Float32Array(samples.length);
  const right = new Float32Array(samples.length);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let i = 0; i < left.length; i++) {
    left[i] = view.getFloat32(8 * i, true);
    right[i] = view.getFloat32(8 * i + 4, true);
  }
  return { left, right };
}
