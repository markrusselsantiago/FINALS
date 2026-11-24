import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  ArrowLeftRight,
  ChartColumn,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquareText,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Package,
  Sun,
  UsersRound,
  Wallet,
  X,
} from "lucide-react";
import { CO, SESSION_MS, applyTheme, can, hash, loadDB, saveDB, sessionUser, withLog } from "./core.js";
import { Logo, useConfirm } from "./ui.jsx";
import { toast } from "./toast.jsx";

export const PAGES = {
  dash: { perm: "any", label: "Dashboard", href: "#/dashboard" },
  inv: { perm: "inventory", label: "Inventory", href: "#/inventory" },
  tx: { perm: "transactions", label: "Stock In / Out", href: "#/transactions" },
  inq: { perm: "inquiries", label: "Customer Inquiries", href: "#/inquiries" },
  rep: { perm: "reports", label: "Reports & Analytics", href: "#/reports" },
  staff: { perm: "owner", label: "Staff & Employees", href: "#/staff" },
  pay: { perm: "owner", label: "Payroll", href: "#/payroll" },
};

const pageIcons = {
  "#/dashboard": LayoutDashboard,
  "#/inventory": Package,
  "#/transactions": ArrowLeftRight,
  "#/inquiries": MessageSquareText,
  "#/reports": ChartColumn,
  "#/staff": UsersRound,
  "#/payroll": Wallet,
};

function LoginForm() {
  const [message, setMessage] = useState("");
  const fails = useRef({});

  function submit(e) {
    e.preventDefault();
    const form = e.currentTarget;
    const email = form.email.value.trim().toLowerCase();
    const key = "l|" + email;
    const recent = (fails.current[key] = (fails.current[key] || []).filter((t) => Date.now() - t < 9e5));
    if (recent.length >= 8) return setMessage("Too many failed attempts. Please wait 15 minutes.");

    const db = loadDB();
    const user = db.users.find((x) => x.email === email && x.active);
    if (!user || !user.pw || user.pw !== hash(form.password.value)) {
      recent.push(Date.now());
      return setMessage("Incorrect email or password.");
    }
    saveDB(
      withLog({ ...db, session: { uid: user.id, exp: Date.now() + SESSION_MS } }, user, "LOGIN", "Password sign-in"),
    );
    window.location.hash = "#/dashboard";
  }

  return (
    <div className="lw min-h-screen">
      <div className="card w-full max-w-sm">
        <div className="brand justify-center">
          <Logo />
          <span>Sign in</span>
        </div>
        <p className="mu text-center">Sign in to access the inventory system.</p>
        {message && <div className="msg">{message}</div>}
        <form onSubmit={submit}>
          <div className="fg !grid-cols-1">
            <label className="fl">
              Email
              <input name="email" type="email" />
            </label>
            <label className="fl">
              Password
              <input name="password" type="password" />
            </label>
          </div>
          <p>
            <button className="btn w-full">Sign in</button>
          </p>
        </form>
        <details className="mu">
          <summary>Demo accounts (prototype)</summary>
          <p>
            owner@demo.com / owner123
            <br />
            secretary@demo.com / secret123
            <br />
            staff@demo.com / staff1234 <i>(stock in/out only)</i>
          </p>
        </details>
      </div>
    </div>
  );
}

export function LoginPage() {
  useLayoutEffect(() => {
    const db = loadDB();
    applyTheme(db.theme || "light");
    if (sessionUser(db)) window.location.hash = "#/dashboard";
  }, []);
  return (
    <div className="gai">
      <LoginForm />
    </div>
  );
}

