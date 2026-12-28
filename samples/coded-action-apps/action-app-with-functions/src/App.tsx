import { useEffect, useMemo, useRef, useState } from 'react';
import { useTheme } from 'next-themes';
import { BadgePercent } from 'lucide-react';
import { MessageSeverity, Theme, type Task } from '@uipath/coded-action-app';
import { Badge } from '@uipath/apollo-wind/components/ui/badge';
import { Spinner } from '@uipath/apollo-wind/components/ui/spinner';
import type { ReviewDiscountOutput } from '../coded-functions/lib/contract';
import { createApi } from './api';
import { Decision } from './components/Decision';
import { OrderSummary } from './components/OrderSummary';
import { RequestDetails } from './components/RequestDetails';
import { ThemeToggle } from './components/ThemeToggle';
import { isPercent, readTaskData, type TaskData } from './task-data';
import { codedActionApp, sdk } from './uipath';

/** Action Center's error code when the reviewer selects Cancel in its confirmation dialog. */
const COMPLETION_CANCELLED = 0;

export function App() {
  const { setTheme } = useTheme();
  const [task, setTask] = useState<Task | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const requested = useRef(false);

  useEffect(() => {
    // StrictMode runs effects twice in development.
    if (requested.current) return;
    requested.current = true;

    codedActionApp.getTask().then(
      (loaded) => {
        if (loaded.theme !== Theme.AutoTheme) {
          const isDark = loaded.theme === Theme.Dark || loaded.theme === Theme.DarkHighContrast;
          setTheme(isDark ? 'dark' : 'light');
        }
        setTask(loaded);
      },
      (error: unknown) => {
        console.error('Could not load the task:', error);
        setLoadFailed(true);
      },
    );
  }, [setTheme]);

  if (loadFailed) {
    return <Notice text="Couldn't load the task. Open this app from an Action Center task." />;
  }
  if (!task) {
    return (
      <div className="grid min-h-dvh place-items-center">
        <Spinner className="size-6" />
        <span className="sr-only">Loading the task</span>
      </div>
    );
  }

  const data = readTaskData(task.data);
  if (!data) {
    return (
      <Notice text="This task is missing its customer, items or requested discount. Check the inputs the automation sends." />
    );
  }
  return <Review task={task} data={data} />;
}

function Notice({ text }: { text: string }) {
  return (
    <div className="grid min-h-dvh place-items-center p-6">
      <p className="text-muted-foreground max-w-md text-center text-sm" role="alert">
        {text}
      </p>
    </div>
  );
}

function Review({ task, data }: { task: Task; data: TaskData }) {
  const api = useMemo(() => createApi(sdk), []);

  // A saved draft or a completed task carries the reviewer's own figure.
  const initialDiscount = data.approvedDiscountPercent ?? data.requestedDiscountPercent;

  const [discountText, setDiscountText] = useState(String(initialDiscount));
  const [comments, setComments] = useState(data.reviewerComments ?? '');
  const [review, setReview] = useState<ReviewDiscountOutput | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const [reviewFailed, setReviewFailed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [completed, setCompleted] = useState(false);

  const discountPercent = discountText.trim() === '' ? NaN : Number(discountText);
  const discountValid = isPercent(discountPercent);
  // Null once the discount is edited, until it is checked again.
  const current = review !== null && review.discountPercent === discountPercent ? review : null;

  // Stops a slow response from overwriting a newer one.
  const requestId = useRef(0);

  const runReview = async (percent: number) => {
    const id = ++requestId.current;
    setReviewing(true);
    setReviewFailed(false);
    try {
      const result = await api.reviewDiscount(
        {
          items: data.items.map(({ productId, quantity }) => ({ productId, quantity })),
          discountPercent: percent,
        },
        task.folderId,
      );
      if (id === requestId.current) setReview(result);
    } catch (error: unknown) {
      console.error('Could not review the discount:', error);
      if (id === requestId.current) {
        setReview(null);
        setReviewFailed(true);
      }
    } finally {
      if (id === requestId.current) setReviewing(false);
    }
  };

  const reviewedOnLoad = useRef(false);
  useEffect(() => {
    if (reviewedOnLoad.current) return;
    reviewedOnLoad.current = true;
    void runReview(initialDiscount);
  }, []);

  // Enables Action Center's Save button.
  const saveDraft = (percent: number, reviewerComments: string) => {
    codedActionApp.setTaskData({
      ...data,
      ...(isPercent(percent) ? { approvedDiscountPercent: percent } : {}),
      reviewerComments,
    });
  };

  const changeDiscount = (text: string) => {
    setDiscountText(text);
    saveDraft(text.trim() === '' ? NaN : Number(text), comments);
  };

  const changeComments = (text: string) => {
    setComments(text);
    saveDraft(discountPercent, text);
  };

  const complete = async (outcome: 'Approve' | 'Reject') => {
    setSubmitting(true);
    try {
      const response = await codedActionApp.completeTask(outcome, {
        customerName: data.customerName,
        items: data.items,
        requestedDiscountPercent: data.requestedDiscountPercent,
        reason: data.reason,
        reviewerComments: comments.trim(),
        ...(outcome === 'Approve' && current
          ? {
              approvedDiscountPercent: current.discountPercent,
              finalTotal: current.total,
              withinPolicy: current.withinPolicy,
            }
          : {}),
      });
      if (response.success) {
        setCompleted(true);
      } else if (response.errorCode !== COMPLETION_CANCELLED) {
        console.error('Action Center did not complete the task:', response);
        codedActionApp.showMessage("Couldn't complete the task. Try again.", MessageSeverity.Error);
      }
    } catch (error: unknown) {
      console.error('Could not complete the task:', error);
      codedActionApp.showMessage("Couldn't complete the task. Try again.", MessageSeverity.Error);
    } finally {
      setSubmitting(false);
    }
  };

  const readOnly = task.isReadOnly || completed;

  return (
    <div className="min-h-dvh">
      <header className="bg-background/70 sticky top-0 z-20 border-b backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-6 py-3">
          <div className="flex items-center gap-2">
            <div className="bg-primary/10 grid size-8 place-items-center rounded-md">
              <BadgePercent className="text-primary size-4" />
            </div>
            <span className="font-semibold">Discount Approval</span>
            {readOnly ? <Badge variant="secondary">Read only</Badge> : null}
          </div>
          <ThemeToggle />
        </div>
      </header>

      <main className="mx-auto grid max-w-6xl gap-6 px-6 py-6 lg:grid-cols-[1.4fr_1fr] lg:items-start">
        <div className="space-y-6">
          <RequestDetails data={data} />
          <OrderSummary
            review={review}
            stale={review !== null && current === null}
            busy={reviewing}
            failed={reviewFailed}
          />
        </div>
        <Decision
          discountText={discountText}
          discountValid={discountValid}
          comments={comments}
          review={current}
          reviewing={reviewing}
          submitting={submitting}
          readOnly={readOnly}
          onDiscountChange={changeDiscount}
          onCommentsChange={changeComments}
          onRecalculate={() => void runReview(discountPercent)}
          onComplete={(outcome) => void complete(outcome)}
        />
      </main>
    </div>
  );
}
