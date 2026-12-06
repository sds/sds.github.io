# shane.io

Shane da Silva’s blog. Astro generates static HTML, with Markdown posts and build-time KaTeX rendering.

## Local development

Use Node 24 and npm.

```sh
npm ci
npm run dev
```

Run `npm run build` to generate `dist/` and `npm run preview` to serve that build locally.

Posts live in `src/content/posts/` with filenames in the form `YYYY-MM-DD-slug.md`. Use dollar delimiters for inline LaTeX and double-dollar lines for display equations. Legacy posts retain their dated `.html` URLs. Posts with a `source` link appear under `/writing/` with a link to their original publication.

## GitHub Pages

When ready to publish, choose GitHub Actions as the Pages source and keep the custom domain set to `shane.io`. The Pages workflow builds and publishes `dist/` on pushes to `master` and can also be started manually.
