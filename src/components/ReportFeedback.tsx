import { useEffect, useId, useRef } from 'react';
import type { Language } from '@/lib/i18n';
import { getReportStrings, termsHref, type ReportStrings } from '../lib/i18n/report';

export function ReportPrivacy({ lang }: { lang: Language }) {
  const s = getReportStrings(lang);
  return (
    <p className="pb-quick-meta-note report-privacy">
      <span>{s.quickTransportNote}</span>
      <a className="report-inline-link" href={`${termsHref(lang)}#bug-report-privacy`} target="_blank" rel="noreferrer">
        {s.storagePolicyLink}
      </a>
      <a className="report-inline-link" href="https://formspree.io/legal/privacy-policy/" target="_blank" rel="noreferrer">
        {s.privacyPolicyLink}
      </a>
    </p>
  );
}

interface ReportRecoveryProps {
  s: ReportStrings;
  state: 'ack_unconfirmed' | 'unknown' | 'rejected';
  retryAfterSec?: number;
  feedback: string | null;
  onCopy: () => void;
  onSave: () => void;
  onRetry: () => void;
}

export function ReportRecovery({ s, state, retryAfterSec, feedback, onCopy, onSave, onRetry }: ReportRecoveryProps) {
  const heading = useRef<HTMLParagraphElement>(null);
  const explanationId = useId();
  const rejected = state === 'rejected';
  const [title, body] = rejected
    ? [s.rejectedTitle, s.rejectedBody]
    : state === 'unknown'
      ? [s.unknownTitle, s.unknownBody]
      : [s.ackUnconfirmedTitle, s.ackUnconfirmedBody];

  // Keep focus on the outcome, never on an action that could send a duplicate.
  useEffect(() => {
    heading.current?.focus();
  }, [state]);

  return (
    <div className={`report-status-panel ${rejected ? 'is-failed' : 'is-unconfirmed'}`} role={rejected ? 'alert' : undefined}>
      <div className="report-status-copy">
        <p ref={heading} tabIndex={-1} className="report-status-heading" aria-describedby={explanationId}>
          {rejected && <span className="report-sr-only">{s.srRejected}</span>}
          {title}
        </p>
        <p id={explanationId} className="report-status-body">
          {body}
          {rejected && retryAfterSec ? ` ${s.rejectedRetryAfter.replace('{sec}', String(retryAfterSec))}` : ''}
        </p>
      </div>
      <div className="report-status-actions">
        <div className="report-status-actions-left">
          <button type="button" className="report-pill-tonal" onClick={onCopy}>
            {s.copyReport}
          </button>
          <button type="button" className="report-pill-tonal" onClick={onSave}>
            {s.downloadReport}
          </button>
        </div>
        <button type="button" className="report-pill-ghost" aria-describedby={explanationId} onClick={onRetry}>
          {rejected ? s.retrySubmit : s.resendAnyway}
        </button>
      </div>
      {feedback && <p role="status" className="report-inline-feedback">{feedback}</p>}
    </div>
  );
}