export function Sidebar({ user, pageKey, collapsed, menuOpen, onToggleCollapsed, onLogout }) {
  const link = (k) => {
    const page = PAGES[k];
    if (!page || !can(user, page.perm)) return null;
    const Icon = pageIcons[page.href];
    return (
      <a
        key={k}
        className="navlink"
        href={page.href}
        target="_top"
        title={collapsed ? page.label : undefined}
        aria-label={page.label}
        aria-current={k === pageKey ? "page" : undefined}
      >
        <Icon aria-hidden="true" size={18} strokeWidth={1.8} />
        <span className="nav-label">{page.label}</span>
      </a>
    );
  };

  return (
    <div className="gai sidebar-scope">
      <aside className={`side${menuOpen ? " open" : ""}${collapsed ? " collapsed" : ""}`} id="side">
        <div className="side-head">
          <a className="brand" href="#/dashboard">
            <Logo />
            <span className="brand-label">{CO.name}</span>
          </a>
          <button
            className="btn s sm sidebar-toggle-btn"
            onClick={onToggleCollapsed}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? (
              <PanelLeftOpen aria-hidden="true" size={18} strokeWidth={1.8} />
            ) : (
              <PanelLeftClose aria-hidden="true" size={18} strokeWidth={1.8} />
            )}
          </button>
        </div>
        <nav>
          {link("dash")}
          <div className="nl">Operations</div>
          {["inv", "tx", "inq", "rep"].map(link)}
          {user.role === "owner" && (
            <>
              <div className="nl">Owner only</div>
              {link("staff")}
              {link("pay")}
            </>
          )}
        </nav>
        <div className="who">
          <b className="who-name">{user.name}</b>
          <span className="who-role capitalize">{user.role}</span>
          <button className="btn sm logout-btn" onClick={onLogout} aria-label="Log out" title="Log out">
            <LogOut aria-hidden="true" className="mr-2" size={16} strokeWidth={1.8} />
            <span className="logout-label">Log out</span>
          </button>
        </div>
      </aside>
    </div>
  );
}

// Builds a protected module page: session check, permission check, app shell, theme.
export function createModulePage(pageKey, Content) {
  const { perm } = PAGES[pageKey];

  return function ModulePage() {
    const [db, setDb] = useState(loadDB);
    const [menuOpen, setMenuOpen] = useState(false);
    const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
    const [dialog, ask] = useConfirm();
    const user = sessionUser(db);
    const allowed = can(user, perm);
    const theme = db.theme || "light";

    useLayoutEffect(() => {
      applyTheme(theme);
    }, [theme]);

    useEffect(() => {
      if (!user || allowed) return undefined;
      toast("You do not have access to that page.", "error");
      const timer = setTimeout(() => {
        window.location.hash = "#/dashboard";
      }, 1200);
      return () => clearTimeout(timer);
    }, [user, allowed]);

    if (!user)
      return (
        <div className="gai">
          <LoginForm />
        </div>
      );
    if (!allowed) return <div className="gai" />;

    const commit = (next) => {
      saveDB(next);
      setDb(next);
    };

    async function logout() {
      if (!(await ask("Log out of the system?", "Log out"))) return;
      commit({ ...withLog(db, user, "LOGOUT"), session: null });
    }

    const toggleTheme = () => commit({ ...db, theme: db.theme === "dark" ? "light" : "dark" });

    return (
      <div className="gai">
        <div className={`app min-h-screen${sidebarCollapsed ? " sidebar-collapsed" : ""}`}>
          <Sidebar
            user={user}
            pageKey={pageKey}
            collapsed={sidebarCollapsed}
            menuOpen={menuOpen}
            onToggleCollapsed={() => setSidebarCollapsed((collapsed) => !collapsed)}
            onLogout={logout}
          />
          <div className="main">
            <header className="top">
              <button
                className="btn s sm menu-btn"
                onClick={() => setMenuOpen((o) => !o)}
                aria-label={menuOpen ? "Close menu" : "Open menu"}
              >
                {menuOpen ? (
                  <X aria-hidden="true" size={18} strokeWidth={1.8} />
                ) : (
                  <Menu aria-hidden="true" size={18} strokeWidth={1.8} />
                )}
              </button>
              <h1>{PAGES[pageKey].label}</h1>
              <span className="sp" />
              <button
                className="btn s sm"
                onClick={toggleTheme}
                aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
              >
                {theme === "dark" ? (
                  <Sun aria-hidden="true" size={18} strokeWidth={1.8} />
                ) : (
                  <Moon aria-hidden="true" size={18} strokeWidth={1.8} />
                )}
              </button>
            </header>
            <div className="content">
              <Content db={db} user={user} commit={commit} ask={ask} />
            </div>
          </div>
        </div>
        {dialog}
      </div>
    );
  };
}
