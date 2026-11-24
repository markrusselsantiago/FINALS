import { useState } from "react";
import { Badge, FormDialog, Table } from "../lib/ui.jsx";
import {
  BK, PERMS, P, SESSION_MS, bad, download, hash, nid, num, seed, str, today, withLog,
} from "../lib/core.js";
import { toast } from "../lib/toast.jsx";

export default function Staff({ db, user, commit, ask }) {
  const [modal, setModal] = useState(null); // { kind: "acct" | "emp", row }

  function saveAccount(x, o) {
    const name = str(o.name, "Name", 100);
    const email = str(o.email, "Email").toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) bad("Enter a valid email address.");
    if (o.password && o.password.length < 8) bad("Password must be at least 8 characters.");
    if (!x && db.users.some((z) => z.email === email)) bad("That email is already registered.");

    if (x) {
      const updated = {
        ...x,
        name,
        role: o.role,
        perms: o.perms,
        active: o.active ? 1 : 0,
        ...(o.password ? { pw: hash(o.password) } : {}),
      };
      commit(
        withLog(
          { ...db, users: db.users.map((z) => (z.id === x.id ? updated : z)) },
          user,
          "STAFF_EDIT",
          `${x.email} role=${o.role} active=${!!o.active}`,
        ),
      );
    } else {
      const account = {
        id: nid(db.users), email, name, role: o.role, perms: o.perms,
        pw: o.password ? hash(o.password) : null, active: 1,
      };
      commit(
        withLog({ ...db, users: [...db.users, account] }, user, "STAFF_ADD", `${email} (${o.role}) ${o.perms.join(",")}`),
      );
    }
    toast("Staff account saved.", "ok");
  }

  function saveEmployee(x, o) {
    const f = {
      emp_no: str(o.emp_no, "Employee ID", 30),
      name: str(o.name, "Name", 100),
      position: str(o.position, "Position", 100),
      status: o.status,
      pay_type: o.pay_type,
      rate: num(o.rate, "Rate"),
    };
    if (db.emps.some((z) => z.id !== x?.id && z.emp_no === f.emp_no)) bad("That Employee ID already exists.");

    if (x) {
      commit(
        withLog(
          { ...db, emps: db.emps.map((z) => (z.id === x.id ? { ...z, ...f } : z)) },
          user,
          "EMPLOYEE_EDIT",
          `${f.emp_no} ${f.name} (pay details updated)`,
        ),
      );
    } else {
      commit(
        withLog({ ...db, emps: [...db.emps, { id: nid(db.emps), ...f }] }, user, "EMPLOYEE_ADD", `${f.emp_no} ${f.name}`),
      );
    }
    toast("Employee saved.", "ok");
  }

  async function backup() {
    if (
      !(await ask(
        "Download a full copy of the database? It contains confidential salary and business data, so keep it somewhere safe.",
        "Download",
      ))
    )
      return;
    const next = withLog(db, user, "BACKUP_DOWNLOAD");
    commit(next);
    download(`inventory-backup-${today()}.json`, JSON.stringify({ ...next, session: null }), "application/json");
  }

  async function restore(e) {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    try {
      const o = JSON.parse(await file.text());
      if (!Array.isArray(o.items) || !Array.isArray(o.users) || !o.users.some((x) => x.role === "owner"))
        bad("That file is not a valid backup.");
      if (!(await ask("Replace ALL current data with this backup? This cannot be undone.", "Restore", true))) return;
      o.session = { uid: user.id, exp: Date.now() + SESSION_MS };
      if (!o.users.some((x) => x.id === user.id)) o.session = null;
      commit(withLog(o, o.session ? user : null, "RESTORE", "Backup restored"));
    } catch (er) {
      toast(er.message, "error");
    }
  }

  async function resetDemo() {
    if (!(await ask("Reset everything to the original demo data? This cannot be undone.", "Reset", true))) return;
    const fresh = seed();
    fresh.session = { uid: 1, exp: Date.now() + SESSION_MS };
    commit(fresh);
    toast("Demo data restored.", "ok");
  }

  const accountFields = (x) => [
    { l: "Full name *", n: "name", v: x?.name },
    { l: "Email *", n: "email", t: "email", v: x?.email, readOnly: !!x },
    {
      l: "Role", n: "role", t: "select",
      o: [["secretary", "Secretary"], ["staff", "Other staff"]],
      v: x?.role || "secretary",
    },
    { l: "Allowed modules", n: "perms", t: "checks", o: Object.entries(PERMS), v: x ? x.perms : Object.keys(PERMS) },
    { l: x ? "New password (blank = keep current)" : "Password (min 8 characters)", n: "password", t: "password" },
    ...(x ? [{ l: "Account active", n: "active", t: "check", v: x.active }] : []),
  ];

  const employeeFields = (x) => [
    { l: "Employee ID *", n: "emp_no", v: x?.emp_no },
    { l: "Full name *", n: "name", v: x?.name },
    { l: "Position *", n: "position", v: x?.position },
    { l: "Status", n: "status", t: "select", o: ["Active", "Inactive"], v: x?.status },
    {
      l: "Pay type", n: "pay_type", t: "select",
      o: [["daily", "Daily rate"], ["monthly", "Monthly salary"]],
      v: x?.pay_type,
    },
    { l: "Rate (₱) *", n: "rate", t: "number", v: x?.rate, step: "0.01" },
  ];

  return (
    <>
      <h2>
        Staff accounts <Badge>Owner only</Badge>
      </h2>
      <p className="mu">
        People who can sign in to this dashboard. The owner account is fixed. Everyone else gets only the access you tick.
      </p>
      <div className="bar">
        <button className="btn" onClick={() => setModal({ kind: "acct", row: null })}>
          + Add staff account
        </button>
        <button className="btn s" onClick={backup}>
          Download database backup
        </button>
        <label className="btn s">
          Restore backup
          <input type="file" accept=".json" hidden onChange={restore} />
        </label>
        <button className="btn s" onClick={resetDemo}>
          Reset demo data
        </button>
      </div>
      <Table
        cols={[{ label: "Name" }, { label: "Email" }, { label: "Role" }, { label: "Access" }, { label: "Status" }, { label: "" }]}
        rows={db.users.map((x) => ({
          key: x.id,
          cells: [
            x.name,
            x.email,
            <span className="capitalize">{x.role}</span>,
            x.role === "owner" ? "Full access" : x.perms.map((p) => PERMS[p]).join(", ") || <span className="mu">None</span>,
            <Badge k={x.active ? "ok" : "d"}>{x.active ? "Active" : "Disabled"}</Badge>,
            x.role === "owner" ? "" : (
              <button className="btn s sm" onClick={() => setModal({ kind: "acct", row: x })}>
                Edit
              </button>
            ),
          ],
        }))}
      />

      <h2>
        Employee records <Badge>Owner only</Badge>
      </h2>
      <div className="bar">
        <button className="btn" onClick={() => setModal({ kind: "emp", row: null })}>
          + Add employee
        </button>
      </div>
      <Table
        cols={[{ label: "ID" }, { label: "Name" }, { label: "Position" }, { label: "Status" }, { label: "Pay type" }, { label: "Rate", n: true }, { label: "" }]}
        rows={db.emps.map((e) => ({
          key: e.id,
          cls: e.status === "Inactive" ? "dim" : undefined,
          cells: [
            e.emp_no,
            e.name,
            e.position,
            <Badge k={BK[e.status]}>{e.status}</Badge>,
            e.pay_type === "daily" ? "Daily" : "Monthly",
            P(e.rate),
            <button className="btn s sm" onClick={() => setModal({ kind: "emp", row: e })}>
              Edit
            </button>,
          ],
        }))}
        empty="No employees yet. Add your first employee to start payroll."
      />

      <h2>Activity log</h2>
      <Table
        cols={[{ label: "When" }, { label: "Who" }, { label: "Action" }, { label: "Details" }]}
        rows={db.act.map((a, i) => ({ key: i, cells: [a.at, a.user, <b>{a.action}</b>, a.detail] }))}
        empty="No activity yet."
      />

      {modal?.kind === "acct" && (
        <FormDialog
          key={`acct-${modal.row?.id ?? "new"}`}
          title={modal.row ? "Edit staff account" : "Add staff account"}
          fields={accountFields(modal.row)}
          onSubmit={(o) => saveAccount(modal.row, o)}
          onClose={() => setModal(null)}
        />
      )}
      {modal?.kind === "emp" && (
        <FormDialog
          key={`emp-${modal.row?.id ?? "new"}`}
          title={modal.row ? "Edit employee" : "Add employee"}
          fields={employeeFields(modal.row)}
          onSubmit={(o) => saveEmployee(modal.row, o)}
          onClose={() => setModal(null)}
        />
      )}
    </>
  );
}
