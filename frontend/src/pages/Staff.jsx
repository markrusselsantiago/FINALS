import { useEffect, useRef, useState } from "react";
import { Badge, FormDialog, LoadingSpinner, Stats, Table } from "../lib/ui.jsx";
import EmployeeAttendanceDialog from "../lib/EmployeeAttendanceDialog.jsx";
import {
  BK, PERMS, P, SESSION_MS, bad, download, hash, nid, num, str, today, withLog,
  synchronizeSecretaryEmployees,
} from "../lib/core.js";
import { toast } from "../lib/toast.jsx";

const EMPLOYEE_POSITIONS = ["Secretary", "Installer", "Helper"];

function EmployeeDialog({ employee, onSubmit, onClose }) {
  const ref = useRef(null);
  const [position, setPosition] = useState(employee?.position ?? EMPLOYEE_POSITIONS[0]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    ref.current?.showModal();
  }, []);

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    values.perms = [...form.querySelectorAll('input[name="perms"]:checked')].map((input) => input.value);
    setBusy(true);
    try {
      await onSubmit(values);
      onClose();
    } catch (submitError) {
      setError(submitError.message);
    } finally {
      setBusy(false);
    }
  }

  const nameParts = employeeNameParts(employee);
  const positions =
    employee?.position && !EMPLOYEE_POSITIONS.includes(employee.position)
      ? [...EMPLOYEE_POSITIONS, employee.position]
      : EMPLOYEE_POSITIONS;

  return (
    <dialog ref={ref} onClose={onClose}>
      <h2>{employee ? "Edit employee" : "Add employee"}</h2>
      {error && <div className="msg" role="alert">{error}</div>}
      <form onSubmit={submit}>
        <div className="fg">
          <label className="fl">
            First name *
            <input name="first_name" defaultValue={nameParts.firstName} required maxLength={60} />
          </label>
          <label className="fl">
            Last name *
            <input name="last_name" defaultValue={nameParts.lastName} required maxLength={60} />
          </label>
          <label className="fl">
            Address
            <input name="address" defaultValue={employee?.address ?? ""} maxLength={240} />
          </label>
          <label className="fl">
            Contact number *
            <input
              name="contact"
              type="tel"
              defaultValue={employee?.contact}
              required
              maxLength={30}
            />
          </label>
          <label className="fl">
            Position *
            <select
              name="position"
              value={position}
              onChange={(event) => setPosition(event.target.value)}
            >
              {positions.map((option) => (
                <option key={option} value={option}>{option}</option>
              ))}
            </select>
          </label>
          <label className="fl">
            Status
            <select name="status" defaultValue={employee?.status ?? "Active"}>
              <option value="Active">Active</option>
              <option value="Inactive">Inactive</option>
            </select>
          </label>
          <label className="fl">
            Daily rate (₱) *
            <input
              name="rate"
              type="number"
              defaultValue={employee?.rate}
              min="0"
              step="0.01"
              required
            />
          </label>
          {!employee && position === "Secretary" && (
            <>
              <label className="fl">
                Login email *
                <input name="account_email" type="email" required maxLength={200} />
              </label>
              <label className="fl">
                Login password *
                <input name="account_password" type="password" required minLength={8} />
              </label>
              <fieldset>
                <legend className="mu">Allowed modules</legend>
                {Object.entries(PERMS).map(([key, label]) => (
                  <label className="ck" key={key}>
                    <input type="checkbox" name="perms" value={key} /> {label}
                  </label>
                ))}
              </fieldset>
            </>
          )}
        </div>
        <div className="act">
          <button type="button" className="btn s" onClick={onClose} disabled={busy}>Close</button>
          <button className="btn" disabled={busy} aria-busy={busy}>
            Save
            {busy && <LoadingSpinner />}
          </button>
        </div>
      </form>
    </dialog>
  );
}

function EmployeeInfoDialog({ employee, onClose, onEdit }) {
  const ref = useRef(null);

  useEffect(() => {
    ref.current?.showModal();
  }, []);

  return (
    <dialog ref={ref} className="employee-info-dialog" onClose={onClose}>
      <div className="employee-info-heading">
        <div>
          <h2>{employee.name}</h2>
          <p className="mu">{employee.emp_no} · {employee.position}</p>
        </div>
      </div>
      <dl className="employee-info-grid">
        <div><dt>Employee ID</dt><dd>{employee.emp_no || "—"}</dd></div>
        <div><dt>Full name</dt><dd>{employee.name || "—"}</dd></div>
        <div><dt>Address</dt><dd>{employee.address || "—"}</dd></div>
        <div><dt>Contact number</dt><dd>{employee.contact || "—"}</dd></div>
        <div><dt>Position</dt><dd>{employee.position || "—"}</dd></div>
        <div><dt>Status</dt><dd><Badge k={BK[employee.status]}>{employee.status || "—"}</Badge></dd></div>
        <div><dt>Daily rate</dt><dd>{P(employee.rate)}</dd></div>
      </dl>
      <div className="act">
        <button type="button" className="btn s" onClick={onClose}>Close</button>
        <button type="button" className="btn" onClick={() => onEdit(employee)}>Edit</button>
      </div>
    </dialog>
  );
}

