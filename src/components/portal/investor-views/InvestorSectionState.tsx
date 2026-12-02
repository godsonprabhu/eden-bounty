"use client";

import { AlertCircle, Inbox, Loader2, RefreshCw } from "lucide-react";

export function InvestorSectionLoading({ label = "Loading records..." }: { label?: string }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-line bg-panel py-14 text-center">
      <Loader2 className="h-6 w-6 animate-spin text-brand" aria-hidden="true" />
      <p className="mt-3 font-mono text-xs text-ink-subtle">{label}</p>
    </div>
  );
}

export function InvestorSectionError({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-col items-center justify-center rounded-lg border border-red-500/30 bg-red-500/10 p-8 text-center"
    >
      <AlertCircle className="h-7 w-7 text-red-500" aria-hidden="true" />
      <p className="mt-3 text-sm font-semibold text-ink">Unable to load records</p>
      <p className="mt-1 max-w-md text-xs text-ink-muted">{message}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-4 inline-flex cursor-pointer items-center gap-1.5 rounded border border-line-strong bg-panel px-3.5 py-2 font-mono text-xs font-semibold text-ink transition hover:border-brand hover:text-brand"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Retry</span>
        </button>
      )}
    </div>
  );
}

export function InvestorSectionEmpty({
  title = "No records available",
  description = "Information will be published when available.",
}: {
  title?: string;
  description?: string;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-line-strong bg-panel/60 px-6 py-14 text-center">
      <Inbox className="h-8 w-8 text-ink-subtle" aria-hidden="true" />
      <h2 className="mt-3 text-sm font-semibold text-ink">{title}</h2>
      <p className="mt-1 max-w-md text-xs text-ink-subtle">{description}</p>
    </div>
  );
}
