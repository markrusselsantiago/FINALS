import { getPool } from "../config/database.js";
import { hashPassword } from "./authService.js";

const number = (value) => value == null ? value : Number(value);
const hasPermission = (user, permission) => user.role === "owner" || user.perms.includes(permission);
const categories = new Set(["Aluminum", "Glass", "Accessories", "Others"]);
const movementTypes = new Set(["in", "out"]);
const attendanceStatuses = new Set(["present", "half_day", "absent"]);
const inquiryStatuses = new Set(["New", "Contacted", "Quoted", "Completed"]);
const inquiryTypes = new Set(["inquiry", "quotation"]);

function assert(condition, message) {
  if (!condition) {
    const error = new Error(message);
    error.statusCode = 400;
    throw error;
  }
}

function list(data, key, maximum = 10000) {
  const value = data[key];
  assert(Array.isArray(value) && value.length <= maximum, `${key} must be an array with at most ${maximum} records.`);
  const ids = new Set();
  for (const row of value) {
    assert(row && Number.isSafeInteger(Number(row.id)) && Number(row.id) > 0, `${key} contains an invalid id.`);
    const id = Number(row.id);
    assert(!ids.has(id), `${key} contains duplicate id ${id}.`);
    ids.add(id);
  }
  return value;
}

function text(value, field, maximum, required = true) {
  assert(typeof value === "string" && value.length <= maximum, `${field} must be text with at most ${maximum} characters.`);
  assert(!required || value.trim().length > 0, `${field} is required.`);
  return value.trim();
}

function amount(value, field, minimum = 0) {
  const numberValue = Number(value);
  assert(Number.isFinite(numberValue) && numberValue >= minimum, `${field} must be a number of at least ${minimum}.`);
  return numberValue;
}

function validDate(value, field) {
  assert(typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value), `${field} must be a valid date.`);
}

function validateMovements(movements, itemIds) {
  for (const movement of movements) {
    assert(movementTypes.has(movement.type), "Stock movement type is invalid.");
    amount(movement.quantity, "Movement quantity", Number.EPSILON);
    text(movement.unit, "Movement unit", 24);
    text(movement.reason, "Movement reason", 160);
    text(movement.user, "Movement user", 100);
    validDate(movement.at, "Movement date");
    if (itemIds && movement.item_id != null) {
      assert(itemIds.has(Number(movement.item_id)) || movement.item_snapshot, "A movement for a deleted item must include its item snapshot.");
    }
  }
}

function validateMovementSnapshots(data) {
  if (data.txSnapshots === undefined) return [];
  const snapshots = list(data, "txSnapshots", 50000);
  for (const movement of snapshots) {
    assert(
      movement.item_snapshot && typeof movement.item_snapshot === "object" && !Array.isArray(movement.item_snapshot),
      "A stock movement snapshot is invalid.",
    );
  }
  return snapshots;
}

function validateData(data, user) {
  assert(data && typeof data === "object" && !Array.isArray(data), "Request must include application data.");
  validateMovementSnapshots(data);
  if (user.role === "owner" || hasPermission(user, "inventory") || hasPermission(user, "transactions")) {
    const items = list(data, "items", 20000);
    const itemIds = new Set(items.map((item) => Number(item.id)));
    const codes = new Set();
    for (const item of items) {
      text(item.code, "Item code", 40);
      text(item.name, "Item name", 120);
      assert(categories.has(item.category), "Item category is invalid.");
      text(item.unit, "Item unit", 24);
      amount(item.quantity, "Item quantity");
      amount(item.min_stock, "Minimum stock");
      amount(item.cost_price, "Cost price");
      amount(item.selling_price, "Selling price");
      assert(!codes.has(item.code.toLowerCase()), `Duplicate item code ${item.code}.`);
      codes.add(item.code.toLowerCase());
      assert(item.archived === 0 || item.archived === 1 || item.archived === false || item.archived === true, "Item archive status is invalid.");
    }

    if (user.role === "owner" || hasPermission(user, "transactions")) {
      validateMovements(list(data, "tx", 50000), itemIds);
    }
  }

  if (user.role === "owner") {
    const employees = list(data, "emps", 5000);
    const employeeIds = new Set(employees.map((employee) => Number(employee.id)));
    const employeeNumbers = new Set();
    for (const employee of employees) {
      text(employee.emp_no, "Employee number", 32);
      text(employee.first_name, "Employee first name", 60);
      text(employee.last_name, "Employee last name", 60);
      text(employee.name, "Employee name", 180);
      text(employee.address || "", "Employee address", 240, false);
      text(employee.contact, "Employee contact", 30);
      text(employee.position, "Employee position", 100);
      assert(["Active", "Inactive"].includes(employee.status), "Employee status is invalid.");
      amount(employee.rate, "Employee rate");
      assert(!employeeNumbers.has(employee.emp_no.toLowerCase()), `Duplicate employee number ${employee.emp_no}.`);
      employeeNumbers.add(employee.emp_no.toLowerCase());
    }

    const users = list(data, "users", 5000);
    const emails = new Set();
    for (const account of users) {
      assert(["owner", "secretary"].includes(account.role), "User role is invalid.");
      text(account.email, "User email", 200);
      text(account.name, "User name", 100);
      assert(!emails.has(account.email.toLowerCase()), `Duplicate account email ${account.email}.`);
      emails.add(account.email.toLowerCase());
      assert(account.role !== "secretary" || Array.isArray(account.perms), "Secretary permissions must be an array.");
      if (account.employee_id != null) {
        assert(employeeIds.has(Number(account.employee_id)), `Account ${account.email} references an unknown employee.`);
      }
    }
    assert(users.some((account) => account.role === "owner" && account.active), "At least one active owner account is required.");

    const attendance = list(data, "attendance", 100000);
    for (const record of attendance) {
      assert(attendanceStatuses.has(record.status), "Attendance status is invalid.");
      amount(record.deduction ?? 0, "Attendance deduction");
      validDate(record.date, "Attendance date");
      assert(employeeIds.has(Number(record.employee_id)), `Attendance record ${record.id} references an unknown employee.`);
    }

    const runs = list(data, "runs", 50000);
    for (const run of runs) {
      text(run.period, "Payroll period", 12);
      assert(employeeIds.has(Number(run.employee_id)), `Payroll run ${run.id} references an unknown employee.`);
      for (const field of ["basic_pay", "overtime", "allowances", "deductions", "attendance_deductions", "net_pay"]) {
        amount(run[field] ?? 0, `Payroll ${field}`);
      }
    }

    const payments = list(data, "pays", 100000);
    const runIds = new Set(runs.map((run) => Number(run.id)));
    for (const payment of payments) {
      amount(payment.amount, "Payroll payment", Number.EPSILON);
      validDate(payment.paid_on, "Payroll payment date");
      text(payment.note || "", "Payroll payment note", 200, false);
      assert(runIds.has(Number(payment.run_id)), `Payroll payment ${payment.id} references an unknown payroll run.`);
    }
  }

  if (user.role === "owner" || hasPermission(user, "inquiries")) {
    const inquiries = list(data, "inq", 50000);
    for (const inquiry of inquiries) {
      text(inquiry.name, "Customer name", 120);
      text(inquiry.contact || "", "Customer contact", 120, false);
      text(inquiry.subject, "Inquiry subject", 200);
      text(inquiry.message, "Inquiry message", 65535);
      assert(inquiryTypes.has(inquiry.type), "Inquiry type is invalid.");
      assert(inquiryStatuses.has(inquiry.status), "Inquiry status is invalid.");
    }
  }
}

