// An error that carries the HTTP status the client should see.
// Anything thrown that is NOT an HttpError is treated as a 500 by the error handler.
export class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }

  static badRequest(message, details) {
    return new HttpError(400, message, details);
  }
  static unauthorized(message = 'Not signed in') {
    return new HttpError(401, message);
  }
  static forbidden(message = 'You do not have permission to do that') {
    return new HttpError(403, message);
  }
  static notFound(message = 'Not found') {
    return new HttpError(404, message);
  }
  static conflict(message, details) {
    return new HttpError(409, message, details);
  }
}
