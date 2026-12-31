# Getting started

Historia Extera generates a complete history and saves it as a JSON world file. The viewer opens that file, and the
simulation does not continue while you read.

## Packaged macOS app

Open **Historia Extera** and choose **Generate new world**. The packaged app includes the
history engine and a Node runtime, and saves worlds here:

```text
~/Library/Application Support/Historia Extera/Worlds
```

Choose a world in the library to read it. Deleting one asks for confirmation, removes the world with its planet and
state files, and cannot be undone.

Local packages built with `make macos-release` are ad-hoc signed and not notarized. macOS may
require Control-clicking the app and choosing **Open** the first time. A public distribution
still needs Developer ID signing and notarization.

## Packaged Windows app

Unzip the whole archive where you like and open **Historia Extera.exe**. It includes the history engine and the pages.
Nothing needs installing, except Microsoft Edge WebView2 on the few copies of Windows 10 that lack it; the app says so
and opens Microsoft's page. The program is not signed, so Windows may ask for **More info**, then **Run anyway**, the
first time.

The first launch asks which folder holds your worlds, and lists any `.hxw`, `.json.gz` or `.json` world already in it. **File
→ Open another worlds folder** changes it later, and **File → Show the worlds folder** opens it. Deleting a world from
the library asks for confirmation and is permanent, as on macOS.

On a computer with two graphics cards the app asks for the faster one, which a page in a browser cannot do. **View →
Use the fastest graphics card** turns that off to save battery. Settings are in `%LOCALAPPDATA%\Historia Extera`.

## From a source checkout

Install:

- [.NET 10 SDK](https://dotnet.microsoft.com/download)
- [Node.js](https://nodejs.org/) 22.12 or newer

Then run from the repository root:

```bash
make install
make viewer
```

Open the URL Astro prints, usually `http://localhost:4321`, and choose **Generate new
world**. The development server saves worlds in `viewer/public/worlds/`.

Keep `make viewer` running while you generate worlds in the browser. A static production
build can read existing exports, but it has no server to run the generator.

## Generation settings

The form starts a fresh world with a random 32-bit seed, 300 years, 5 civilizations, a 4096-unit map, and east/west
wrapping enabled. The app defaults to [evolving planets and the Stone Age](viewer.md#evolving-a-world). Choose **Quick
terrain** to go straight to recorded history using the CLI's procedural terrain.

The page **New world** shows everything **All on one page** or **Step by step**. These are its settings, under the
labels of the form:

| Setting | Meaning |
|---|---|
| Terrain generator | Evolving planet saves a companion planet with exportable layers. Quick terrain saves only the history. |
| Generation seed | Master random identity. Decimal and hexadecimal input are accepted. |
| Recorded history (years) | Number of civic years simulated from year 1. |
| Civilization count | Number of founding peoples requested. A wet or mountainous seed may seat fewer. Not asked for an evolving planet, whose prehistory decides, or for your own peoples. |
| World dimensionality | Side length of the square map in abstract world units: Small 2,048, Medium 4,096, Large 8,192, or an exact size. |
| Planetary wrapping | Joins the left and right edges. North and south stay bounded. |
| What kind of history? | **Simple**, **Rich**, **Full** or **Your own** choice of [optional features](../simulation/optional-features.md). See [Making a world](viewer.md#making-a-world). |

The form accepts 1–5,000 years, 1–64 civilizations, and world sizes from 512 to 8,192 in
256-unit steps. It rejects a map too small to give the requested civilizations enough
regions. [Configuration](../reference/configuration.md) explains the command-line and
library settings that are not exposed in the form.

**Evolve this world** starts an evolving planet, and **Initialize simulation engine** a history on quick terrain or on
your own data.

Only one generation job runs at a time. Its progress screen shows the year it has reached, an estimate of the time
left, the population so far, and the news of the world as it happens. The globe beside it shows the towns standing in
that year, in their realms' colors, with a ring around each capital. Drag to turn it, or choose **Map** to see
everything at once. There are two ways to end a run early:

- **Stop at year N and keep it** finishes the current year and saves a world of that length. It is an ordinary world,
  and can be continued later.
- **Discard** throws the run away. Nothing of it is saved, and no existing world changes.

If you leave the page while a history is running, open the library to return to its progress.

## Run, regenerate, and continue

Each row of the library has icon buttons for these actions. Point at one to read what it does:

- **Run** repeats the recorded settings with the engine currently installed. Confirm whether the result replaces the
  same filename or is saved beside it.
- **Regenerate**, the gear, opens the form with the recorded settings so you can change them.
- **Continue** carries the history on to a later year. The engine restores the world as it was left and simulates only
  the new years. The longer world then takes the shorter one's place, because it contains all of it. Tick **Also keep
  the N-year world** if you want both. A history of 5,000 years cannot be continued. If the same world is also saved in
  another format under the same name, such as `mine.json.gz` beside `mine.hxw`, you are asked before that copy is deleted.

Continuing needs the state file saved beside the world, such as `world-s42-y300-c8-z4096.state.gz`, which belongs to
the exact engine that wrote it. If it is missing, or the engine has changed since, the seed is run again from year 1
and the shorter world is kept. Worlds made with external terrain, evolving planets included, can only be continued
from their state file. You can delete a state file to save space; its world still opens.

Exports from schema 62 onward record their own settings, including the starting
civilization count, so renaming the file loses nothing. Run and Regenerate are disabled for
older exports and for worlds made with external terrain, a custom configuration, or a custom
raster resolution. For those, the library shows how to rerun the original command.

The viewer rejects seeds above 9,007,199,254,740,991 (JavaScript's largest safe integer),
both in the form and in imported exports. The CLI accepts the full unsigned 64-bit range and
writes the exact seed to JSON; rerun such worlds with the CLI.

With the same engine, terrain, seed, configuration, and system order, a longer run begins by reproducing the shorter
history exactly. If anything but the length has changed, the same seed is not enough.

## First reading

Open a world, then:

1. Use **Overview** for counts and prominent realms, cities, houses, and events.
2. Open **Map** and move the year control to watch settlements and borders change.
3. Open **Timeline** to filter the chronicle by year and event kind.
4. Follow linked names to entity pages. Figure pages have their own year control for reading
   a life without later knowledge.
5. Open **Cosmology** for the generated galaxy, local system, world, moons, and comets.

If a fact seems to be missing, check the selected year and filters. The entity may not exist yet, may already have
ended, or may still be secret at that point in the record. The [viewer guide](viewer.md) explains the controls and the
limits of historical replay.

## Terminal generation

`make generate` writes the Makefile's default world to
`viewer/public/worlds/world.json`:

```bash
make generate
make generate SEED=7 YEARS=500 CIVS=12
```

The Makefile defaults are seed 42, 300 years, 8 civilizations, size 4096, and a 256-pixel
map raster. See the [CLI guide](cli.md) for direct invocation and external terrain.

## Building the app or documentation

To build and open the developer app, which uses the checkout and installed tools:

```bash
make macos-run
```

To produce a self-contained package:

```bash
make macos-release
```

On Windows, this produces the packaged app:

```powershell
powershell -ExecutionPolicy Bypass -File tools/build_windows_release.ps1
```

Documentation contributors also need [uv](https://docs.astral.sh/uv/):

```bash
uv sync
make docs-serve
```
