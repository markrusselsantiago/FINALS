import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Menu, Moon, Sun, X } from "lucide-react";
import { ModuleHeading, ModuleLoadingState, Sidebar } from "../lib/shell.jsx";
import { Badge, BusyButton, LoadingSpinner, Table } from "../lib/ui.jsx";
import {
  apiConfigured,
  apiDownloadInquiryPhoto,
  apiGetInquiryReplies,
  apiLogout,
} from "../lib/api.js";
import {
  applyTheme,
  can,
  canAccessSystem,
  clearTabSession,
  getCachedDB,
  getStoredTheme,
  loadDB,
  saveDB,
  saveInquiryUpdate,
  sendInquiryReply,
  sessionUser,
} from "../lib/core.js";
const STATUSES = ["New", "Contacted", "Quoted", "Completed"];
const isQuote = (inquiry) => inquiry.type === "quotation" || inquiry.kind === "quotation";

function statusStyle(status) {
  if (status === "New") return "i";
  if (status === "Completed") return "ok";
  return "w";
}

export default function Inquiries() {
  const [initialDatabase] = useState(() => {
    const cached = getCachedDB();
    return cached && sessionUser(cached) ? cached : null;
  });
  const [database, setDatabase] = useState(initialDatabase);
  const [cachedUser] = useState(() => {
    const cached = getCachedDB();
    return cached ? sessionUser(cached) : null;
  });
  const [user, setUser] = useState(() =>
    initialDatabase ? sessionUser(initialDatabase) : null,
  );
  const [theme, setTheme] = useState(() => getStoredTheme());
  const [initialError, setInitialError] = useState("");
  const databaseSaveSequence = useRef(0);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [activeInquiry, setActiveInquiry] = useState(null);
  const [savingInquiry, setSavingInquiry] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState("");
  const [replies, setReplies] = useState([]);
  const [repliesLoading, setRepliesLoading] = useState(false);
  const [replyDraft, setReplyDraft] = useState("");
  const [replyBusy, setReplyBusy] = useState(false);
  const [replyError, setReplyError] = useState("");
  const [logoutBusy, setLogoutBusy] = useState(false);
  const [note, setNote] = useState("");
  const [noteError, setNoteError] = useState("");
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
    if (!activeInquiry) return undefined;
    let cancelled = false;
    setReplies([]);
    setReplyDraft("");
    setReplyError("");
    if (!apiConfigured) {
      setRepliesLoading(false);
      return undefined;
    }

    setRepliesLoading(true);
    apiGetInquiryReplies(activeInquiry.id)
      .then(({ replies: loadedReplies }) => {
        if (!cancelled) setReplies(loadedReplies);
      })
      .catch((error) => {
        if (!cancelled) setReplyError(`Could not load email history: ${error.message}`);
      })
      .finally(() => {
        if (!cancelled) setRepliesLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeInquiry?.id]);

  useLayoutEffect(() => {
    applyTheme(theme);
  }, [theme]);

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

  function persist(nextDatabase) {
    const previousDatabase = database;
    const sequence = ++databaseSaveSequence.current;
    setDatabase(nextDatabase);
    saveDB(nextDatabase)
      .then(() => {
        if (sequence === databaseSaveSequence.current) setInitialError("");
      })
      .catch((error) => {
        if (sequence === databaseSaveSequence.current) setDatabase(previousDatabase);
        setToast(`Could not save your changes: ${error.message}`);
      });
    return true;
  }

  function persistInquiry(nextDatabase, inquiryId, changes) {
    const previousDatabase = database;
    const sequence = ++databaseSaveSequence.current;
    setDatabase(nextDatabase);
    saveInquiryUpdate(nextDatabase, inquiryId, changes)
      .then((savedDatabase) => {
        if (sequence === databaseSaveSequence.current) setDatabase(savedDatabase);
      })
      .catch((error) => {
        if (sequence === databaseSaveSequence.current) setDatabase(previousDatabase);
        setToast(`Could not save your changes: ${error.message}`);
      });
    return true;
  }

  function updateTheme() {
    const nextTheme = theme === "dark" ? "light" : "dark";
    applyTheme(nextTheme);
    setTheme(nextTheme);
  }

  function openInquiry(inquiry) {
    setActiveInquiry(inquiry);
    setNote("");
    setNoteError("");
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

  async function sendReply(event) {
    event.preventDefault();
    if (!activeInquiry || !replyDraft.trim()) return;
    setReplyBusy(true);
    setReplyError("");
    try {
      const { database: updatedDatabase, reply, inquiry, warning } = await sendInquiryReply(
        database,
        activeInquiry.id,
        replyDraft,
        user,
      );
      setDatabase(updatedDatabase);
      setReplies((currentReplies) => [...currentReplies, reply]);
      setActiveInquiry((currentInquiry) => currentInquiry
        ? { ...currentInquiry, status: inquiry.status, updated_at: inquiry.updatedAt }
        : currentInquiry);
      setReplyDraft("");
      setReplyError(warning);
      setToast(isQuote(activeInquiry) ? "Email sent. Inquiry status set to Quoted." : "Email sent. Inquiry status set to Contacted.");
    } catch (error) {
      const sendError = /email was sent/i.test(error.message)
        ? error.message
        : `Could not send the email reply: ${error.message}`;
      try {
        const { replies: latestReplies } = await apiGetInquiryReplies(activeInquiry.id);
        setReplies(latestReplies);
        setReplyError(sendError);
      } catch (refreshError) {
        setReplyError(`${sendError} Could not refresh the email history: ${refreshError.message}`);
      }
    } finally {
      setReplyBusy(false);
    }
  }

  async function saveInquiry(event) {
    event.preventDefault();
    if (!activeInquiry || !database || !user) return;

    const cleanNote = note.trim();
    if (!cleanNote) {
      setNoteError("Enter a follow-up or quotation note before saving.");
      return;
    }
    if (cleanNote.length > 1000) {
      setNoteError("Follow-up notes must be 1,000 characters or fewer.");
      return;
    }

    setNoteError("");
    const updatedAt = new Date().toLocaleString("sv-SE");
    const nextInquiries = inquiries.map((inquiry) =>
      inquiry.id === activeInquiry.id
        ? {
            ...inquiry,
          status: activeInquiry.status,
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
      detail: `#${activeInquiry.id} follow-up note saved`,
    };
    const nextDatabase = {
      ...database,
      inq: nextInquiries,
      act: [activity, ...(database.act || [])].slice(0, 300),
    };

    setSavingInquiry(true);
    try {
      if (await persistInquiry(nextDatabase, activeInquiry.id, { status: activeInquiry.status, note: cleanNote })) {
        setActiveInquiry(null);
        setToast("Follow-up note saved.");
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
      await Promise.all([
        saveDB(nextDatabase),
        ...(apiConfigured ? [apiLogout()] : []),
      ]);
      clearTabSession();
      setDatabase(nextDatabase);
      window.location.replace("#/login");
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
        theme={theme}
        menuOpen={menuOpen}
        collapsed={sidebarCollapsed}
        onToggleCollapsed={() => setSidebarCollapsed((collapsed) => !collapsed)}
        onToggleMenu={() => setMenuOpen((open) => !open)}
        onNavigate={() => setMenuOpen(false)}
      />
    );

  const hasAccess = can(user, "inquiries");
  const isDark = theme === "dark";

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
              {" · "}
              <Badge k={statusStyle(activeInquiry.status)}>{activeInquiry.status}</Badge>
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
            <section aria-labelledby="inquiry-replies-title" className="inquiry-replies">
              <h3 id="inquiry-replies-title">Email replies</h3>
              {repliesLoading ? (
                <p className="mu" role="status">Loading email history…</p>
              ) : replies.length ? (
                <ol className="inquiry-reply-list">
                  {replies.map((reply) => (
                    <li className="inquiry-reply" key={reply.id}>
                      <div className="inquiry-reply-meta">
                        <b>{reply.senderName}</b>
                        <span className={`inquiry-delivery-status ${reply.deliveryStatus}`}>
                          {reply.deliveryStatus === "sent" ? "Sent" : reply.deliveryStatus === "failed" ? "Failed" : "Pending"}
                        </span>
                        <time dateTime={reply.sentAt || reply.createdAt}>
                          {new Date(reply.sentAt || reply.createdAt).toLocaleString()}
                        </time>
                      </div>
                      <p>{reply.message}</p>
                      {reply.deliveryStatus === "failed" && (
                        <p className="mu">This reply was not delivered. Check the backend email settings before sending again.</p>
                      )}
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="mu inquiry-history">No email replies yet.</p>
              )}
              {replyError && <div className="msg" role="alert">{replyError}</div>}
              {!apiConfigured && (
                <p className="mu">Email replies require the PostgreSQL API connection.</p>
              )}
              {apiConfigured && !activeInquiry.email && (
                <p className="mu">This inquiry has no customer email address, so it cannot be replied to by email.</p>
              )}
              <form className="fg inquiry-reply-form" onSubmit={sendReply}>
                <label className="fl">
                  Reply by email{activeInquiry.email ? ` to ${activeInquiry.email}` : ""}
                  <textarea
                    maxLength="10000"
                    onChange={(event) => setReplyDraft(event.target.value)}
                    placeholder="Write your response. For quotations, include the price and any terms in your message."
                    value={replyDraft}
                  />
                </label>
                <div className="inquiry-actions">
                  <button
                    className="btn"
                    disabled={replyBusy || !apiConfigured || !activeInquiry.email || !replyDraft.trim()}
                    aria-busy={replyBusy}
                    type="submit"
                  >
                    {replyBusy && <LoadingSpinner />}
                    {replyBusy ? "Sending…" : "Send email reply"}
                  </button>
                </div>
              </form>
            </section>
            <form className="fg inquiry-form" onSubmit={saveInquiry}>
              <label className="fl">
                Add follow-up / quotation note
                <textarea
                  maxLength="1000"
                  onChange={(event) => {
                    setNote(event.target.value);
                    setNoteError("");
                  }}
                  value={note}
                />
              </label>
              {noteError && <div className="msg" role="alert">{noteError}</div>}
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
                  {savingInquiry ? "Saving…" : "Save note"}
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

