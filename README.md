# Glass & Aluminum Inventory System (Vite + React)

## Setup
    npm install
    npm run dev        # http://localhost:5173 (sign in)
    npm run build      # production build into dist/
    npm run preview

## Layout
- `index.html` - the single Vite entry document.
- `src/main.jsx` - hash-based React routing (`#/dashboard`, `#/inventory`, etc.).
- `src/lib/core.js` - constants, formatters, localStorage database (same key as the old app,
  so existing browser data keeps working), auth helpers, theme.
- `src/lib/shell.jsx` - sign-in form, module page wrapper (session + permission guard), sidebar and header.
- `src/lib/ui.jsx` - shared table, stat cards, badges, form and confirm dialogs.
- `src/pages/*.jsx` - Dashboard, Inventory, Transactions, Reports, Staff, Payroll, Inquiries.
- `src/styles.css` - the CSS rules the old runtime class enhancer produced, plus Tailwind.
