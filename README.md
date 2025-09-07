# KFO Next.js Starter (Mock)

Minimal Next.js (App Router) sample with API routes and mock data to start migrating KFO.

## Requirements
- Node.js 18+ (recommend 20 LTS)

## Quick start
```bash
npm install
npm run dev
```
Open http://localhost:3000

## Environment (.env.local)
Create an `.env.local` in the project root (not committed). Credentials are read by `lib/db.ts`.

### Quick setup
- Copy `env.example` to `.env.local` and fill in values.
- Optional basic auth: enable by setting `BASIC_AUTH_ENABLED=true` and provide `BASIC_AUTH_USER`, `BASIC_AUTH_PASS`. Implemented in `middleware.ts` and bypasses `/api/health`, `/api/db/ping`, static assets.

```
MYSQL_HOST=localhost
MYSQL_USER=root
MYSQL_PASSWORD=your_mysql_password
# Optional default DB (UI still allows db switch):
MYSQL_DB=hhakfo

# For server-side fetch base URL
NEXT_PUBLIC_BASE_URL=http://localhost:3000
```

Notes:
- Databases supported: `hhakfo`, `hhakfo_back` (selectable in UI via query param or dropdowns where applicable).
- Uses `mysql2/promise` with connection pooling.

## Structure
- `app/` — App Router pages
  - `page.tsx` — Dashboard
  - `bookings/page.tsx` — Bookings list fetching `/api/bookings`
  - `api/health/route.ts` — Simple health endpoint
  - `api/bookings/route.ts` — Mock bookings API
- `components/Nav.tsx` — Top navigation
- `lib/types.ts` — Shared types

## Next steps
- Replace mock API with real DB via an API layer (e.g., Prisma + MySQL)
- Add auth, RBAC, and reporting
- Implement modules incrementally (Roomchart, Folio, Housekeeping)

## Implemented features (migration progress)
- Bookings list inline edit (status, room) with `PATCH /api/bookings/[id]`.
- Booking detail page with folio transactions table and pagination via `/api/bookings/[id]/folio`.
- Roomchart:
  - Drag a booking cell to another room row to reassign room (PATCH).
  - Click a booking cell to quick-change room; double-click opens booking detail.
  - Shift+Alt+click a booking to edit its arrival/departure dates with client/server overlap validation.
  - Status color legend with color pickers; persisted in `localStorage`.
  - Drag-to-block empty ranges to create holds persisted in DB with removable overlays; color configurable and persisted.
  - Shift+click a hold to edit its note (PATCH); normal click to delete (DELETE).
  - Shift+Alt+click a hold to edit its arrival/departure dates with client/server overlap validation.
  - Alt/Ctrl+drag-select on empty cells to create a booking (POST), with server-side conflict checks against holds/bookings.
  - Alt+click a hold to convert it into a booking (atomic): prompts guest name, creates booking, deletes hold.

## API
- `GET /api/roomchart?db=hhakfo&start=YYYY-MM-DD&end=YYYY-MM-DD[&roomtype=..&floorid=..&building=..]` — rooms and bookings for grid
- `GET /api/bookings` — list bookings with filters (supports `format=csv`)
- `POST /api/bookings?db=hhakfo` — body: `{ roomno, arrive, depart, guestName, status? }` creates a booking with overlap validation
- `GET /api/bookings/[id]`, `PATCH /api/bookings/[id]` — detail and mutations. PATCH body: `{ status?, room?, arrive?, depart? }`. When changing dates or room, server validates overlaps against other active bookings and holds in the target room; returns `409` with `{ ok:false, error }` on conflict.
- `GET /api/holds?db=hhakfo&start=YYYY-MM-DD&end=YYYY-MM-DD[&roomtype=..&floorid=..&building=..]` — list holds
- `POST /api/holds?db=hhakfo` — body: `{ roomno, arrive, depart, note? }`
- `DELETE /api/holds?id=123&db=hhakfo` — remove hold by id
- `PATCH /api/holds/[id]?db=hhakfo` — body: `{ note?, arrive?, depart? }` to update note and/or date range. When changing dates, server validates overlaps against other holds and active bookings; returns `409` with `{ ok:false, error }` on conflict.
- `POST /api/holds/[id]/convert?db=hhakfo` — body: `{ guestName, status? }` converts a hold to a booking atomically with overlap checks

## Run with DB
1) Ensure MySQL is running and the `hhakfo`/`hhakfo_back` schemas are available.
2) Set `.env.local` as above.
3) Start dev server: `npm run dev` and open `/roomchart`, `/bookings`, and `/bookings/[id]`.
4) On first use, the app will auto-create table `kfo_holds` for hold persistence (requires DDL privileges).
