import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  ArrowLeftRight,
  ChartColumn,
  ClipboardList,
  Eye,
  EyeOff,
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
import { apiConfigured, apiGetMigrationStatus, apiGetState, apiImportLegacyState, apiLogin, apiLogout } from "./api.js";
import { CO, SESSION_MS, applyTheme, can, canAccessSystem, clearTabSession, consumeLoginDatabaseHandoff, download, getCachedDB, getStoredTheme, hash, loadDB, loadLocalDB, markTabSession, saveDB, sessionUser, withLog } from "./core.js";
import { BusyButton, LoadingSpinner, Logo, useConfirm } from "./ui.jsx";
import { toast } from "./toast.jsx";

export const PAGES = {
  dash: {
    perm: "any",
    label: "Dashboard",
    href: "#/dashboard",
  },
  inv: {
    perm: "inventory",
    label: "Inventory",
    href: "#/inventory",
  },
  tx: {
    perm: "transactions",
    label: "Stock Movements",
    href: "#/transactions",
  },
  inq: {
    perm: "inquiries",
    label: "Customer Inquiries",
    href: "#/inquiries",
  },
  rep: {
    perm: "reports",
    label: "Reports & Analytics",
    href: "#/reports",
  },
  staff: {
    perm: "owner",
    label: "Employees",
    href: "#/staff",
  },
  pay: {
    perm: "owner",
    label: "Payroll",
    href: "#/payroll",
  },
  activity: {
    perm: "owner",
    label: "Activity Logs",
    href: "#/activity-log",
  },
};

export function ModuleHeading({ pageKey }) {
  const { label } = PAGES[pageKey];
  return (
    <div className="module-heading">
      <h1>{label}</h1>
    </div>
  );
}

