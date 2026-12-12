# Glass & Aluminum Inventory System (Vite + React)

## Setup
From the repository root, install the launcher and both applications:

    npm install
    npm run install:apps

To run the frontend and backend together:

    npm run dev

The frontend is at http://localhost:5173 and the API is at http://localhost:4000. Press Ctrl+C to stop both.

To run only one application, use `npm run dev:frontend` or `npm run dev:backend` from the repository root.

To build or preview the frontend, run these from the repository root:

    npm run build --prefix frontend
    npm run preview --prefix frontend

## GitHub Pages preview
- In the repository settings, open **Pages** and set the build source to **GitHub Actions**.
- Push to `main` or run the **Deploy to GitHub Pages** workflow manually from the Actions tab.
- Once the workflow succeeds, the site is available at https://markrusselsantiago.github.io/FINALS/.
- GitHub Pages hosts only the frontend. To share data between devices, deploy the API separately using [backend/Dockerfile](./backend/Dockerfile) and the hosting provider's Node.js or Docker service.
- Set the GitHub repository variable `VITE_API_URL` to the public API URL ending in `/api` (for example, `https://your-api-host.example/api`). The Pages workflow injects it at build time; without it, the site uses browser-local IndexedDB.
- Configure the API host with `SUPABASE_DB_URL`, a private `JWT_SECRET` of at least 32 characters, `NODE_ENV=production`, and `FRONTEND_ORIGIN` containing the exact allowed website origins (comma-separated if needed). If the host sits behind one reverse proxy, set `TRUST_PROXY=1`. Do not put database credentials or JWT secrets in GitHub variables used by the frontend or commit them to the repository.

## Layout
- `frontend/index.html` - the single Vite entry document.
- `frontend/src/main.jsx` - hash-based React routing (`#/dashboard`, `#/inventory`, etc.).
- `frontend/src/lib/core.js` - constants, formatters, IndexedDB-backed local database, auth helpers, browser-local theme preference.
- `frontend/src/lib/shell.jsx` - sign-in form, module page wrapper (session + permission guard), sidebar and header.
- `frontend/src/lib/ui.jsx` - shared table, stat cards, badges, form and confirm dialogs.
- `frontend/src/components/ui/` - shadcn/ui primitives used by the shared interface.
- `frontend/src/pages/*.jsx` - Dashboard, Inventory, Transactions, Reports, Staff, Payroll, Inquiries.
- `frontend/src/styles.css` - the CSS rules the old runtime class enhancer produced, plus Tailwind.

## Local data
- The app stores data in IndexedDB in the current browser and site origin; it does not sync between devices.
- Light/dark mode is a frontend preference stored in browser localStorage, not in the application database.
- Sign-in is scoped to the current tab: refreshing keeps the session, while opening the app in a new tab requires signing in again.
- A new database starts empty except for the built-in Owner account. The old localStorage app data is removed on first initialization.
- `localhost` and the GitHub Pages site use separate browser databases.

## PostgreSQL / Supabase backend integration
- The Node/Express API in `backend/` uses `pg` to connect to Supabase PostgreSQL. React never connects to the database directly.
- Run [postgresql-supabase.sql](./postgresql-supabase.sql) in the Supabase SQL editor to create the tables and indexes.
- For an existing database, run `npm run align:schema --prefix backend` to apply schema updates, including accessory specification and customer submission storage.
- The root `npm run install:apps` command installs dependencies for both applications. In `backend/`, copy `.env.example` to `.env`, set `SUPABASE_DB_URL` to the Supabase PostgreSQL connection string, and set a private random `JWT_SECRET` of at least 32 characters. Never commit `backend/.env`.
- Run `npm run test:db --prefix backend` to verify the configured database connection. Run `npm run bootstrap:owner --prefix backend` once in an interactive terminal to create the first owner account.
- To reset an owner password if you are locked out, run `npm run reset:owner-password --prefix backend` from the repository root. Enter the owner email and the new password in the interactive prompts; the password is not echoed or stored in command history.
- In `frontend/`, copy `.env.example` to `.env.local` so `VITE_API_URL` points to `http://localhost:4000/api`. Then run `npm run dev` from the repository root to start both servers. Check the API at `http://localhost:4000/api/health`.
- The public customer website can create records through `POST /api/inquiries` and `POST /api/quote-requests`. Set `FRONTEND_ORIGIN` to the exact customer website origin as well as any management-app origin. Customer quote photos are limited to 5 MB and stored in PostgreSQL; staff access to a photo requires an authenticated account with inquiry permission. Public submissions are create-only and are rate-limited per IP.
- Staff with inquiry permission can send email replies from the inquiry details in FINALS. A successfully sent reply moves an inquiry to **Contacted** or a quotation request to **Quoted**; failed sends leave its status unchanged. To enable delivery, configure `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, and `MAIL_FROM` in the backend environment using the provider's SMTP settings. Copy the placeholders from `backend/.env.example` as a reference, then set real values only in the private backend environment. Run `npm run align:schema --prefix backend` to create the reply-history table in an existing database. Sending email does not change the customer website's submission endpoints.
- The first owner sign-in offers a downloadable IndexedDB backup before importing browser data. Import is transactional, rejects a non-empty target database, and checks per-table row counts. The browser database is retained after a verified import.
- Without `VITE_API_URL`, the frontend retains its existing IndexedDB-only mode. For production, set `VITE_API_URL` at build time to the HTTPS API URL, configure `FRONTEND_ORIGIN`, `NODE_ENV=production`, and a private production `JWT_SECRET`. GitHub Pages hosts only the static frontend.
