# Historia Extera

Historia Extera generates a finished world history from a seed and a configuration: settlements and
peoples, rulers and their families, faiths, wars, trade, plagues, disasters, artifacts, and the
lives caught among them. The viewer lets you read it by place, person, event, and year.

It is not a strategy game, and nothing keeps running once a world is generated. Integration with
Vintage Story is planned as a terrain source but is not part of the current build.

![Historia Extera](https://raw.githubusercontent.com/lalmei/historia_extera/main/docs/historia_extera.png)

<div class="historia-feature-grid">
  <a href="guide/getting-started/">
    <span>Generate a world</span>
    <small>App or source checkout</small>
  </a>
  <a href="guide/viewer/">
    <span>Browse histories</span>
    <small>Map, timeline, and biographies</small>
  </a>
  <a href="simulation/">
    <span>See how it works</span>
    <small>What each part of a world models</small>
  </a>
  <a href="reference/configuration/">
    <span>Choose settings</span>
    <small>Defaults, ranges, and effects</small>
  </a>
  <a href="dev/">
    <span>Develop and integrate</span>
    <small>Engine, export, and extension seams</small>
  </a>
</div>

## Quick start

The packaged macOS app includes its own engine and runtime. To run from a source checkout,
install the .NET 10 SDK and Node.js 22.12 or newer, then:

```bash
make install
make viewer
```

Open the URL Astro prints and choose **Generate new world**. The
[getting-started guide](guide/getting-started.md) covers where worlds are saved, the
generation settings, and how the app, development server, and static build differ.

## Reading a history

Start with the map or the timeline. Both have a year control, so borders, settlements, wars, faiths,
and routes appear as they stood that year. Every name links to its record, and a figure page hides
anything its selected year has not reached yet.

The **Cosmology** page describes the generated galaxy, star system, world, moons, and comets. Its
night sky is an all-sky view from the world's place in the galaxy, with no local horizon; see
[Cosmology and scientific scope](dev/cosmology.md).

If something seems to be missing, check the selected year and the active filters first. A
realm may not exist yet, a town may have been abandoned, or a plot may still be secret. The
[viewer guide](guide/viewer.md) lists the other common cases.

## Documentation map

### Guide

- [Getting started](guide/getting-started.md): install, generate, save, and open worlds
- [Viewer](guide/viewer.md): read maps, timelines, entities, biographies, and cosmology
- [CLI](guide/cli.md): generate and inspect worlds from a terminal
- [Your own peoples](guide/peoples.md): write down your peoples and seat them in a world

### Simulation

- [How the simulation works](simulation/index.md): the order of a year, and a page for each part of the model
- [Optional features](simulation/optional-features.md): what each `--with` name adds

### Reference

- [Configuration](reference/configuration.md): defaults, constraints, and practical effects
- [Export format](reference/export.md): the JSON boundary and compatibility policy

### Developer

- [Overview](dev/index.md): repository map and first checks
- [Architecture](dev/architecture.md): lifecycle, time, terrain, systems, and data flow
- [Engine integration](dev/integration.md): callable APIs and extension boundaries
- [Cosmology and scientific scope](dev/cosmology.md): implemented model and approximations
- [Viewer internals](dev/viewer.md): loading, compatibility, replay, routing, and native shell
- [Determinism](dev/determinism.md): reproducibility contracts
- [Testing](dev/testing.md): suite, viewer checks, and golden fingerprints
- [Decision log](dev/decision-log.md): historical rationale and milestone records

The current design lives in `DESIGN.md` at the repository root. The decision log is a historical
record, and some of its statements no longer describe the current code.

## License and packaged app

Historia Extera is licensed under the **GNU Affero General Public License, version 3
only** (`AGPL-3.0-only`). The full terms are in the repository's
[LICENSE](https://github.com/lalmei/historia_extera/blob/main/LICENSE).

The source may be used for any purpose, including commercial use, under the AGPL. If
you distribute a modified version, or let users interact with one over a network, the
AGPL requires you to offer its corresponding source under the same license.

An individual purchase covers the packaged macOS app and updates released during the
update period stated at purchase. When that period ends, you may keep using every
version you received; renewing is needed only for later updates. Buying the packaged
app does not change or restrict the rights granted by the AGPL.

Third-party dependencies retain their own licenses; the name corpora retain their
[CC0 1.0 dedication](https://github.com/lalmei/historia_extera/blob/main/src/HistoryEngine/Naming/Corpora/LICENSES.md).
