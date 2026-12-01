import { useEffect, useMemo, useState } from "react";
import { Menu, Moon, Sun, X } from "lucide-react";
import { Sidebar } from "../lib/shell.jsx";
import { can, canAccessSystem, loadDB } from "../lib/core.js";
const STORAGE_KEY = "gai-prototype-v1";
const STATUSES = ["New", "Contacted", "Quoted", "Completed"];

function statusStyle(status) {
  if (status === "New") return "bg-sky-100 text-sky-800";
  if (status === "Completed") return "bg-green-100 text-green-800";
  return "bg-amber-100 text-amber-800";
}

export default function Inquiries() {
  const [database, setDatabase] = useState(null);
  const [user, setUser] = useState(null);
  const [initialError, setInitialError] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [activeInquiry, setActiveInquiry] = useState(null);
  const [editStatus, setEditStatus] = useState("New");
  const [note, setNote] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [toast, setToast] = useState("");

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (!saved) {
        window.location.replace("#/login");
        return;
      }

      const parsed = JSON.parse(saved);
      if (!parsed || !Array.isArray(parsed.users)) {
        setInitialError("The saved database is not valid. Sign in again.");
        return;
      }

      const currentDatabase = loadDB();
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
    } catch (error) {
      setInitialError(`Could not load the saved database: ${error.message}`);
    }
  }, []);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => setToast(""), 3500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const inquiries = database?.inq || [];
  const filteredInquiries = useMemo(() => {
    const query = search.trim().toLowerCase();
    return inquiries.filter((inquiry) => {
      const matchesStatus = !statusFilter || inquiry.status === statusFilter;
      const matchesSearch =
        !query ||
        [inquiry.name, inquiry.contact, inquiry.subject, inquiry.message]
          .join(" ")
          .toLowerCase()
          .includes(query);
      return matchesStatus && matchesSearch;
    });
  }, [inquiries, search, statusFilter]);

  function persist(nextDatabase) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(nextDatabase));
      setDatabase(nextDatabase);
      setInitialError("");
      return true;
    } catch (error) {
      setInitialError(`Could not save your changes: ${error.message}`);
      return false;
    }
  }

  function updateTheme() {
    if (!database) return;
    persist({
      ...database,
      theme: database.theme === "dark" ? "light" : "dark",
    });
  }

  function openInquiry(inquiry) {
    setActiveInquiry(inquiry);
    setEditStatus(inquiry.status);
    setNote("");
  }

  function saveInquiry(event) {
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

    if (persist(nextDatabase)) {
      setActiveInquiry(null);
      setToast("Inquiry updated.");
    }
  }

  function logout() {
    if (!window.confirm("Log out of the system?")) return;
    const nextDatabase = {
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
      session: null,
    };
    if (persist(nextDatabase)) {
      window.location.replace("#/login");
    }
  }

  if (initialError) {
    return (
      <main className="gai mx-auto mt-10 max-w-xl rounded-xl bg-white p-6 shadow">
        <h1 className="text-xl font-semibold">Customer Inquiries</h1>
        <p className="mt-3 text-red-700">{initialError}</p>
        <a
          className="mt-4 inline-block text-blue-700 underline"
          href="#/login"
        >
          Return to sign in
        </a>
      </main>
    );
  }

  if (!database || !user) {
    return (
      <div
        className="gai"
        aria-label="Loading customer inquiries"
      >
        Loading…
      </div>
    );
  }

  const hasAccess = can(user, "inquiries");
  const isDark = database.theme === "dark";
  const surface = isDark
    ? "border-slate-700 bg-slate-800 text-slate-100"
    : "border-slate-200 bg-white text-slate-900";

  if (!hasAccess) {
    return (
      <main className="gai mx-auto mt-10 max-w-xl rounded-xl border border-slate-200 bg-white p-6 shadow">
        <h1 className="text-xl font-semibold">Access denied</h1>
        <p className="mt-2 text-slate-600">
          Your account does not have permission to view customer inquiries.
        </p>
        <a
          className="mt-4 inline-block text-blue-700 underline"
          href="#/dashboard"
        >
          Return to dashboard
        </a>
      </main>
    );
  }

  return (
    <div
      className={`gai min-h-screen ${
        isDark ? "bg-slate-900 text-slate-100" : "bg-slate-100 text-slate-900"
      } md:grid ${
        sidebarCollapsed
          ? "md:grid-cols-[72px_minmax(0,1fr)]"
          : "md:grid-cols-[240px_minmax(0,1fr)]"
      }`}
    >
      <Sidebar
        user={user}
        pageKey="inq"
        collapsed={sidebarCollapsed}
        menuOpen={menuOpen}
        onToggleCollapsed={() => setSidebarCollapsed((collapsed) => !collapsed)}
        onLogout={logout}
      />

      <main className="min-w-0">
        <header
          className={`flex items-center gap-3 border-b px-5 py-3 ${
            isDark
              ? "border-slate-700 bg-slate-800"
              : "border-slate-200 bg-white"
          }`}
        >
          <button
            aria-label={menuOpen ? "Close navigation" : "Open navigation"}
            className={`rounded-lg border px-3 py-2 md:hidden ${
              isDark
                ? "border-slate-600 text-slate-100"
                : "border-slate-300 text-slate-800"
            }`}
            onClick={() => setMenuOpen((open) => !open)}
            type="button"
          >
            {menuOpen ? (
              <X aria-hidden="true" size={18} strokeWidth={1.8} />
            ) : (
              <Menu aria-hidden="true" size={18} strokeWidth={1.8} />
            )}
          </button>
          <h1 className="text-xl font-semibold">Customer Inquiries</h1>
          <span className="flex-1" />
          <button
            aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
            className={`rounded-lg border px-3 py-2 ${
              isDark
                ? "border-slate-600 text-slate-100"
                : "border-slate-300 text-slate-800"
            }`}
            onClick={updateTheme}
            type="button"
          >
            {isDark ? (
              <Sun aria-hidden="true" size={18} strokeWidth={1.8} />
            ) : (
              <Moon aria-hidden="true" size={18} strokeWidth={1.8} />
            )}
          </button>
        </header>

        <section className="p-5">
          {initialError && (
            <p className="mb-4 rounded-lg bg-red-100 px-3 py-2 text-red-800">
              {initialError}
            </p>
          )}
          <div className="mb-4 flex flex-wrap items-end gap-3">
            <label className="grid min-w-48 flex-1 gap-1 text-sm font-medium search-field">
              Search
              <input
                className={`w-full rounded-lg border px-3 py-2 ${
                  isDark
                    ? "border-slate-600 bg-slate-800 text-white"
                    : "border-slate-300 bg-white text-slate-900"
                }`}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Name, contact, subject, message"
                type="search"
                value={search}
              />
            </label>
            <label className="grid gap-1 text-sm font-medium">
              Status
              <select
                className={`rounded-lg border px-3 py-2 ${
                  isDark
                    ? "border-slate-600 bg-slate-800 text-white"
                    : "border-slate-300 bg-white text-slate-900"
                }`}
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

          <div className={`overflow-x-auto rounded-xl border ${surface}`}>
            <table className="w-full border-collapse text-left text-sm">
              <thead
                className={
                  isDark ? "bg-slate-700 text-slate-100" : "bg-slate-50"
                }
              >
                <tr>
                  {[
                    "Received",
                    "Customer",
                    "Contact",
                    "Subject",
                    "Type",
                    "Status",
                    "",
                  ].map((heading) => (
                    <th
                      className="whitespace-nowrap border-b border-inherit px-3 py-3 font-semibold"
                      key={heading || "actions"}
                      scope="col"
                    >
                      {heading}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filteredInquiries.length ? (
                  filteredInquiries.map((inquiry) => (
                    <tr
                      className={
                        isDark
                          ? "border-b border-slate-700 last:border-0"
                          : "border-b border-slate-200 last:border-0"
                      }
                      key={inquiry.id}
                    >
                      <td className="whitespace-nowrap px-3 py-3 align-top">
                        {inquiry.at}
                      </td>
                      <td className="px-3 py-3 align-top font-medium">
                        {inquiry.name}
                      </td>
                      <td className="px-3 py-3 align-top">{inquiry.contact}</td>
                      <td className="min-w-48 px-3 py-3 align-top">
                        <div className="font-medium">{inquiry.subject}</div>
                        <p
                          className={`mt-1 whitespace-pre-wrap ${
                            isDark ? "text-slate-300" : "text-slate-500"
                          }`}
                        >
                          {inquiry.message}
                        </p>
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 align-top">
                        <span
                          className={`inline-flex rounded-full px-2 py-1 text-xs ${
                            isDark
                              ? "bg-slate-700 text-slate-200"
                              : "bg-slate-100 text-slate-700"
                          }`}
                        >
                          {inquiry.kind === "quotation"
                            ? "Quotation"
                            : "Inquiry"}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 align-top">
                        <span
                          className={`inline-flex rounded-full px-2 py-1 text-xs ${statusStyle(
                            inquiry.status,
                          )}`}
                        >
                          {inquiry.status}
                        </span>
                      </td>
                      <td className="px-3 py-3 align-top">
                        <button
                          className="rounded-lg border border-slate-300 px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-100"
                          onClick={() => openInquiry(inquiry)}
                          type="button"
                        >
                          Open
                        </button>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td
                      className={`px-4 py-10 text-center ${
                        isDark ? "text-slate-300" : "text-slate-500"
                      }`}
                      colSpan="7"
                    >
                      No customer inquiries match these filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </main>

      {menuOpen && (
        <button
          aria-label="Close navigation"
          className="fixed inset-0 z-20 bg-black/50 md:hidden"
          onClick={() => setMenuOpen(false)}
          type="button"
        />
      )}

      {activeInquiry && (
        <div
          className="fixed inset-0 z-40 grid place-items-center bg-black/60 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setActiveInquiry(null);
          }}
        >
          <section
            aria-labelledby="inquiry-dialog-title"
            aria-modal="true"
            className={`max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border p-5 shadow-xl ${surface}`}
            role="dialog"
          >
            <h2 className="text-xl font-semibold" id="inquiry-dialog-title">
              {activeInquiry.subject}
            </h2>
            <p className={isDark ? "text-slate-300" : "text-slate-500"}>
              {activeInquiry.name} · {activeInquiry.contact} ·{" "}
              {activeInquiry.at}
            </p>
            <div
              className={`my-4 whitespace-pre-wrap rounded-lg p-4 ${
                isDark ? "bg-slate-700" : "bg-slate-50"
              }`}
            >
              {activeInquiry.message}
            </div>
            <p className="mb-2 font-semibold">History</p>
            <p
              className={`mb-5 whitespace-pre-wrap ${
                isDark ? "text-slate-300" : "text-slate-600"
              }`}
            >
              {activeInquiry.notes || "No notes yet."}
            </p>
            <form className="grid gap-4" onSubmit={saveInquiry}>
              <label className="grid gap-1 text-sm font-medium">
                Status
                <select
                  className={`rounded-lg border px-3 py-2 ${
                    isDark
                      ? "border-slate-600 bg-slate-800 text-white"
                      : "border-slate-300 bg-white text-slate-900"
                  }`}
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
              <label className="grid gap-1 text-sm font-medium">
                Add follow-up / quotation note
                <textarea
                  className={`min-h-24 rounded-lg border px-3 py-2 ${
                    isDark
                      ? "border-slate-600 bg-slate-800 text-white"
                      : "border-slate-300 bg-white text-slate-900"
                  }`}
                  maxLength="1000"
                  onChange={(event) => setNote(event.target.value)}
                  value={note}
                />
              </label>
              {initialError && (
                <p className="rounded-lg bg-red-100 px-3 py-2 text-red-800">
                  {initialError}
                </p>
              )}
              <div className="flex justify-end gap-2">
                <button
                  className={`rounded-lg border px-4 py-2 ${
                    isDark
                      ? "border-slate-600 hover:bg-slate-700"
                      : "border-slate-300 hover:bg-slate-100"
                  }`}
                  onClick={() => setActiveInquiry(null)}
                  type="button"
                >
                  Cancel
                </button>
                <button
                  className="rounded-lg bg-sky-700 px-4 py-2 font-medium text-white hover:bg-sky-800"
                  type="submit"
                >
                  Save
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {toast && (
        <div
          className="fixed bottom-4 right-4 z-50 rounded-lg bg-green-700 px-4 py-3 text-white shadow-lg"
          role="status"
        >
          {toast}
        </div>
      )}
    </div>
  );
}

