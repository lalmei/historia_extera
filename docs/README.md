# Historia Extera documentation

These are the documentation sources for the `historia-extera` history generator and viewer. The site
builds with [ProperDocs](https://properdocs.org/) and MaterialX. Dependencies live in the root
`pyproject.toml` and `uv.lock` under the `docs` group.

```bash
uv sync
make docs-serve   # or: make docs-build
```

## Audiences

- `guide/` is for people generating and reading histories.
- `simulation/` explains what each part of the engine models, for readers who do not read the code.
- `reference/` records configuration and export contracts.
- `dev/` explains architecture, integration seams, tests, and historical decisions.

Keep immediate usage instructions in the guides. Implementation contracts belong in developer or
reference pages, which the guides can link to.

The [documentation audits](dev/documentation-audit.md) of September and December 2026 record what
was reviewed, which claims were corrected, how far verification went, and what was left to follow up
in the code.

## Source-of-truth map

| Subject | Check before editing docs |
|---|---|
| CLI flags and defaults | `src/HistoryEngine.Cli/Program.cs` |
| Library configuration | `src/HistoryEngine/World/WorldConfig.cs` |
| Simulation order and cadence | `src/HistoryEngine/Systems/Simulator.cs` and each system's `Cadence` |
| Pages in `simulation/` | The files in the table that ends each page |
| Optional features | `src/HistoryEngine/World/WorldFeatures.cs` and `Simulator.SystemsFor` |
| Terrain manifest | `src/HistoryEngine/Terrain/RasterTerrainSampler.cs` |
| Export schema | `src/HistoryEngine/Serialization/WorldExport.cs` |
| Viewer compatibility | `viewer/src/app/compat.ts` |
| Viewer routes and controls | `viewer/src/app/App.tsx`, `views/`, and `components/` |
| Development generator | `viewer/dev/world-generator.mjs` and `viewer/src/app/generate.ts` |
| Windows app and its endpoints | `src/HistoryEngine.Windows/`, `src/HistoryEngine.LocalServer/` and `tools/build_windows_release.ps1` |
| macOS paths and process lifecycle | `macos/HistoriaExteraApp/` and `tools/build_macos_release.sh` |

`DESIGN.md` is the concise living design. `dev/decision-log.md` preserves the reasoning and
measurements recorded when decisions were made, so do not read it as a second specification of the
current state.

Before committing documentation changes, run `make docs-build`. Use `make test` when a claim
depends on an engine contract, and the viewer checks listed in `dev/testing.md` when a claim
depends on TypeScript or rendering behavior.