function placeholders(count) {
  return Array.from({ length: count }, () => "?").join(",");
}

async function deleteMissing(connection, table, rows) {
  const ids = rows.map((row) => Number(row.id));
  if (!ids.length) return connection.query(`DELETE FROM ${table}`);
  return connection.execute(
    `DELETE FROM ${table} WHERE id NOT IN (${placeholders(ids.length)})`,
    ids,
  );
}

async function findExistingMovementIds(connection, rows) {
  const ids = [...new Set(rows.map((row) => Number(row.id)))];
  if (!ids.length) return new Set();
  const [existingRows] = await connection.query(
    "SELECT id FROM stock_movements WHERE id = ANY(?::bigint[])",
    [ids],
  );
  return new Set(existingRows.map((row) => Number(row.id)));
}

async function syncEmployees(connection, rows) {
  for (const employee of rows) {
    await connection.execute(
      `INSERT INTO employees
       (id, emp_no, first_name, last_name, full_name, contact, address, position, status, pay_type, rate)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'daily', ?)
       ON CONFLICT (id) DO UPDATE SET
       emp_no=EXCLUDED.emp_no, first_name=EXCLUDED.first_name,
       last_name=EXCLUDED.last_name, full_name=EXCLUDED.full_name, contact=EXCLUDED.contact,
       address=EXCLUDED.address, position=EXCLUDED.position, status=EXCLUDED.status,
       pay_type='daily', rate=EXCLUDED.rate`,
      [employee.id, employee.emp_no, employee.first_name, employee.last_name, employee.name,
        employee.contact, employee.address || "", employee.position, employee.status, amount(employee.rate, "Employee rate")],
    );
  }
}

async function syncUsers(connection, rows) {
  const [existingRows] = await connection.query("SELECT id, password_hash FROM app_users");
  const existingHashes = new Map(existingRows.map((row) => [Number(row.id), row.password_hash]));
  for (const account of rows) {
    let passwordHash = existingHashes.get(Number(account.id));
    if (account.password_input) {
      assert(typeof account.password_input === "string" && account.password_input.length >= 8 && account.password_input.length <= 200, "New passwords must be between 8 and 200 characters.");
      passwordHash = await hashPassword(account.password_input);
    } else if (account.pw) {
      const legacyValue = text(String(account.pw), "Legacy password hash", 80);
      passwordHash = legacyValue.startsWith("legacy:") ? legacyValue : `legacy:${legacyValue}`;
    }
    assert(passwordHash, `Account ${account.email} needs a password before it can be created.`);

    await connection.execute(
      `INSERT INTO app_users (id, employee_id, email, name, role, password_hash, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (id) DO UPDATE SET employee_id=EXCLUDED.employee_id, email=EXCLUDED.email,
      name=EXCLUDED.name, role=EXCLUDED.role, password_hash=EXCLUDED.password_hash,
      is_active=EXCLUDED.is_active`,
      [account.id, account.employee_id ?? null, account.email.trim().toLowerCase(),
        account.name, account.role, passwordHash, Boolean(account.active)],
    );
    await connection.execute("DELETE FROM app_user_permissions WHERE user_id = ?", [account.id]);
    for (const permission of account.role === "secretary" ? account.perms : []) {
      assert(["inventory", "transactions", "reports", "inquiries"].includes(permission), "User permission is invalid.");
      await connection.execute(
        "INSERT INTO app_user_permissions (user_id, permission_code) VALUES (?, ?)",
        [account.id, permission],
      );
    }
  }
  await deleteMissing(connection, "app_users", rows);
}

