# Testing

The engine, viewer, documentation, and packages are checked separately, and no one command covers them
all.

## The pinned world

```bash
make golden
```

This runs seed 42 once, in seconds, and compares its fingerprint with the committed one, without
changing any file. It tells you whether you changed history for one world. It does not replace the
suite, whose tests sweep several seeds.

## Engine suite

```bash
make test
make test FILTER=AffinityTests
make test-quiet
```

The xUnit suite takes 10 to 15 minutes and runs against the .NET 10 build. `make test` tests the whole
solution, so it includes the Windows app's local server. It prints individual progress because
multi-seed, multi-century calibration tests can take long enough that silent output looks stalled;
`test-quiet` runs the same suite with summary output.

`FILTER` is looked for anywhere in `namespace.class.method`, so give it a class or a method name. A word that every
namespace holds, such as `History`, is refused, because it would run everything.

The suite covers:

| Area | Contract |
|---|---|
| determinism and config identity | repeated and split runs agree; hashed fields and system order stay complete |
| deterministic-source guards | unordered iteration, unstable hashing, and unreviewed numerical calls stay off decision paths |
| terrain and topology | sampling budgets, raster round trips, sea-level mapping, capabilities, periodic seams, hydrology, roads, and landforms |
| world lifecycle | founding, settlement growth and decline, carrying capacity, specialization, faith, plague, disaster, and collapse |
| politics and war | succession, offices, unrest, diplomacy, campaigns, sieges, territory transfer, and truce behavior |
| travel and trade | route identity, road geometry, journey purpose, duration, mishaps, residence changes, and plague/tome movement |
| people | households, upbringing, ranks, bonds, memories, quarrels, plots, friendships, betrayal, and mortality |
| cosmology and sky records | generated-system checks, coordinate rotations, comet schedules, observations, and claims |
| events and narration | chronological facts, known placeholders, balanced optional segments, typed references, and wording stability |
| authored worlds | packs, homelands, schedules, written history, the check of facts, the early centuries, and the last day |
| optional features | names and defaults, systems added only when asked for, read-only features that leave the chronicle alone, and each feature's own rules |
| continuation | a saved and continued run equals the uninterrupted one, and a state file from elsewhere is refused |
| serialization | schema shape, number precision, omitted empty containers, canonical JSON, replayable territory, and standard fingerprint |

Calibration assertions describe the tested seed panel and model, not real-world accuracy. When one
fails, the threshold may need a fresh measurement; do not widen it until the test passes.

## The scorecard

```bash
make scorecard
```

The golden says that histories moved, and this says where to. It makes nineteen worlds in about half a minute (eight seeds at
300 years without options and with all of them, three seeds at 1,000), and prints a table: settlements given up, famines, wars,
realms that form and fall, each with the range it should stay in. It fails when one leaves its range. It is also part of `make test`.

| Verdict | Meaning |
|---|---|
| `ok` | In the range we want |
| `known, #493` | Outside it for a reason that has an issue, and no worse than when it was measured |
| `ok, and no longer known` | In the range at last. Remove the mark in `Scorecard.Read` |
| `OUT` | Outside, and nobody expected it |

When you change what happens in a world, run it before and after and put the lines that moved in the pull request. The ranges are
wide, since one changed constant reshuffles every world. Change one only when what we want of a history has changed, and give the
reason in the pull request.

## Viewer checks

```bash
npm test --prefix viewer
npm run astro --prefix viewer -- check
npm run build --prefix viewer
```

`npm test` runs every `viewer/src/app/*.test.ts` with Node's own test runner. The files cover
compatibility and loading, narration in both languages, biography and discovery, routes, map and relief
derivations, the Stone Age model, the views of the optional features, packs and schedules, and the
development server's runs with a stand-in for the CLI. They test derivations and rules, not rendered
components. `astro check` catches type and component errors that the Node tests do not compile.
`astro build` verifies the static production bundle and confirms that development-only generation code stays
outside it.

Historical exports are retained in `viewer/test-fixtures/compat/`, outside the mutable world library.
They are compressed original exports, never current output relabelled as an old schema, and the fixture
README records their source revisions and generation arguments. The mandatory suite checks schemas 28,
34, 42, 48 and 52, including the supported floor, and fails if a fixture is missing or its checksum
changes. It exercises fetch/parse/loading, normalization, narration, political replay (including final
ownership), maps and biography derivations. These are representative boundaries, and neither every
schema nor full component rendering is covered. Discovery and knowledge also use these pinned exports
for their index parity checks.

The supported minimum is now 28: no schema-21 export was retained, and the inspected published source
history jumps from 18 to 28. The earlier 21–27 claim had no reproducible fixture evidence.

Normal tests need neither the engine nor local saved worlds, and their coverage is the same even when a
local library is present. For additional smoke coverage against saves in `viewer/public/worlds/`, run
`HISTORIA_TEST_SAVED_WORLDS=1 npm test` from `viewer/`.

## Continuous integration

| Workflow | Runs | Does |
|---|---|---|
| `golden.yml` | on every pull request and on pushes to `main` | `make engine-build`, which compiles the engine alone, then `make golden` |
| `windows-build.yml` | by hand, and on pull requests that touch the Windows app, its server or its build script | builds the Windows zip; by hand on `main` it can attach it to the draft release |
| `release-drafter.yml` | on pushes to `main` and on pull requests | adds merged pull requests to the draft release, and labels pull requests |
| `post-release-bump.yml` | after a release is published | raises the patch version on `main` |

No workflow runs the xUnit suites, the viewer checks or the documentation build, so a green pull request
means only that the engine compiles for both targets and that seed 42 did not move. Run the rest locally.

## Documentation

```bash
uv sync
make docs-build
```

The strict ProperDocs build checks navigation, Markdown parsing, and internal links. It does not confirm
that commands, UI text, defaults, or scientific claims match the implementation; those require the
source checks described in `docs/README.md`.

## Native app and release package

```bash
make macos-app
make macos-release
```

These build the checkout-dependent app and self-contained distribution respectively. A successful build
does not establish first-launch behavior, process shutdown, world generation, or Gatekeeper behavior, so
check those in the actual app when release-facing documentation changes.

Local release artifacts are ad-hoc signed. Public distribution also needs Developer ID
signing and notarization, which the local build does not prove.

The Windows app has its own server, tested with the real engine behind it:

```bash
dotnet test src/HistoryEngine.LocalServer.Tests
powershell -ExecutionPolicy Bypass -File tools/build_windows_release.ps1
```

The first runs everywhere. The second needs Windows, and is what `make windows-release` calls. See
[Native Windows app](viewer.md#native-windows-app) for driving the window from a script.

## Regenerating the golden

The standard fingerprint uses seed 42, 300 years, 8 civilizations, size 4096, and raster 64, with no optional feature.
It is one SHA-256 line in `src/HistoryEngine.Tests/Goldens/standard-seed42.sha256`:

```bash
make fingerprint
```

The target writes through a temporary file so a failed run does not damage the committed golden. Only
update it after explaining which system behavior or exported facts changed. The command fixes the raster
resolution explicitly because it affects export bytes but not the simulation config hash.
