export abstract class DomainError extends Error {
  protected constructor(
    public readonly code: string,
    message: string,
    public readonly publicDetails?: Record<string, string>,
  ) {
    super(message);
    this.name = new.target.name;
  }
}
