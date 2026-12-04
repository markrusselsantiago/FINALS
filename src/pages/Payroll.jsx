import { useEffect, useRef, useState } from "react";
import { CalendarDays } from "lucide-react";
import { Badge, FormDialog, Stats, Table } from "../lib/ui.jsx";
import { BK, CO, P, Q, R, bad, exportCsv, nid, now, num, str, sum, today, withLog } from "../lib/core.js";
import { toast } from "../lib/toast.jsx";

function currentWeekPeriod(date = new Date()) {
  const thursday = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate() + 1));
  thursday.setUTCDate(thursday.getUTCDate() + 4 - (thursday.getUTCDay() || 7));
  const year = thursday.getUTCFullYear();
  const yearStart = new Date(Date.UTC(year, 0, 1));
  const week = Math.ceil((((thursday - yearStart) / 86400000) + 1) / 7);
  return `${year}-SW${String(week).padStart(2, "0")}`;
}

function weekInputValue(period) {
  const match = /^(\d{4})-SW(\d{2})$/.exec(period);
  return match ? `${match[1]}-W${match[2]}` : period;
}

function weekPeriodFromInput(value) {
  const match = /^(\d{4})-W(\d{2})$/.exec(value);
  return match ? `${match[1]}-SW${match[2]}` : value;
}

function displayPeriod(period) {
  const weekMatch = /^(\d{4})-(?:SW|W)(\d{2})$/.exec(period);
  if (weekMatch) {
    const start = weekStartDate(period);
    const endDate = new Date(`${start}T00:00:00Z`);
    endDate.setUTCDate(endDate.getUTCDate() + 6);
    const end = endDate.toISOString().slice(0, 10);
    const [startYear, startMonth, startDay] = start.split("-").map(Number);
    const [endYear, endMonth, endDay] = end.split("-").map(Number);
    const startMonthName = new Date(Date.UTC(startYear, startMonth - 1, startDay))
      .toLocaleDateString("en", { month: "long", timeZone: "UTC" });
    const endMonthName = new Date(Date.UTC(endYear, endMonth - 1, endDay))
      .toLocaleDateString("en", { month: "long", timeZone: "UTC" });
    if (startYear === endYear && startMonth === endMonth)
      return `${startMonthName} ${startDay}-${endDay}, ${endYear}`;
    if (startYear === endYear)
      return `${startMonthName} ${startDay}-${endMonthName} ${endDay}, ${endYear}`;
    return `${startMonthName} ${startDay}, ${startYear}-${endMonthName} ${endDay}, ${endYear}`;
  }
  const monthMatch = /^(\d{4})-(\d{2})$/.exec(period);
  if (monthMatch)
    return new Date(Number(monthMatch[1]), Number(monthMatch[2]) - 1, 1).toLocaleDateString("en", {
      month: "long",
      year: "numeric",
    }) + " (Legacy)";
  return period;
}

function periodSortKey(period) {
  if (/^\d{4}-(?:SW|W)\d{2}$/.test(period)) return weekStartDate(period);
  const monthMatch = /^(\d{4})-(\d{2})$/.exec(period);
  return monthMatch ? `${monthMatch[1]}-${monthMatch[2]}-01` : period;
}

function weekStartDate(period) {
  const match = /^(\d{4})-(SW|W)(\d{2})$/.exec(period);
  if (!match) return "";
  const jan4 = new Date(Date.UTC(Number(match[1]), 0, 4));
  const mondayOffset = (jan4.getUTCDay() + 6) % 7;
  const monday = new Date(Date.UTC(Number(match[1]), 0, 4 - mondayOffset + (Number(match[3]) - 1) * 7));
  if (match[2] === "SW") monday.setUTCDate(monday.getUTCDate() - 1);
  return monday.toISOString().slice(0, 10);
}

function attendanceSummary(records, employeeId, period) {
  const start = weekStartDate(period);
  if (!start) return { days: 0, present: 0, halfDays: 0, absent: 0, deductions: 0 };
  const endDate = new Date(`${start}T00:00:00Z`);
  endDate.setUTCDate(endDate.getUTCDate() + 6);
  const end = endDate.toISOString().slice(0, 10);
  const byDate = new Map();
  (Array.isArray(records) ? records : [])
    .filter((record) => record.employee_id === employeeId && record.date >= start && record.date <= end)
    .forEach((record) => byDate.set(record.date, record));
  const recordsInPeriod = [...byDate.values()];
  const present = recordsInPeriod.filter((record) => record.status === "present").length;
  const halfDays = recordsInPeriod.filter((record) => record.status === "half_day").length;
  const absent = recordsInPeriod.filter((record) => record.status === "absent").length;
  const deductions = R(recordsInPeriod.reduce((total, record) => total + (Number(record.deduction) || 0), 0));
  return { days: present + halfDays * 0.5, present, halfDays, absent, deductions };
}

