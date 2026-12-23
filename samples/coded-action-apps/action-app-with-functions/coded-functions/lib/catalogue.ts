import type { Product } from './contract.ts';

const PRODUCTS: readonly Product[] = [
  { id: 'p-1001', sku: 'DESK-01', name: 'Standing desk', unitPrice: 749, currency: 'USD' },
  { id: 'p-1002', sku: 'DESK-02', name: 'Compact writing desk', unitPrice: 389, currency: 'USD' },
  { id: 'p-1003', sku: 'CHAIR-01', name: 'Ergonomic task chair', unitPrice: 429.5, currency: 'USD' },
  { id: 'p-1004', sku: 'CHAIR-02', name: 'Draughtsman stool', unitPrice: 219, currency: 'USD' },
  { id: 'p-1005', sku: 'MON-01', name: '27" 4K monitor', unitPrice: 519.99, currency: 'USD' },
  { id: 'p-1006', sku: 'MON-02', name: '34" ultrawide', unitPrice: 899, currency: 'USD' },
  { id: 'p-1007', sku: 'KEY-01', name: 'Mechanical keyboard', unitPrice: 89.9, currency: 'USD' },
  { id: 'p-1008', sku: 'KEY-02', name: 'Vertical mouse', unitPrice: 54.25, currency: 'USD' },
  { id: 'p-1009', sku: 'DOCK-01', name: 'USB-C dock', unitPrice: 179, currency: 'USD' },
  { id: 'p-1010', sku: 'LAMP-01', name: 'Desk lamp', unitPrice: 42, currency: 'USD' },
  { id: 'p-1011', sku: 'LAMP-02', name: 'Monitor light bar', unitPrice: 68.5, currency: 'USD' },
  { id: 'p-1012', sku: 'ACC-01', name: 'Acoustic desk divider', unitPrice: 96, currency: 'USD' },
];

export function findProduct(id: string): Product | undefined {
  return PRODUCTS.find((p) => p.id === id);
}
