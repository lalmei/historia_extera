# AGENTS.md

A short brief for coding agents, and for people who want the quick version. The full guide is
[CONTRIBUTING.md](CONTRIBUTING.md); design boundaries are in [DESIGN.md](DESIGN.md).

Historia Extera simulates the history of a world from a seed and lets people read it. A C#
engine writes one JSON export, and a web viewer reads it.

## Where things are

| Path | What it is |
|---|---|
| `src/HistoryEngine/` | The simulation. A pure library with no third-party runtime dependencies |
| `src/HistoryEngine.Cli/` | Command line around the engine |
| `src/HistoryEngine.LocalServer/`, `src/HistoryEngine.Windows/` | Windows app and the local server inside it |
| `src/*.Tests/` | xUnit tests |
| `viewer/src/app/` | React viewer, with its tests beside the code |
| `viewer/dev/` | Development server endpoints and planet tools |
| `viewer/public/orogen/` | Bundled World Orogen planet generator, GPL-3.0, with local changes |
| `macos/` | SwiftUI shell that runs the viewer |
| `website/` | Landing and download pages, in Astro. Not part of the apps |
| `docs/` | User guide, reference and developer notes |

## Set up and run

Needs the .NET 10 SDK and Node.js 22.12+. The docs also need [uv](https://docs.astral.sh/uv/).

```bash
make install     # viewer dependencies
make generate    # write a world to viewer/public/worlds/world.json
make viewer      # usually http://localhost:4321
```

`make help` lists every target.

## Check your change

Run what matches the files you touched, and say in the pull request what you ran.

| Changed | Run |
|---|---|
| Engine | `make engine-build` and `make golden` (seconds), then `make test` (10 to 15 minutes) |
| What happens in a world | `make scorecard` before and after (half a minute), with the lines that moved in the pull request |
| One engine area, while working | `make test FILTER=AffinityTests` |
| Viewer | `npm test --prefix viewer` and `npm run astro --prefix viewer -- check` |
| Docs | `make docs-build` |
| Website | `npm run check --prefix website` and `npm run build --prefix website` |

CI only runs `make engine-build` and `make golden`. A green pull request does not mean the test suites passed.

## Rules that are easy to break

1. **The same seed and settings must give the same history, byte for byte.** In the engine:
   - take random numbers from forked `Pcg32` streams, never `System.Random` or the clock
   - never depend on `Dictionary` or `HashSet` order; use `DetMap`, `EntityTable` or a sorted sequence
   - compare strings ordinally and hash them with `Hash.OfString`
   - use `DetMath` for transcendental functions that affect decisions
   - include every setting that affects the simulation in `ConfigHash`

   Read [docs/dev/determinism.md](docs/dev/determinism.md) before changing the engine.
2. **The engine is built for .NET 10, in C# 14, on nothing but the base library.** A NuGet package in
   `src/HistoryEngine/` could clash with the game or another mod.
3. **Do not regenerate the golden just to make a check pass.** If `make golden` reports a change
   you did not intend, find the cause. If you did intend it, run `make fingerprint` in the same
   change and explain why history moved.
4. **A new exported field needs a schema bump.** Raise `CurrentSchemaVersion` and define what the
   viewer shows for older worlds that lack the field.
5. **Rules go in the engine, presentation in the viewer.** Events store facts; wording comes later.
6. **Optional mechanics stay off by default.** With one off, a world must be exactly what it was
   without it. See `src/HistoryEngine/World/WorldFeatures.cs`.
7. **Two servers answer the viewer.** A change to the endpoints in `viewer/dev/` usually belongs in
   `src/HistoryEngine.LocalServer/` too.
8. **The viewer speaks English and French.** Add new text to both files in
   `viewer/src/app/i18n/lang/`.
9. **Record borrowed work.** Name the source and licence of any copied or adapted code, data or
   art in [NOTICE](NOTICE). The project is AGPL-3.0-only.

Do not commit generated worlds, `build/` or `viewer/dist/`. Note significant design choices in
[docs/dev/decision-log.md](docs/dev/decision-log.md).

## Branches and pull requests

- Start from the latest `main`, not from someone else's open branch. Merging gives commits new
  ids, so work built on an open branch conflicts later.
- `main` takes pull requests by rebase only. Keep your branch linear: rebase onto `main` instead
  of merging it in.
- Keep each pull request to one topic. Several small ones are easier to review than a large one.
- Start commit messages and pull request titles with a [gitmoji](https://gitmoji.dev/), then an
  optional scope and a summary: `🐛 engine: Stop realms founding towns in the sea.`
- In the description, say what changed, why, and whether histories or the export schema change.

## Read more

- [Architecture](docs/dev/architecture.md): how a run works and the order of its systems
- [Testing](docs/dev/testing.md): what each check proves
- [Viewer internals](docs/dev/viewer.md)
- [Export format](docs/reference/export.md)