function nextEmployeeId(employees) {
  const highest = employees.reduce((max, employee) => {
    const match = /^E-(\d+)$/i.exec(String(employee.emp_no ?? ""));
    return match ? Math.max(max, Number(match[1])) : max;
  }, 0);
  return `E-${String(highest + 1).padStart(3, "0")}`;
}

function employeeNameParts(employee) {
  const parts = String(employee?.name ?? "").trim().split(/\s+/).filter(Boolean);
  return {
    firstName: employee?.first_name ?? parts[0] ?? "",
    lastName: employee?.last_name ?? (parts.length > 1 ? parts[parts.length - 1] : ""),
  };
}

export default function Staff({ db, user, commit, ask }) {
  const [modal, setModal] = useState(null); // { kind: "acct" | "emp", row }
  const [attendanceEmployee, setAttendanceEmployee] = useState(null);
  const [infoEmployee, setInfoEmployee] = useState(null);
  const [employeeStatusFilter, setEmployeeStatusFilter] = useState("Active");
  const [accountStatusFilter, setAccountStatusFilter] = useState("Active");
  const [backupBusy, setBackupBusy] = useState(false);
  const [restoreBusy, setRestoreBusy] = useState(false);
  const restoreInput = useRef(null);

  async function saveAccount(x, o) {
    const name = str(o.name, "Name", 100);
    const email = x.email;
    const active = x.role === "owner" ? true : Boolean(o.active);
    if (o.password && o.password.length < 8) bad("Password must be at least 8 characters.");

    const updated = {
      ...x,
      name,
      perms: x.role === "secretary" ? o.perms : x.perms,
      active: active ? 1 : 0,
      ...(o.password ? { pw: hash(o.password), password_input: o.password } : {}),
    };
    const emps =
      x.role === "secretary" && x.employee_id != null
        ? db.emps.map((employee) =>
            employee.id === x.employee_id
              ? { ...employee, status: updated.active ? "Active" : "Inactive" }
              : employee,
          )
        : db.emps;
    await commit(
      withLog(
        { ...db, emps, users: db.users.map((z) => (z.id === x.id ? updated : z)) },
        user,
        "STAFF_EDIT",
        `${email} role=${x.role} active=${active}`,
      ),
    );
    toast("Account saved.", "ok");
  }

  async function saveEmployee(x, o) {
    const firstName = str(o.first_name, "First name", 60);
    const lastName = str(o.last_name, "Last name", 60);
    const employeeId = x?.id ?? nid(db.emps);
    const f = {
      emp_no: x?.emp_no ?? nextEmployeeId(db.emps),
      first_name: firstName,
      last_name: lastName,
      name: [firstName, lastName].join(" "),
      address: str(o.address, "Address", 240, 0),
      contact: str(o.contact, "Contact number", 30),
      position: str(o.position, "Position", 100),
      status: o.status,
      pay_type: "daily",
      rate: num(o.rate, "Rate"),
    };
    if (!EMPLOYEE_POSITIONS.includes(f.position) && f.position !== x?.position)
      bad("Choose Secretary, Installer, or Helper as the position.");
    if (db.emps.some((z) => z.id !== x?.id && z.emp_no === f.emp_no)) bad("That Employee ID already exists.");
    const createsSecretaryAccount = !x && f.position === "Secretary";
    let account = null;
    if (createsSecretaryAccount) {
      const email = str(o.account_email, "Login email", 200).toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) bad("Enter a valid email address.");
      if (db.users.some((existing) => existing.email === email)) bad("That email is already registered.");
      if (!o.account_password || o.account_password.length < 8)
        bad("Login password must be at least 8 characters.");
      account = {
        id: nid(db.users),
        employee_id: employeeId,
        email,
        name: f.name,
        role: "secretary",
        perms: o.perms,
        pw: hash(o.account_password),
        password_input: o.account_password,
        active: f.status === "Active" ? 1 : 0,
      };
    }

    if (x) {
      await commit(
        withLog(
          {
            ...db,
            emps: db.emps.map((z) => (z.id === x.id ? { ...z, ...f } : z)),
            users: db.users.map((account) =>
              account.role === "secretary" && account.employee_id === x.id
                ? { ...account, active: f.status === "Active" ? 1 : 0 }
                : account,
            ),
          },
          user,
          "EMPLOYEE_EDIT",
          `${f.emp_no} ${f.name} (pay details updated)`,
        ),
      );
    } else {
      let next = { ...db, emps: [...db.emps, { id: employeeId, ...f }] };
      if (account) {
        next = withLog(next, user, "STAFF_ADD", `${account.email} (secretary) ${account.perms.join(",")}`);
        next = { ...next, users: [...db.users, account] };
      }
      await commit(
        withLog(next, user, "EMPLOYEE_ADD", `${f.emp_no} ${f.name}${account ? `; login ${account.email}` : ""}`),
      );
    }
    toast(
      x
        ? "Employee saved."
        : account
          ? `Employee ${f.emp_no} and Secretary account added.`
          : `Employee added with ID ${f.emp_no}.`,
      "ok",
    );
  }

  async function backup() {
    if (
      !(await ask(
        "Download a full copy of the database? It contains confidential salary and business data, so keep it somewhere safe.",
        "Download",
      ))
    )
      return;
    setBackupBusy(true);
    try {
      const next = withLog(db, user, "BACKUP_DOWNLOAD");
      await commit(next);
      download(`inventory-backup-${today()}.json`, JSON.stringify({ ...next, session: null }), "application/json");
    } catch (error) {
      toast(`Could not save your changes: ${error.message}`, "error");
    } finally {
      setBackupBusy(false);
    }
  }

  async function restore(e) {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file || restoreBusy) return;
    try {
      const o = JSON.parse(await file.text());
      if (!Array.isArray(o.items) || !Array.isArray(o.users) || !o.users.some((x) => x.role === "owner"))
        bad("That file is not a valid backup.");
      if (!(await ask("Replace ALL current data with this backup? This cannot be undone.", "Restore", true))) return;
      setRestoreBusy(true);
      o.session = { uid: user.id, exp: Date.now() + SESSION_MS };
      if (!o.users.some((x) => x.id === user.id)) o.session = null;
      await commit(withLog(synchronizeSecretaryEmployees(o), o.session ? user : null, "RESTORE", "Backup restored"));
    } catch (er) {
      toast(er.message, "error");
    } finally {
      setRestoreBusy(false);
    }
  }

  const accountFields = (x) => [
    { l: "Full name *", n: "name", v: x.name },
    { l: "Email", n: "email", v: x.email, readOnly: true },
    ...(x.role === "secretary"
      ? [{ l: "Allowed modules", n: "perms", t: "checks", o: Object.entries(PERMS), v: x.perms }]
      : []),
    { l: x ? "New password (blank = keep current)" : "Password (min 8 characters)", n: "password", t: "password" },
    ...(x.role === "owner" ? [] : [{ l: "Account active", n: "active", t: "check", v: x.active }]),
  ];

  const accounts = db.users.filter((x) => x.role === "owner" || x.role === "secretary");
  const secretaryAccounts = accounts.filter((x) => x.role === "secretary");
  const filteredAccounts = accounts.filter((account) =>
    accountStatusFilter === "Active" ? Boolean(account.active) : !account.active,
  );
  const accountsWithAccess = secretaryAccounts.filter(
    (x) => Array.isArray(x.perms) && x.perms.length > 0,
  ).length;
  const filteredEmployees = db.emps.filter(
    (employee) => employee.status === employeeStatusFilter,
  );

  return (
    <>
      <section className="account-section">
        <div className="panel-heading account-heading">
          <div>
            <p className="panel-kicker">Access Management</p>
            <h2>Staff Accounts</h2>
          </div>
          <div className="bar account-tools">
            <button
              className="btn s"
              onClick={backup}
              disabled={backupBusy}
              aria-busy={backupBusy || undefined}
            >
              Download database backup
              {backupBusy && <LoadingSpinner />}
            </button>
            <button
              type="button"
              className="btn s"
              onClick={() => restoreInput.current?.click()}
              disabled={restoreBusy}
              aria-busy={restoreBusy}
            >
              Restore backup
              {restoreBusy && <LoadingSpinner />}
            </button>
            <input ref={restoreInput} type="file" accept=".json" hidden onChange={restore} />
          </div>
        </div>
        <Stats
          items={[
            ["Secretary accounts", secretaryAccounts.length, "i"],
            ["Active secretaries", secretaryAccounts.filter((x) => x.active).length, "i"],
            ["With module access", accountsWithAccess, accountsWithAccess ? "i" : "w"],
          ]}
        />
        <div className="account-list-heading">
          <div>
            <h3>System Account List</h3>
            <span className="mu">
              {filteredAccounts.length} {accountStatusFilter.toLowerCase()} of {accounts.length} total accounts
            </span>
          </div>
          <label className="fl">
            <select
              aria-label="Filter accounts by status"
              value={accountStatusFilter}
              onChange={(event) => setAccountStatusFilter(event.target.value)}
            >
              <option value="Active">Active</option>
              <option value="Disabled">Disabled</option>
            </select>
          </label>
        </div>
        <Table
          className="account-table"
          cols={[{ label: "Name" }, { label: "Role" }, { label: "Module access" }, { label: "Status" }, { label: "" }]}
          rows={filteredAccounts.map((x) => {
            const permissions = (Array.isArray(x.perms) ? x.perms : [])
              .map((permission) => PERMS[permission])
              .filter(Boolean);
            return {
              key: x.id,
              cls: x.active ? undefined : "dim",
              cells: [
                <strong>{x.name}</strong>,
                <Badge k={x.role === "owner" ? "i" : ""}>{x.role}</Badge>,
                x.role === "owner" ? (
                  <Badge k="module-access">Full access</Badge>
                ) : permissions.length ? (
                  <div className="account-permissions">
                    {permissions.map((permission) => <Badge key={permission} k="module-access">{permission}</Badge>)}
                  </div>
                ) : (
                  <span className="mu">No modules assigned</span>
                ),
                <Badge k={x.active ? "ok" : "d"}>{x.active ? "Active" : "Disabled"}</Badge>,
                <button className="btn s sm" onClick={() => setModal({ kind: "acct", row: x })}>
                  Edit access
                </button>,
              ],
            };
          })}
          empty="No Staff Accounts."
        />
      </section>

      <div className="panel-heading employee-records-heading">
        <div>
          <p className="panel-kicker">Payroll</p>
          <h2>Employee Records</h2>
        </div>
      </div>
      <div className="bar">
        <button className="btn" onClick={() => setModal({ kind: "emp", row: null })}>
          + Add employee
        </button>
        <label className="fl">
          <select
            aria-label="Filter employees by status"
            value={employeeStatusFilter}
            onChange={(event) => setEmployeeStatusFilter(event.target.value)}
          >
            <option value="Active">Active</option>
            <option value="Inactive">Inactive</option>
          </select>
        </label>
      </div>
      <Table
        className="employee-table"
        cols={[{ label: "ID" }, { label: "Name" }, { label: "Contact" }, { label: "Position" }, { label: "Status" }, { label: "Rate", n: true }, { label: "" }]}
        rows={filteredEmployees.map((e) => ({
          key: e.id,
          cls: e.status === "Inactive" ? "dim" : undefined,
          ariaLabel: `View attendance history for ${e.name}`,
          onClick: () => setAttendanceEmployee(e),
          onKeyDown: (event) => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              setAttendanceEmployee(e);
            }
          },
          cells: [
            e.emp_no,
            <strong className="employee-row-name">{e.name}</strong>,
            e.contact,
            e.position,
            <Badge k={BK[e.status]}>{e.status}</Badge>,
            P(e.rate),
            <button
              type="button"
              className="btn s sm"
              onClick={(event) => {
                event.stopPropagation();
                setInfoEmployee(e);
              }}
            >
              Info
            </button>,
          ],
        }))}
        empty={`No ${employeeStatusFilter.toLowerCase()} employees.`}
      />

      {modal?.kind === "acct" && (
        <FormDialog
          key={`acct-${modal.row.id}`}
          title={modal.row.role === "owner" ? "Manage Owner Account" : "Manage Secretary Access"}
          fields={accountFields(modal.row)}
          onSubmit={(o) => saveAccount(modal.row, o)}
          onClose={() => setModal(null)}
        />
      )}
      {modal?.kind === "emp" && (
        <EmployeeDialog
          key={`emp-${modal.row?.id ?? "new"}`}
          employee={modal.row}
          onSubmit={(o) => saveEmployee(modal.row, o)}
          onClose={() => setModal(null)}
        />
      )}
      {infoEmployee && (
        <EmployeeInfoDialog
          employee={infoEmployee}
          onClose={() => setInfoEmployee(null)}
          onEdit={(employee) => {
            setInfoEmployee(null);
            setModal({ kind: "emp", row: employee });
          }}
        />
      )}
      {attendanceEmployee && (
        <EmployeeAttendanceDialog
          employee={attendanceEmployee}
          records={Array.isArray(db.attendance) ? db.attendance : []}
          onClose={() => setAttendanceEmployee(null)}
        />
      )}
    </>
  );
}
