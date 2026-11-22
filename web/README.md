# AdLens PK v2 — Web Frontend (`web/`)

Drop the exported **Figma Pro** frontend code into this directory.

Once dropped here, we will wire its data hooks and components directly to the typed Next.js API routes defined in [`../architecture.md`](../architecture.md):

- `GET /api/pulse`
- `GET /api/ads` & `GET /api/ads/[id]`
- `GET /api/patterns` & `POST /api/price-check`
- `GET /api/brands` & `GET /api/brands/[pageId]`
- `POST /api/lab/grade` & `POST /api/lab/brief`
- `GET /api/pipeline/health`
