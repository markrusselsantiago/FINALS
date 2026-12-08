import { useEffect, useMemo, useState } from "react";
import { Menu, Moon, Sun, X } from "lucide-react";
import { ModuleHeading, ModuleLoadingState, Sidebar } from "../lib/shell.jsx";
import { Badge, BusyButton, LoadingSpinner, Table } from "../lib/ui.jsx";
import { apiConfigured, apiDownloadInquiryPhoto, apiLogout } from "../lib/api.js";
import { applyTheme, can, canAccessSystem, getCachedDB, loadDB, saveDB, sessionUser } from "../lib/core.js";
const STATUSES = ["New", "Contacted", "Quoted", "Completed"];
const isQuote = (inquiry) => inquiry.type === "quotation" || inquiry.kind === "quotation";

function statusStyle(status) {
  if (status === "New") return "i";
  if (status === "Completed") return "ok";
  return "w";
}

export default function Inquiries() {
  const [database, setDatabase] = useState(null);
  const [cachedUser] = useState(() => {
    const cached = getCachedDB();
    return cached ? sessionUser(cached) : null;
  });
  const [user, setUser] = useState(null);
  const [initialError, setInitialError] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [activeInquiry, setActiveInquiry] = useState(null);
  const [savingInquiry, setSavingInquiry] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState("");
  const [logoutBusy, setLogoutBusy] = useState(false);
  const [editStatus, setEditStatus] = useState("New");
  const [note, setNote] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [toast, setToast] = useState("");

  useEffect(() => {
    let cancelled = false;
    loadDB()
      .then((currentDatabase) => {
        if (cancelled) return;
        const session = currentDatabase.session;
        const activeUser =
          session && session.exp > Date.now()
            ? currentDatabase.users.find(
                (candidate) =>
                  candidate.id === session.uid &&
                  candidate.active &&
                  canAccessSystem(candidate),
              )
            : null;

        if (!activeUser) {
          window.location.replace("#/login");
          return;
        }

        setDatabase(currentDatabase);
        setUser(activeUser);
      })
      .catch((error) => {
        if (!cancelled) setInitialError(`Could not open the local database: ${error.message}`);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => setToast(""), 3500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (database) applyTheme(database.theme || "light");
  }, [database?.theme]);

  const inquiries = database?.inq || [];
  const filteredInquiries = useMemo(() => {
    const query = search.trim().toLowerCase();
    return inquiries.filter((inquiry) => {
      const matchesStatus = !statusFilter || inquiry.status === statusFilter;
      const matchesSearch =
        !query ||
        [inquiry.name, inquiry.contact, inquiry.email, inquiry.subject, inquiry.message,
          ...Object.values(inquiry.details || {})]
          .join(" ")
          .toLowerCase()
          .includes(query);
      return matchesStatus && matchesSearch;
    });
  }, [inquiries, search, statusFilter]);

  async function persist(nextDatabase) {
    try {
      await saveDB(nextDatabase);
      setDatabase(nextDatabase);
      setInitialError("");
      return true;
    } catch (error) {
      setInitialError(`Could not save your changes: ${error.message}`);
      return false;
    }
  }

  async function updateTheme() {
    if (!database) return;
    await persist({
      ...database,
      theme: database.theme === "dark" ? "light" : "dark",
    });
  }

  function openInquiry(inquiry) {
    setActiveInquiry(inquiry);
    setEditStatus(inquiry.status);
    setNote("");
    setPhotoError("");
  }

  async function downloadInquiryPhoto() {
    if (!activeInquiry) return;
    setPhotoBusy(true);
    setPhotoError("");
    try {
      const photo = await apiDownloadInquiryPhoto(activeInquiry.id);
      const url = URL.createObjectURL(photo);
      const link = document.createElement("a");
      link.href = url;
      const extension = photo.type === "image/jpeg" ? "jpg" : photo.type === "image/png" ? "png" : "webp";
      link.download = `quote-request-${activeInquiry.id}.${extension}`;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      setPhotoError(`Could not download the quote photo: ${error.message}`);
    } finally {
      setPhotoBusy(false);
    }
  }

  async function saveInquiry(event) {
    event.preventDefault();
    if (!activeInquiry || !database || !user) return;

    const cleanNote = note.trim();
    if (cleanNote.length > 1000) {
      setInitialError("Follow-up notes must be 1,000 characters or fewer.");
      return;
    }

    const updatedAt = new Date().toLocaleString("sv-SE");
    const nextInquiries = inquiries.map((inquiry) =>
      inquiry.id === activeInquiry.id
        ? {
            ...inquiry,
            status: editStatus,
            notes: cleanNote
              ? `${inquiry.notes ? `${inquiry.notes}\n` : ""}[${updatedAt} - ${user.name}] ${cleanNote}`
              : inquiry.notes || "",
            updated_at: updatedAt,
          }
        : inquiry,
    );
    const activity = {
      at: updatedAt,
      user: user.name,
      action: "INQUIRY_UPDATE",
      detail: `#${activeInquiry.id} -> ${editStatus}`,
    };
    const nextDatabase = {
      ...database,
      inq: nextInquiries,
      act: [activity, ...(database.act || [])].slice(0, 300),
    };

    setSavingInquiry(true);
    try {
      if (await persist(nextDatabase)) {
        setActiveInquiry(null);
        setToast("Inquiry updated.");
      }
    } finally {
      setSavingInquiry(false);
    }
  }

  async function logout() {
    if (!window.confirm("Log out of the system?")) return;
    setLogoutBusy(true);
    const loggedOutDatabase = {
      ...database,
      act: [
        {
          at: new Date().toLocaleString("sv-SE"),
          user: user?.name || "System",
          action: "LOGOUT",
          detail: "",
        },
        ...(database.act || []),
      ].slice(0, 300),
    };
    const nextDatabase = { ...loggedOutDatabase, session: null };
    try {
      if (apiConfigured) {
        await apiLogout();
      }
      if (await persist(nextDatabase)) {
        window.location.replace("#/login");
      }
    } catch (error) {
      setInitialError(`Could not sign out from the API: ${error.message}`);
    } finally {
      setLogoutBusy(false);
    }
  }

  if (initialError) {
    return (
      <div className="app-shell">
        <main className="card inquiry-error-page">
          <ModuleHeading pageKey="inq" />
          <div className="msg" role="alert">{initialError}</div>
          <a className="btn s" href="#/login">Return to sign in</a>
        </main>
      </div>
    );
  }

  if (!database || !user)
    return (
      <ModuleLoadingState
        pageKey="inq"
        user={cachedUser}
        menuOpen={menuOpen}
        collapsed={sidebarCollapsed}
        onToggleCollapsed={() => setSidebarCollapsed((collapsed) => !collapsed)}
        onToggleMenu={() => setMenuOpen((open) => !open)}
        onNavigate={() => setMenuOpen(false)}
      />
    );

  const hasAccess = can(user, "inquiries");
  const isDark = database.theme === "dark";

  if (!hasAccess) {
    return (
      <div className="app-shell">
        <main className="card inquiry-error-page">
          <h1>Access denied</h1>
          <p className="mu">
            Your account does not have permission to view customer inquiries.
          </p>
          <a className="btn s" href="#/dashboard">Return to dashboard</a>
        </main>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <div className={`app min-h-screen${sidebarCollapsed ? " sidebar-collapsed" : ""}`}>
        <Sidebar
          user={user}
          pageKey="inq"
          collapsed={sidebarCollapsed}
          menuOpen={menuOpen}
          onToggleCollapsed={() => setSidebarCollapsed((collapsed) => !collapsed)}
          onLogout={logout}
          logoutBusy={logoutBusy}
          onNavigate={() => setMenuOpen(false)}
        />

        <div className="main">
          <header className="top">
            <button
              aria-label={menuOpen ? "Close navigation" : "Open navigation"}
              aria-expanded={menuOpen}
              aria-controls="side"
              className="btn s sm menu-btn"
              onClick={() => setMenuOpen((open) => !open)}
              type="button"
            >
              {menuOpen ? (
                <X aria-hidden="true" size={18} strokeWidth={1.8} />
              ) : (
                <Menu aria-hidden="true" size={18} strokeWidth={1.8} />
              )}
            </button>
            <ModuleHeading pageKey="inq" />
            <span className="sp" />
            <BusyButton
              aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
              className="btn s sm"
              onClick={updateTheme}
              type="button"
            >
              {isDark ? (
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

          <div className="content module-layout inquiries-page">
            {initialError && <div className="msg" role="alert">{initialError}</div>}
            <div className="bar inquiry-filter-bar">
              <label className="fl g search-field">
                Search
                <input
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Name, contact, subject, message"
                  type="search"
                  value={search}
                />
              </label>
              <label className="fl inquiry-status-filter">
                Status
                <select
                  onChange={(event) => setStatusFilter(event.target.value)}
                  value={statusFilter}
                >
                  <option value="">All statuses</option>
                  {STATUSES.map((status) => (
                    <option key={status} value={status}>
                      {status}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <Table
              className="inquiries-table"
              cols={[
                { label: "Received", nowrap: true },
                { label: "Customer" },
                { label: "Contact" },
                { label: "Subject" },
                { label: "Type", nowrap: true },
                { label: "Status", nowrap: true },
                { label: "" },
              ]}
              rows={filteredInquiries.map((inquiry) => ({
                key: inquiry.id,
                cells: [
                  inquiry.at || inquiry.created_at,
                  inquiry.name,
                  inquiry.contact,
                  <div>
                    <b>{inquiry.subject}</b>
                  </div>,
                  <Badge>{isQuote(inquiry) ? "Quotation" : "Inquiry"}</Badge>,
                  <Badge k={statusStyle(inquiry.status)}>{inquiry.status}</Badge>,
                  <button
                    className="btn s sm"
                    onClick={() => openInquiry(inquiry)}
                    type="button"
                  >
                    Open
                  </button>,
                ],
              }))}
              empty="No customer inquiries match these filters."
            />
          </div>
        </div>
      </div>

      {activeInquiry && (
        <div
          className="inquiry-dialog-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setActiveInquiry(null);
          }}
        >
          <section
            aria-labelledby="inquiry-dialog-title"
            aria-modal="true"
            className="card inquiry-dialog"
            role="dialog"
          >
            <h2 id="inquiry-dialog-title">
              {activeInquiry.subject}
            </h2>
            <p className="mu inquiry-meta">
              {activeInquiry.name} · {activeInquiry.contact}
              {activeInquiry.email && <> · <a href={`mailto:${activeInquiry.email}`}>{activeInquiry.email}</a></>}
              {" · "}
              {activeInquiry.at || activeInquiry.created_at}
            </p>
            {isQuote(activeInquiry) && activeInquiry.details && (
              <section className="inquiry-details" aria-label="Quote request details">
                <h3>Quote request details</h3>
                <dl>
                  {[
                    ["Category", activeInquiry.details.category],
                    ["Service", activeInquiry.details.service],
                    ["Custom service", activeInquiry.details.customService],
                    ["Unit / number", activeInquiry.details.unitNumber],
                    ["Street", activeInquiry.details.streetName],
                    ["Barangay", activeInquiry.details.barangay],
                    ["Municipality", activeInquiry.details.municipality],
                    ["Province", activeInquiry.details.province],
                    ["Postal code", activeInquiry.details.postalCode],
                  ].filter(([, value]) => value).map(([label, value]) => (
                    <div key={label}>
                      <dt>{label}</dt>
                      <dd>{value}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            )}
            <div className="inquiry-message">
              {activeInquiry.message}
            </div>
            {activeInquiry.photoAvailable && (
              <div>
                <button className="btn s" disabled={photoBusy} onClick={downloadInquiryPhoto} type="button">
                  {photoBusy ? "Downloading photo…" : "Download attached photo"}
                </button>
                {photoError && <p className="msg" role="alert">{photoError}</p>}
              </div>
            )}
            <h3>History</h3>
            <p className="mu inquiry-history">
              {activeInquiry.notes || "No notes yet."}
            </p>
            <form className="fg inquiry-form" onSubmit={saveInquiry}>
              <label className="fl">
                Status
                <select
                  onChange={(event) => setEditStatus(event.target.value)}
                  value={editStatus}
                >
                  {STATUSES.map((status) => (
                    <option key={status} value={status}>
                      {status}
                    </option>
                  ))}
                </select>
              </label>
              <label className="fl">
                Add follow-up / quotation note
                <textarea
                  maxLength="1000"
                  onChange={(event) => setNote(event.target.value)}
                  value={note}
                />
              </label>
              {initialError && (
                <div className="msg" role="alert">
                  {initialError}
                </div>
              )}
              <div className="inquiry-actions">
                <button
                  className="btn s"
                  disabled={savingInquiry}
                  onClick={() => setActiveInquiry(null)}
                  type="button"
                >
                  Cancel
                </button>
                <button
                  className="btn"
                  disabled={savingInquiry}
                  aria-busy={savingInquiry}
                  type="submit"
                >
                  {savingInquiry && <LoadingSpinner />}
                  {savingInquiry ? "Saving…" : "Save"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {toast && (
        <div className="toasts" role="status">
          <div className="toast">{toast}</div>
        </div>
      )}
    </div>
  );
}

