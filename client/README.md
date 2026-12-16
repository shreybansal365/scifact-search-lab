# Application releases

The [hosted app](https://shreybansal365.github.io/scifact-search-lab/) runs search in the browser. The public [score verifier](../src/claims.js), [metric definitions](../src/metrics.js), [data preparation](../scripts/prepare.py) and [browser tests](scripts/) let you inspect the evaluation. The editable ranking engine, search CLI and interface are encrypted using [age](https://github.com/FiloSottile/age). The [manifest](manifest.json) records the path and SHA-256 hash of each file.

## Maintainer instructions

Work from the repository root. Install Node.js 24, Python 3.12, uv and age 1.4.0 or newer. Keep the owner identity at `~/.config/scifact-search-lab/client.key` with owner-only access and a separate secure backup. To use a different file, set `SCIFACT_IDENTITY` to its path.

1. Run `npm ci --ignore-scripts`, `uv sync --locked` and `npm run client:restore`. Restoration verifies every source file and stops before overwriting local edits.
2. Run `npm --prefix web ci --ignore-scripts` and `npm run data`. The build checks the original SciFact and BEIR downloads and the pinned MiniLM files, loads the reference vectors and builds a sparse index.
3. Use `npm run dev` to develop, or `npm run build` and `npm run preview` for the production preview. Run `npm run search -- --claim 1088 --method all --limit 1` for a CLI comparison.
4. Run `npm test`, `npm run test:engine`, `npm --prefix web test`, `npm run verify`, `npm run check` and `node web/scripts/check-dist.mjs`. With a preview running and `CHROME_PATH` pointing to Chromium, run `npm --prefix web run smoke`, `node web/scripts/check-claims.mjs`, `node web/scripts/accessibility.mjs` and `node web/scripts/responsive.mjs`. The smoke and layout checks also accept `BROWSER=webkit` or `BROWSER=firefox` with the corresponding Playwright browsers installed.
5. After editing a protected file, run `npm run client:seal`. The command verifies a full encryption round trip. Run `python3 scripts/client.py check` and `python3 scripts/client.py public` before committing. Keep the editable files and owner key outside the Git index.

The client configuration, package files, browser tests and build scripts live in this directory. Run `python3 scripts/client.py sync` after editing them to update the ignored working files in `web/`. Keep the archive, manifest and corresponding public files together for rollback.

## Independent metric check

The build checks the claim text, row order and SHA-256 hashes against the reference manifest. The browser downloads the query vectors only for known claims. To compare the first relevant position for every claim and method with the CSV, run `node web/scripts/check-claims.mjs` with the preview running. Set `SMOKE_URL` to the live site URL to check a deployment.

After preparing the data, run `node scripts/benchmark.mjs --check --trec` and then `uv run --locked --with ir-measures python scripts/verify_metrics.py`. The second command uses the exported rankings in `.cache/` to recompute all 16 scores with a separate evaluation library.

## Demo media

To regenerate the [README animation](../docs/walkthrough.gif), start the production preview with `npm run preview` and run `node web/scripts/media.mjs` from the repository root in a second terminal. The script needs FFmpeg on `PATH` and either Playwright's Chromium or a Chrome executable at `CHROME_PATH`. It follows claim 1088 through the app, checks all four ranks, the evidence label and the save confirmation, and rejects GIFs of 4 MiB or larger.

The [narrated walkthrough](../docs/walkthrough.mp4) is a separate video. When replacing it, update the [transcript](../docs/demo-guide.md#transcript) and [timed captions](../docs/walkthrough.vtt) together. The production build includes the MP4 at the site root. The distribution check verifies the file, its H.264 video and AAC audio tracks, and fast-start metadata.

## Publishing

The Pages environment permits deployments from main. Review all changes to workflows and dependencies before merging. See [release controls](../SECURITY.md), [project terms](../LICENSE) and [third-party notices](../THIRD_PARTY_NOTICES.md).
