# Raw Owner Project Photos Inbox (`assets/source/projects/`)

Drop raw Dayton & Miami Valley job photos (`.jpg`, `.jpeg`, `.png`, or `.webp`) here — or upload them directly through the Owner CMS at `/admin/`.

### How Automatic Optimization Works
1. Name each file to match a project `id` in `src/data/projects.json` (for example, `centerville-vinyl-pool.jpg`), **or** pick the uploaded file in `/admin/` under **Portfolio Projects & Job Photos → Source Photo Upload**.
2. Running `npm run optimize-media` (or saving from `/admin/`, which triggers the automated `CMS Media Sync` GitHub Action) will:
   - Normalize camera rotation (EXIF Orientation) and **strip all EXIF/GPS location metadata** for homeowner privacy.
   - Generate 3 web-optimized files under the strict `<150 KB` budget inside `assets/img/projects/`:
     - `<slug>.webp` (up to `960px` wide)
     - `<slug>-800.webp` (up to `800px` wide)
     - `<slug>.jpg` (progressive JPEG fallback)
   - Automatically update `imageWebp`, `imageWebpSm`, `imageJpg`, `width`, `heightPx`, and `isStarterPhoto: false` in `src/data/projects.json`.
   - Rebuild all static HTML pages and run `npm run verify`.

> **Note:** Raw photos stored here are never published to the live website directly — only the compressed `<150 KB` variants inside `assets/img/projects/` are served.
