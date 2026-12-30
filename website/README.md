# Website

The landing page and the download page of Historia Extera, in Astro. It is a package of its own, because `viewer/` is
bundled into the desktop apps and this is not.

```bash
npm install --prefix website
npm run dev --prefix website     # http://localhost:4330/historia_extera/
npm run check --prefix website
npm run build --prefix website   # writes website/dist
```

- **Downloads.** The build asks GitHub for the newest published release. If GitHub does not answer, it uses
  `src/data/release.json`. With `REQUIRE_RELEASE=1` it fails instead.
- **Publishing.** `.github/workflows/website.yml` builds pull requests, and publishes to GitHub Pages when `website/`
  changes on `main` and after each release. In the settings of the repository, Pages must have GitHub Actions as its source.
- **Address.** The build is made for `https://lalmei.github.io/historia_extera`. `SITE_URL` and `SITE_BASE` change it.
- **The world on the page.** `npm run world --prefix website` grows the planet of seed 7, runs a thousand years on it and
  writes `src/data/world.json` and `public/world/`. It needs `npm install` in `viewer/` and the .NET 10 SDK, and takes
  some minutes the first time. `-- --list` prints the towns and letters to choose from, for `--town` and `--letter`.
- **The film.** `npm run birth --prefix website` films how the same planet came to be: its birth with the viewer's own scenes, its
  plates simulated again, and its realms on the page's own globe. It writes `src/data/birth.json`, `public/world/birth.mp4`
  with its still, and `docs/screenshots/birth.webp` for the README at the root. It needs `npm install` in `viewer/`, the
  .NET 10 SDK, Google Chrome and ffmpeg. Run it again after `world`, or when the scenes change. The first run takes some
  minutes longer, for the plates.