function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

function employeeDisplayName(employee) {
  const parts = String(employee?.name ?? "").trim().split(/\s+/).filter(Boolean);
  return [employee?.first_name ?? parts[0], employee?.last_name ?? (parts.length > 1 ? parts[parts.length - 1] : "")]
    .filter(Boolean)
    .join(" ");
}

function AttendanceHistoryDialog({ employee, records, onClose }) {
  const ref = useRef(null);
  const history = records
    .filter((record) => record.employee_id === employee.id)
    .sort((a, b) => b.date.localeCompare(a.date));
  const totals = history.reduce(
    (counts, record) => {
      if (record.status === "present") {
        counts.present += 1;
        counts.days += 1;
      } else if (record.status === "half_day") {
        counts.halfDays += 1;
        counts.days += 0.5;
      } else if (record.status === "absent") {
        counts.absent += 1;
      }
      return counts;
    },
    { present: 0, halfDays: 0, absent: 0, days: 0 },
  );

  useEffect(() => {
    ref.current?.showModal();
  }, []);

  return (
    <dialog ref={ref} className="attendance-history-dialog" onClose={onClose}>
      <div className="attendance-history-heading">
        <div>
          <h2>{employee.name}</h2>
          <p className="mu">{employee.emp_no} · {employee.position}</p>
        </div>
        <button type="button" className="btn s sm" onClick={onClose}>Close</button>
      </div>
      <Stats
        items={[
          ["Recorded days", history.length],
          ["Present", totals.present, "i"],
          ["Half-day", totals.halfDays, "w"],
          ["Absent", totals.absent],
          ["Paid day equivalent", Q(totals.days)],
        ]}
      />
      <Table
        className="attendance-history-table"
        cols={[{ label: "Date" }, { label: "Attendance" }, { label: "Payroll credit", n: true }]}
        rows={history.map((record) => ({
          key: record.id,
          cells: [
            record.date,
            <Badge k={record.status === "present" ? "ok" : record.status === "half_day" ? "w" : ""}>
              {record.status === "half_day" ? "Half-day" : record.status}
            </Badge>,
            record.status === "present" ? "1 day" : record.status === "half_day" ? "0.5 day" : "0 days",
          ],
        }))}
        empty="No attendance records for this employee."
      />
    </dialog>
  );
}

