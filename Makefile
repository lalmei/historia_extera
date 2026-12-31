# Historia Extera — CLI + viewer + docs
#
#   make generate          # run the history engine → viewer/public/worlds/world.json
#   make viewer            # Astro dev server
#   make docs-serve        # ProperDocs live reload
#   make test              # xunit suite, reporting each test as it finishes
#   make test FILTER=AffinityTests   # tests whose name contains this; give a class or a method
#   make generate SEED=7 YEARS=500 CIVS=12

.DEFAULT_GOAL := help

CLI_PROJECT := src/HistoryEngine.Cli
VIEWER      := viewer
GOLDEN      := src/HistoryEngine.Tests/Goldens/standard-seed42.sha256
MAC_PACKAGE := macos/HistoriaExteraApp
MAC_BUILD   := build/swift
MAC_APP     := build/Historia Extera.app
MACOS_INSTALL_DIR ?= /Applications
VERSION     := $(shell sed -nE 's/^version = "([0-9]+\.[0-9]+\.[0-9]+)"$$/\1/p' pyproject.toml | head -n1)
MAC_ARCH    := $(shell uname -m)
MAC_RELEASE := build/release/Historia-Extera-v$(VERSION)-macos-$(MAC_ARCH).zip
MAC_DMG     := build/release/Historia-Extera-v$(VERSION)-macos-$(MAC_ARCH).dmg
UV          ?= uv
UV_RUN      := $(UV) run

# Semantic version bumps across every file that mirrors the one version (see the
# [tool.bumpversion] block in pyproject.toml). Install once with
# `uv tool install bump-my-version`. Committing and tagging stay manual.
BUMP ?= bump-my-version
PART ?= patch

SEED   ?= 42
YEARS  ?= 300
CIVS   ?= 8
SIZE   ?= 4096
RASTER ?= 256
OUT    ?=
SAMPLE ?=
ARGS   ?=

# Phase 2 terrain: where a baked raster set lands, and at what resolution.
TERRAIN     ?= build/terrain
TERRAIN_RES ?= 512

# The Phase 2 trial: terrain from a generator that has never heard of this engine.
# WorldEngine (MIT) is run through uv in a throwaway environment, so nothing it needs
# lands in this project's pyproject.toml and nothing lands in HistoryEngine at all.
WE_SEED     ?= 4242
WE_RES      ?= 512
WE_WORLD    ?= build/worldengine
WE_ARGS     ?=
TERRAIN_WE  ?= build/terrain-worldengine

CLI_FLAGS := --seed $(SEED) --years $(YEARS) --civs $(CIVS) --size $(SIZE) --raster $(RASTER)
ifneq ($(OUT),)
  CLI_FLAGS += --out $(OUT)
endif
ifneq ($(SAMPLE),)
  CLI_FLAGS += --sample $(SAMPLE)
endif
CLI_FLAGS += $(ARGS)

.PHONY: help golden bump bump-patch bump-minor bump-major bump-dry generate fingerprint engine-build terrain-bake terrain-worldengine terrain-generate check-filter test test-quiet scorecard build viewer install preview macos-app macos-run macos-install macos-release macos-release-upload windows-release docs-build docs-serve clean

help:
	@echo "Historia Extera"
	@echo
	@echo "  make generate [SEED=42 YEARS=300 CIVS=8 SIZE=4096 RASTER=256]"
	@echo "  make fingerprint   # regenerate golden digest for seed 42"
	@echo "  make terrain-bake  # bake the noise world to rasters (TERRAIN, TERRAIN_RES)"
	@echo "  make terrain-worldengine  # convert a WorldEngine world into a raster set"
	@echo "  make terrain-generate  # then run a history over them"
	@echo "  make test [FILTER=AffinityTests]   # streams each test as it finishes"
	@echo "  make test-quiet    # summary only"
	@echo "  make scorecard     # are the histories of a panel of worlds still good ones"
	@echo "  make build"
	@echo "  make engine-build  # the engine alone"
	@echo "  make viewer        # npm run dev in viewer/"
	@echo "  make install       # npm install in viewer/"
	@echo "  make preview       # npm run preview in viewer/"
	@echo "  make macos-app     # build the native SwiftUI shell"
	@echo "  make macos-run     # build and open the macOS app"
	@echo "  make macos-install # rebuild and install the self-contained app in /Applications"
	@echo "  make macos-release # self-contained app archive + .dmg for this Mac architecture"
	@echo "  make windows-release  # self-contained zip, on Windows"
	@echo "  make docs-build    # ProperDocs → site/ (uv)"
	@echo "  make docs-serve    # ProperDocs live reload (uv)"
	@echo "  make golden        # check the seed-42 pin (~5s), without rewriting it"
	@echo "  make bump-patch | bump-minor | bump-major   # semantic version bump"
	@echo "  make bump-dry PART=minor   # show what a bump would change"
	@echo "  make clean"
	@echo
	@echo "Extra CLI flags: make generate ARGS='--pretty --sample 20'"
	@echo "Docs deps: uv sync  (pyproject.toml / uv.lock)"