async function syncItems(connection, rows) {
  for (const item of rows) {
    const thickness = item.thickness === "" || item.thickness == null ? null : amount(item.thickness, "Item thickness");
    const thicknessUnit = thickness == null ? null : item.category === "Glass" ? "in" : "mm";
    await connection.execute(
      `INSERT INTO inventory_items
       (id, code, name, category, item_type, description, color, thickness_value, thickness_unit,
        unit, quantity, min_stock, cost_price, selling_price, is_archived)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET code=EXCLUDED.code, name=EXCLUDED.name, category=EXCLUDED.category,
       item_type=EXCLUDED.item_type, description=EXCLUDED.description, color=EXCLUDED.color,
       thickness_value=EXCLUDED.thickness_value, thickness_unit=EXCLUDED.thickness_unit,
       unit=EXCLUDED.unit, min_stock=EXCLUDED.min_stock,
       cost_price=EXCLUDED.cost_price, selling_price=EXCLUDED.selling_price,
       is_archived=EXCLUDED.is_archived`,
      [item.id, item.code, item.name, item.category, item.type || null, item.description || null,
        item.color || null, thickness, thicknessUnit, item.unit, 0,
        amount(item.min_stock, "Minimum stock"), amount(item.cost_price, "Cost price"),
        amount(item.selling_price, "Selling price"), Boolean(item.archived)],
    );
  }
}

async function syncItemQuantities(connection, rows) {
  for (const item of rows) {
    await connection.execute(
      "UPDATE inventory_items SET quantity=? WHERE id=?",
      [amount(item.quantity, "Item quantity"), item.id],
    );
  }
}

