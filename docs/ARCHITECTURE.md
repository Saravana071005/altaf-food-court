# ALTAF FOOD COURT — Shared MongoDB Atlas Architecture

All three applications in `Althaf Food Court EXE` share **one single MongoDB Atlas database** through secure server-side APIs:

```
ALTHAF FOOD COURT Windows EXE (apps/desktop + apps/admin)
        │
        ▼ (http://127.0.0.1:5000)
SECURE ADMIN BACKEND API (backend/)
        ▲
        │ (HTTPS API + Socket.IO)
ALTHAF FOOD COURT Admin Website (apps/admin)
        │
        ▼
MONGODB ATLAS (Single Shared Database: altaf_food_court)
        ▲
        │ (Read-Only Allowlisted Projections: categories, products, settings)
PUBLIC AVAILABILITY API (public-availability-api/ or GET /api/availability)
        ▲
        │
PUBLIC AVAILABILITY WEBSITE (apps/availability)
```

## Security Boundaries
- **No frontend direct DB access**: Neither `apps/admin`, `apps/ordering`, `apps/availability`, nor Electron renderer code ever imports Mongoose/MongoDB drivers or receives `MONGODB_URI`.
- **RBAC Enforcement**:
  - **ADMIN**: Full access to orders, billing, products, categories, coupons, customers (with consent/edit/PII erase), settings, and backups.
  - **CHEF**: Restricted on backend & frontend to `GET /api/orders/kitchen` and `PATCH /api/orders/:id/kitchen-status` (`PREPARING` / `READY` only); receives `403` on admin endpoints (`customers`, `coupons`, `system`, etc.).
- **Public Read-Only Allowlisting**: `public-availability-api` and `GET /api/availability` project ONLY `categories`, `products` (where `isVisible: true`), and non-sensitive restaurant profile fields (`restaurantName`, `tagline`, `address`, `phone`, `openingHours`). Users, customers, orders, coupons, UPI IDs, and audit logs are never queried or returned.
- **Image Storage**: Cloudinary (`CLOUDINARY_*`) primary for public HTTPS CDN URLs; automatic local disk fallback (`LOCAL_UPLOADS_DIR`) for offline EXE operation.
