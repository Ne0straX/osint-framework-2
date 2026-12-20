// @ts-check
import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://neostrax.com',
  trailingSlash: 'ignore',
  // Everything external, so a Content-Security-Policy of the site's own files only can be used.
  build: { inlineStylesheets: 'never' },
  vite: { build: { assetsInlineLimit: 0 } },
  devToolbar: { enabled: false },
});
