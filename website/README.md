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
  `src/data/release.json`. The site has to be built again after each release.
- **Address.** The build is made for `https://lalmei.github.io/historia_extera`. `SITE_URL` and `SITE_BASE` change it.
- **The world on the page.** `npm run world --prefix website` grows the planet of seed 7, runs a thousand years on it and
  writes `src/data/world.json` and `public/world/`. It needs `npm install` in `viewer/` and the .NET 10 SDK, and takes
  some minutes the first time. `-- --list` prints the towns and letters to choose from, for `--town` and `--letter`.