generate:
	dotnet run -c Release --project $(CLI_PROJECT) -- $(CLI_FLAGS)

# Every argument here is load-bearing: --fingerprint alone runs successfully and
# prints a hash of seed 1 at raster 256, which has never matched this pin and never
# will. Named once so the check and the regeneration cannot drift apart.
#
# Both run Release, for the same reason they share these arguments: a pin checked
# by one build and written by another is a pin nobody can trust. The two configs
# do agree today — that is a property worth keeping accidental drift away from,
# not one to lean on.
GOLDEN_ARGS := --seed 42 --years 300 --civs 8 --size 4096 --raster 64 --fingerprint

# Check the pin without touching it. One world run instead of the whole suite, for
# the inner loop of "did I move history?" — not a replacement for `make test` before
# pushing, because this pins one seed and the panel tests that sweep five are the
# ones that catch what a single history cannot.
golden:
	@set -eu; \
		actual="$$(dotnet run -c Release --project $(CLI_PROJECT) -- $(GOLDEN_ARGS))"; \
		expected="$$(cat $(GOLDEN))"; \
		if [ "$$actual" = "$$expected" ]; then \
			echo "golden ok   $$actual"; \
		else \
			echo "golden MOVED"; \
			echo "  committed $$expected"; \
			echo "  actual    $$actual"; \
			echo "If you meant to change behaviour: make fingerprint"; \
			exit 1; \
		fi

# Written through a temp file so a failed run leaves the committed golden intact.
# The chmod is not cosmetic: mktemp creates 0600, and mv would carry that onto a
# file the repository tracks as 0644.
fingerprint:
	@set -eu; \
		tmp="$$(mktemp "$(GOLDEN).tmp.XXXXXX")"; \
		trap 'rm -f "$$tmp"' 0 1 2 3 15; \
		dotnet run -c Release --project $(CLI_PROJECT) -- $(GOLDEN_ARGS) > "$$tmp"; \
		chmod 644 "$$tmp"; \
		mv "$$tmp" "$(GOLDEN)"; \
		trap - 0 1 2 3 15; \
		echo "wrote $(GOLDEN)"

# Phase 2: bake this seed's noise world out as a raster set, then read it back in.
# The round trip is the reference for wiring up a real generator's export.
terrain-bake:
	dotnet run -c Release --project $(CLI_PROJECT) -- \
		--seed $(SEED) --size $(SIZE) --emit-terrain $(TERRAIN) --terrain-res $(TERRAIN_RES)

# The external half of the same route: generate a world with WorldEngine, then convert
# its protobuf into PGM planes and a manifest. See docs/dev/terrain-trial.md for what the
# conversion has to decide on the generator's behalf, and what that costs.
terrain-worldengine:
	$(UV) run --no-project --with worldengine==0.20.0 \
		worldengine world -s $(WE_SEED) -x $(WE_RES) -y $(WE_RES) -n trial -o $(WE_WORLD)
	$(UV) run --no-project --script tools/terrain/worldengine_to_raster.py \
		$(WE_WORLD)/trial.world --out $(TERRAIN_WE) $(WE_ARGS)
	@echo
	@echo "Then:  make terrain-generate TERRAIN=$(TERRAIN_WE)"

terrain-generate:
	dotnet run -c Release --project $(CLI_PROJECT) -- $(CLI_FLAGS) --terrain $(TERRAIN)/terrain.json

