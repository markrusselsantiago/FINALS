import { createRoot } from "react-dom/client";
import { useEffect, useState } from "react";
import "./styles.css";
import { apiConfigured, apiLogout } from "./lib/api.js";
import { clearPersistedSession, clearTabSession, hasTabSession } from "./lib/core.js";
import { Toaster } from "./lib/toast.jsx";
import { LoginPage, createModulePage } from "./lib/shell.jsx";
import Dashboard from "./pages/Dashboard.jsx";
import Inventory from "./pages/Inventory.jsx";
import Transactions from "./pages/Transactions.jsx";
import Inquiries from "./pages/Inquiries.jsx";
import Reports from "./pages/Reports.jsx";
import Staff from "./pages/Staff.jsx";
import Payroll from "./pages/Payroll.jsx";
import ActivityLog from "./pages/ActivityLog.jsx";

const pages = {
  "/": LoginPage,
  "/login": LoginPage,
  "/dashboard": createModulePage("dash", Dashboard),
  "/inventory": createModulePage("inv", Inventory),
  "/transactions": createModulePage("tx", Transactions),
  "/reports": createModulePage("rep", Reports),
  "/staff": createModulePage("staff", Staff),
  "/payroll": createModulePage("pay", Payroll),
  "/activity-log": createModulePage("activity", ActivityLog),
  "/inquiries": Inquiries,
};

function getRoute() {
  const hash = window.location.hash.replace(/^#/, "");
  return hash && hash !== "/" ? hash : "/";
}

function App() {
  const [route, setRoute] = useState(getRoute());
  const [authReady, setAuthReady] = useState(false);
  const [startupError, setStartupError] = useState("");

  useEffect(() => {
    const update = () => setRoute(getRoute());
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function resetSession() {
      try {
        if (hasTabSession()) {
          if (!cancelled) setAuthReady(true);
          return;
        }
        clearTabSession();
        await clearPersistedSession();
        if (apiConfigured) await apiLogout({ recordActivity: false });
        if (cancelled) return;
        if (getRoute() !== "/login") window.location.hash = "#/login";
        setRoute("/login");
        setAuthReady(true);
      } catch (error) {
        if (!cancelled) setStartupError(error.message);
      }
    }
    resetSession();
    return () => {
      cancelled = true;
    };
  }, []);

  if (!authReady) {
    return (
      <div className="app-shell">
        <div className="lw min-h-screen">
          {startupError ? (
            <main className="card" role="alert">
              <h2>Could not prepare sign-in</h2>
              <p>{startupError}</p>
              <button className="btn" onClick={() => window.location.reload()} type="button">
                Retry
              </button>
            </main>
          ) : (
            <p role="status">Preparing sign-in…</p>
          )}
        </div>
      </div>
    );
  }

  const Page = pages[route] ?? pages["/"];
  return <Page />;
}
const container = document.getElementById("app") ?? document.getElementById("root");

createRoot(container).render(
  <>
    <App />
    <Toaster />
  </>,
);