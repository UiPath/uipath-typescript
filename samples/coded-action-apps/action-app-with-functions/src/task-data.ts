import type { LineInput } from '../coded-functions/lib/contract';

/** The task's inputs, plus its outputs once saved or completed. */
export interface TaskData {
  customerName: string;
  items: LineInput[];
  requestedDiscountPercent: number;
  reason?: string;
  approvedDiscountPercent?: number;
  finalTotal?: number;
  withinPolicy?: boolean;
  reviewerComments?: string;
}

/** Returns null when a required input is missing or has the wrong type. */
export function readTaskData(data: unknown): TaskData | null {
  if (typeof data !== 'object' || data === null) return null;
  const task = data as Partial<TaskData>;

  if (typeof task.customerName !== 'string') return null;
  if (!isPercent(task.requestedDiscountPercent)) return null;
  if (!Array.isArray(task.items) || task.items.length === 0) return null;
  if (!task.items.every((i) => typeof i?.productId === 'string' && Number.isInteger(i.quantity))) {
    return null;
  }
  return task as TaskData;
}

export function isPercent(value: unknown): value is number {
  return typeof value === 'number' && value >= 0 && value <= 100;
}
