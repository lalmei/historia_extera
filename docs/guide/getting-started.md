# Getting started

Historia Extera generates a complete history and saves it as a JSON world file. The viewer
opens that file; it does not continue the simulation while you read.

## Packaged macOS app

Open **Historia Extera** and choose **Generate new world**. The packaged app includes the
history engine and a Node runtime, and saves worlds here:

```text
~/Library/Application Support/Historia Extera/Worlds
```

Choose a world in the library to read it. Deleting a world asks for confirmation and
cannot be undone.

Local packages built with `make macos-release` are ad-hoc signed and not notarized. macOS may
require Control-clicking the app and choosing **Open** the first time. A public distribution
still needs Developer ID signing and notarization.

## Packaged Windows app

Unzip the whole archive where you like and open **Historia Extera.exe**. It includes the
history engine and the pages. Nothing needs installing, except Microsoft Edge WebView2 on the
few copies of Windows 10 that lack it; the app says so and opens Microsoft's page.

The first launch asks which folder holds your worlds. Any `.json` or `.json.gz` world already
in it is listed. **File → Open another worlds folder** changes it later. Deleted worlds go to a
folder of their own, which **File → Show deleted worlds** opens.

On a computer with two graphics cards the app asks for the faster one, which a page in a browser
cannot do. **View → Use the fastest graphics card** turns that off to save battery.

Settings are in `%LOCALAPPDATA%\Historia Extera`. The program is not signed, so Windows may ask
for **More info**, then **Run anyway**, the first time.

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

The form starts a fresh world with a random 32-bit seed, 300 years, 5 civilizations, a
4096-unit map, and east/west wrapping enabled. The app defaults to
[evolving planets and the Stone Age](viewer.md#evolving-a-world). Choose **Quick terrain**
to go straight to recorded history using the CLI's procedural terrain.

| Setting | Meaning |
|---|---|
| Terrain generator | Evolving planet saves a companion planet with exportable layers. Quick terrain saves only the history. |
| Seed | Master random identity. Decimal and hexadecimal input are accepted. |
| Years | Number of civic years simulated from year 1. |
| Civilizations | Number of founding peoples requested. A wet or mountainous seed may seat fewer. |
| World size | Side length of the square map in abstract world units. |
| East/west periodic | Joins the left and right edges. North and south stay bounded. |

The form accepts 1–5,000 years, 1–64 civilizations, and world sizes from 512 to 8,192 in
256-unit steps. It rejects a map too small to give the requested civilizations enough
regions. [Configuration](../reference/configuration.md) explains the command-line and
library settings that are not exposed in the form.

Only one generation job runs at a time. While it runs, the progress screen shows the year it
has reached, an estimate of the time left, the population so far, and the news of the world as
it happens. The globe beside it shows the towns standing in that year, in their realms' colors,
with a ring around each capital. Drag to turn it, or choose **Map** to see everything at once.
There are two ways to end it early:

- **Stop at year N and keep it** finishes the current year and saves a world of that length. It
  is an ordinary world, and can be continued later.
- **Discard** throws the run away. Nothing of it is saved, and no existing world changes.

If you leave the page while a history is running, open the library to return to its progress.

## Run, regenerate, and continue

The library offers these related actions:

- **Run** repeats the recorded settings with the engine currently installed. Confirm whether
  the result replaces the same filename or is saved beside it.
- **Regenerate** opens the form with the recorded settings so you can change them.
- **Continue** carries the history on to a later year. The engine restores the world as it was
  left and simulates only the new years. The longer world then takes the shorter one's place,
  because it contains all of it. Tick **Also keep** if you want both.

Continuing needs the state file saved beside the world, such as
`world-s42-y300-c8-z4096.state.gz`. It belongs to the exact engine that wrote it. If it is
missing, or the engine has changed since, the seed is run again from year 1 and the shorter
world is kept. Worlds made with external terrain, evolving planets included, can only be continued
from their state file. You can delete a state file to save space; its world still opens.

Exports from schema 62 onward record their own settings, including the starting
civilization count, so renaming the file loses nothing. Run and Regenerate are disabled for
older exports and for worlds made with external terrain, a custom configuration, or a custom
raster resolution. For those, the library shows how to rerun the original command.

The viewer rejects seeds above 9,007,199,254,740,991 (JavaScript's largest safe integer),
both in the form and in imported exports. The CLI accepts the full unsigned 64-bit range and
writes the exact seed to JSON; rerun such worlds with the CLI.

With the same engine, terrain, seed, configuration, and system order, a longer run begins
by reproducing the shorter history exactly. The seed alone is not enough if anything else
has changed.

## First reading

Open a world, then:

1. Use **Overview** for counts and prominent realms, cities, houses, and events.
2. Open **Map** and move the year control to watch settlements and borders change.
3. Open **Timeline** to filter the chronicle by year and event kind.
4. Follow linked names to entity pages. Figure pages have their own year control for reading
   a life without later knowledge.
5. Open **Cosmology** for the generated galaxy, local system, world, moons, and comets.

If a fact seems to be missing, check the selected year and filters. The entity may not yet
exist, may already have ended, or may still be secret at that point in the record. The
[viewer guide](viewer.md) explains the controls and the limits of historical replay.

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

Developer builds use the checkout and installed tools:

```bash
make macos-run
```

A self-contained package is produced with:

```bash
make macos-release
```

On Windows, the packaged app is produced with:

```powershell
powershell -ExecutionPolicy Bypass -File tools/build_windows_release.ps1
```

Documentation contributors also need [uv](https://docs.astral.sh/uv/):

```bash
uv sync
make docs-serve
```
