<p align="center"><img src="https://raw.githubusercontent.com/genocode-org/GenoCode/main/branding/logo-lockup.svg" alt="GenoCode" width="480"></p>

# GenoCode-cli

[GenoCode](https://genocode.piorek.co.za) is a small language for making 3D creatures with code. A
creature is a short text file, such as `Flower.genie`, that tells a "turtle" where to walk and where
to lay balls, cubes, cones and other shapes. Numbers and colours marked as **genes** can be
changed, mutated and bred, so one file describes a whole family of creatures. A creature can have
**variants**, other versions of itself that it morphs into smoothly, and it can move with time and
with music.

![A flower creature and its two variants, Bud and Daisy](https://raw.githubusercontent.com/genocode-org/GenoCode/main/docs/readme/flower.png)

**This package gives you `genie`, a command you type in a terminal.** It checks creature files for
mistakes, draws them as pictures, and makes new creatures from them by mutating, breeding and
morphing. You don't need a browser or any JavaScript.

To write and watch creatures in the browser instead, try the
[GenoCode app](https://genocode.piorek.co.za/app/).

## The GenoCode packages

| Package                                                                | Use it to                                                                 |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| [@genocode/core](https://www.npmjs.com/package/@genocode/core)         | read, check and build creatures; change their genes, mutate, breed, morph |
| [@genocode/render](https://www.npmjs.com/package/@genocode/render)     | show creatures on a web page, or draw them into pictures                  |
| [@genocode/controls](https://www.npmjs.com/package/@genocode/controls) | add sliders for a creature's genes to a web page                          |
| [@genocode/music](https://www.npmjs.com/package/@genocode/music)       | turn music into numbers that creatures, or anything else, can move to     |
| [@genocode/cli](https://www.npmjs.com/package/@genocode/cli)           | check, draw, breed and morph creatures from a terminal                    |
| [@genocode/agent](https://www.npmjs.com/package/@genocode/agent)       | design creatures with Claude                                              |

## Install

You type the commands on this page in a terminal: Terminal on a Mac, PowerShell on Windows, or
your terminal on Linux. You need [Node.js](https://nodejs.org) 22 or later, which comes with
`npm`. Then:

```sh
npm install -g @genocode/cli
genie --version
```

`-g` installs `genie` for your whole computer, so you can use it in any folder. `genie --version`
prints its version, which shows it worked. If npm says you don't have permission, npm's
[guide to that error](https://docs.npmjs.com/resolving-eacces-permissions-errors-when-installing-packages-globally)
explains what to do.

## A first creature

Make a new folder, and save this in it as `Flower.genie`, with any text editor:

```
creature Flower
// Eight petals round a yellow middle. The petals open and close slowly.

gene petal_length = 3 in 1.5..5 // how long each petal is
gene open = 60 in 10..85 // how far the petals lean out
gene petal = hsv(320, 0.7, 1) in hsv(260, 0.3, 0.6)..hsv(360, 1, 1) // the petals' colour

turn up 50 // face up and a little towards you: the turtle starts facing you

colour hsv(50, 0.9, 1)
lay // the middle: a yellow ball

colour petal
for i from 0 to 7 {
  branch {
    roll right i * 45
    turn down open + 8 * wave(time / 4)
    forward petal_length / 2
    // a ball squashed into a petal
    lay { grow (0.8, 0.15, petal_length) }
  }
}

// Short petals, almost closed.
variant Bud {
  petal_length = 2
  open = 20
  petal = hsv(340, 0.5, 0.8)
}

// Long, pale petals lying nearly flat.
variant Daisy {
  petal_length = 4.5
  open = 80
  petal = hsv(280, 0.35, 1)
}
```

- The `gene` lines are the creature's genes: a starting value, and the range it may change in.
  `hsv(320, 0.7, 1)` is a colour: its hue (0 to 360 round the colour wheel, so 320 is pink), how
  strong it is and how bright, each from 0 to 1.
- The turtle starts in the middle, facing you. `turn`, `roll` and `forward` move it, and `lay`
  puts a shape where it is (a ball, unless you choose another). `branch { }` remembers where the
  turtle was and goes back there at the end, so every petal starts from the middle.
- `time` is the seconds since the creature appeared, so the petals open and close by themselves.
- Each `variant` gives some genes other values: a bud and a daisy.

In the terminal, go to that folder (`cd` and the folder's name) and check the flower:

```sh
genie check Flower.genie
```

```
Flower.genie: OK — creature Flower, 3 genes, 2 variants, animated
```

If there's a mistake, `genie` says where. Change `colour petal` to `colour petals`, and it prints
the line (13) and the column (8) of the mistake:

```
Flower.genie:13:8: error: There's nothing called `petals`.
Flower.genie: 1 error
```

Put it back before you go on.

## Draw it

```sh
genie render Flower.genie flower.png
```

This saves a picture of the flower, `flower.png`, in the same folder: open it to see the flower. A
few more ways to draw it:

```sh
genie render --variant=Bud Flower.genie bud.png
genie render --time=2 Flower.genie later.png
genie render --views=front,top Flower.genie sides.png
genie render --size=1024 Flower.genie big.png
```

- `--variant=Bud` draws one of its variants.
- `--time=2` draws it 2 seconds after it appeared, with its petals moved.
- `--views=front,top` draws it from the front and from above, side by side:

  ![The flower from the front and from above](https://raw.githubusercontent.com/genocode-org/GenoCode-cli/main/docs/readme/sides.png)

- `--size=1024` makes the picture 1024×1024 pixels; it's 512×512 unless you say.

## Change its genes

`genie genes` lists a creature's genes, and `genie variants` its variants:

```sh
genie genes Flower.genie
genie variants Flower.genie
```

```
petal_length = 3 in 1.5..5 // how long each petal is
open = 60 in 10..85 // how far the petals lean out
petal = hsv(320, 0.7, 1, 1) in hsv(260, 0.3, 0.6, 1)..hsv(0, 1, 1, 1), hue 260+100° // the petals' colour
Bud
  petal_length = 2
  open = 20
  petal = hsv(340, 0.5, 0.8, 1)
Daisy
  petal_length = 4.5
  open = 80
  petal = hsv(280, 0.35, 1, 1)
```

The fourth number of a colour is how solid it is: 1, unless you say. The petals' colour may run
from hue 260 round to 360, where the wheel starts again at 0, so `genie` writes the end as
`hsv(0, 1, 1, 1)` and says the range is 100° of hue from 260.

To change a gene, change its number in the file. Make `open = 60` into `open = 30`, run
`genie render Flower.genie flower.png` again, and the petals close up. Put it back to 60 for the
next part.

## Make new creatures

`genie` can make new flowers from this one, each saved as a file of its own:

```sh
genie mutate --strength=0.8 --seed=39 Flower.genie Mutant.genie
genie breed --seed=2 Flower.genie Mutant.genie Child.genie
genie morph Flower.genie Mutant.genie Between.genie
```

<img alt="Flower" src="https://raw.githubusercontent.com/genocode-org/GenoCode-cli/main/docs/readme/flower.png" width="180"> <img alt="Mutant" src="https://raw.githubusercontent.com/genocode-org/GenoCode-cli/main/docs/readme/mutant.png" width="180"> <img alt="Child" src="https://raw.githubusercontent.com/genocode-org/GenoCode-cli/main/docs/readme/child.png" width="180"> <img alt="Between" src="https://raw.githubusercontent.com/genocode-org/GenoCode-cli/main/docs/readme/between.png" width="180">

<sub>Flower, Mutant, Child and Between</sub>

- **`mutate`** changes some genes by chance: here its petals lie flat, turn red and grow a little longer. `--strength`
  from 0 to 1 says how far they may move (0.25 unless you say).
- **`breed`** makes a child of two creatures. Each gene comes from one parent, or lies between
  them: this child has the flower's petal length, the mutant's red, and petals that lean out
  between the two.
- **`morph`** makes the creature halfway from one to the other. `--at=0.3` goes 30% of the way.

The new files are creatures like any other: check them, draw them, and change them by hand.
`--seed` makes `mutate` and `breed` give the same result every time; leave it out and you get a
different one each time. `genie genes Child.genie` shows the genes it got.

## Learn the language

- [Getting started](https://genocode.piorek.co.za/docs/): a first creature, genes, parts and
  variants, step by step.
- [The language](https://genocode.piorek.co.za/docs/language.html): the full definition.
- [The reference](https://genocode.piorek.co.za/docs/reference.html): every command, function and
  value, each with an example and a picture.
- [The starter creatures](https://github.com/genocode-org/GenoCode/tree/main/creatures): bigger
  creatures to download, draw and breed, such as `Medusa.genie`, a jellyfish.

## Every command

`genie --help` lists them all, with every option.

### Look at a creature

- `genie check <files…>`: reports errors and warnings. For a good file it says OK and what the
  file holds: genes, parts, variants and the kits it uses.
- `genie genes <file>`: lists the creature's genes, with their ranges and comments.
- `genie variants <file>`: lists the creature's variants and the genes each one sets.
- `genie build [--json] <file>`: builds the creature and reports its shapes. `--json` prints all
  of them.
- `genie jumps <files…>`: finds where colours jump while a creature morphs through its variants.

### Draw a creature

`genie render <file> <out.png>` draws a creature as a PNG picture. Options:

- `--size=N`: the picture is N×N pixels (default 512).
- `--time=T`: draw it T seconds into its animation (default 0, the rest pose).
- `--variant=Name`: draw one of its variants.
- `--beat=B` and `--music=bass:0.8,mid_hit:1`: draw it B of the way through a beat (0 to 1) and
  with these music values, to see how it reacts to a song. The music values are listed in
  [@genocode/music](https://www.npmjs.com/package/@genocode/music).
- `--view=V`: see it from another side: `front`, `right`, `back`, `left`, `top`, `bottom`,
  `three-quarter`, or `yaw,pitch` in degrees.
- `--views` or `--views=front,top`: draw several views side by side.

A pattern file is drawn as a ball wearing the pattern.

### Mutate, breed and morph

- `genie mutate [--strength=S] <file> [out.genie]`: a variation of a creature. About four genes
  move, by up to S of their range (0 to 1, default 0.25), or, for a creature with variants, of how
  far its variants spread them.
- `genie breed <a> <b> [out.genie]`: a child of two creatures, with A's code. Genes with the same
  name and kind in both are mixed; the rest keep A's values.
- `genie morph [--at=T] <a> <b> [out.genie]`: the creature T of the way from A to B (0 to 1,
  default 0.5).

These print the new creature, or save it to `out.genie`. For `mutate` and `breed`, `--seed=N` gives
the same result every time, and `--lock=a,b` keeps the named genes as they are. Creatures that say
`breed off` can't be mutated or bred.

### Tidy files

`genie format <files…>` prints files in the standard layout. `--write` saves them, and `--check`
only lists the files that aren't formatted, which is handy in CI.

```sh
genie format --write *.genie
```

### Kits

A creature that says `use Sea` takes parts, functions, patterns and genes from the kit `Sea`.
Every command finds it as `Sea.genie` in the creature's folder, then in a `kits` folder beside
it; a `kit Sea { … }` block in the creature's own file comes first. `genie check` lists the kits a
file uses, and `genie mutate`, `breed` and `morph` write the creature's values for kit genes into
its `use` block.

`genie bundle Squid.genie Shared.genie` writes the creature with the kits it uses carried inside,
as `kit Sea { … }` blocks that hold only the parts and versions it uses. The bundled file builds
anywhere on its own, so it's the one to share or send.

### Find the beats in a song

`genie beats <song.mp3|wav> [out.beats]` finds the beats in a song as the GenoCode app hears
them, and writes the time of each, in seconds from the start, one a line. The file goes next to
the song as `<song name>.genocode.beats`, or to `out.beats`. `--out-dir=DIR` (or `--out-dir DIR`)
puts it in that folder instead, and then takes several songs. It's handy for comparing GenoCode's
beat finder with others.

The beat finder only hears what has played so far, as it does in the app, so it needs a few
seconds to find the beat. It hears each sound about 12 ms after it starts; that delay is taken
off, so each time is when the beat falls in the music. Songs are read with
[FFmpeg](https://ffmpeg.org), which must be installed.

```sh
genie beats "My Song.mp3"
genie beats --out-dir=beats *.mp3
```

### Translate a DancerDNA creature

`genie translate <file.pop> [out.genie]` turns a population file from DancerDNA, the 1999
program GenoCode grew out of, into one GenoCode creature: the first member becomes the creature,
with its genes named, and every other member becomes a `variant`. It's a starting point to tidy by
hand: anything it couldn't translate, such as textures, is marked with a `// TODO` comment and
listed as it runs.

### Versions

`genie --version` prints the version of `genie`, of the GenoCode language it understands, and of
the renderer that draws its pictures.

While the version is 0.x, any minor release may change the commands.

## Development

You need Node.js 22 or later (see `.nvmrc`). The language and the renderer come from npm as
[`@genocode/core`](https://www.npmjs.com/package/@genocode/core) and
[`@genocode/render`](https://www.npmjs.com/package/@genocode/render), and `genie beats` uses
the beat finder in [`@genocode/music`](https://www.npmjs.com/package/@genocode/music).

```
npm install
npm run check
```

`npm run check` builds, type-checks, tests and checks formatting, as CI does. After
`npm run build`, run `node packages/cli/dist/main.js <command>`, or run
`npm link -w @genocode/cli` once to get a `genie` command.

To try a change in `@genocode/core` before it's released, build it in a GenoCode checkout and run
`npm link ../GenoCode/packages/core` here.

Contributions follow GenoCode's
[CONTRIBUTING.md](https://github.com/genocode-org/GenoCode/blob/main/CONTRIBUTING.md).

## Releasing

Bump `version` in `packages/cli/package.json`, commit, and push a tag with the same version, such
as `v0.11.2`. The release workflow stages the new version on npm, where it waits for approval.

## License

Released under the [MIT License](LICENSE). See [CREDITS.md](CREDITS.md).
