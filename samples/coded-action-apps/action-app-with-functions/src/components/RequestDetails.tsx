import { MessageSquareQuote } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@uipath/apollo-wind/components/ui/card';
import type { TaskData } from '../task-data';

export function RequestDetails({ data }: { data: TaskData }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <MessageSquareQuote className="size-4" />
          Request
        </CardTitle>
      </CardHeader>
      <CardContent>
        <dl className="grid gap-4 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-muted-foreground">Customer</dt>
            <dd className="mt-1 font-medium">{data.customerName}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Requested discount</dt>
            <dd className="mt-1 font-medium tabular-nums">{data.requestedDiscountPercent}%</dd>
          </div>
          {data.reason ? (
            <div className="sm:col-span-2">
              <dt className="text-muted-foreground">Reason</dt>
              <dd className="mt-1">{data.reason}</dd>
            </div>
          ) : null}
        </dl>
      </CardContent>
    </Card>
  );
}