export default function Payroll({ db, user, commit, ask }) {
  const [attendanceMessage, setAttendanceMessage] = useState("");
  const [per, setPer] = useState(currentWeekPeriod());
  const [all, setAll] = useState(false);
  const [modal, setModal] = useState(null); // { kind: "pay", row }
  const [printBody, setPrintBody] = useState(null);
  const [attendanceDate, setAttendanceDate] = useState(today());
  const [attendanceStatuses, setAttendanceStatuses] = useState({});
  const [attendanceDeductions, setAttendanceDeductions] = useState({});
  const [attendanceEmployee, setAttendanceEmployee] = useState(null);

  // Mirrors the original window.print() on payslip / report, run after the markup is in place.
  useEffect(() => {
    if (printBody) window.print();
  }, [printBody]);

  const attendanceRecords = Array.isArray(db.attendance) ? db.attendance : [];
  const attendanceRoster = db.emps.filter(
    (employee) =>
      employee.status === "Active" ||
      attendanceRecords.some((record) => record.employee_id === employee.id && record.date === attendanceDate),
  );
  useEffect(() => {
    const savedStatuses = {};
    const savedDeductions = {};
    attendanceRecords
      .filter((record) => record.date === attendanceDate)
      .forEach((record) => {
        savedStatuses[String(record.employee_id)] = record.status;
        savedDeductions[String(record.employee_id)] = record.deduction == null ? "" : String(record.deduction);
      });
    setAttendanceStatuses(savedStatuses);
    setAttendanceDeductions(savedDeductions);
  }, [attendanceDate, db.attendance]);

  const attendanceCounts = attendanceRoster.reduce(
    (counts, employee) => {
      const status = attendanceStatuses[String(employee.id)];
      if (status === "present") counts.present += 1;
      else if (status === "half_day") counts.halfDays += 1;
      else if (status === "absent") counts.absent += 1;
      else counts.unmarked += 1;
      return counts;
    },
    { present: 0, halfDays: 0, absent: 0, unmarked: 0 },
  );

  function saveAttendance(event) {
    event.preventDefault();
    try {
      if (!validDate(attendanceDate)) bad("Choose a valid attendance date.");
      if (attendanceDate > today()) bad("Attendance cannot be recorded for a future date.");
      if (!attendanceRoster.length) bad("There are no employees to record attendance for.");
      if (attendanceRoster.some((employee) => !attendanceStatuses[String(employee.id)]))
        bad("Select an attendance status for every employee before saving.");

      let updatedAttendance = [...attendanceRecords];
      attendanceRoster.forEach((employee) => {
        const existingIndex = updatedAttendance.findIndex(
          (record) => record.employee_id === employee.id && record.date === attendanceDate,
        );
        const nextRecord = {
          ...(existingIndex >= 0 ? updatedAttendance[existingIndex] : { id: nid(updatedAttendance) }),
          employee_id: employee.id,
          date: attendanceDate,
          status: attendanceStatuses[String(employee.id)],
          deduction: ["present", "half_day"].includes(attendanceStatuses[String(employee.id)])
            ? num(attendanceDeductions[String(employee.id)] ?? "", "Attendance deduction", 0, 0)
            : 0,
          updated_at: now(),
        };
        if (existingIndex >= 0) updatedAttendance[existingIndex] = nextRecord;
        else updatedAttendance.push(nextRecord);
      });

      const period = currentWeekPeriod(new Date(`${attendanceDate}T00:00:00`));
      const nextRuns = [...db.runs];
      db.emps.forEach((employee) => {
        const attendance = attendanceSummary(updatedAttendance, employee.id, period);
        const runIndex = nextRuns.findIndex(
          (run) => run.employee_id === employee.id && run.period === period,
        );
        if (!attendance.days) {
          if (runIndex >= 0) {
            const existing = nextRuns[runIndex];
            const paid = sum(db.pays.filter((payment) => payment.run_id === existing.id), (payment) => payment.amount);
            if (paid > 0)
              bad(`${employee.name}'s attendance cannot reduce payroll below the amount already paid.`);
            nextRuns.splice(runIndex, 1);
          }
          return;
        }

        const existing = runIndex >= 0 ? nextRuns[runIndex] : null;
        const overtime = existing?.overtime ?? 0;
        const allowances = existing?.allowances ?? 0;
        const otherDeductions = R((existing?.deductions ?? 0) - (existing?.attendance_deductions ?? 0));
        const deductions = R(otherDeductions + attendance.deductions);
        const basic = R(employee.rate * attendance.days);
        const net = R(basic + overtime + allowances - deductions);
        if (net < 0) bad(`${employee.name}'s deductions exceed the recalculated earnings.`);
        if (existing) {
          const paid = sum(db.pays.filter((payment) => payment.run_id === existing.id), (payment) => payment.amount);
          if (paid > net)
            bad(`${employee.name}'s attendance cannot reduce payroll below the amount already paid.`);
          nextRuns[runIndex] = {
            ...existing,
            pay_type: "daily",
            rate: employee.rate,
            days_worked: attendance.days,
            attendance_days: attendance.days,
            present_days: attendance.present,
            half_days: attendance.halfDays,
            basic_pay: basic,
            deductions,
            attendance_deductions: attendance.deductions,
            net_pay: net,
            updated_at: now(),
          };
        } else {
          nextRuns.unshift({
            id: nid(nextRuns),
            employee_id: employee.id,
            period,
            pay_type: "daily",
            rate: employee.rate,
            days_worked: attendance.days,
            attendance_days: attendance.days,
            present_days: attendance.present,
            half_days: attendance.halfDays,
            basic_pay: basic,
            overtime: 0,
            allowances: 0,
            deductions,
            attendance_deductions: attendance.deductions,
            net_pay: net,
            at: now(),
          });
        }
      });
      commit(
        withLog(
          { ...db, attendance: updatedAttendance, runs: nextRuns },
          user,
          "ATTENDANCE_SAVE",
          `${attendanceDate} (${attendanceRoster.length} employees; payroll ${displayPeriod(period)} recalculated)`,
        ),
      );
      setPer(period);
      setAll(false);
      toast(`Attendance saved. Payroll automatically recalculated for ${displayPeriod(period)}.`, "ok");
      setAttendanceMessage("");
    } catch (error) {
      setAttendanceMessage(error.message);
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
        ...e, ...r, id: r.id, paid, paid_on,
        balance: R(r.net_pay - paid),
        status: paid >= r.net_pay ? "Paid" : "Pending",
      };
    })
    .sort((a, b) => periodSortKey(b.period).localeCompare(periodSortKey(a.period)) || a.name.localeCompare(b.name));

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
    commit(withLog({ ...db, pays: [...db.pays, pay] }, user, "PAYROLL_PAID", `${r.emp_no} ${displayPeriod(r.period)} amount ${amt}`));
    toast("Payment recorded.", "ok");
  }

  const payslip = (r) => (
    <div className="slip">
      <h2 className="text-center">{CO.name}</h2>
      <p className="text-center">PAYSLIP — {displayPeriod(r.period)}</p>
      <table>
        <tbody>
          <tr><td>Employee</td><td><b>{r.name}</b> ({r.emp_no})</td></tr>
          <tr><td>Position</td><td>{r.position}</td></tr>
          <tr>
            <td>Pay basis</td>
            <td>
              {r.rate == null
                ? "Historical rate unavailable"
                : `${P(r.rate)} per day × ${r.days_worked == null ? "?" : Q(r.days_worked)} attendance days`}
            </td>
          </tr>
          {r.present_days != null && (
            <tr><td>Attendance</td><td>{r.present_days} present · {r.half_days} half-days</td></tr>
          )}
          <tr><td>Basic pay</td><td>{P(r.basic_pay)}</td></tr>
          <tr><td>Overtime</td><td>{P(r.overtime)}</td></tr>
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
        cols={[{ label: "Pay period" }, { label: "Employee" }, { label: "Days", n: true }, { label: "Net pay", n: true }, { label: "Status" }]}
        rows={runs.map((r) => ({ cells: [displayPeriod(r.period), r.name, r.days_worked == null ? "—" : Q(r.days_worked), P(r.net_pay), r.status] }))}
      />
    </>
  );

  return (
    <>
      <div className="np">
        <section className="card attendance-panel">
          <div className="attendance-heading">
            <div>
              <h2>Daily Attendance</h2>
            </div>
            <label className="fl attendance-date">
              Attendance date
              <input
                type="date"
                max={today()}
                value={attendanceDate}
                onChange={(event) => {
                  setAttendanceDate(event.target.value);
                  setAttendanceMessage("");
                }}
              />
            </label>
          </div>
          {attendanceMessage && <div className="msg">{attendanceMessage}</div>}
          <Stats
            items={[
              ["Present", attendanceCounts.present, "i"],
              ["Half-day", attendanceCounts.halfDays, "w"],
              ["Absent", attendanceCounts.absent],
              ["Not marked", attendanceCounts.unmarked, attendanceCounts.unmarked ? "w" : "i"],
            ]}
          />
          <form onSubmit={saveAttendance}>
            <Table
              className="attendance-table"
              cols={[{ label: "Employee ID" }, { label: "Employee" }, { label: "Position" }, { label: "Daily rate", n: true }, { label: "Attendance" }, { label: "Deduction (₱)", n: true }]}
              rows={attendanceRoster.map((employee) => ({
                key: employee.id,
                cells: [
                  employee.emp_no,
                  <>
                    <button
                      type="button"
                      className="attendance-employee-link"
                      onClick={() => setAttendanceEmployee(employee)}
                    >
                      {employee.name}
                    </button>
                  </>,
                  employee.position,
                  P(employee.rate),
                  <select
                    aria-label={`Attendance for ${employee.name}`}
                    value={attendanceStatuses[String(employee.id)] ?? ""}
                    onChange={(event) =>
                      setAttendanceStatuses((previous) => ({
                        ...previous,
                        [String(employee.id)]: event.target.value,
                      }))
                    }
                  >
                    <option value="">Select status</option>
                    <option value="present">Present</option>
                    <option value="half_day">Half-day</option>
                    <option value="absent">Absent</option>
                  </select>,
                  <input
                    aria-label={`Attendance deduction for ${employee.name}`}
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="0.00"
                    disabled={!["present", "half_day"].includes(attendanceStatuses[String(employee.id)])}
                    value={attendanceDeductions[String(employee.id)] ?? ""}
                    onChange={(event) =>
                      setAttendanceDeductions((previous) => ({
                        ...previous,
                        [String(employee.id)]: event.target.value,
                      }))
                    }
                  />,
                ],
              }))}
              empty="No active employees to mark."
            />
            <div className="attendance-actions">
              <span className="mu">Present = 1 day · Half-day = 0.5 day · Absent = 0 days</span>
              <button
                className="btn"
                disabled={!attendanceRoster.length || attendanceCounts.unmarked > 0}
              >
                Save attendance
              </button>
            </div>
          </form>
        </section>

        <h2>Weekly Payroll</h2>
        <div className="bar">
          <label className="fl">
            Payroll week
            <span className="payroll-week-picker">
              <span>{displayPeriod(per)}</span>
              <CalendarDays aria-hidden="true" size={18} />
              <input
                type="week"
                aria-label="Choose payroll week"
                value={weekInputValue(per)}
                onChange={(e) => {
                  setPer(weekPeriodFromInput(e.target.value));
                  setAll(false);
                }}
              />
            </span>
          </label>
          <button className="btn s" onClick={() => setAll(true)}>
            All weeks
          </button>
          <button
            className="btn s"
            onClick={() =>
              exportCsv("payroll.csv", [
                ["Pay period", "Employee ID", "Name", "Position", "Attendance days", "Present days", "Half-days", "Basic", "Overtime", "Deductions", "Net pay", "Status", "Date paid"],
                ...runs.map((r) => [displayPeriod(r.period), r.emp_no, r.name, r.position, r.days_worked, r.present_days ?? "", r.half_days ?? "", r.basic_pay, r.overtime, r.deductions, r.net_pay, r.status, r.paid_on]),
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
            ["Balance to pay", P(sum(runs, (r) => r.balance)), "w"],
          ]}
        />

        <Table
          className="payroll-table"
          cols={[
            { label: "Pay period", nowrap: true },
            { label: "Employee", nowrap: true },
            { label: "Days", n: true, nowrap: true },
            { label: "Basic pay", n: true, nowrap: true },
            { label: "OT", n: true, nowrap: true },
            { label: "Deduct.", n: true, nowrap: true },
            { label: "Net pay", n: true, nowrap: true },
            { label: "Status", nowrap: true },
            { label: "Date paid", nowrap: true },
            { label: "", nowrap: true },
          ]}
          rows={runs.map((r) => ({
            key: r.id,
            cells: [
              displayPeriod(r.period),
              <>
                <button
                  type="button"
                  className="attendance-employee-link"
                  style={{ color: "#000" }}
                  onClick={() => setAttendanceEmployee(db.emps.find((employee) => employee.id === r.employee_id))}
                >
                  {employeeDisplayName(r)}
                </button>{" "}
              </>,
              r.days_worked == null ? "—" : Q(r.days_worked),
              P(r.basic_pay),
              P(r.overtime),
              P(r.deductions),
              <b>{P(r.net_pay)}</b>,
              <Badge k={BK[r.status]}>{r.status}</Badge>,
              r.paid_on || "—",
              <div className="row payroll-actions">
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
          empty="No Payroll Records."
        />
      </div>

      <div className="po" id="slip">
        {printBody?.node}
      </div>

      {modal?.kind === "pay" && (
        <FormDialog
          key={modal.row.id}
          title="Record payment"
          info={
            <div className="mu pay-dialog-summary">
              <p>{`${modal.row.name} · ${displayPeriod(modal.row.period)}`}</p>
              <p>{`Attendance deductions: ${P(modal.row.attendance_deductions ?? 0)} · Total deductions: ${P(modal.row.deductions)}`}</p>
              <p>{`Balance to pay: ${P(modal.row.balance)}`}</p>
            </div>
          }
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
      {attendanceEmployee && (
        <AttendanceHistoryDialog
          employee={attendanceEmployee}
          records={attendanceRecords}
          onClose={() => setAttendanceEmployee(null)}
        />
      )}
    </>
  );
}