# The suite generates hundreds of multi-century worlds and takes about a quarter
# of an hour. Bare `dotnet test` says nothing at all until the very end, which is
# indistinguishable from a hang; the console logger prints each test and its
# duration as it finishes, and xunit.runner.json adds a heartbeat for any single
# test still running after thirty seconds.
#
# FILTER is looked for anywhere in "namespace.class.method". Every namespace starts with
# HistoryEngine and ends with Tests, so FILTER=History would quietly run everything:
# a filter that no test can escape is refused.
check-filter:
	@filter="$$(printf '%s' '$(FILTER)' | tr '[:upper:]' '[:lower:]')"; \
		if [ -z "$$filter" ]; then exit 0; fi; \
		case "historyengine.tests." in *"$$filter"*) ;; *) exit 0 ;; esac; \
		case "historyengine.localserver.tests." in *"$$filter"*) ;; *) exit 0 ;; esac; \
		echo "FILTER=$(FILTER) is part of every test's namespace, so it would run the whole suite."; \
		echo "Give the name of a test class or method, such as FILTER=AffinityTests."; \
		exit 1

test: check-filter
	dotnet test -l "console;verbosity=normal" $(if $(FILTER),--filter "FullyQualifiedName~$(FILTER)",)

# The same suite with only the summary, for a CI log that nobody watches live.
test-quiet: check-filter
	dotnet test $(if $(FILTER),--filter "FullyQualifiedName~$(FILTER)",)

# Whether histories are still good ones, over a panel of worlds. The golden says that
# they moved, and this says where to. Release, since it runs nineteen of them.
scorecard:
	dotnet test src/HistoryEngine.Tests -c Release --filter "FullyQualifiedName~ScorecardTests" -l "console;verbosity=detailed"

# The library without the CLI and the tests, which is what CI compiles first.
engine-build:
	dotnet build src/HistoryEngine/HistoryEngine.csproj -c Release

build:
	dotnet build
	npm run build --prefix $(VIEWER)

viewer:
	npm run dev --prefix $(VIEWER)

install:
	npm install --prefix $(VIEWER)

preview:
	npm run preview --prefix $(VIEWER)

# The native app is a deliberately thin shell around the existing dev-only generator and
# viewer. Keeping the bundle in build/ lets it find the repository without baking one
# developer's absolute path into the executable.
macos-app:
	swift build --package-path $(MAC_PACKAGE) --scratch-path $(MAC_BUILD) -c release
	mkdir -p "$(MAC_APP)/Contents/MacOS" "$(MAC_APP)/Contents/Resources"
	cp "$(MAC_BUILD)/release/HistoriaExtera" "$(MAC_APP)/Contents/MacOS/HistoriaExtera"
	cp "$(MAC_PACKAGE)/Info.plist" "$(MAC_APP)/Contents/Info.plist"
	cp "$(MAC_PACKAGE)/AppIcon.icns" "$(MAC_APP)/Contents/Resources/AppIcon.icns"
	codesign --force --deep --sign - "$(MAC_APP)"
	@echo "built $(MAC_APP)"

macos-run: macos-app
	open "$(MAC_APP)"

macos-install: install
	sh tools/build_macos_release.sh --install "$(MACOS_INSTALL_DIR)"

macos-release:
	sh tools/build_macos_release.sh

# Explicit publication step: build first, then attach the archive, the disk image, and both
# digests to the matching GitHub draft release. The upload script resolves the draft by name,
# because a draft whose tag has not been pushed cannot be addressed as "v$(VERSION)".
macos-release-upload: macos-release
	sh tools/upload_release_assets.sh \
		"$(MAC_RELEASE)" "$(MAC_RELEASE).sha256" \
		"$(MAC_DMG)" "$(MAC_DMG).sha256"

# One folder that needs nothing installed, zipped with its checksum. Windows only.
windows-release:
	powershell -NoProfile -ExecutionPolicy Bypass -File tools/build_windows_release.ps1

docs-build docs-serve: SHELL := /bin/sh

docs-build:
	@$(UV_RUN) properdocs build -f properdocs.yml --strict

docs-serve:
	@$(UV_RUN) properdocs serve -f properdocs.yml

# Version bumps rewrite pyproject.toml, Directory.Build.props, WorldExporter.cs,
# Info.plist, uv.lock, and the viewer's package files and footer in one step. The commit
# and tag are left to you.
bump:
	$(BUMP) bump $(PART)
	@echo "bumped to $$($(BUMP) show current_version)"

bump-patch:
	@$(MAKE) bump PART=patch

bump-minor:
	@$(MAKE) bump PART=minor

bump-major:
	@$(MAKE) bump PART=major

bump-dry:
	$(BUMP) bump --dry-run --verbose $(PART)

clean:
	dotnet clean
	rm -rf $(VIEWER)/dist $(VIEWER)/.astro site build
