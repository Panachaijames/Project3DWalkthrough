// Small pieces the Library page's panels share. Every text from the library or the API goes in as React text.
import { CircleAlert } from 'lucide-react';
import type { ComponentProps, ReactNode } from 'react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { cn } from '@/lib/utils';
import { REVIEW_TEXT, num, type Failure, type Review } from './text';

/** A failed call: the API's problems as a list when it lists some (invalid_library_entry), else its message. */
export function FailureNote({ failure, testId = 'library-failure', children }: { failure: Failure; testId?: string; children?: ReactNode }) {
  const more = failure.problemCount - failure.problems.length;
  return (
    <Alert variant="destructive" data-testid={testId} data-code={failure.code}>
      <CircleAlert aria-hidden="true" />
      <AlertDescription>
        {failure.problems.length > 0 ? (
          <>
            <p>The library did not take it:</p>
            <ul className="list-disc pl-5" data-testid={`${testId}-problems`}>
              {failure.problems.map((p, i) => <li key={i}>{p}</li>)}
            </ul>
            {more > 0 && <p>and {num(more)} more</p>}
          </>
        ) : (
          <p data-testid={`${testId}-message`}>{failure.message}</p>
        )}
        {children}
      </AlertDescription>
    </Alert>
  );
}

/** A native select (fast, and the tests can drive it). */
export function SelectBox({ className, ...props }: ComponentProps<'select'>) {
  return (
    <select
      className={cn(
        'h-9 rounded-md border border-input bg-transparent px-2 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50',
        className,
      )}
      {...props}
    />
  );
}

const REVIEW_CLASS: Record<Review, string> = {
  new: 'border-border text-muted-foreground',
  ok: 'border-emerald-600/40 bg-emerald-50 text-emerald-800',
  flagged: 'border-amber-600/40 bg-amber-50 text-amber-900',
};

/** 'Not looked at yet' / 'Looks right' / 'Flagged'. */
export function ReviewBadge({ review, testId = 'review-state' }: { review: Review; testId?: string }) {
  return (
    <span className={cn('inline-flex w-fit shrink-0 items-center rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap', REVIEW_CLASS[review])} data-testid={testId} data-review={review}>
      {REVIEW_TEXT[review]}
    </span>
  );
}
