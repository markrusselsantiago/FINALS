# Glass & Aluminum Inventory System (Vite + React)

## Setup
    cd frontend
    npm install
    npm run dev        # http://localhost:5173 (sign in)
    npm run build      # production build into dist/
    npm run preview

## GitHub Pages preview
- In the repository settings, open **Pages** and set the build source to **GitHub Actions**.
- Push to `main` or run the **Deploy to GitHub Pages** workflow manually from the Actions tab.
- Once the workflow succeeds, the site is available at https://markrusselsantiago.github.io/FINALS/.

## Layout
- `frontend/index.html` - the single Vite entry document.
- `frontend/src/main.jsx` - hash-based React routing (`#/dashboard`, `#/inventory`, etc.).
- `frontend/src/lib/core.js` - constants, formatters, IndexedDB-backed local database, auth helpers, theme.
- `frontend/src/lib/shell.jsx` - sign-in form, module page wrapper (session + permission guard), sidebar and header.
- `frontend/src/lib/ui.jsx` - shared table, stat cards, badges, form and confirm dialogs.
- `frontend/src/components/ui/` - shadcn/ui primitives used by the shared interface.
- `frontend/src/pages/*.jsx` - Dashboard, Inventory, Transactions, Reports, Staff, Payroll, Inquiries.
- `frontend/src/styles.css` - the CSS rules the old runtime class enhancer produced, plus Tailwind.

## Local data
- The app stores data in IndexedDB in the current browser and site origin; it does not sync between devices.
- A new database starts empty except for the built-in Owner account. The old localStorage app data is removed on first initialization.
- `localhost` and the GitHub Pages site use separate browser databases.

## PostgreSQL / Supabase backend integration
- The Node/Express API in `backend/` uses `pg` to connect to Supabase PostgreSQL. React never connects to the database directly.
- Run [postgresql-supabase.sql](./postgresql-supabase.sql) in the Supabase SQL editor to create the tables and indexes.
- In `backend/`, copy `.env.example` to `.env`, set `SUPABASE_DB_URL` to the Supabase PostgreSQL connection string, and set a private random `JWT_SECRET` of at least 32 characters. Never commit `backend/.env`.
- Run `npm install`, then `npm run test:db` to verify the configured connection. Run `npm run bootstrap:owner` once in an interactive terminal to create the first owner account.
- Start the API with `npm run dev` (`http://localhost:3000`). Check `http://localhost:3000/api/health`.
- In `frontend/`, copy `.env.example` to `.env.local`. Start the frontend separately with `npm run dev` (`http://localhost:5173`). Both servers must be running when `VITE_API_URL` is configured.
- The first owner sign-in offers a downloadable IndexedDB backup before importing browser data. Import is transactional, rejects a non-empty target database, and checks per-table row counts. The browser database is retained after a verified import.
- Without `VITE_API_URL`, the frontend retains its existing IndexedDB-only mode. For production, set `VITE_API_URL` at build time to the HTTPS API URL, configure `FRONTEND_ORIGIN`, `NODE_ENV=production`, and a private production `JWT_SECRET`. GitHub Pages hosts only the static frontend.
