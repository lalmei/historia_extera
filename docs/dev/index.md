# Developer overview

Historia Extera is a C# engine that writes a JSON export and a web viewer that reads it, with native
apps around the two.

```text
src/HistoryEngine/       deterministic C# simulation library
src/HistoryEngine.Cli/   command-line host and JSON writer
viewer/                  Astro and React export reader
macos/                   SwiftUI host for the local viewer server
src/HistoryEngine.Windows/  Windows host, with its server in src/HistoryEngine.LocalServer/
```

The JSON export is the only thing that passes between engine and viewer: the viewer does not call
engine classes or own simulation rules. The native apps supervise local processes and embed the
viewer without reimplementing the engine.

## Repository layout

| Path | Responsibility |
|---|---|
| `src/HistoryEngine/Core/` | deterministic ids, collections, math, and random streams |
| `src/HistoryEngine/World/` | configuration, mutable state, world creation, time, cosmology, and cross-system models |
| `src/HistoryEngine/Terrain/` | sampler contract, atlas, procedural and raster backends, hydrology, and landforms |
| `src/HistoryEngine/Systems/` | ordered annual and seasonal simulation behavior |
| `src/HistoryEngine/Entities/` | the records of realms, towns, people, wars, faiths, works and routes |
| `src/HistoryEngine/Naming/` | name corpora and the Markov name generator |
| `src/HistoryEngine/Peoples/` | packs of peoples, written history, schedules, early centuries and the last day |
| `src/HistoryEngine/Biography/` | the written lives of figures |
| `src/HistoryEngine/Events/` | factual event log, significance, and narration templates |
| `src/HistoryEngine/Serialization/` | versioned export and canonical fingerprint |
| `src/HistoryEngine.Cli/` | argument parsing, terrain loading, progress, summaries, and file output |
| `src/HistoryEngine.LocalServer/` | pages, worlds folder, and generator endpoints of the Windows app |
| `src/HistoryEngine.Windows/` | WebView2 window, menu, and settings; built apart from `Legends.slnx` |
| `src/HistoryEngine.Tests/` | contract, calibration, determinism, terrain, and serialization tests |
| `src/HistoryEngine.LocalServer.Tests/` | the Windows app's server, with the real engine behind it |
| `viewer/src/app/` | export loading, compatibility, replay, routes, views, and renderers |
| `viewer/dev/` | development-only generator and world-library middleware, and planet tools |
| `viewer/public/orogen/` | bundled World Orogen planet generator, GPL-3.0, with local changes |
| `macos/HistoriaExteraApp/` | process supervision, paths, and `WKWebView` shell |
| `tools/terrain/` | external-terrain conversion |
| `tools/build_macos_release.sh` | self-contained macOS packaging |
| `tools/build_windows_release.ps1` | self-contained Windows packaging |
| `docs/` | player, reference, developer, and historical documentation |

`DESIGN.md` is the concise current design. `docs/dev/decision-log.md` preserves detailed
arguments and milestone-era snapshots, including statements that later work superseded.

## Toolchain

| Area | Requirement |
|---|---|
| Engine, CLI, tests | .NET 10 SDK |
| Engine compatibility build | `net7.0`, retained for the planned Vintage Story boundary and requiring revalidation before that integration |
| Viewer | Node.js 22.12 or newer and npm |
| Native shells | macOS and Swift Package Manager; .NET 10 SDK on Windows |
| Documentation | uv, ProperDocs, and MaterialX |

`HistoryEngine` targets `net7.0;net10.0`, uses C# 11, and has no NuGet runtime dependencies. The CLI
and tests use .NET 10. Vintage Story integration is not present in the current repository, so do not
treat the `net7.0` target as proof of compatibility with a current game release.

### Limits on engine code

Code in `src/HistoryEngine/` has three limits that the CLI, the servers and the tests do not have:

- **C# 11 only.** Later syntax, such as `int[] v = [1, 2, 3];`, fails with CS9058.
- **No API newer than .NET 7.** It builds for `net10.0` and fails for `net7.0`. `make golden` does not notice, and `make test`
  can still end with passed tests below the error.
- **No `[GeneratedRegex]`.** For some patterns, the code generated for `net10.0` uses C# 12, and the build fails with
  CS9058 in a file nobody wrote. Keep a `new Regex(...)` in a `static readonly` field instead.

Build the engine for both targets before you send a change to it:

```bash
make engine-build
```

## First checks

```bash
make install
make build
make golden
make test
make docs-build
```

The .NET suite is long. Use `make test FILTER=ClassName` while iterating and run the full suite
before changing determinism, export, time, terrain, or system behavior.

## Read next

- [How the simulation works](../simulation/index.md): what each part of the engine models
- [Architecture](architecture.md): initialization, terrain, time, systems, and data flow
- [Engine integration](integration.md): current callable surfaces and stability limits
- [Cosmology and scientific scope](cosmology.md): physics, sky records, and approximations
- [Land that tires and seams that run out](design-land-and-mines.md): two optional features
- [Slow climates, herds and fisheries](design-climate-and-herds.md): two optional features
- [Fires, heresies, techniques, signs and rumours](design-living-peoples.md): five optional features
- [Laws, feasts and sayings](design-customs.md): the optional feature `customs`
- [Papers of the time](design-papers.md): letters, treaties, trials and notices, each from where its author stood
- [Secrets, hidden groups and open conflicts](design-secrets.md): two optional features
- [Viewer internals](viewer.md): loading, replay, routing, and native hosting
- [Ruins, and the land years after](design-ruins.md): what is left of abandoned places
- [Beasts, remedies, daily life and roads](design-nature-and-travel.md): two optional features that read the history
- [Configuration](../reference/configuration.md): every `WorldConfig` default
- [Export format](../reference/export.md): the C#/TypeScript boundary
- [Prices, coin and vassals](design-markets-and-vassals.md): two optional features, with their figures
- [Determinism](determinism.md) and [Testing](testing.md): rules that protect that boundary
