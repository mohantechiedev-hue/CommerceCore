# CommerceCore frontend

The React single-page app for CommerceCore. It is a standalone npm project and
does not modify or depend on the .NET solution at build time.

## Stack

- React 19 + TypeScript (strict)
- Vite 8
- React Router 7
- Axios HTTP client
- Plain CSS with design tokens (no UI framework)
- Lucide React icons
- Vitest + React Testing Library + jest-dom + jsdom
- Playwright browser end-to-end tests

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the dev server on <http://localhost:5173> |
| `npm run build` | Type-check with `tsc -b` and build with Vite |
| `npm run lint` | Run ESLint over the project |
| `npm test` | Run Vitest in watch mode |
| `npm run test:run` | Run the unit and component test suite once |
| `npm run test:e2e` | Run the Playwright browser suite against a running stack |
| `npm run preview` | Preview the production build |

## Capabilities

- Public catalogue: search, category and price filters, sorting, pagination and
  product details with real product images.
- Authentication: register, sign in, silent session restore from the refresh
  cookie, password change and sign out. The access token stays in memory only.
- Customer shopping: cart, checkout with saved delivery addresses, order
  history, order details and customer-initiated cancellation while an order is
  Pending or Confirmed.
- Customer profile: view and edit first name, last name and phone, plus manage
  saved delivery addresses.
- Back-office console: role-aware navigation for Staff and Admin. Staff manage
  products, categories, images, orders and reports. Admin additionally manages
  customer and staff accounts.
- Role guards mirror the API policies, while the API remains the authority for
  authorization.

## Structure

```
e2e/            Playwright specs and shared browser test helpers
src/
  api/          Axios client, error normalization, token store, refresh coordinator, typed endpoint modules
  auth/         AuthProvider, role helpers, route guards, logout control, startup restore
  components/
    layout/     CustomerLayout, AdminLayout, AuthLayout, StatusLayout, NavDrawer
    product/    ProductCard, StockBadge and catalogue UI
    ui/         shared primitives with their CSS and tests
  hooks/        shared hooks such as useDocumentTitle
  pages/        public, auth, customer and admin screens with colocated tests
  routes/       paths.ts and AppRoutes.tsx
  styles/       tokens, reset, global, layout and form CSS
  test/         Vitest setup
  utils/        price/date formatting, stock, status, error and product metadata helpers
```

## Environment

The API base URL defaults to `/api/v1`; the Vite dev server proxies `/api` and
`/uploads` to `http://localhost:5195`.

Copy `.env.example` to `.env.local` if you need local overrides. Never commit
`.env` files or secrets. Every `VITE_` value is public in the built bundle.

## Browser end-to-end tests

The Playwright suite expects the local Docker stack (or a compatible local
stack) to be running and seeded with the test accounts used by the specs. See
`playwright.config.ts` and the specs in `e2e/` for details.
