import { useEffect, useRef } from "react";
import { Badge, Stats, Table } from "./ui.jsx";
import { Q } from "./core.js";

export default function EmployeeAttendanceDialog({ employee, records, onClose }) {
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
