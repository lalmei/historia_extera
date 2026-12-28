// @ts-check
import { defineConfig } from 'astro/config';

// The page is made for GitHub Pages, under the name of the repository. For a domain of its own, build with
// SITE_URL=https://example.org SITE_BASE=/
export default defineConfig({
  site: process.env.SITE_URL ?? 'https://lalmei.github.io',
  base: process.env.SITE_BASE ?? '/historia_extera',
  devToolbar: { enabled: false },
});
