import { CheckCircle2, Lock, Scale, TriangleAlert } from 'lucide-react';
import { Button } from '@uipath/apollo-wind/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@uipath/apollo-wind/components/ui/card';
import { Input } from '@uipath/apollo-wind/components/ui/input';
import { Separator } from '@uipath/apollo-wind/components/ui/separator';
import { Spinner } from '@uipath/apollo-wind/components/ui/spinner';
import { Textarea } from '@uipath/apollo-wind/components/ui/textarea';
import type { ReviewDiscountOutput } from '../../coded-functions/lib/contract';

interface DecisionProps {
  discountText: string;
  discountValid: boolean;
  comments: string;
  /** Null until the function has checked the discount currently in the box. */
  review: ReviewDiscountOutput | null;
  reviewing: boolean;
  submitting: boolean;
  readOnly: boolean;
  onDiscountChange: (value: string) => void;
  onCommentsChange: (value: string) => void;
  onRecalculate: () => void;
  onComplete: (outcome: 'Approve' | 'Reject') => void;
}

export function Decision({
  discountText,
  discountValid,
  comments,
  review,
  reviewing,
  submitting,
  readOnly,
  onDiscountChange,
  onCommentsChange,
  onRecalculate,
  onComplete,
}: DecisionProps) {
  const locked = readOnly || submitting;
  const needsComment = review !== null && !review.withinPolicy && comments.trim() === '';

  return (
    <Card className="lg:sticky lg:top-20">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Scale className="size-4" />
          Decision
        </CardTitle>
      </CardHeader>

      <CardContent className="space-y-5">
        <form
          className="space-y-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (discountValid && !reviewing && !locked) onRecalculate();
          }}
        >
          <label htmlFor="discount" className="text-sm font-medium">
            Discount to approve (%)
          </label>
          <div className="flex gap-2">
            <Input
              id="discount"
              type="number"
              min={0}
              max={100}
              step="any"
              value={discountText}
              readOnly={locked}
              aria-invalid={discountValid ? undefined : true}
              onChange={(event) => onDiscountChange(event.target.value)}
            />
            <Button type="submit" variant="outline" disabled={!discountValid || reviewing || locked}>
              {reviewing ? <Spinner className="size-4" /> : 'Recalculate'}
            </Button>
          </div>
          {discountValid ? null : (
            <p className="text-destructive text-sm" role="alert">
              Enter a number from 0 to 100.
            </p>
          )}
        </form>

        <div role="status">
          <Verdict review={review} reviewing={reviewing} />
          <p className="text-muted-foreground mt-2 flex items-start gap-1.5 text-xs">
            <Lock className="mt-0.5 size-3 shrink-0" />
            Checked inside the function against a Secret asset. Costs and margins never reach this
            page.
          </p>
        </div>

        <Separator />

        <div className="space-y-2">
          <label htmlFor="comments" className="text-sm font-medium">
            Comments
          </label>
          <Textarea
            id="comments"
            rows={4}
            value={comments}
            readOnly={locked}
            onChange={(event) => onCommentsChange(event.target.value)}
          />
          {needsComment && !readOnly ? (
            <p className="text-muted-foreground text-sm">
              Add a comment to approve a discount below the minimum profit margin.
            </p>
          ) : null}
        </div>

        <div className="flex gap-2">
          <Button
            className="flex-1"
            variant="outline"
            disabled={locked}
            onClick={() => onComplete('Reject')}
          >
            Reject
          </Button>
          <Button
            className="flex-1"
            disabled={locked || reviewing || review === null || needsComment}
            onClick={() => onComplete('Approve')}
          >
            Approve
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function Verdict({
  review,
  reviewing,
}: {
  review: ReviewDiscountOutput | null;
  reviewing: boolean;
}) {
  if (reviewing) {
    return <p className="text-muted-foreground text-sm">Checking the discount…</p>;
  }
  if (!review) {
    return <p className="text-muted-foreground text-sm">Recalculate to check this discount.</p>;
  }
  return review.withinPolicy ? (
    <p className="rise-in flex items-center gap-2 text-sm font-medium text-emerald-600 dark:text-emerald-400">
      <CheckCircle2 className="size-4 shrink-0" />
      Within policy
    </p>
  ) : (
    <p className="rise-in flex items-center gap-2 text-sm font-medium text-amber-600 dark:text-amber-400">
      <TriangleAlert className="size-4 shrink-0" />
      Below minimum profit margin
    </p>
  );
}
