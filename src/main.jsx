import { createRoot } from "react-dom/client";
import { useEffect, useState } from "react";
import "./styles.css";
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
  const [, setRoute] = useState(getRoute());

  useEffect(() => {
    const update = () => setRoute(getRoute());
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);

  const Page = pages[getRoute()] ?? pages["/"];
  return <Page />;
}
const container = document.getElementById("app") ?? document.getElementById("root");

createRoot(container).render(
  <>
    <App />
    <Toaster />
  </>,
);
