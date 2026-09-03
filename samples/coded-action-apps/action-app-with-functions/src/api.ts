import type { UiPath } from '@uipath/uipath-typescript/core';
import { Functions } from '@uipath/uipath-typescript/functions';
import type { ReviewDiscountInput, ReviewDiscountOutput } from '../coded-functions/lib/contract';

/**
 * The function's name in Orchestrator: `<process name>_<function name>`.
 * Update it if you deploy the function under a different process name.
 */
const REVIEW_DISCOUNT_FUNCTION = 'discount-approval-fn_review-discount';

export function createApi(sdk: UiPath) {
  const functions = new Functions(sdk);

  return {
    /** The function must be deployed to `folderId`, the folder the task is in. */
    reviewDiscount(input: ReviewDiscountInput, folderId: number) {
      return functions.invoke<ReviewDiscountInput, ReviewDiscountOutput>(
        { name: REVIEW_DISCOUNT_FUNCTION },
        input,
        { folderId },
      );
    },
  };
}
