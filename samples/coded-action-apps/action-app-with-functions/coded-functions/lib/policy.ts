import { FunctionError } from '@uipath/coded-functions-js-sdk';
import type { LineInput } from './contract.ts';

interface DiscountPolicy {
  minMarginPercent: number;
  /** Unit cost by product id. */
  unitCosts: Record<string, number>;
}

const isAmount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0;

/** Throws on a malformed policy, so a broken asset never looks like an approved discount. */
export function parsePolicy(raw: string): DiscountPolicy {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    parsed = null;
  }

  const policy = parsed as Partial<DiscountPolicy> | null;
  if (
    !policy ||
    !isAmount(policy.minMarginPercent) ||
    policy.minMarginPercent >= 100 ||
    typeof policy.unitCosts !== 'object' ||
    policy.unitCosts === null ||
    !Object.values(policy.unitCosts).every(isAmount)
  ) {
    throw new FunctionError('The discount policy asset is not valid.', 500, 'POLICY_INVALID');
  }
  return { minMarginPercent: policy.minMarginPercent, unitCosts: policy.unitCosts };
}

export function meetsMinimumMargin(
  items: readonly LineInput[],
  total: number,
  policy: DiscountPolicy,
): boolean {
  const cost = items.reduce((sum, item) => {
    if (!Object.hasOwn(policy.unitCosts, item.productId)) {
      throw new FunctionError(
        `The discount policy has no cost for product '${item.productId}'.`,
        500,
        'POLICY_INCOMPLETE',
      );
    }
    return sum + policy.unitCosts[item.productId] * item.quantity;
  }, 0);

  return money(total - cost) >= money((total * policy.minMarginPercent) / 100);
}

/** Rounds to 2 decimal places. */
export function money(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}
