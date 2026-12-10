export function notFound(_request, response) {
  response.status(404).json({ error: "Route not found." });
}

// Messages for the unique constraints a user can realistically hit from the app.
const uniqueMessages = {
  app_users_email_key: "That email is already registered.",
  app_users_employee_id_key: "That employee already has a login account.",
  employees_emp_no_key: "That Employee ID already exists.",
  inventory_items_code_key: "That item code already exists.",
  attendance_records_employee_id_attendance_date_key: "Attendance for that employee and date already exists. Reload and try again.",
  payroll_runs_employee_id_period_key: "A payroll run for that employee and period already exists. Reload and try again.",
};

// Known PostgreSQL failures that are caused by the request, not by the server. Only a fixed
// message is returned, never raw database text. Everything else still logs and returns a 500.
function postgresClientError(error) {
  if (typeof error.code !== "string") return null;
  if (error.code === "23505") {
    return {
      status: 409,
      message: uniqueMessages[error.constraint]
        || "That value already exists. Reload the page and try again.",
    };
  }
  if (error.code === "23503") return { status: 409, message: "This change conflicts with related records. Reload the page and try again." };
  if (error.code === "23514" || error.code === "23502") return { status: 400, message: "One of the values is not allowed." };
  if (error.code.startsWith("22")) return { status: 400, message: "One of the values is not valid." };
  return null;
}

export function errorHandler(error, _request, response, next) {
  if (response.headersSent) return next(error);

  const databaseError = postgresClientError(error);
  if (databaseError) {
    // Keep the real reason in the server log for debugging, but out of the response.
    console.warn(`Database rejected a request (${error.code}${error.constraint ? `, ${error.constraint}` : ""}): ${error.detail || error.message}`);
    return response.status(databaseError.status).json({ error: databaseError.message });
  }

  const status = Number(error.statusCode || error.status);
  const clientError = Number.isInteger(status) && status >= 400 && status < 500;
  const unavailable = status === 503;
  if (!clientError && !unavailable) console.error(error);

  response.status(clientError ? status : unavailable ? 503 : 500).json({
    error: clientError || unavailable ? error.message : "Internal server error.",
  });
}
