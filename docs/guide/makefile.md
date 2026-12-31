# Makefile reference

The root Makefile wraps generation, tests, viewer development, documentation, macOS
packaging, and version updates. Run `make` or `make help` for the current target list.

## Targets

| Target | What it does |
|---|---|
| `generate` | Run the history engine with the selected generation variables. |
| `engine-build` | Compile the engine alone, without the CLI and the tests. |
| `golden` | Compare the standard seed-42 digest with the committed one, without rewriting it. Takes seconds, and is the check CI runs. |
| `fingerprint` | Regenerate the standard seed-42 golden digest through a temporary file. |
| `terrain-bake` | Write procedural terrain as a reference raster set. |
| `terrain-worldengine` | Generate a WorldEngine map and convert it to the raster interchange format. |
| `terrain-generate` | Run a history over the raster set named by `TERRAIN`. |
| `test` | Run .NET tests with per-test progress; accepts [`FILTER`](#test-and-version-examples). The whole suite takes about a quarter of an hour. |
| `test-quiet` | Run the same .NET suite with summary output. |
| `scorecard` | Measure the histories of a panel of worlds against the [ranges they should stay in](../dev/testing.md#the-scorecard), in about half a minute. |
| `build` | Build the .NET solution and static Astro viewer. |
| `viewer` | Start the Astro development server. |
| `install` | Install viewer npm dependencies. Needed once before `viewer`, `build` and the release targets. |
| `preview` | Serve the previously built static viewer. |
| `macos-app` | Build and ad-hoc sign the checkout-dependent SwiftUI app. |
| `macos-run` | Build and open that developer app. |
| `macos-install` | Install viewer dependencies, then rebuild and install the self-contained app into `/Applications` by default. Set `MACOS_INSTALL_DIR` to use another existing writable directory. |
| `macos-release` | Build a self-contained zip and disk image with SHA-256 files in `build/release`. Downloads a Node.js runtime once. |
| `macos-release-upload` | Build and upload those files to the matching GitHub draft release. |
| `windows-release` | On Windows, build the app as one zip with its SHA-256 file. |
| `docs-build` | Build the ProperDocs site strictly into `site/`. |
| `docs-serve` | Run the ProperDocs development server. |
| `bump-patch`, `bump-minor`, `bump-major` | Update every configured version-bearing file. `bump` does the same for the part in `PART` (`patch` by default). |
| `bump-dry` | Show a version bump without applying it; select the part with `PART`. |
| `clean` | Remove .NET, viewer, documentation, and package build output. |

`macos-release-upload` changes a GitHub release; the other build and package targets are local operations.

## Generation variables

```bash
make generate SEED=7 YEARS=500 CIVS=12 SIZE=4096 RASTER=256
make generate OUT=viewer/public/worlds/alt.json SAMPLE=20
make generate ARGS='--east-west-periodic --pretty'
```

`OUT` and `SAMPLE` are empty by default, which leaves the CLI's own defaults. The other variables default to 300
years, 8 civilizations, size 4,096 and raster 256. The seed defaults to 42 in Make and to 1 in the direct CLI. `ARGS`
is appended after the named flags and can contain any current [CLI option](cli.md#options). `terrain-generate` takes
the same variables; `golden` and `fingerprint` take none, because their settings are fixed.

## Terrain variables

```bash
make terrain-bake TERRAIN=build/terrain TERRAIN_RES=512
make terrain-generate TERRAIN=build/terrain

make terrain-worldengine WE_SEED=4242 WE_RES=512
make terrain-worldengine WE_ARGS='--basins drown --peak-metres 1800'
make terrain-generate TERRAIN=build/terrain-worldengine
```

`terrain-worldengine` runs WorldEngine 0.20.0 in an isolated uv environment, then invokes
`tools/terrain/worldengine_to_raster.py`, which receives `WE_ARGS`. WorldEngine's own output goes to `WE_WORLD`
(default `build/worldengine`) and the converted raster set to `TERRAIN_WE` (default `build/terrain-worldengine`). The
[terrain trial](../dev/terrain-trial.md) records the conversion decisions and current format limitations.

## Test and version examples

```bash
make test FILTER=AffinityTests
make test-quiet
make bump-dry PART=minor
make bump-patch
```

`FILTER` is looked for anywhere in a test's full name, `namespace.class.method`, whatever the case. Give it the name of a
class, which is also its file name, or of a method. For one class and no other, put a dot on each side:
`FILTER=.AffinityTests.`. Words that are in every namespace, such as `History`, `Engine` or `Tests`, would run the whole
suite, so they are refused.

Version targets update files but do not commit or tag the result. They require
`uv tool install bump-my-version`. Publishing a GitHub Release then patch-bumps
`main` as `github-actions[bot]` so the next draft is already named.
