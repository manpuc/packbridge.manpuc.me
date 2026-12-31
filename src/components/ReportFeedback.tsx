import { useEffect, useId, useRef, useState } from 'react';
import { REPORT_PREVIEW } from '../lib/report';
import type { Language } from '@/lib/i18n';
import { getReportStrings, termsHref, type ReportStrings } from '../lib/i18n/report';

// A timer can fire before React has mounted the result, especially on a busy tab.
export function focusReportResult(node: HTMLElement | null) {
  node?.focus();
}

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

const RETRY_UNTIL = 'pb_report_retry_until';

// Share only the server deadline within this tab. Mock waits stay in the preview component.
export function useReportRetry() {
  const [until, setUntil] = useState(0);
  const [now, setNow] = useState(0);

  useEffect(() => {
    if (REPORT_PREVIEW) return;
    const restore = () => {
      try {
        const saved = Number(sessionStorage.getItem(RETRY_UNTIL));
        if (Number.isSafeInteger(saved) && saved > Date.now()) {
          setNow(Date.now());
          setUntil(saved);
        } else if (saved) {
          sessionStorage.removeItem(RETRY_UNTIL);
        }
      } catch { /* Storage is optional. */ }
    };
    restore();
    window.addEventListener('pageshow', restore);
    return () => window.removeEventListener('pageshow', restore);
  }, []);

  const retryAfterSec = Math.max(0, Math.ceil((until - now) / 1000));
  useEffect(() => {
    if (until <= now) return;
    const timer = window.setTimeout(() => setNow(Date.now()), Math.min(1000, until - Date.now()));
    return () => window.clearTimeout(timer);
  }, [until, now]);

  function setRetryAfterSec(seconds?: number) {
    const start = Date.now();
    const deadline = seconds ? start + seconds * 1000 : 0;
    setNow(start);
    setUntil(deadline);
    if (deadline && !REPORT_PREVIEW) {
      try { sessionStorage.setItem(RETRY_UNTIL, String(deadline)); } catch { /* Keep the in-memory wait. */ }
    }
  }
  return { retryAfterSec, setRetryAfterSec };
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
          {rejected && retryAfterSec ? (
            <span aria-live="off"> {s.rejectedRetryAfter.replace('{sec}', String(retryAfterSec))}</span>
          ) : null}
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
        <button type="button" className="report-pill-ghost" aria-describedby={explanationId} disabled={rejected && Boolean(retryAfterSec)} onClick={onRetry}>
          {rejected ? s.retrySubmit : s.resendAnyway}
        </button>
      </div>
      {feedback && <p role="status" className="report-inline-feedback">{feedback}</p>}
    </div>
  );
}
