export function notFound(_request, response) {
  response.status(404).json({ error: "Route not found." });
}

// Known PostgreSQL failures that are caused by the request, not by the server.
// Only a fixed message is returned, never the raw database error text.
function postgresClientError(error) {
  if (typeof error.code !== "string") return null;
  if (error.code === "23505") return { status: 409, message: "A record with the same unique value (such as an email, item code or employee number) already exists." };
  if (error.code === "23503") return { status: 409, message: "This change conflicts with related records. Reload and try again." };
  if (error.code === "23514" || error.code === "23502") return { status: 400, message: "One of the values is not allowed." };
  if (error.code.startsWith("22")) return { status: 400, message: "One of the values is not valid." };
  return null;
}

export function errorHandler(error, _request, response, next) {
  if (response.headersSent) return next(error);

  const databaseError = postgresClientError(error);
  if (databaseError) {
    return response.status(databaseError.status).json({ error: databaseError.message });
  }

  const status = Number(error.statusCode || error.status);
  const clientError = Number.isInteger(status) && status >= 400 && status < 500;
  if (!clientError) console.error(error);

  response.status(clientError ? status : 500).json({
    error: clientError ? error.message : "Internal server error.",
  });
}
