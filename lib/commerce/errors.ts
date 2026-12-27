export class CommerceError extends Error {
  readonly code: string;
  readonly statusCode: number;
  readonly recovery: string;

  constructor(
    code: string,
    message: string,
    statusCode = 400,
    recovery = "Check your request parameters and try again."
  ) {
    super(message);
    this.name = "CommerceError";
    this.code = code;
    this.statusCode = statusCode;
    this.recovery = recovery;
  }
}
