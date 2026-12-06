-- DESIGN REFERENCE ONLY
-- Future Google Cloud SQL (MySQL 8.0+) schema and parameterized query templates.
-- This file is not imported or executed by the application; no database connection exists.
-- Review and adapt it before running against any database.
-- Query templates use ? placeholders for values bound by a future backend.
-- Do not copy the prototype's local password hashes into password_hash.

CREATE DATABASE IF NOT EXISTS gai_inventory
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_0900_ai_ci;

USE gai_inventory;

CREATE TABLE IF NOT EXISTS employees (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  emp_no VARCHAR(32) NOT NULL,
  first_name VARCHAR(60) NOT NULL,
  middle_name VARCHAR(60) NULL,
  last_name VARCHAR(60) NOT NULL,
  full_name VARCHAR(180) NOT NULL,
  contact VARCHAR(30) NOT NULL,
  address VARCHAR(240) NOT NULL DEFAULT '',
  position VARCHAR(100) NOT NULL,
  status ENUM('Active', 'Inactive') NOT NULL DEFAULT 'Active',
  pay_type ENUM('daily') NOT NULL DEFAULT 'daily',
  rate DECIMAL(12, 2) NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_employees_emp_no (emp_no),
  KEY idx_employees_status_name (status, full_name)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS app_users (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  employee_id BIGINT UNSIGNED NULL,
  email VARCHAR(200) NOT NULL,
  name VARCHAR(100) NOT NULL,
  role ENUM('owner', 'secretary') NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_app_users_email (email),
  UNIQUE KEY uq_app_users_employee (employee_id),
  CONSTRAINT fk_app_users_employee
    FOREIGN KEY (employee_id) REFERENCES employees (id)
    ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS app_user_permissions (
  user_id BIGINT UNSIGNED NOT NULL,
  permission_code VARCHAR(50) NOT NULL,
  PRIMARY KEY (user_id, permission_code),
  CONSTRAINT fk_app_user_permissions_user
    FOREIGN KEY (user_id) REFERENCES app_users (id)
    ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS inventory_items (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  code VARCHAR(40) NOT NULL,
  name VARCHAR(120) NOT NULL,
  category ENUM('Aluminum', 'Glass', 'Accessories', 'Others') NOT NULL,
  item_type VARCHAR(120) NULL,
  description VARCHAR(200) NULL,
  color VARCHAR(80) NULL,
  thickness_value DECIMAL(8, 4) NULL,
  thickness_unit ENUM('mm', 'in') NULL,
  unit VARCHAR(24) NOT NULL,
  quantity DECIMAL(15, 4) NOT NULL DEFAULT 0,
  min_stock DECIMAL(15, 4) NOT NULL DEFAULT 10,
  cost_price DECIMAL(12, 2) NOT NULL DEFAULT 0,
  selling_price DECIMAL(12, 2) NOT NULL DEFAULT 0,
  is_archived TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_inventory_items_code (code),
  KEY idx_inventory_category_archived (category, is_archived),
  KEY idx_inventory_name (name)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS stock_movements (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  item_id BIGINT UNSIGNED NULL,
  item_snapshot JSON NULL,
  movement_type ENUM('in', 'out') NOT NULL,
  quantity DECIMAL(15, 4) NOT NULL,
  unit VARCHAR(24) NOT NULL,
  unit_cost DECIMAL(12, 2) NOT NULL DEFAULT 0,
  unit_price DECIMAL(12, 2) NOT NULL DEFAULT 0,
  reason VARCHAR(160) NOT NULL,
  supplier VARCHAR(120) NOT NULL DEFAULT '',
  project_ref VARCHAR(120) NOT NULL DEFAULT '',
  created_by_user_id BIGINT UNSIGNED NULL,
  created_by_name VARCHAR(100) NOT NULL,
  movement_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_stock_movements_item_time (item_id, movement_at),
  KEY idx_stock_movements_type_time (movement_type, movement_at),
  CONSTRAINT fk_stock_movements_item
    FOREIGN KEY (item_id) REFERENCES inventory_items (id)
    ON DELETE SET NULL,
  CONSTRAINT fk_stock_movements_user
    FOREIGN KEY (created_by_user_id) REFERENCES app_users (id)
    ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS customer_inquiries (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  customer_name VARCHAR(120) NOT NULL,
  contact VARCHAR(120) NOT NULL DEFAULT '',
  subject VARCHAR(200) NOT NULL,
  message TEXT NOT NULL,
  inquiry_type ENUM('inquiry', 'quotation') NOT NULL DEFAULT 'inquiry',
  status ENUM('New', 'Contacted', 'Quoted', 'Completed') NOT NULL DEFAULT 'New',
  notes TEXT NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NULL,
  updated_by_user_id BIGINT UNSIGNED NULL,
  PRIMARY KEY (id),
  KEY idx_inquiries_status_created (status, created_at),
  CONSTRAINT fk_inquiries_updated_by
    FOREIGN KEY (updated_by_user_id) REFERENCES app_users (id)
    ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS attendance_records (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  employee_id BIGINT UNSIGNED NOT NULL,
  attendance_date DATE NOT NULL,
  status ENUM('present', 'half_day', 'absent') NOT NULL,
  deduction DECIMAL(12, 2) NOT NULL DEFAULT 0,
  created_by_user_id BIGINT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_attendance_employee_date (employee_id, attendance_date),
  KEY idx_attendance_date (attendance_date),
  CONSTRAINT fk_attendance_employee
    FOREIGN KEY (employee_id) REFERENCES employees (id)
    ON DELETE RESTRICT,
  CONSTRAINT fk_attendance_user
    FOREIGN KEY (created_by_user_id) REFERENCES app_users (id)
    ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS payroll_runs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  employee_id BIGINT UNSIGNED NOT NULL,
  period VARCHAR(12) NOT NULL COMMENT 'ISO week YYYY-Www; legacy month YYYY-MM may also exist',
  pay_type ENUM('daily') NOT NULL DEFAULT 'daily',
  rate DECIMAL(12, 2) NULL,
  days_worked DECIMAL(8, 2) NULL,
  attendance_days DECIMAL(8, 2) NULL,
  present_days DECIMAL(8, 2) NULL,
  half_days DECIMAL(8, 2) NULL,
  basic_pay DECIMAL(12, 2) NOT NULL DEFAULT 0,
  overtime DECIMAL(12, 2) NOT NULL DEFAULT 0,
  allowances DECIMAL(12, 2) NOT NULL DEFAULT 0,
  deductions DECIMAL(12, 2) NOT NULL DEFAULT 0,
  attendance_deductions DECIMAL(12, 2) NOT NULL DEFAULT 0,
  net_pay DECIMAL(12, 2) NOT NULL DEFAULT 0,
  created_by_user_id BIGINT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_payroll_employee_period (employee_id, period),
  KEY idx_payroll_period (period),
  CONSTRAINT fk_payroll_employee
    FOREIGN KEY (employee_id) REFERENCES employees (id)
    ON DELETE RESTRICT,
  CONSTRAINT fk_payroll_user
    FOREIGN KEY (created_by_user_id) REFERENCES app_users (id)
    ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS payroll_payments (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  payroll_run_id BIGINT UNSIGNED NOT NULL,
  amount DECIMAL(12, 2) NOT NULL,
  paid_on DATE NOT NULL,
  note VARCHAR(200) NOT NULL DEFAULT '',
  created_by_user_id BIGINT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_payroll_payments_run_date (payroll_run_id, paid_on),
  CONSTRAINT fk_payroll_payments_run
    FOREIGN KEY (payroll_run_id) REFERENCES payroll_runs (id)
    ON DELETE RESTRICT,
  CONSTRAINT fk_payroll_payments_user
    FOREIGN KEY (created_by_user_id) REFERENCES app_users (id)
    ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS activity_logs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  created_by_user_id BIGINT UNSIGNED NULL,
  user_name VARCHAR(100) NOT NULL,
  action VARCHAR(80) NOT NULL,
  detail VARCHAR(500) NOT NULL DEFAULT '',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_activity_logs_created (created_at),
  KEY idx_activity_logs_action (action),
  CONSTRAINT fk_activity_logs_user
    FOREIGN KEY (created_by_user_id) REFERENCES app_users (id)
    ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS app_settings (
  setting_key VARCHAR(64) NOT NULL,
  setting_value VARCHAR(255) NOT NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (setting_key)
) ENGINE=InnoDB;

-- QUERY TEMPLATES
-- These parameterized examples are documentation, not calls made by the frontend.

-- Authentication lookup: password verification must happen on a trusted backend.
-- Never expose password_hash to the browser; use a modern salted password hash.
SELECT id, employee_id, email, name, role, password_hash, is_active
FROM app_users
WHERE email = ? AND is_active = 1;

-- Read an account's granted module permissions after authentication.
SELECT permission_code
FROM app_user_permissions
WHERE user_id = ?
ORDER BY permission_code;

-- List staff accounts without exposing stored password hashes.
SELECT id, employee_id, email, name, role, is_active, created_at
FROM app_users
ORDER BY role, name;

-- Create or update an account. Generate password_hash on a trusted backend.
INSERT INTO app_users (
  employee_id, email, name, role, password_hash, is_active
) VALUES (?, ?, ?, ?, ?, 1);

UPDATE app_users
SET name = ?, is_active = ?, updated_at = CURRENT_TIMESTAMP
WHERE id = ?;

UPDATE app_users
SET password_hash = ?, updated_at = CURRENT_TIMESTAMP
WHERE id = ?;

-- Replace a user's module permissions in the same backend transaction.
START TRANSACTION;
DELETE FROM app_user_permissions WHERE user_id = ?;
-- Execute the next insert once per permission granted to the user.
INSERT INTO app_user_permissions (user_id, permission_code)
VALUES (?, ?);
COMMIT;

-- List employees.
SELECT id, emp_no, first_name, middle_name, last_name, full_name,
       contact, position, status, pay_type, rate
FROM employees
ORDER BY emp_no;

-- Add or edit an employee.
INSERT INTO employees (
  emp_no, first_name, middle_name, last_name, full_name,
  contact, position, status, pay_type, rate
) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'daily', ?);

UPDATE employees
SET first_name = ?, middle_name = ?, last_name = ?, full_name = ?,
    contact = ?, position = ?, status = ?, rate = ?
WHERE id = ?;

-- List inventory with the app's low-stock threshold (minimum 10).
SELECT id, code, name, category, item_type, color, thickness_value, thickness_unit, unit,
       quantity, min_stock, cost_price, selling_price, is_archived,
       CASE
         WHEN quantity <= 0 THEN 'Out of stock'
         WHEN quantity <= GREATEST(min_stock, 10) THEN 'Low stock'
         ELSE 'In stock'
       END AS stock_status
FROM inventory_items
WHERE (? IS NULL OR category = ?)
  AND (? = 1 OR is_archived = 0)
ORDER BY id ASC;

-- Add or edit an inventory item. For a new item, set quantity to zero first;
-- record any opening balance using the stock-in transaction below.
INSERT INTO inventory_items (
  code, name, category, item_type, color, thickness_value, thickness_unit, unit,
  quantity, min_stock, cost_price, selling_price, is_archived
) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, 0);

UPDATE inventory_items
SET name = ?, category = ?, item_type = ?, color = ?, thickness_value = ?, thickness_unit = ?,
    unit = ?, min_stock = ?, cost_price = ?, selling_price = ?
WHERE id = ?;

UPDATE inventory_items SET is_archived = 1 WHERE id = ?;
UPDATE inventory_items SET is_archived = 0 WHERE id = ?;

-- Stock in: run the update and insert in one transaction.
START TRANSACTION;
UPDATE inventory_items
SET quantity = quantity + ?
WHERE id = ? AND is_archived = 0;
-- The backend must confirm exactly one row changed; otherwise ROLLBACK.
INSERT INTO stock_movements (
  item_id, movement_type, quantity, unit, unit_cost, unit_price,
  reason, supplier, project_ref, created_by_user_id, created_by_name
) VALUES (?, 'in', ?, ?, ?, ?, ?, ?, ?, ?, ?);
COMMIT;

-- Stock out: run the conditional update and insert in one transaction.
START TRANSACTION;
UPDATE inventory_items
SET quantity = quantity - ?
WHERE id = ? AND is_archived = 0 AND quantity >= ?;
-- The backend must confirm exactly one row changed; otherwise ROLLBACK.
INSERT INTO stock_movements (
  item_id, movement_type, quantity, unit, unit_cost, unit_price,
  reason, supplier, project_ref, created_by_user_id, created_by_name
) VALUES (?, 'out', ?, ?, ?, ?, ?, '', ?, ?, ?);
COMMIT;

-- Stock movement history, optionally filtered by item and movement type.
SELECT sm.id, sm.item_id, i.code, i.name, i.category, sm.movement_type,
       sm.quantity, sm.unit, sm.unit_cost, sm.unit_price, sm.reason,
       sm.supplier, sm.project_ref, sm.created_by_name, sm.movement_at
FROM stock_movements AS sm
JOIN inventory_items AS i ON i.id = sm.item_id
WHERE (? IS NULL OR sm.item_id = ?)
  AND (? IS NULL OR sm.movement_type = ?)
  AND (? IS NULL OR i.category = ?)
  AND (? IS NULL OR sm.movement_at >= ?)
  AND (? IS NULL OR sm.movement_at < ?)
ORDER BY sm.movement_at DESC, sm.id DESC;

-- List customer inquiries.
SELECT id, customer_name, contact, subject, message, inquiry_type,
       status, notes, created_at, updated_at
FROM customer_inquiries
ORDER BY created_at DESC, id DESC;

-- Add an inquiry.
INSERT INTO customer_inquiries (
  customer_name, contact, subject, message, inquiry_type, status, notes
) VALUES (?, ?, ?, ?, ?, 'New', '');

-- Update inquiry status and notes.
UPDATE customer_inquiries
SET status = ?, notes = ?, updated_at = CURRENT_TIMESTAMP, updated_by_user_id = ?
WHERE id = ?;
-- The backend should append a timestamped note instead of discarding earlier notes.

-- Record attendance. The unique employee/date key makes re-saving a day an upsert.
INSERT INTO attendance_records (
  employee_id, attendance_date, status, created_by_user_id
) VALUES (?, ?, ?, ?)
ON DUPLICATE KEY UPDATE
  status = VALUES(status),
  created_by_user_id = VALUES(created_by_user_id),
  updated_at = CURRENT_TIMESTAMP;

SELECT id, employee_id, attendance_date, status
FROM attendance_records
WHERE attendance_date BETWEEN ? AND ?
ORDER BY attendance_date, employee_id;

-- Attendance totals used when calculating a weekly payroll run.
SELECT employee_id,
       SUM(CASE WHEN status = 'present' THEN 1
                WHEN status = 'half_day' THEN 0.5
                ELSE 0 END) AS paid_days,
       SUM(status = 'present') AS present_days,
       SUM(status = 'half_day') AS half_days,
       SUM(status = 'absent') AS absent_days
FROM attendance_records
WHERE attendance_date BETWEEN ? AND ?
GROUP BY employee_id;

-- Save or recalculate a weekly payroll run after calculating totals on the backend.
INSERT INTO payroll_runs (
  employee_id, period, pay_type, rate, days_worked, attendance_days,
  present_days, half_days, basic_pay, overtime, allowances, deductions,
  net_pay, created_by_user_id
) VALUES (?, ?, 'daily', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
ON DUPLICATE KEY UPDATE
  rate = VALUES(rate),
  days_worked = VALUES(days_worked),
  attendance_days = VALUES(attendance_days),
  present_days = VALUES(present_days),
  half_days = VALUES(half_days),
  basic_pay = VALUES(basic_pay),
  overtime = VALUES(overtime),
  allowances = VALUES(allowances),
  deductions = VALUES(deductions),
  net_pay = VALUES(net_pay),
  created_by_user_id = VALUES(created_by_user_id),
  updated_at = CURRENT_TIMESTAMP;

-- Payroll runs with total paid and remaining balance.
SELECT pr.id, pr.employee_id, e.emp_no, e.full_name, e.position, pr.period,
       pr.days_worked, pr.basic_pay, pr.overtime, pr.deductions, pr.net_pay,
       COALESCE(SUM(pp.amount), 0) AS paid,
       pr.net_pay - COALESCE(SUM(pp.amount), 0) AS balance
FROM payroll_runs AS pr
JOIN employees AS e ON e.id = pr.employee_id
LEFT JOIN payroll_payments AS pp ON pp.payroll_run_id = pr.id
WHERE (? IS NULL OR pr.period = ?)
GROUP BY pr.id, pr.employee_id, e.emp_no, e.full_name, e.position,
         pr.period, pr.days_worked, pr.basic_pay, pr.overtime,
         pr.deductions, pr.net_pay
ORDER BY pr.period DESC, e.full_name;

-- Delete an unpaid payroll run only; preserve runs that have payment history.
DELETE FROM payroll_runs
WHERE id = ?
  AND NOT EXISTS (
    SELECT 1
    FROM payroll_payments
    WHERE payroll_payments.payroll_run_id = payroll_runs.id
  );

-- Record a payroll payment and keep the run/payment writes atomic.
START TRANSACTION;
SELECT net_pay
FROM payroll_runs
WHERE id = ?
FOR UPDATE;
SELECT COALESCE(SUM(amount), 0) AS already_paid
FROM payroll_payments
WHERE payroll_run_id = ?;
-- The backend must reject a payment above net_pay - already_paid.
INSERT INTO payroll_payments (
  payroll_run_id, amount, paid_on, note, created_by_user_id
) VALUES (?, ?, ?, ?, ?);
COMMIT;

-- Activity log list and insert.
SELECT id, user_name, action, detail, created_at
FROM activity_logs
ORDER BY created_at DESC, id DESC
LIMIT ?;

INSERT INTO activity_logs (created_by_user_id, user_name, action, detail)
VALUES (?, ?, ?, ?);

-- Read and update simple application preferences, such as the active theme.
SELECT setting_key, setting_value
FROM app_settings
ORDER BY setting_key;

INSERT INTO app_settings (setting_key, setting_value)
VALUES (?, ?)
ON DUPLICATE KEY UPDATE
  setting_value = VALUES(setting_value),
  updated_at = CURRENT_TIMESTAMP;

-- Dashboard examples: stock alerts and today's movements.
SELECT
  SUM(quantity <= 0) AS out_of_stock_count,
  SUM(quantity > 0 AND quantity <= GREATEST(min_stock, 10)) AS low_stock_count,
  SUM(quantity > GREATEST(min_stock, 10)) AS in_stock_count
FROM inventory_items
WHERE is_archived = 0;

SELECT COUNT(*) AS movement_count
FROM stock_movements
WHERE movement_at >= CURRENT_DATE
  AND movement_at < CURRENT_DATE + INTERVAL 1 DAY;

-- Reports: inventory value and movement totals by category.
SELECT category,
       COUNT(*) AS item_count,
       SUM(quantity) AS total_quantity,
       SUM(quantity * cost_price) AS value_at_cost
FROM inventory_items
WHERE is_archived = 0
GROUP BY category
ORDER BY category;

SELECT i.category, sm.movement_type, SUM(sm.quantity) AS total_quantity
FROM stock_movements AS sm
JOIN inventory_items AS i ON i.id = sm.item_id
WHERE sm.movement_at >= ? AND sm.movement_at < ?
GROUP BY i.category, sm.movement_type
ORDER BY i.category, sm.movement_type;
