import { DomainError } from '../../../../shared-kernel/domain/domain-error';

export type MomentErrorCode =
  | 'MOMENT_INPUT_INVALID'
  | 'MOMENT_CONFLICT'
  | 'MOMENT_FORBIDDEN'
  | 'MOMENT_NOT_FOUND'
  | 'MOMENT_MEDIA_UNAVAILABLE';

export class MomentError extends DomainError {
  constructor(code: MomentErrorCode, message: string) {
    super(code, message);
  }
}

export const momentError = {
  invalidInput: (message: string) =>
    new MomentError('MOMENT_INPUT_INVALID', message),
  conflict: (message: string) => new MomentError('MOMENT_CONFLICT', message),
  forbidden: (message: string) => new MomentError('MOMENT_FORBIDDEN', message),
  notFound: (message: string) => new MomentError('MOMENT_NOT_FOUND', message),
  mediaUnavailable: (message: string) =>
    new MomentError('MOMENT_MEDIA_UNAVAILABLE', message),
};
