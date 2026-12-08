export function notFound(_request, response) {
  response.status(404).json({ error: "Route not found." });
}

export function errorHandler(error, _request, response, next) {
  if (response.headersSent) return next(error);

  const status = Number(error.statusCode || error.status);
  const clientError = Number.isInteger(status) && status >= 400 && status < 500;
  const unavailable = status === 503;
  if (!clientError && !unavailable) console.error(error);

  response.status(clientError ? status : unavailable ? 503 : 500).json({
    error: clientError || unavailable ? error.message : "Internal server error.",
  });
}
