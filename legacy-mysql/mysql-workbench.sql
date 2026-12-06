-- MySQL 8.0+ setup script for Nick's Glass & Aluminum.
-- Run this file in MySQL Workbench to create an empty application database.
-- Existing browser-local application records are not included in this schema script.
-- Create user accounts through a trusted backend using securely generated password hashes.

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

-- Match the app's initial light theme without overwriting an existing preference.
INSERT IGNORE INTO app_settings (setting_key, setting_value)
VALUES ('theme', 'light');

-- The application currently stores records in browser IndexedDB. This script
-- creates empty business tables; export/import existing records separately.
