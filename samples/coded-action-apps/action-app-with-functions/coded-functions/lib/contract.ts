/** Types shared by the function and the app. Keep this file dependency-free. */

export interface Product {
  id: string;
  sku: string;
  name: string;
  unitPrice: number;
  currency: string;
}

export interface LineInput {
  productId: string;
  quantity: number;
}

export interface QuoteLine {
  productId: string;
  sku: string;
  name: string;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
}

export interface ReviewDiscountInput {
  items: LineInput[];
  discountPercent: number;
}

export interface ReviewDiscountOutput {
  lines: QuoteLine[];
  subtotal: number;
  discountPercent: number;
  discount: number;
  total: number;
  currency: string;
  /** The verdict only. Costs and the minimum profit margin must not reach the browser. */
  withinPolicy: boolean;
}
