import { defineFunction, defineSchema, FunctionError, logger } from '@uipath/coded-functions-js-sdk';
import { findProduct } from '../lib/catalogue.ts';
import type { QuoteLine, ReviewDiscountOutput } from '../lib/contract.ts';
import { readSecretAsset, robotConnection } from '../lib/orchestrator.ts';
import { meetsMinimumMargin, money, parsePolicy } from '../lib/policy.ts';

/** Secret asset holding the unit costs and the minimum profit margin. */
const DISCOUNT_POLICY_ASSET = 'discount-policy';

export default defineFunction({
  name: 'review-discount',
  description: 'Prices an order at a discount and checks it against the discount policy.',
  method: 'POST',
  path: '/review-discount',
  input: {
    type: 'object',
    properties: {
      items: {
        type: 'array',
        minItems: 1,
        maxItems: 50,
        items: {
          type: 'object',
          properties: {
            productId: { type: 'string', minLength: 1 },
            quantity: { type: 'integer', minimum: 1, maximum: 99 },
          },
          required: ['productId', 'quantity'],
          additionalProperties: false,
        },
      },
      discountPercent: { type: 'number', minimum: 0, maximum: 100 },
    },
    required: ['items', 'discountPercent'],
    additionalProperties: false,
  },
  output: defineSchema<ReviewDiscountOutput>(),
  handler: async (input, ctx) => {
    let currency = 'USD';

    const lines: QuoteLine[] = input.items.map((item) => {
      const product = findProduct(item.productId);
      if (!product) {
        throw new FunctionError(`Unknown product '${item.productId}'.`, 404, 'UNKNOWN_PRODUCT');
      }
      currency = product.currency;
      return {
        productId: product.id,
        sku: product.sku,
        name: product.name,
        unitPrice: product.unitPrice,
        quantity: item.quantity,
        lineTotal: money(product.unitPrice * item.quantity),
      };
    });

    const subtotal = money(lines.reduce((sum, line) => sum + line.lineTotal, 0));
    const discount = money((subtotal * input.discountPercent) / 100);
    const total = money(subtotal - discount);

    const policy = parsePolicy(await readSecretAsset(robotConnection(ctx), DISCOUNT_POLICY_ASSET));
    const withinPolicy = meetsMinimumMargin(input.items, total, policy);

    // Never log the costs or the margin.
    logger.info(`review-discount: ${input.discountPercent}% withinPolicy=${withinPolicy}`);

    return {
      lines,
      subtotal,
      discountPercent: input.discountPercent,
      discount,
      total,
      currency,
      withinPolicy,
    };
  },
});
