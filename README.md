# Glass & Aluminum Inventory System (Vite + React)

## Setup
    npm install
    npm run dev        # http://localhost:5173 (sign in)
    npm run build      # production build into dist/
    npm run preview

## GitHub Pages preview
- In the repository settings, open **Pages** and set the build source to **GitHub Actions**.
- Push to `main` or run the **Deploy to GitHub Pages** workflow manually from the Actions tab.
- Once the workflow succeeds, the site is available at https://markrusselsantiago.github.io/FINALS/.

## Layout
- `index.html` - the single Vite entry document.
- `src/main.jsx` - hash-based React routing (`#/dashboard`, `#/inventory`, etc.).
- `src/lib/core.js` - constants, formatters, IndexedDB-backed local database, auth helpers, theme.
- `src/lib/shell.jsx` - sign-in form, module page wrapper (session + permission guard), sidebar and header.
- `src/lib/ui.jsx` - shared table, stat cards, badges, form and confirm dialogs.
- `src/pages/*.jsx` - Dashboard, Inventory, Transactions, Reports, Staff, Payroll, Inquiries.
- `src/styles.css` - the CSS rules the old runtime class enhancer produced, plus Tailwind.

## Local data
- The app stores data in IndexedDB in the current browser and site origin; it does not sync between devices.
- A new database starts empty except for the built-in Owner account. The old localStorage app data is removed on first initialization.
- `localhost` and the GitHub Pages site use separate browser databases.

## Supabase (PostgreSQL) backend integration
- The Node/Express API in `backend/` uses `pg` to connect to a Supabase PostgreSQL database; React never connects to the database directly.
- The schema lives in `supabase/schema.sql` (idempotent, safe to re-run). It creates the 11 tables, enables Row Level Security on all of them, and grants the Supabase public API roles (`anon`, `authenticated`) no access, except for the customer inquiry form below. The earlier MySQL scripts are kept in `legacy-mysql/` for reference only.
- Setup:
  1. Create a project at supabase.com, then open **SQL Editor**, paste `supabase/schema.sql` and run it.
  2. In **Project Settings -> Database -> Connection string**, copy the **Session pooler** string.
  3. `cd backend`, `npm install`, copy `.env.example` to `.env`, set `DATABASE_URL` (with your database password) and a private random `JWT_SECRET` of at least 32 characters. Never commit `backend/.env`.
  4. `npm run test:db` checks the connection, `npm run align:schema` verifies the schema and Row Level Security, and `npm run bootstrap:owner` (interactive terminal) creates the first owner account.
  5. `npm run dev` starts the API on `http://localhost:3000` (`/api/health`).
- In the repository root, copy `.env.example` to `.env.local` and run `npm run dev` for the frontend (`http://localhost:5173`). Both servers must be running when `VITE_API_URL` is configured.
- The first owner sign-in offers a downloadable IndexedDB backup before importing browser data. Import is transactional, rejects a non-empty target database, and checks per-table row counts. The browser database is retained after a verified import.
- Without `VITE_API_URL`, the frontend retains its IndexedDB-only mode. For production, set `VITE_API_URL` at build time to the HTTPS API URL, host the Node API separately, and configure `FRONTEND_ORIGIN`, `NODE_ENV=production`, `TRUST_PROXY` and a private production `JWT_SECRET`. GitHub Pages hosts only the static frontend.

## Customer inquiry form (second project)
A separate customer website can write inquiries straight into the same database with the Supabase **anon (publishable)** key, which is safe to put in browser code because of the policy in `supabase/schema.sql`:
- it may only `INSERT` into `customer_inquiries`, and only `customer_name`, `contact`, `subject`, `message` and `inquiry_type`; status, notes, ids and timestamps always take their defaults;
- it cannot read, update or delete anything, so customers cannot see each other's inquiries; only this admin API reads them;
- empty or oversized text (message over 5000 characters) is refused by the database.

```js
// customer website (supabase-js)
const { error } = await supabase.from("customer_inquiries").insert({
  customer_name, contact, subject, message, inquiry_type: "inquiry", // or "quotation"
});
```
Never use the `service_role` key in a browser or in the customer site. Add CAPTCHA (Supabase Auth settings) or a hidden honeypot field to limit spam. A new public inquiry bumps `state_revision`, so an admin who was mid-edit is asked to reload instead of overwriting it.
