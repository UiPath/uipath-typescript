import { UiPathError } from './base';
import { ErrorMessages, ErrorType } from './constants';
import { ErrorParams } from './types';

/**
 * Error thrown when content is larger than the size limit of the call
 * Common scenarios:
 * - A download is larger than its `maxBytes` option
 *
 * The SDK enforces the limit itself, so the error has no HTTP status code.
 */
export class PayloadTooLargeError extends UiPathError {
  /** @internal */
  constructor(params: Partial<ErrorParams> = {}) {
    super(ErrorType.PAYLOAD_TOO_LARGE, {
      message: params.message || ErrorMessages.PAYLOAD_TOO_LARGE,
      statusCode: params.statusCode,
      requestId: params.requestId
    });
  }
}