export function ModuleLoadingState({
  pageKey,
  user,
  theme = "light",
  menuOpen = false,
  collapsed = false,
  onToggleCollapsed,
  onToggleMenu,
  onNavigate,
}) {
  const { label } = PAGES[pageKey];
  return (
    <div className="app-shell">
      <div className={`app min-h-screen${collapsed ? " sidebar-collapsed" : ""}`}>
        <Sidebar
          user={user}
          pageKey={pageKey}
          collapsed={collapsed}
          menuOpen={menuOpen}
          loading
          onToggleCollapsed={onToggleCollapsed}
          onNavigate={onNavigate}
        />
        <div className="main">
          <header className="top">
            <button
              className="btn s sm menu-btn"
              onClick={onToggleMenu}
              aria-label={menuOpen ? "Close menu" : "Open menu"}
              aria-expanded={menuOpen}
              aria-controls="side"
            >
              {menuOpen ? <X aria-hidden="true" size={18} /> : <Menu aria-hidden="true" size={18} />}
            </button>
            <ModuleHeading pageKey={pageKey} />
            <span className="sp" />
            <button className="btn s sm" type="button" disabled aria-label={theme === "dark" ? "Dark mode" : "Light mode"} title={theme === "dark" ? "Dark mode" : "Light mode"}>
              {theme === "dark" ? (
                <Sun aria-hidden="true" size={18} strokeWidth={1.8} />
              ) : (
                <Moon aria-hidden="true" size={18} strokeWidth={1.8} />
              )}
            </button>
          </header>
          <main className="content">
            <section
              className="loading-page-status"
              role="status"
              aria-label={`Loading ${label} data`}
              aria-busy="true"
            >
              <span className="sr-only">Loading {label.toLowerCase()} data…</span>
              {["dash", "rep"].includes(pageKey) ? (
              <div className={`data-loading-skeleton overview ${theme === "dark" ? "dark" : "light"}`} aria-hidden="true">
                  <div className="data-skeleton-stats">
                    {[1, 2, 3, 4].map((item) => (
                      <div className="data-skeleton-card" key={item}>
                        <span className="data-skeleton-shape short" />
                        <span className="data-skeleton-shape value" />
                      </div>
                    ))}
                  </div>
                  <div className="data-skeleton-panels">
                    {[1, 2].map((panel) => (
                      <div className="data-skeleton-panel" key={panel}>
                        <span className="data-skeleton-shape heading" />
                        {[1, 2, 3, 4, 5].map((row) => (
                          <span className="data-skeleton-shape row" key={row} />
                        ))}
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className={`data-loading-skeleton ${theme === "dark" ? "dark" : "light"}`} aria-hidden="true">
                  <div className="data-skeleton-toolbar">
                    {[1, 2, 3].map((field) => (
                      <span className="data-skeleton-shape filter" key={field} />
                    ))}
                    <span className="data-skeleton-shape action" />
                  </div>
                  <div className="data-skeleton-table">
                    <div className="data-skeleton-table-row header">
                      {[1, 2, 3, 4, 5, 6].map((cell) => (
                        <span className="data-skeleton-shape" key={cell} />
                      ))}
                    </div>
                    {[1, 2, 3, 4, 5, 6].map((row) => (
                      <div className="data-skeleton-table-row" key={row}>
                        {[1, 2, 3, 4, 5, 6].map((cell) => (
                          <span className="data-skeleton-shape" key={cell} />
                        ))}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          </main>
        </div>
      </div>
    </div>
  );
}

const pageIcons = {
  "#/dashboard": LayoutDashboard,
  "#/inventory": Package,
  "#/transactions": ArrowLeftRight,
  "#/inquiries": MessageSquareText,
  "#/reports": ChartColumn,
  "#/staff": UsersRound,
  "#/payroll": Wallet,
  "#/activity-log": ClipboardList,
};

function LoginForm({ onAuthenticated }) {
  const [message, setMessage] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loginBusy, setLoginBusy] = useState(false);
  const [migration, setMigration] = useState(null);
  const [backupSaved, setBackupSaved] = useState(false);
  const [migrationBusy, setMigrationBusy] = useState(false);
  const [migrationAccountBusy, setMigrationAccountBusy] = useState(false);
  const [migrationError, setMigrationError] = useState("");
  const fails = useRef({});

  async function submit(e) {
    e.preventDefault();
    if (loginBusy) return;
    const form = e.currentTarget;
    const email = form.email.value.trim().toLowerCase();
    const key = "l|" + email;
    const recent = (fails.current[key] = (fails.current[key] || []).filter((t) => Date.now() - t < 9e5));
    if (recent.length >= 8) return setMessage("Too many failed attempts. Please wait 15 minutes.");

    setLoginBusy(true);
    setMessage("");
    try {
      if (apiConfigured) {
        const { user } = await apiLogin(email, form.password.value);
        const [status, state] = await Promise.all([apiGetMigrationStatus(), apiGetState()]);
        if (!status.complete) {
          setMigration({ user, localData: await loadLocalDB() });
          setMessage("");
          return;
        }
        const db = await loadDB({ user, migration: status, state });
        markTabSession(db);
        applyTheme(getStoredTheme());
        if (onAuthenticated) onAuthenticated(db);
        else window.location.hash = "#/dashboard";
        return;
      }

      const db = await loadDB();
      const user = db.users.find((x) => x.email === email && x.active && canAccessSystem(x));
      if (!user || !user.pw || user.pw !== hash(form.password.value)) {
        recent.push(Date.now());
        return setMessage("Incorrect email or password.");
      }
      const authenticatedDatabase = withLog(
        { ...db, session: { uid: user.id, exp: Date.now() + SESSION_MS } },
        user,
        "LOGIN",
        "Password sign-in",
      );
      await saveDB(authenticatedDatabase);
      markTabSession(authenticatedDatabase);
      if (onAuthenticated) onAuthenticated(authenticatedDatabase);
      else window.location.hash = "#/dashboard";
    } catch (error) {
      setMessage(error.status === 401 ? "Incorrect email or password." : error.message);
    } finally {
      setLoginBusy(false);
    }
  }

  async function beginMigration() {
    if (!migration || migration.user.role !== "owner" || !backupSaved || migrationBusy) return;
    setMigrationBusy(true);
    setMigrationError("");
    try {
      await apiImportLegacyState(migration.localData);
      const db = await loadDB({ user: migration.user, migration: { complete: true } });
      markTabSession(db);
      applyTheme(getStoredTheme());
      if (onAuthenticated) onAuthenticated(db);
      else window.location.hash = "#/dashboard";
    } catch (error) {
      setMigrationError(error.message);
    } finally {
      setMigrationBusy(false);
    }
  }

  async function switchMigrationAccount() {
    setMigrationAccountBusy(true);
    try {
      await apiLogout();
      clearTabSession();
      setMigration(null);
      setBackupSaved(false);
      setMigrationError("");
    } catch (error) {
      setMigrationError(error.message);
    } finally {
      setMigrationAccountBusy(false);
    }
  }

  return (
    <div className="lw min-h-screen login-page">
      <div className="card w-full max-w-sm login-card">
        <header className="login-brand">
          <Logo size={144} alt="Nick's logo" className="login-logo" />
          <h1>Nick's Management System</h1>
          <p>Aluminum &amp; Glass Fabrication</p>
        </header>
        {migration ? (
          <div>
            <p>Signed in as {migration.user.email}.</p>
            {migration.user.role !== "owner" ? (
              <>
                <div className="msg">Only the system owner can migrate the existing browser data. Sign out and sign in with the owner account.</div>
                <button
                  type="button"
                  className="btn s w-full"
                  onClick={switchMigrationAccount}
                  disabled={migrationAccountBusy}
                  aria-busy={migrationAccountBusy}
                >
                  Sign out
                  {migrationAccountBusy && <LoadingSpinner />}
                </button>
              </>
            ) : (
              <>
                <p>Before importing, download a backup of this browser's IndexedDB data. The file contains account records and legacy password hashes; keep it private.</p>
                <p>
                  Local records: {migration.localData.items.length} inventory items, {migration.localData.tx.length} stock movements, {migration.localData.emps.length} employees, {migration.localData.inq.length} inquiries.
                </p>
                {migrationError && <div className="msg" role="alert">{migrationError}</div>}
                <p>
                  <button
                    type="button"
                    className="btn s w-full"
                    onClick={() => {
                      const backup = {
                        exportedAt: new Date().toISOString(),
                        application: "Glass & Aluminum Management System",
                        data: migration.localData,
                      };
                      download(
                        `gai-indexeddb-backup-${new Date().toISOString().replace(/[:.]/g, "-")}.json`,
                        JSON.stringify(backup, null, 2),
                        "application/json",
                      );
                      setBackupSaved(true);
                    }}
                  >
                    Download IndexedDB backup
                  </button>
                </p>
                <p>
                  <button
                    type="button"
                    className="btn w-full"
                    disabled={!backupSaved || migrationBusy}
                    aria-busy={migrationBusy}
                    onClick={beginMigration}
                  >
                    {migrationBusy && <LoadingSpinner />}
                    {migrationBusy ? "Migrating data…" : "Import backup into PostgreSQL"}
                  </button>
                </p>
              </>
            )}
          </div>
        ) : (
          <>
            {message && <div className="msg" role="alert">{message}</div>}
            <form onSubmit={submit}>
              <div className="fg !grid-cols-1">
                <label className="fl">
                  Email
                  <input name="email" type="email" required />
                </label>
                <label className="fl">
                  Password
                  <span className="login-password-field">
                    <input name="password" type={showPassword ? "text" : "password"} required />
                    <button
                      type="button"
                      className="login-password-toggle"
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      aria-pressed={showPassword}
                      onClick={() => setShowPassword((visible) => !visible)}
                    >
                      {showPassword ? <Eye aria-hidden="true" size={18} /> : <EyeOff aria-hidden="true" size={18} />}
                    </button>
                  </span>
                </label>
              </div>
              <p>
                <button className="btn w-full" disabled={loginBusy} aria-busy={loginBusy}>
                  {loginBusy && <LoadingSpinner />}
                  {loginBusy ? "Signing in…" : "Sign in"}
                </button>
              </p>
            </form>
          </>
        )}
      </div>
    </div>
  );
}

export function LoginPage() {
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    let cancelled = false;
    loadDB()
      .then((db) => {
        if (cancelled) return;
        applyTheme(getStoredTheme());
        if (sessionUser(db)) window.location.hash = "#/dashboard";
      })
      .catch((error) => {
        if (!cancelled) setLoadError(error.message);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="app-shell">
      {loadError && <div className="msg" role="alert">Could not open the local database: {loadError}</div>}
      <LoginForm />
    </div>
  );
}

export function Sidebar({
  user,
  pageKey,
  collapsed,
  menuOpen,
  onToggleCollapsed,
  onLogout,
  onNavigate,
  logoutBusy = false,
  loading = false,
}) {
  const link = (k) => {
    const page = PAGES[k];
    if (!page || !user || !can(user, page.perm)) return null;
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
        onClick={onNavigate}
      >
        <Icon aria-hidden="true" size={18} strokeWidth={1.8} />
        <span className="nav-label">{page.label}</span>
      </a>
    );
  };

  return (
    <div className="app-shell sidebar-scope">
      <aside className={`side${menuOpen ? " open" : ""}${collapsed ? " collapsed" : ""}`} id="side">
        <div className="side-head">
          <a className="brand" href="#/dashboard" aria-label={CO.name} title={collapsed ? CO.name : undefined}>
            <Logo size={36} />
            <span className="brand-copy">
              <span className="brand-label">{CO.name}</span>
              <span className="brand-caption">Business Management</span>
            </span>
          </a>
          <button
            className="btn s sm sidebar-toggle-btn"
            onClick={onToggleCollapsed}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            type="button"
          >
            {collapsed ? (
              <PanelLeftOpen aria-hidden="true" size={18} strokeWidth={1.8} />
            ) : (
              <PanelLeftClose aria-hidden="true" size={18} strokeWidth={1.8} />
            )}
          </button>
        </div>
        <nav aria-label="Main navigation">
          {user ? (
            <>
              <div className="nl">Main Menu</div>
              {link("dash")}
              {["inv", "tx", "inq", "rep"].map(link)}
              {can(user, "owner") && (
                <>
                  <div className="nl">Management</div>
                  {link("staff")}
                  {link("pay")}
                  {link("activity")}
                </>
              )}
            </>
          ) : loading ? (
            <div className="nl" role="status">Loading menu…</div>
          ) : null}
        </nav>
        <div className="who">
          <b className="who-name">{user?.name || "Loading account…"}</b>
          <span className="who-role capitalize">{user?.role || "Please wait"}</span>
          {!loading && (
            <button
              className="btn sm logout-btn"
              onClick={onLogout}
              aria-label="Log out"
              title="Log out"
              disabled={logoutBusy}
              aria-busy={logoutBusy || undefined}
            >
              <LogOut aria-hidden="true" className="mr-2" size={16} strokeWidth={1.8} />
              <span className="logout-label">Log out</span>
              {logoutBusy && <LoadingSpinner />}
            </button>
          )}
        </div>
      </aside>
    </div>
  );
}

// Builds a protected module page: session check, permission check, app shell, theme.
export function createModulePage(pageKey, Content) {
  const { perm } = PAGES[pageKey];

  return function ModulePage() {
    const [initialDatabase] = useState(() => {
      const loginDatabase = consumeLoginDatabaseHandoff();
      if (loginDatabase && sessionUser(loginDatabase)) return loginDatabase;
      const cached = getCachedDB();
      return cached && sessionUser(cached) ? cached : null;
    });
    const [db, setDb] = useState(initialDatabase);
    const [cachedUser] = useState(() => {
      const cached = getCachedDB();
      return cached ? sessionUser(cached) : null;
    });
    const [loadError, setLoadError] = useState("");
    const [loadAttempt, setLoadAttempt] = useState(0);
    const databaseLoadSequence = useRef(0);
    const commitSequence = useRef(0);
    const [logoutBusy, setLogoutBusy] = useState(false);
    const [menuOpen, setMenuOpen] = useState(false);
    const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
    const [dialog, ask] = useConfirm();
    const user = db ? sessionUser(db) : null;
    const allowed = Boolean(user && can(user, perm));
    const [theme, setTheme] = useState(() => getStoredTheme());

    useEffect(() => {
      let cancelled = false;
      const sequence = ++databaseLoadSequence.current;
      setLoadError("");
      loadDB()
        .then((loaded) => {
          if (!cancelled && sequence === databaseLoadSequence.current) setDb(loaded);
        })
        .catch((error) => {
          if (!cancelled && sequence === databaseLoadSequence.current) setLoadError(error.message);
        });
      return () => {
        cancelled = true;
      };
    }, [loadAttempt, initialDatabase]);

    const acceptAuthenticatedDatabase = (authenticatedDatabase) => {
      databaseLoadSequence.current += 1;
      consumeLoginDatabaseHandoff();
      setLoadError("");
      setDb(authenticatedDatabase);
    };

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

    const commit = (next) => {
      setDb(next);
      const sequence = ++commitSequence.current;
      saveDB(next).catch((error) => {
        if (sequence === commitSequence.current) setDb(db);
        toast(`Could not save your changes: ${error.message}`, "error");
      });
    };

    async function logout() {
      if (!(await ask("Log out of the system?", "Log out"))) return;
      setLogoutBusy(true);
      try {
        if (apiConfigured) {
          const next = withLog(db, user, "LOGOUT");
          const loggedOut = { ...next, session: null };
          await Promise.all([apiLogout(), saveDB(loggedOut)]);
          clearTabSession();
          setDb(loggedOut);
        } else {
          await commit({ ...withLog(db, user, "LOGOUT"), session: null });
          clearTabSession();
        }
      } catch (error) {
        toast(`Could not save your changes: ${error.message}`, "error");
      } finally {
        setLogoutBusy(false);
      }
    }

    const toggleTheme = () => {
      const nextTheme = theme === "dark" ? "light" : "dark";
      applyTheme(nextTheme);
      setTheme(nextTheme);
    };

    if (loadError)
      return (
        <div className="app-shell">
          <main className="card">
            <h2>Could not open the local database</h2>
            <p role="alert">{loadError}</p>
            <button className="btn s" onClick={() => setLoadAttempt((attempt) => attempt + 1)}>
              Retry
            </button>
          </main>
        </div>
      );
    if (!db)
      return (
        <ModuleLoadingState
          pageKey={pageKey}
          user={cachedUser}
          theme={theme}
          menuOpen={menuOpen}
          collapsed={sidebarCollapsed}
          onToggleCollapsed={() => setSidebarCollapsed((collapsed) => !collapsed)}
          onToggleMenu={() => setMenuOpen((open) => !open)}
          onNavigate={() => setMenuOpen(false)}
        />
      );
    if (!user)
      return (
        <div className="app-shell">
          <LoginForm onAuthenticated={acceptAuthenticatedDatabase} />
        </div>
      );
    if (!allowed) return <div className="app-shell" />;

    return (
      <div className="app-shell">
        <div className={`app min-h-screen${sidebarCollapsed ? " sidebar-collapsed" : ""}`}>
          <Sidebar
            user={user}
            pageKey={pageKey}
            collapsed={sidebarCollapsed}
            menuOpen={menuOpen}
            onToggleCollapsed={() => setSidebarCollapsed((collapsed) => !collapsed)}
            onNavigate={() => setMenuOpen(false)}
            onLogout={logout}
            logoutBusy={logoutBusy}
          />
          <div className="main">
            <header className="top">
              <button
                className="btn s sm menu-btn"
                onClick={() => setMenuOpen((o) => !o)}
                aria-label={menuOpen ? "Close menu" : "Open menu"}
                aria-expanded={menuOpen}
                aria-controls="side"
              >
                {menuOpen ? (
                  <X aria-hidden="true" size={18} strokeWidth={1.8} />
                ) : (
                  <Menu aria-hidden="true" size={18} strokeWidth={1.8} />
                )}
              </button>
              <ModuleHeading pageKey={pageKey} />
              <span className="sp" />
              <BusyButton
                className="btn s sm"
                onClick={toggleTheme}
                aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
              >
                {theme === "dark" ? (
                  <Sun aria-hidden="true" size={18} strokeWidth={1.8} />
                ) : (
                  <Moon aria-hidden="true" size={18} strokeWidth={1.8} />
                )}
              </BusyButton>
            </header>
            {menuOpen && (
              <button
                className="sidebar-backdrop"
                onClick={() => setMenuOpen(false)}
                aria-label="Close navigation"
                tabIndex={-1}
              />
            )}
            <div className="content">
              <div className="module-layout">
                <Content db={db} user={user} commit={commit} ask={ask} />
              </div>
            </div>
          </div>
        </div>
        {dialog}
      </div>
    );
  };
}