async function syncMovements(
  connection,
  rows,
  items,
  user,
  mayReadFullHistory,
  existingIds = null,
  snapshotRows = [],
) {
  const itemIds = new Set(items.map((item) => Number(item.id)));
  const knownIds = existingIds || await findExistingMovementIds(connection, rows);
  for (const movement of snapshotRows) {
    await connection.execute(
      "UPDATE stock_movements SET item_snapshot=COALESCE(item_snapshot, ?) WHERE id=?",
      [JSON.stringify(movement.item_snapshot), movement.id],
    );
  }
  for (const movement of rows) {
    if (knownIds.has(Number(movement.id))) {
      if (movement.item_snapshot) {
        await connection.execute(
          "UPDATE stock_movements SET item_snapshot=COALESCE(item_snapshot, ?) WHERE id=?",
          [JSON.stringify(movement.item_snapshot), movement.id],
        );
      }
      continue;
    }
    const itemId = itemIds.has(Number(movement.item_id)) ? Number(movement.item_id) : null;
    if (!mayReadFullHistory && movement.item_snapshot) continue;
    await connection.execute(
      `INSERT INTO stock_movements
       (id, item_id, item_snapshot, movement_type, quantity, unit, unit_cost, unit_price,
        reason, supplier, project_ref, created_by_user_id, created_by_name, movement_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [movement.id, itemId, movement.item_snapshot ? JSON.stringify(movement.item_snapshot) : null,
        movement.type, amount(movement.quantity, "Movement quantity", Number.EPSILON), movement.unit,
        amount(movement.unit_cost ?? 0, "Movement unit cost"), amount(movement.unit_price ?? 0, "Movement unit price"),
        movement.reason, movement.supplier || "", movement.project_ref || "",
        movement.user === user.name ? user.id : null, movement.user, movement.at],
    );
  }
}

async function syncInquiries(connection, rows, user) {
  for (const inquiry of rows) {
    await connection.execute(
      `INSERT INTO customer_inquiries
       (id, customer_name, contact, subject, message, inquiry_type, status, notes, created_at, updated_at,
        updated_by_user_id, email, submission_data)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, COALESCE(?, CURRENT_TIMESTAMP), ?, ?, ?, ?::jsonb)
       ON CONFLICT (id) DO UPDATE SET customer_name=EXCLUDED.customer_name, contact=EXCLUDED.contact,
       subject=EXCLUDED.subject, message=EXCLUDED.message, inquiry_type=EXCLUDED.inquiry_type,
       status=EXCLUDED.status, notes=EXCLUDED.notes, updated_at=EXCLUDED.updated_at,
       updated_by_user_id=EXCLUDED.updated_by_user_id,
       email=COALESCE(EXCLUDED.email, customer_inquiries.email),
       submission_data=COALESCE(EXCLUDED.submission_data, customer_inquiries.submission_data)`,
      [inquiry.id, inquiry.name, inquiry.contact || "", inquiry.subject, inquiry.message,
        inquiry.type, inquiry.status, inquiry.notes || "", inquiry.created_at || null,
        inquiry.updated_at || null, user.id, inquiry.email || null,
        inquiry.details ? JSON.stringify(inquiry.details) : null],
    );
  }
  await deleteMissing(connection, "customer_inquiries", rows);
}

async function syncAttendance(connection, rows, user) {
  for (const record of rows) {
    await connection.execute(
      `INSERT INTO attendance_records
       (employee_id, attendance_date, status, deduction, created_by_user_id)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (employee_id, attendance_date) DO UPDATE SET status=EXCLUDED.status,
       deduction=EXCLUDED.deduction, created_by_user_id=EXCLUDED.created_by_user_id,
       updated_at=CURRENT_TIMESTAMP`,
      [record.employee_id, record.date, record.status, amount(record.deduction ?? 0, "Attendance deduction"), user.id],
    );
  }
  const [existing] = await connection.query(
    "SELECT id, employee_id, attendance_date FROM attendance_records",
  );
  const keptKeys = new Set(rows.map((record) =>
    `${Number(record.employee_id)}|${String(record.date)}`,
  ));
  const staleIds = existing
    .filter((record) => !keptKeys.has(`${Number(record.employee_id)}|${String(record.attendance_date).slice(0, 10)}`))
    .map((record) => Number(record.id));
  if (staleIds.length) {
    await connection.execute(
      `DELETE FROM attendance_records WHERE id IN (${placeholders(staleIds.length)})`,
      staleIds,
    );
  }
}

async function syncPayroll(connection, runs, payments, user) {
  const runIdBySource = new Map();
  for (const run of runs) {
    await connection.execute(
      `INSERT INTO payroll_runs
       (employee_id, period, pay_type, rate, days_worked, attendance_days, present_days,
        half_days, basic_pay, overtime, allowances, deductions, attendance_deductions, net_pay, created_by_user_id)
       VALUES (?, ?, 'daily', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (employee_id, period) DO UPDATE SET rate=EXCLUDED.rate,
       days_worked=EXCLUDED.days_worked, attendance_days=EXCLUDED.attendance_days,
       present_days=EXCLUDED.present_days, half_days=EXCLUDED.half_days,
       basic_pay=EXCLUDED.basic_pay, overtime=EXCLUDED.overtime, allowances=EXCLUDED.allowances,
       deductions=EXCLUDED.deductions, attendance_deductions=EXCLUDED.attendance_deductions,
       net_pay=EXCLUDED.net_pay,
       updated_at=CURRENT_TIMESTAMP`,
      [run.employee_id, run.period, number(run.rate), number(run.days_worked),
        number(run.attendance_days), number(run.present_days), number(run.half_days),
        amount(run.basic_pay ?? 0, "Basic pay"), amount(run.overtime ?? 0, "Overtime"),
        amount(run.allowances ?? 0, "Allowances"), amount(run.deductions ?? 0, "Deductions"),
        amount(run.attendance_deductions ?? 0, "Attendance deductions"),
        amount(run.net_pay ?? 0, "Net pay"), user.id],
    );
    const [savedRuns] = await connection.query(
      "SELECT id FROM payroll_runs WHERE employee_id = ? AND period = ?",
      [run.employee_id, run.period],
    );
    if (!savedRuns[0]) throw new Error(`The payroll run ${run.period} could not be saved.`);
    runIdBySource.set(Number(run.id), Number(savedRuns[0].id));
  }

  await connection.execute("DELETE FROM payroll_payments");
  for (const payment of payments) {
    const runId = runIdBySource.get(Number(payment.run_id));
    if (!runId) throw new Error("The payroll payment references an unknown payroll run.");
    await connection.execute(
      `INSERT INTO payroll_payments (payroll_run_id, amount, paid_on, note, created_by_user_id)
       VALUES (?, ?, ?, ?, ?)`,
      [runId, amount(payment.amount, "Payment amount", Number.EPSILON),
        payment.paid_on, payment.note || "", user.id],
    );
  }

  const [paymentsByRun] = await connection.query(
    `SELECT payroll_run_id, SUM(amount) AS paid FROM payroll_payments GROUP BY payroll_run_id`,
  );
  const paidByRun = new Map(paymentsByRun.map((row) => [Number(row.payroll_run_id), Number(row.paid)]));
  for (const run of runs) {
    const savedRunId = runIdBySource.get(Number(run.id));
    assert((paidByRun.get(savedRunId) || 0) <= Number(run.net_pay), `Payments exceed payroll run ${run.id} net pay.`);
  }
  const [existingRuns] = await connection.query(
    "SELECT id, employee_id, period FROM payroll_runs",
  );
  const keptRunKeys = new Set(runs.map((run) => `${Number(run.employee_id)}|${String(run.period)}`));
  const staleRunIds = existingRuns
    .filter((run) => !keptRunKeys.has(`${Number(run.employee_id)}|${String(run.period)}`))
    .map((run) => Number(run.id));
  if (staleRunIds.length) {
    await connection.execute(
      `DELETE FROM payroll_runs WHERE id IN (${placeholders(staleRunIds.length)})`,
      staleRunIds,
    );
  }
}

async function syncActivities(connection, rows) {
  // Validate first, then insert only entries that are not already stored. The comparison is done
  // by PostgreSQL on real timestamps. (It used to compare String(Date) from the database with the
  // ISO text the app sends back, which never matched, so every save re-inserted the latest 300
  // log entries as duplicates.)
  const entries = rows.map((activity) => ({
    user: text(activity.user || "System", "Activity user", 100),
    action: text(activity.action, "Activity action", 80),
    detail: text(activity.detail || "", "Activity detail", 500, false),
    at: activity.at,
  }));
  if (!entries.length) return;
  await connection.execute(
    `INSERT INTO activity_logs (user_name, action, detail, created_at)
     SELECT v.user_name, v.action, v.detail, v.at
     FROM unnest(?::text[], ?::text[], ?::text[], ?::timestamptz[]) AS v(user_name, action, detail, at)
     WHERE NOT EXISTS (
       SELECT 1 FROM activity_logs a
       WHERE a.user_name = v.user_name AND a.action = v.action
         AND a.detail = v.detail AND a.created_at = v.at
     )`,
    [entries.map((e) => e.user), entries.map((e) => e.action), entries.map((e) => e.detail), entries.map((e) => e.at)],
  );
}

export async function saveApplicationState(user, data, expectedRevision, changedSections) {
  validateData(data, user);
  const sectionNames = ["items", "tx", "emps", "users", "inq", "attendance", "runs", "pays", "act", "theme"];
  const changed = Array.isArray(changedSections) ? new Set(changedSections) : null;
  assert(
    !changed || [...changed].every((section) => sectionNames.includes(section)),
    "Changed data sections are invalid.",
  );
  const sectionChanged = (section) => !changed || changed.has(section);
  const pool = getPool();
  const connection = await pool.getConnection();
  const owner = user.role === "owner";
  const canInventory = hasPermission(user, "inventory");
  const canTransactions = hasPermission(user, "transactions");
  const canInquiries = hasPermission(user, "inquiries");

  try {
    await connection.beginTransaction();
    const [migrationRows] = await connection.execute(
      "SELECT setting_value FROM app_settings WHERE setting_key = 'idb_migration_v1' FOR UPDATE",
    );
    if (migrationRows[0]?.setting_value !== "complete") {
      const error = new Error("Complete the browser data migration before changing application data.");
      error.statusCode = 409;
      throw error;
    }
    const [revisionRows] = await connection.execute(
      "SELECT setting_value FROM app_settings WHERE setting_key = 'state_revision' FOR UPDATE",
    );
    const currentRevision = Number(revisionRows[0]?.setting_value || 0);
    if (Number(expectedRevision) !== currentRevision) {
      const error = new Error("The data changed in another session. Reload the page before saving again.");
      error.statusCode = 409;
      throw error;
    }

    if (owner && sectionChanged("emps")) await syncEmployees(connection, data.emps);
    if (owner && sectionChanged("users")) await syncUsers(connection, data.users);
    const itemsChanged = sectionChanged("items");
    const movementsChanged = sectionChanged("tx");
    if (
      (owner || canInventory || canTransactions) &&
      (itemsChanged || movementsChanged)
    ) {
      const [oldItems] = await connection.query("SELECT id, quantity, is_archived FROM inventory_items");
      const oldItemMap = new Map(oldItems.map((item) => [Number(item.id), item]));
      const knownMovementIds = movementsChanged
        ? await findExistingMovementIds(connection, data.tx)
        : new Set();
      if (!owner && !canTransactions) {
        validateMovements(
          data.tx.filter((movement) => !knownMovementIds.has(Number(movement.id))),
          new Set(data.items.map((item) => Number(item.id))),
        );
      }
      const newMovementsByItem = new Map();
      for (const movement of data.tx) {
        if (knownMovementIds.has(Number(movement.id))) continue;
        const key = Number(movement.item_id);
        const delta = Number(movement.quantity) * (movement.type === "in" ? 1 : -1);
        newMovementsByItem.set(key, (newMovementsByItem.get(key) || 0) + delta);
      }
      if (itemsChanged && (!movementsChanged || data.tx.length > 0)) {
        for (const item of data.items) {
          const previous = oldItemMap.get(Number(item.id));
          if (previous) {
            const change = Number(item.quantity) - Number(previous.quantity);
            const represented = newMovementsByItem.get(Number(item.id)) || 0;
            assert(Math.abs(change - represented) < 0.0001, `Item ${item.code} quantity change must match its stock movements.`);
            assert(Number(item.quantity) >= 0, `Item ${item.code} cannot have negative stock.`);
          } else {
            const represented = newMovementsByItem.get(Number(item.id)) || 0;
            assert(Math.abs(Number(item.quantity) - represented) < 0.0001, `New item ${item.code} opening quantity must match its opening movement.`);
          }
        }
      }
      if (itemsChanged) {
        const nextItemIds = new Set(data.items.map((item) => Number(item.id)));
        for (const oldItem of oldItems) {
          if (!nextItemIds.has(Number(oldItem.id))) {
            assert(Number(oldItem.is_archived) === 1, "Only archived inventory items can be deleted.");
          }
        }
      }

      if (itemsChanged) await syncItems(connection, data.items);
      if (movementsChanged) {
        await syncMovements(
          connection,
          data.tx,
          data.items,
          user,
          owner || canTransactions,
          knownMovementIds,
          data.txSnapshots || [],
        );
      }
      if (itemsChanged) {
        await syncItemQuantities(connection, data.items);
        await deleteMissing(connection, "inventory_items", data.items);
      }
    }
    if ((owner || canInquiries) && sectionChanged("inq")) await syncInquiries(connection, data.inq, user);
    if (owner) {
      if (sectionChanged("attendance")) await syncAttendance(connection, data.attendance, user);
      if (sectionChanged("runs") || sectionChanged("pays")) {
        await syncPayroll(connection, data.runs, data.pays, user);
      }
      if (sectionChanged("act")) await syncActivities(connection, data.act || []);
    } else if (sectionChanged("act") && data.act?.length) {
      await syncActivities(connection, data.act.slice(0, 5));
    }
    if (sectionChanged("theme")) {
      await connection.execute(
        "INSERT INTO app_settings (setting_key, setting_value) VALUES ('theme', ?) ON CONFLICT (setting_key) DO UPDATE SET setting_value=EXCLUDED.setting_value",
        [data.theme === "dark" ? "dark" : "light"],
      );
    }
    const nextRevision = currentRevision + 1;
    await connection.execute(
      "INSERT INTO app_settings (setting_key, setting_value) VALUES ('state_revision', ?) ON CONFLICT (setting_key) DO UPDATE SET setting_value=EXCLUDED.setting_value",
      [String(nextRevision)],
    );
    await connection.commit();
    return nextRevision;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function updateInquiryRecord(user, inquiryId, { status, note, expectedRevision }, pool = getPool()) {
  assert(hasPermission(user, "inquiries"), "You do not have permission to update customer inquiries.");
  assert(/^\d+$/.test(String(inquiryId)), "Inquiry ID is invalid.");
  const id = Number(inquiryId);
  assert(Number.isSafeInteger(id) && id > 0, "Inquiry ID is invalid.");
  assert(inquiryStatuses.has(status), "Inquiry status is invalid.");
  assert(typeof note === "string" && note.length <= 1000, "Follow-up notes must be 1,000 characters or fewer.");
  assert(Number.isSafeInteger(Number(expectedRevision)) && Number(expectedRevision) >= 0, "expectedRevision must be a non-negative integer.");

  const cleanNote = note.trim();
  const connection = await pool.getConnection();
  let transactionStarted = false;
  try {
    await connection.beginTransaction();
    transactionStarted = true;

    const [migrationRows] = await connection.execute(
      "SELECT setting_value FROM app_settings WHERE setting_key = 'idb_migration_v1' FOR UPDATE",
    );
    if (migrationRows[0]?.setting_value !== "complete") {
      const error = new Error("Complete the browser data migration before changing inquiries.");
      error.statusCode = 409;
      throw error;
    }

    const [revisionRows] = await connection.execute(
      "SELECT setting_value FROM app_settings WHERE setting_key = 'state_revision' FOR UPDATE",
    );
    const currentRevision = Number(revisionRows[0]?.setting_value || 0);
    if (!Number.isSafeInteger(currentRevision) || currentRevision < 0 || currentRevision === Number.MAX_SAFE_INTEGER) {
      const error = new Error("The management system revision is not initialized.");
      error.statusCode = 503;
      throw error;
    }
    if (Number(expectedRevision) !== currentRevision) {
      const error = new Error("The data changed in another session. Reload the page before saving again.");
      error.statusCode = 409;
      throw error;
    }

    const [inquiryRows] = await connection.execute(
      "SELECT notes FROM customer_inquiries WHERE id = ? FOR UPDATE",
      [id],
    );
    if (!inquiryRows[0]) {
      const error = new Error("Inquiry not found.");
      error.statusCode = 404;
      throw error;
    }

    const senderName = text(user.name, "User name", 100);
    const notes = cleanNote
      ? `${inquiryRows[0].notes ? `${inquiryRows[0].notes}\n` : ""}[${new Date().toLocaleString("sv-SE")} - ${senderName}] ${cleanNote}`
      : inquiryRows[0].notes || "";
    const [updatedRows] = await connection.execute(
      `UPDATE customer_inquiries
       SET status = ?, notes = ?, updated_at = CURRENT_TIMESTAMP, updated_by_user_id = ?
       WHERE id = ?
       RETURNING status, notes, updated_at`,
      [status, notes, user.id, id],
    );
    if (!updatedRows[0]) throw new Error("The inquiry update did not return a saved record.");

    await connection.execute(
      `INSERT INTO activity_logs (created_by_user_id, user_name, action, detail)
       VALUES (?, ?, 'INQUIRY_UPDATE', ?)`,
      [user.id, senderName, `#${id} -> ${status}`],
    );
    const revision = currentRevision + 1;
    await connection.execute(
      `INSERT INTO app_settings (setting_key, setting_value)
       VALUES ('state_revision', ?)
       ON CONFLICT (setting_key) DO UPDATE SET setting_value = EXCLUDED.setting_value`,
      [String(revision)],
    );
    await connection.commit();
    transactionStarted = false;

    return {
      revision,
      inquiry: {
        status: updatedRows[0].status,
        notes: updatedRows[0].notes,
        updatedAt: updatedRows[0].updated_at,
      },
    };
  } catch (error) {
    if (transactionStarted) await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

const migrationTables = {
  emps: "employees",
  users: "app_users",
  items: "inventory_items",
  tx: "stock_movements",
  inq: "customer_inquiries",
  attendance: "attendance_records",
  runs: "payroll_runs",
  pays: "payroll_payments",
  act: "activity_logs",
};

function normalizeLegacyState(source) {
  const data = Object.fromEntries(
    ["items", "tx", "inq", "emps", "attendance", "runs", "pays", "act", "users"]
      .map((key) => [key, Array.isArray(source?.[key]) ? source[key] : []]),
  );
  const legacyCategories = { Hardware: "Accessories", Rubber: "Accessories", Other: "Others" };
  data.items = data.items.map((item) => ({
    ...item,
    category: legacyCategories[item.category] || item.category,
  }));
  data.inq = data.inq.map((inquiry) => ({
    ...inquiry,
    contact: inquiry.contact || "",
    type: inquiry.type || "inquiry",
    status: inquiry.status || "New",
    notes: inquiry.notes || "",
  }));
  data.emps = data.emps.map((employee) => ({ ...employee, address: employee.address || "" }));
  data.attendance = data.attendance.map((record) => ({ ...record, deduction: record.deduction ?? 0 }));
  data.runs = data.runs.map((run) => ({ ...run, attendance_deductions: run.attendance_deductions ?? 0 }));
  data.users = data.users.map((account) => ({ ...account, perms: account.perms || [] }));
  data.theme = source?.theme === "dark" ? "dark" : "light";
  return data;
}

async function countMigrationRows(connection) {
  const counts = {};
  for (const [key, table] of Object.entries(migrationTables)) {
    const [rows] = await connection.query(`SELECT COUNT(*) AS count FROM ${table}`);
    counts[key] = Number(rows[0].count);
  }
  const [permissionRows] = await connection.query("SELECT COUNT(*) AS count FROM app_user_permissions");
  counts.permissions = Number(permissionRows[0].count);
  return counts;
}

export async function migrationStatus(user) {
  const pool = getPool();
  const [settings] = await pool.execute(
    "SELECT setting_value FROM app_settings WHERE setting_key = 'idb_migration_v1'",
  );
  const complete = settings[0]?.setting_value === "complete";
  return {
    complete,
    ...(user.role === "owner" ? { counts: await countMigrationRows(pool) } : {}),
  };
}

export async function importIndexedDbState(user, legacyState) {
  if (user.role !== "owner") {
    const error = new Error("Owner access is required to migrate browser data.");
    error.statusCode = 403;
    throw error;
  }

  const pool = getPool();
  const [migrationRows] = await pool.execute(
    "SELECT setting_value FROM app_settings WHERE setting_key = 'idb_migration_v1'",
  );
  if (migrationRows[0]?.setting_value === "complete") {
    return { ...(await migrationStatus(user)), alreadyComplete: true };
  }

  const data = normalizeLegacyState(legacyState);
  validateData(data, user);
  const legacyOwner = data.users.find((account) => account.role === "owner" && account.active);
  assert(legacyOwner, "The backup must contain an active owner account.");

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [lockedMigrationRows] = await connection.execute(
      "SELECT setting_value FROM app_settings WHERE setting_key = 'idb_migration_v1' FOR UPDATE",
    );
    if (lockedMigrationRows[0]?.setting_value === "complete") {
      await connection.commit();
      return { ...(await migrationStatus(user)), alreadyComplete: true };
    }

    const before = await countMigrationRows(connection);
    for (const [key, count] of Object.entries(before)) {
      if (key === "users" && count === 1) continue;
      assert(count === 0, `Cannot import because ${migrationTables[key] || key} already contains ${count} records.`);
    }

    await syncEmployees(connection, data.emps);
    const userIds = new Set([Number(user.id)]);
    let nextUserId = Math.max(Number(user.id), ...data.users.map((account) => Number(account.id))) + 1;
    const usersToImport = data.users.map((account) => {
      if (Number(account.id) === Number(legacyOwner.id)) {
        userIds.add(Number(user.id));
        return {
          ...account,
          id: user.id,
          email: user.email,
          pw: undefined,
          password_input: undefined,
          name: user.name,
        };
      }
      let id = Number(account.id);
      if (userIds.has(id)) {
        while (userIds.has(nextUserId)) nextUserId += 1;
        id = nextUserId;
        nextUserId += 1;
      }
      userIds.add(id);
      const password = account.pw ? String(account.pw) : "";
      return {
        ...account,
        id,
        pw: password
          ? password.startsWith("legacy:") ? password : `legacy:${password}`
          : undefined,
      };
    });
    await syncUsers(connection, usersToImport);
    await syncItems(connection, data.items);
    validateMovements(data.tx, new Set(data.items.map((item) => Number(item.id))));
    await syncMovements(connection, data.tx, data.items, user, true, new Set());
    await syncItemQuantities(connection, data.items);
    await syncInquiries(connection, data.inq, user);
    await syncAttendance(connection, data.attendance, user);
    await syncPayroll(connection, data.runs, data.pays, user);
    await syncActivities(connection, data.act);
    await connection.execute(
      "INSERT INTO app_settings (setting_key, setting_value) VALUES ('theme', ?) ON CONFLICT (setting_key) DO UPDATE SET setting_value=EXCLUDED.setting_value",
      [data.theme],
    );

    const expectedCounts = {
      emps: data.emps.length,
      users: data.users.length,
      items: data.items.length,
      tx: data.tx.length,
      inq: data.inq.length,
      attendance: data.attendance.length,
      runs: data.runs.length,
      pays: data.pays.length,
      act: data.act.length,
      permissions: data.users.reduce((total, account) => total + (account.role === "secretary" ? account.perms.length : 0), 0),
    };
    const actualCounts = await countMigrationRows(connection);
    for (const [key, expected] of Object.entries(expectedCounts)) {
      assert(actualCounts[key] === expected, `Migration count mismatch for ${key}: expected ${expected}, found ${actualCounts[key]}.`);
    }
    await connection.execute(
      "INSERT INTO app_settings (setting_key, setting_value) VALUES ('idb_migration_v1', 'complete')",
    );
    await connection.execute(
      "INSERT INTO app_settings (setting_key, setting_value) VALUES ('state_revision', '0') ON CONFLICT (setting_key) DO UPDATE SET setting_value='0'",
    );
    await connection.commit();
    return { complete: true, counts: actualCounts, expectedCounts };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

function parseSnapshot(snapshot) {
  if (!snapshot) return null;
  return typeof snapshot === "string" ? JSON.parse(snapshot) : snapshot;
}

export async function readApplicationState(user) {
  const pool = getPool();
  const connection = await pool.getConnection();
  let transactionStarted = false;
  const owner = user.role === "owner";
  const canInventory = hasPermission(user, "inventory");
  const canTransactions = hasPermission(user, "transactions");
  const canReports = hasPermission(user, "reports");
  const canInquiries = hasPermission(user, "inquiries");

  try {
    await connection.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    transactionStarted = true;
    const queries = {
      settings: connection.query(
        "SELECT setting_key, setting_value FROM app_settings WHERE setting_key IN ('theme', 'state_revision', 'idb_migration_v1')",
      ),
      users: owner
        ? connection.query("SELECT id, employee_id, email, name, role, is_active FROM app_users ORDER BY id")
        : connection.execute(
            "SELECT id, employee_id, email, name, role, is_active FROM app_users WHERE id = ?",
            [user.id],
          ),
      items: owner || canInventory || canTransactions || canReports
        ? connection.query("SELECT * FROM inventory_items ORDER BY id")
        : Promise.resolve([[]]),
      movements: owner || canTransactions || canReports
        ? connection.query("SELECT * FROM stock_movements ORDER BY movement_at DESC, id DESC")
        : canInventory
          ? connection.query("SELECT id, item_id, item_snapshot FROM stock_movements ORDER BY id DESC")
          : Promise.resolve([[]]),
      inquiries: owner || canInquiries
        ? connection.query(
            `SELECT i.*,
                    EXISTS (SELECT 1 FROM customer_inquiry_attachments a WHERE a.inquiry_id = i.id) AS photo_available
             FROM customer_inquiries i ORDER BY i.created_at DESC, i.id DESC`,
          )
        : Promise.resolve([[]]),
      employees: owner
        ? connection.query("SELECT * FROM employees ORDER BY id")
        : Promise.resolve([[]]),
      attendance: owner
        ? connection.query("SELECT * FROM attendance_records ORDER BY attendance_date, employee_id")
        : Promise.resolve([[]]),
      runs: owner || canReports
        ? connection.query("SELECT * FROM payroll_runs ORDER BY period DESC, id DESC")
        : Promise.resolve([[]]),
      payments: owner || canReports
        ? connection.query("SELECT * FROM payroll_payments ORDER BY paid_on, id")
        : Promise.resolve([[]]),
      activities: owner
        ? connection.query("SELECT user_name, action, detail, created_at FROM activity_logs ORDER BY created_at DESC, id DESC LIMIT 300")
        : Promise.resolve([[]]),
    };
    const [
      [settings],
      [accountRows],
      [itemRows],
      [movementRows],
      [inquiryRows],
      [employeeRows],
      [attendanceRows],
      [runRows],
      [paymentRows],
      [activityRows],
    ] = await Promise.all(Object.values(queries));

    const permissionMap = new Map();
    if (accountRows.length) {
      const userIds = accountRows.map((account) => account.id);
      const placeholders = userIds.map(() => "?").join(",");
      const [permissionRows] = await connection.execute(
        `SELECT user_id, permission_code FROM app_user_permissions
         WHERE user_id IN (${placeholders}) ORDER BY permission_code`,
        userIds,
      );
      for (const row of permissionRows) {
        const permissions = permissionMap.get(number(row.user_id)) || [];
        permissions.push(row.permission_code);
        permissionMap.set(number(row.user_id), permissions);
      }
    }

    const users = accountRows.map((account) => ({
      id: number(account.id),
      employee_id: number(account.employee_id),
      email: account.email,
      name: account.name,
      role: account.role,
      perms: permissionMap.get(number(account.id)) || [],
      active: number(account.is_active),
    }));
    const revision = Number(settings.find((setting) => setting.setting_key === "state_revision")?.setting_value || 0);
    const theme = settings.find((setting) => setting.setting_key === "theme")?.setting_value || "light";
    const migrationComplete = settings.find((setting) => setting.setting_key === "idb_migration_v1")?.setting_value === "complete";

    const result = {
      revision,
      migrationComplete,
      data: {
        items: itemRows.map((item) => ({
          id: number(item.id),
          code: item.code,
          name: item.name,
          category: item.category,
          type: item.item_type,
          description: item.description,
          color: item.color,
          thickness: number(item.thickness_value),
          unit: item.unit,
          quantity: number(item.quantity),
          min_stock: number(item.min_stock),
          cost_price: number(item.cost_price),
          selling_price: number(item.selling_price),
          archived: number(item.is_archived),
        })),
        tx: movementRows.map((movement) => ({
          id: number(movement.id),
          item_id: number(movement.item_id),
          item_snapshot: parseSnapshot(movement.item_snapshot),
          type: movement.movement_type,
          quantity: number(movement.quantity),
          unit: movement.unit,
          unit_cost: number(movement.unit_cost),
          unit_price: number(movement.unit_price),
          reason: movement.reason,
          supplier: movement.supplier,
          project_ref: movement.project_ref,
          user: movement.created_by_name,
          at: movement.movement_at,
        })),
        inq: inquiryRows.map((inquiry) => ({
          id: number(inquiry.id),
          name: inquiry.customer_name,
          contact: inquiry.contact,
          email: inquiry.email,
          subject: inquiry.subject,
          message: inquiry.message,
          type: inquiry.inquiry_type,
          status: inquiry.status,
          details: parseSnapshot(inquiry.submission_data),
          photoAvailable: inquiry.photo_available,
          notes: inquiry.notes,
          at: inquiry.created_at,
          created_at: inquiry.created_at,
          updated_at: inquiry.updated_at,
          updated_by_user_id: number(inquiry.updated_by_user_id),
        })),
        emps: employeeRows.map((employee) => ({
          id: number(employee.id),
          emp_no: employee.emp_no,
          first_name: employee.first_name,
          last_name: employee.last_name,
          name: employee.full_name,
          address: employee.address,
          contact: employee.contact,
          position: employee.position,
          status: employee.status,
          pay_type: employee.pay_type,
          rate: number(employee.rate),
        })),
        attendance: attendanceRows.map((record) => ({
          id: number(record.id),
          employee_id: number(record.employee_id),
          date: record.attendance_date,
          status: record.status,
          deduction: number(record.deduction),
          updated_at: record.updated_at,
        })),
        runs: runRows.map((run) => ({
          id: number(run.id),
          employee_id: number(run.employee_id),
          period: run.period,
          pay_type: run.pay_type,
          rate: number(run.rate),
          days_worked: number(run.days_worked),
          attendance_days: number(run.attendance_days),
          present_days: number(run.present_days),
          half_days: number(run.half_days),
          basic_pay: number(run.basic_pay),
          overtime: number(run.overtime),
          allowances: number(run.allowances),
          deductions: number(run.deductions),
          attendance_deductions: number(run.attendance_deductions),
          net_pay: number(run.net_pay),
          at: run.created_at,
          updated_at: run.updated_at,
        })),
        pays: paymentRows.map((payment) => ({
          id: number(payment.id),
          run_id: number(payment.payroll_run_id),
          amount: number(payment.amount),
          paid_on: payment.paid_on,
          note: payment.note,
        })),
        act: activityRows.map((activity) => ({
          at: activity.created_at,
          user: activity.user_name,
          action: activity.action,
          detail: activity.detail,
        })),
        users,
        session: { uid: number(user.id), exp: user.tokenExpiresAt },
        theme,
      },
    };
    await connection.commit();
    transactionStarted = false;
    return result;
  } catch (error) {
    if (transactionStarted) await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}
