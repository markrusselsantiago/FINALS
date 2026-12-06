import { useEffect, useMemo, useRef, useState } from "react";
import { Table } from "../lib/ui.jsx";
import { PERMS } from "../lib/core.js";

const ACTION_GROUPS = {
  Stock: ["STOCK_IN", "STOCK_OUT"],
  Item: ["ITEM_ADD", "ITEM_EDIT", "ITEM_ARCHIVE", "ITEM_RESTORE"],
  Payroll: ["PAYROLL_DELETE", "PAYROLL_PAID"],
  Attendance: ["ATTENDANCE_SAVE"],
  Employee: ["EMPLOYEE_ADD", "EMPLOYEE_EDIT"],
  "Staff account": ["STAFF_ADD", "STAFF_EDIT"],
  "Customer inquiries": ["INQUIRY_UPDATE"],
  "Sign in / out": ["LOGIN", "LOGOUT"],
  "Backup / restore": ["BACKUP_DOWNLOAD", "RESTORE"],
  System: ["SEED"],
};

const ACTION_LABELS = {
  STOCK_IN: "Stock In",
  STOCK_OUT: "Stock Out",
  ITEM_ADD: "Item Added",
  ITEM_EDIT: "Item Edited",
  ITEM_ARCHIVE: "Item Archived",
  ITEM_RESTORE: "Item Restored",
  PAYROLL_DELETE: "Payroll Deleted",
  PAYROLL_PAID: "Payroll Payment",
  ATTENDANCE_SAVE: "Attendance Saved",
  EMPLOYEE_ADD: "Employee Added",
  EMPLOYEE_EDIT: "Employee Edited",
  STAFF_ADD: "Staff Account Added",
  STAFF_EDIT: "Staff Account Edited",
  INQUIRY_UPDATE: "Inquiry Updated",
  LOGIN: "Sign In",
  LOGOUT: "Sign Out",
  BACKUP_DOWNLOAD: "Backup Downloaded",
  RESTORE: "Backup Restored",
  SEED: "Demo Data Reset",
};

function formatActivityDetail(activity) {
  const detail = String(activity.detail ?? "").trim();

  if (activity.action === "PAYROLL_PAID") {
    const match = /^(\S+)\s+(.+?)\s+amount\s+(.+)$/.exec(detail);
    if (match) {
      const period = match[2]
        .replace(/\b(January|February|March|April|May|June|July|August|September|October|November|December)\b/g, (month) => month.slice(0, 3))
        .replace(/, \d{4}$/, "");
      return `${match[1]} · ${period} · ${match[3]}`;
    }
  }

  if (activity.action === "ATTENDANCE_SAVE") {
    const match = /^(\d{4}-\d{2}-\d{2}) \((\d+) employees;/.exec(detail);
    if (match) return `${match[1]} · ${match[2]} Employees`;
  }

  if (activity.action === "EMPLOYEE_EDIT") {
    const match = /^(\S+)\s+(.+?) \(pay details updated\)$/.exec(detail);
    if (match) return `${match[1]} · ${match[2]}`;
  }

  if (activity.action === "EMPLOYEE_ADD") {
    const match = /^(\S+)\s+(.+?)(?:; login (\S+))?$/.exec(detail);
    if (match) return [match[1], match[2], match[3] && `Login: ${match[3]}`].filter(Boolean).join(" · ");
  }

  if (activity.action === "STAFF_EDIT") {
    const match = /^(\S+)\s+role=(\S+)\s+active=(true|false)$/.exec(detail);
    if (match) {
      const role = match[2] === "secretary" ? "Secretary" : match[2];
      return `${match[1]} · ${role} · ${match[3] === "true" ? "Active" : "Disabled"}`;
    }
  }

  if (activity.action === "STAFF_ADD") {
    const match = /^(\S+)\s+\(([^)]+)\)(?:\s+(.+))?$/.exec(detail);
    if (match) {
      const role = match[2] === "secretary" ? "Secretary" : match[2];
      const access = match[3]
        ?.split(",")
        .map((permission) => PERMS[permission] || permission)
        .join(", ");
      return [match[1], role, access && `Access: ${access}`].filter(Boolean).join(" · ");
    }
  }

  return detail || "—";
}

