import { AlertCircle, Receipt, Tag } from 'lucide-react';
import { Badge } from '@uipath/apollo-wind/components/ui/badge';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@uipath/apollo-wind/components/ui/card';
import { Separator } from '@uipath/apollo-wind/components/ui/separator';
import { Skeleton } from '@uipath/apollo-wind/components/ui/skeleton';
import type { ReviewDiscountOutput } from '../../coded-functions/lib/contract';
import { formatMoney } from '../format';
import { productVisual } from '../product-visual';

interface OrderSummaryProps {
  review: ReviewDiscountOutput | null;
  /** The discount was edited after these figures were calculated. */
  stale: boolean;
  busy: boolean;
  failed: boolean;
}

export function OrderSummary({ review, stale, busy, failed }: OrderSummaryProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Receipt className="size-4" />
          Order
        </CardTitle>
        <CardDescription>
          Priced by the <code className="font-mono text-xs">review-discount</code> function. The
          browser sends product ids, quantities and a percentage only.
        </CardDescription>
      </CardHeader>

      <CardContent>
        <div aria-live="polite" aria-busy={busy}>
          {failed ? (
            <p className="text-destructive flex items-start gap-2 text-sm" role="alert">
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
              Couldn&apos;t price this order. Select Recalculate to try again.
            </p>
          ) : !review ? (
            <div className="space-y-2">
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-4/5" />
              <Skeleton className="h-6 w-1/2" />
            </div>
          ) : (
            <div className={stale || busy ? 'opacity-50 transition-opacity' : 'transition-opacity'}>
              <ul className="space-y-3 text-sm">
                {review.lines.map((line, index) => {
                  const { Icon, tile } = productVisual(line.sku);
                  return (
                    <li key={`${line.productId}-${index}`} className="flex items-center gap-3">
                      <span
                        className={`grid size-9 shrink-0 place-items-center rounded-md bg-gradient-to-br ${tile}`}
                      >
                        <Icon className="size-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{line.name}</span>
                        <span className="text-muted-foreground tabular-nums">
                          {formatMoney(line.unitPrice, review.currency)} × {line.quantity}
                        </span>
                      </span>
                      <span className="tabular-nums">
                        {formatMoney(line.lineTotal, review.currency)}
                      </span>
                    </li>
                  );
                })}
              </ul>

              <Separator className="my-4" />

              <dl className="space-y-1.5 text-sm">
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Subtotal</dt>
                  <dd className="tabular-nums">{formatMoney(review.subtotal, review.currency)}</dd>
                </div>

                <div className="flex items-center justify-between gap-3 text-emerald-600 dark:text-emerald-400">
                  <dt className="flex items-center gap-1.5">
                    <Tag className="size-3.5 shrink-0" />
                    Discount
                    <Badge variant="secondary">{review.discountPercent}% off</Badge>
                  </dt>
                  <dd className="tabular-nums">−{formatMoney(review.discount, review.currency)}</dd>
                </div>

                <Separator className="my-2" />

                <div className="flex items-baseline justify-between text-base font-semibold">
                  <dt>Total</dt>
                  <dd key={review.total} className="flash-value tabular-nums">
                    {formatMoney(review.total, review.currency)}
                  </dd>
                </div>
              </dl>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
