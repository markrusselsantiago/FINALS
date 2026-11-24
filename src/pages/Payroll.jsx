import { useEffect, useState } from "react";
import { Badge, FormDialog, Stats, Table } from "../lib/ui.jsx";
import { BK, CO, P, Q, R, bad, exportCsv, nid, now, num, str, sum, today, withLog } from "../lib/core.js";
import { toast } from "../lib/toast.jsx";

const blankForm = () => ({
  employee_id: "",
  period: today().slice(0, 7),
  days: "",
  overtime: "0",
  allowances: "0",
  deductions: "0",
});

export default function Payroll({ db, user, commit, ask }) {
  const [form, setForm] = useState(blankForm);
  const [message, setMessage] = useState("");
  const [per, setPer] = useState(today().slice(0, 7));
  const [all, setAll] = useState(false);
  const [modal, setModal] = useState(null); // { kind: "pay", row }
  const [printBody, setPrintBody] = useState(null);

  // Mirrors the original window.print() on payslip / report, run after the markup is in place.
  useEffect(() => {
    if (printBody) window.print();
  }, [printBody]);

  const activeEmps = db.emps.filter((e) => e.status === "Active");
  const empId = form.employee_id || String(activeEmps[0]?.id ?? "");
  const selected = db.emps.find((x) => x.id == empId);
  const setField = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const hint = !selected
    ? "Add an employee first on the Staff & Employees page."
    : selected.pay_type === "daily"
      ? `Daily rate ${P(selected.rate)} × days worked.`
      : `Monthly salary ${P(selected.rate)} (paid in full for the month).`;

  function compute(e) {
    e.preventDefault();
    try {
      const emp = db.emps.find((x) => x.id == empId);
      if (!emp) bad("Choose an employee.");
      if (!/^\d{4}-\d{2}$/.test(form.period)) bad("Period must be a month (YYYY-MM).");
      const days = num(form.days, "Days worked", 0, emp.pay_type === "daily");
      const ot = num(form.overtime, "Overtime", 0, 0);
      const al = num(form.allowances, "Allowances", 0, 0);
      const de = num(form.deductions, "Deductions", 0, 0);
      if (days > 31) bad("Days worked is too large.");
      const basic = emp.pay_type === "daily" ? R(emp.rate * days) : emp.rate;
      const net = R(basic + ot + al - de);
      if (net < 0) bad("Deductions are larger than total earnings.");
      if (db.runs.some((r) => r.employee_id === emp.id && r.period === form.period))
        bad("Payroll for this employee and month already exists.");

      const run = {
        id: nid(db.runs), employee_id: emp.id, period: form.period, days_worked: days,
        basic_pay: basic, overtime: ot, allowances: al, deductions: de, net_pay: net, at: now(),
      };
      commit(withLog({ ...db, runs: [run, ...db.runs] }, user, "PAYROLL_COMPUTE", `${emp.emp_no} ${form.period} net ${net}`));
      setMessage("");
      toast(`Saved. Net pay ${P(net)}.`, "ok");
      setPer(form.period);
      setAll(false);
    } catch (er) {
      setMessage(er.message);
    }
  }

  const runs = db.runs
    .filter((r) => all || r.period === per)
    .map((r) => {
      const e = db.emps.find((x) => x.id === r.employee_id) || {};
      const ps = db.pays.filter((p) => p.run_id === r.id);
      const paid = R(sum(ps, (p) => p.amount));
      const paid_on = ps.map((p) => p.paid_on).sort().pop() || "";
      return {
        ...r, ...e, id: r.id, paid, paid_on,
        balance: R(r.net_pay - paid),
        status: paid >= r.net_pay ? "Paid" : "Pending",
      };
    })
    .sort((a, b) => b.period.localeCompare(a.period) || a.name.localeCompare(b.name));

  async function deleteRun(r) {
    if (!(await ask("Delete this payroll computation? This cannot be undone.", "Delete", true))) return;
    commit(withLog({ ...db, runs: db.runs.filter((x) => x.id !== r.id) }, user, "PAYROLL_DELETE", "#" + r.id));
    toast("Deleted.", "ok");
  }

  function savePayment(r, o) {
    const amt = o.amount === "" ? r.balance : num(o.amount, "Amount", 0.01);
    if (amt > r.balance) bad(`Amount is more than the balance (${r.balance}).`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(o.paid_on)) bad("Payment date must be a date.");
    const pay = { id: nid(db.pays), run_id: r.id, amount: amt, paid_on: o.paid_on, note: str(o.note, "Note", 200, 0) };
    commit(withLog({ ...db, pays: [...db.pays, pay] }, user, "PAYROLL_PAID", `${r.emp_no} ${r.period} amount ${amt}`));
    toast("Payment recorded.", "ok");
  }

  const payslip = (r) => (
    <div className="slip">
      <h2 className="text-center">{CO.name}</h2>
      <p className="text-center">PAYSLIP — {r.period}</p>
      <table>
        <tbody>
          <tr><td>Employee</td><td><b>{r.name}</b> ({r.emp_no})</td></tr>
          <tr><td>Position</td><td>{r.position}</td></tr>
          <tr>
            <td>Pay basis</td>
            <td>{r.pay_type === "daily" ? `${P(r.rate)} per day × ${Q(r.days_worked)} days` : `${P(r.rate)} monthly`}</td>
          </tr>
          <tr><td>Basic pay</td><td>{P(r.basic_pay)}</td></tr>
          <tr><td>Overtime</td><td>{P(r.overtime)}</td></tr>
          <tr><td>Allowances</td><td>{P(r.allowances)}</td></tr>
          <tr><td>Deductions</td><td>({P(r.deductions)})</td></tr>
          <tr><td><b>NET PAY</b></td><td><b>{P(r.net_pay)}</b></td></tr>
          <tr><td>Status</td><td>{r.status}{r.paid_on ? " on " + r.paid_on : ""}</td></tr>
        </tbody>
      </table>
      <p className="mt-10">Employee signature: ____________________</p>
    </div>
  );

  const report = () => (
    <>
      <h2>{CO.name} — Payroll report</h2>
      <Table
        cols={[{ label: "Month" }, { label: "Employee" }, { label: "Net pay", n: true }, { label: "Paid", n: true }, { label: "Status" }]}
        rows={runs.map((r) => ({ cells: [r.period, r.name, P(r.net_pay), P(r.paid), r.status] }))}
      />
    </>
  );

  return (
    <>
      <div className="np">
        <p className="mu">
          Step 1: <b>compute</b> what each employee should receive. Step 2: <b>record the payment</b> when you actually pay.
          They are stored separately, so you can always see what is owed versus what was paid.
        </p>
        <div className="card mb-4">
          <h2>Compute payroll</h2>
          {message && <div className="msg">{message}</div>}
          <form onSubmit={compute}>
            <div className="fg">
              <label className="fl">
                Employee
                <select value={empId} onChange={setField("employee_id")}>
                  {activeEmps.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.emp_no} — {e.name}
                    </option>
                  ))}
                  {!activeEmps.length && <option value="">No active employees</option>}
                </select>
              </label>
              <label className="fl">
                Month
                <input type="month" value={form.period} onChange={setField("period")} />
              </label>
              <label className="fl">
                Days worked
                <input type="number" min="0" max="31" step="0.5" value={form.days} onChange={setField("days")} />
              </label>
              <label className="fl">
                Overtime pay (₱)
                <input type="number" min="0" step="0.01" value={form.overtime} onChange={setField("overtime")} />
              </label>
              <label className="fl">
                Allowances (₱)
                <input type="number" min="0" step="0.01" value={form.allowances} onChange={setField("allowances")} />
              </label>
              <label className="fl">
                Deductions (₱)
                <input type="number" min="0" step="0.01" value={form.deductions} onChange={setField("deductions")} />
              </label>
            </div>
            <p className="mu">{hint}</p>
            <button className="btn">Compute &amp; save</button>
          </form>
        </div>

        <div className="bar">
          <label className="fl">
            Month
            <input
              type="month"
              value={per}
              onChange={(e) => {
                setPer(e.target.value);
                setAll(false);
              }}
            />
          </label>
          <button className="btn s" onClick={() => setAll(true)}>
            All months
          </button>
          <button
            className="btn s"
            onClick={() =>
              exportCsv("payroll.csv", [
                ["Month", "Employee ID", "Name", "Position", "Days worked", "Basic", "Overtime", "Allowances", "Deductions", "Net pay", "Paid", "Status", "Date paid"],
                ...runs.map((r) => [r.period, r.emp_no, r.name, r.position, r.days_worked, r.basic_pay, r.overtime, r.allowances, r.deductions, r.net_pay, r.paid, r.status, r.paid_on]),
              ])
            }
          >
            Export CSV
          </button>
          <button className="btn s" onClick={() => setPrintBody({ node: report() })}>
            Print report
          </button>
        </div>

        <Stats
          items={[
            ["Records shown", runs.length],
            ["Total net pay (owed)", P(sum(runs, (r) => r.net_pay))],
            ["Total paid", P(sum(runs, (r) => r.paid))],
            ["Balance to pay", P(sum(runs, (r) => r.balance)), "w"],
          ]}
        />

        <Table
          cols={[
            { label: "Month" }, { label: "Employee" }, { label: "Basic", n: true }, { label: "OT", n: true },
            { label: "Allow.", n: true }, { label: "Deduct.", n: true }, { label: "Net pay", n: true },
            { label: "Paid", n: true }, { label: "Status" }, { label: "Date paid" }, { label: "" },
          ]}
          rows={runs.map((r) => ({
            key: r.id,
            cells: [
              r.period,
              <>
                {r.name} <span className="mu">{r.emp_no}</span>
              </>,
              P(r.basic_pay),
              P(r.overtime),
              P(r.allowances),
              P(r.deductions),
              <b>{P(r.net_pay)}</b>,
              P(r.paid),
              <Badge k={BK[r.status]}>{r.status}</Badge>,
              r.paid_on || "—",
              <div className="row">
                {r.status === "Pending" && (
                  <button className="btn sm" onClick={() => setModal({ kind: "pay", row: r })}>
                    Pay
                  </button>
                )}
                <button className="btn s sm" onClick={() => setPrintBody({ node: payslip(r) })}>
                  Payslip
                </button>
                {r.paid === 0 && (
                  <button className="btn s sm" onClick={() => deleteRun(r)}>
                    Delete
                  </button>
                )}
              </div>,
            ],
          }))}
          empty='No payroll records for this month yet. Use "Compute payroll" above.'
        />
      </div>

      <div className="po" id="slip">
        {printBody?.node}
      </div>

      {modal?.kind === "pay" && (
        <FormDialog
          key={modal.row.id}
          title="Record payment"
          info={<p className="mu">{`${modal.row.name} · ${modal.row.period} · balance ${P(modal.row.balance)}`}</p>}
          okLabel="Record payment"
          fields={[
            { l: "Amount (₱)", n: "amount", t: "number", v: modal.row.balance, min: 0, step: "0.01" },
            { l: "Date paid", n: "paid_on", t: "date", v: today() },
            { l: "Note", n: "note", maxLength: 200 },
          ]}
          onSubmit={(o) => savePayment(modal.row, o)}
          onClose={() => setModal(null)}
        />
      )}
    </>
  );
}