function summarizeActivityDetail(activity) {
  const detail = formatActivityDetail(activity);
  const maxLength = 72;
  return detail.length > maxLength ? `${detail.slice(0, maxLength - 1).trimEnd()}…` : detail;
}

export default function ActivityLog({ db }) {
  const [search, setSearch] = useState("");
  const [actionGroup, setActionGroup] = useState("");
  const [specificAction, setSpecificAction] = useState("");
  const [who, setWho] = useState("");
  const [selectedActivity, setSelectedActivity] = useState(null);
  const detailDialogRef = useRef(null);
  const groupActions = actionGroup ? ACTION_GROUPS[actionGroup] : [];
  useEffect(() => {
    if (selectedActivity) detailDialogRef.current?.showModal();
  }, [selectedActivity]);

  const userRoles = useMemo(
    () => new Map((db.users || []).map((user) => [user.name, user.role])),
    [db.users],
  );
  const activities = useMemo(() => {
    const query = search.trim().toLowerCase();
    return (db.act || []).filter(
      (activity) =>
        (!query || String(activity.detail || "").toLowerCase().includes(query)) &&
        (!actionGroup || groupActions.includes(activity.action)) &&
        (!specificAction || activity.action === specificAction) &&
        (!who || userRoles.get(activity.user) === who),
    );
  }, [db.act, search, actionGroup, groupActions, specificAction, userRoles, who]);

  return (
    <>
      <div className="bar activity-filter-bar">
        <label className="fl g search-field">
          Search details
          <input
            type="search"
            placeholder="Search activity details"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
        <div className="activity-action-filters">
          <label className="fl activity-action-filter">
            Action
            <select
              value={actionGroup}
              onChange={(event) => {
                setActionGroup(event.target.value);
                setSpecificAction("");
              }}
            >
              <option value="">All actions</option>
              {Object.keys(ACTION_GROUPS).map((group) => (
                <option key={group} value={group}>{group}</option>
              ))}
            </select>
          </label>
          <select
            aria-label="Specific action"
            className="activity-subaction-filter"
            disabled={!actionGroup}
            value={specificAction}
            onChange={(event) => setSpecificAction(event.target.value)}
          >
            <option value="">All</option>
            {groupActions.map((action) => (
              <option key={action} value={action}>{ACTION_LABELS[action]}</option>
            ))}
          </select>
        </div>
        <label className="fl activity-who-filter">
          Who
          <select value={who} onChange={(event) => setWho(event.target.value)}>
            <option value="">All users</option>
            <option value="owner">Owner</option>
            <option value="secretary">Secretary</option>
          </select>
        </label>
      </div>
      <Table
        className="activity-log-table"
        cols={[
          { label: "When" },
          { label: "Who" },
          { label: "Action" },
          { label: "Details" },
        ]}
        rows={activities.map((activity, index) => ({
          key: `${activity.at}-${index}`,
          ariaLabel: `View full details for ${ACTION_LABELS[activity.action] || activity.action} by ${activity.user}, ${activity.at}`,
          onClick: () => setSelectedActivity(activity),
          onKeyDown: (event) => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              setSelectedActivity(activity);
            }
          },
          cells: [
            activity.at,
            activity.user,
            <b>{activity.action}</b>,
            <span className="activity-detail-summary">
              {summarizeActivityDetail(activity)}
            </span>,
          ],
        }))}
        empty={search || actionGroup || specificAction || who ? "No activities match these filters." : "No activity yet."}
      />
      {selectedActivity && (
        <dialog
          ref={detailDialogRef}
          className="activity-detail-dialog"
          onClose={() => setSelectedActivity(null)}
        >
          <h2>Activity details</h2>
          <p className="mu">
            {ACTION_LABELS[selectedActivity.action] || selectedActivity.action} ·{" "}
            {selectedActivity.user} · {selectedActivity.at}
          </p>
          <div className="activity-detail-content">
            {String(selectedActivity.detail ?? "").trim() || "No details recorded."}
          </div>
          <div className="act">
            <button type="button" className="btn s" onClick={() => detailDialogRef.current?.close()}>
              Close
            </button>
          </div>
        </dialog>
      )}
    </>
  );
}
