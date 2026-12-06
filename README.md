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
