import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown } from '@/components/ui/Icons';
import type { Language } from '@/lib/i18n';
import { APP_VERSION, getReportStrings, termsHref } from '@/lib/i18n/report';
import {
  buildQuickSnapshotPayload,
  deriveDirection,
  formatCoarseEnv,
  formatEditionVersion,
  formatQuickReportText,
  generateIdempotencyKey,
  generateMockReceiptId,
  getCoarseEnv,
  submitReportOnce,
  type CoarseEnv,
  type LastConversion,
  type MockSubmitMode,
  type ReportSubmitState,
} from '@/lib/report';

// shortcut: existing endpoint retained as placeholder until receiver investigation concludes
const REPORT_ENDPOINT = 'https://formspree.io/f/moejyrpk';

interface QuickReportProps {
  lang: Language;
  context: LastConversion;
  fullReportHref: string;
  onFullReportClick?: () => void;
  devMockMode?: MockSubmitMode;
}

export function QuickReport({
  lang,
  context,
  fullReportHref,
  onFullReportClick,
  devMockMode,
}: QuickReportProps) {
  const s = getReportStrings(lang);
  const isDev = import.meta.env.DEV;
  const effectiveMock: MockSubmitMode = isDev ? (devMockMode ?? 'confirmed') : 'off';

  const [coarseEnv, setCoarseEnv] = useState<CoarseEnv>({ browser: 'unknown', os: 'unknown' });
  const [showDetails, setShowDetails] = useState(false);
  const [submitState, setSubmitState] = useState<ReportSubmitState>('ready');
  const [receiptId, setReceiptId] = useState<string | null>(null);
  const [receiptCopied, setReceiptCopied] = useState(false);
  const [retryAfterSec, setRetryAfterSec] = useState<number | undefined>(undefined);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [copyFallbackOpen, setCopyFallbackOpen] = useState(false);

  // Synchronous lock & generation guard (handoff: lock before first await, ignore late responses)
  const inFlightRef = useRef(false);
  const activeAttemptRef = useRef(context.attemptId);
  const idempotencyKeyRef = useRef<string>(generateIdempotencyKey());
  const timerRef = useRef<number | null>(null);
  const statusHeadingRef = useRef<HTMLParagraphElement | null>(null);
  const retryBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    setCoarseEnv(getCoarseEnv());
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  // When a new file/attempt supersedes an old one, rotate idempotency key and drop stale pending responses.
  useEffect(() => {
    if (activeAttemptRef.current === context.attemptId) return;
    const wasPending = inFlightRef.current;
    activeAttemptRef.current = context.attemptId;
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    inFlightRef.current = false;
    idempotencyKeyRef.current = generateIdempotencyKey();
    setReceiptId(null);
    setReceiptCopied(false);
    setRetryAfterSec(undefined);
    setFeedback(null);
    setCopyFallbackOpen(false);
    setSubmitState(wasPending ? 'invalidated' : 'ready');
  }, [context.attemptId]);

  const basisLabels = useMemo(
    () => ({
      manual: s.basisManual,
      format_candidate: s.basisFormatCandidate,
      minimum: s.basisMinimum,
      user_correction: s.basisUserCorrection,
      unknown: s.basisUnknown,
    }),
    [s]
  );

  const countKindLabels = useMemo(
    () => ({
      scanned: s.countKindScanned,
      target: s.countKindTarget,
      unknown: s.countKindUnknown,
    }),
    [s]
  );

  const srcText = formatEditionVersion(context.sourceEdition, context.sourceVersion, {
    editionJavaLong: s.editionJavaLong,
    editionBedrockLong: s.editionBedrockLong,
    fallback: s.unknownText,
  });

  const dstText = formatEditionVersion(context.targetEdition, context.targetVersion, {
    editionJavaLong: s.editionJavaLong,
    editionBedrockLong: s.editionBedrockLong,
    fallback: context.stage === 'preview' ? s.unselectedText : s.unknownText,
  });

  const derivedDir = deriveDirection(context.sourceEdition, context.targetEdition) ?? 'unknown';
  const diagTriple = `${context.stage} / ${context.reason} / ${context.detail}`;
  const sizeCountText = `${context.sizeBand} / ${context.countBand} (${countKindLabels[context.countKind]})`;

  const quickText = useMemo(
    () =>
      formatQuickReportText(context, coarseEnv, {
        diag: s.quickKeyDiag,
        source: s.quickKeySource,
        target: s.quickKeyTarget,
        direction: s.quickKeyDirection,
        basis: s.quickKeyBasis,
        declared: s.quickKeyDeclared,
        reference: s.quickKeyReference,
        sizeCount: s.quickKeySizeCount,
        version: s.quickKeyApp,
        env: s.quickKeyEnv,
        excluded: s.quickKeyExcluded,
        excludedVal: s.quickValExcluded,
        unselectedText: s.unselectedText,
        unknownText: s.unknownText,
        editionJavaLong: s.editionJavaLong,
        editionBedrockLong: s.editionBedrockLong,
        basisLabels,
        countKindLabels,
      }),
    [context, coarseEnv, s, basisLabels, countKindLabels]
  );

  const handleSubmit = async () => {
    // Synchronous lock before any async work prevents double-submit
    if (inFlightRef.current || submitState === 'invalidated' || submitState === 'confirmed') return;
    inFlightRef.current = true;

    const sendAttemptId = context.attemptId;
    const frozenPayload = buildQuickSnapshotPayload(context, coarseEnv);
    const idempotencyKey = idempotencyKeyRef.current;

    setFeedback(null);
    setRetryAfterSec(undefined);
    setSubmitState('pending');

    if (isDev && effectiveMock !== 'off') {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      if (effectiveMock === 'pending') return;
      timerRef.current = window.setTimeout(() => {
        if (activeAttemptRef.current !== sendAttemptId) return;
        inFlightRef.current = false;
        if (effectiveMock === 'confirmed') {
          setReceiptId(generateMockReceiptId());
          setSubmitState('confirmed');
          requestAnimationFrame(() => statusHeadingRef.current?.focus());
        } else if (effectiveMock === 'rejected') {
          setRetryAfterSec(30);
          setSubmitState('rejected');
          requestAnimationFrame(() => retryBtnRef.current?.focus());
        } else if (effectiveMock === 'invalidated') {
          setSubmitState('invalidated');
          requestAnimationFrame(() => statusHeadingRef.current?.focus());
        } else {
          setSubmitState(effectiveMock);
          requestAnimationFrame(() => retryBtnRef.current?.focus());
        }
      }, 550);
      return;
    }

    const outcome = await submitReportOnce(frozenPayload, {
      endpoint: REPORT_ENDPOINT,
      idempotencyKey,
    });

    // Ignore late responses if the user moved to another file/attempt
    if (activeAttemptRef.current !== sendAttemptId) return;
    inFlightRef.current = false;

    if (outcome.status === 'confirmed') {
      setReceiptId(outcome.receiptId);
      setSubmitState('confirmed');
      requestAnimationFrame(() => statusHeadingRef.current?.focus());
    } else if (outcome.status === 'rejected') {
      setRetryAfterSec(outcome.retryAfterSec);
      setSubmitState('rejected');
      requestAnimationFrame(() => retryBtnRef.current?.focus());
    } else {
      setSubmitState(outcome.status);
      requestAnimationFrame(() => retryBtnRef.current?.focus());
    }
  };

  const copyQuick = async () => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('clipboard_unavailable');
      await navigator.clipboard.writeText(quickText);
      setCopyFallbackOpen(false);
      setFeedback(s.copiedReport);
    } catch {
      setCopyFallbackOpen(true);
      setFeedback(s.copyFallbackHint);
    }
  };

  const saveQuick = () => {
    try {
      const blob = new Blob([quickText], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const dateStr = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `packbridge-quick-report-${dateStr}.txt`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setFeedback(s.savedReport);
    } catch {
      /* ignore */
    }
  };

  const copyReceiptCode = async () => {
    if (!receiptId) return;
    try {
      if (!navigator.clipboard?.writeText) throw new Error('clipboard_unavailable');
      await navigator.clipboard.writeText(receiptId);
      setReceiptCopied(true);
      window.setTimeout(() => setReceiptCopied(false), 1800);
    } catch {
      setReceiptCopied(false);
    }
  };

  const isPending = submitState === 'pending';
  const showConsentRow = submitState === 'ready' || submitState === 'pending';
  const statusAnnouncement =
    submitState === 'pending'
      ? s.submittingHint
      : submitState === 'confirmed'
        ? `${s.srConfirmed}${s.confirmedTitle}`
        : submitState === 'ack_unconfirmed'
          ? `${s.srAckUnconfirmed}${s.ackUnconfirmedTitle}`
          : submitState === 'unknown'
            ? `${s.srUnknown}${s.unknownTitle}`
            : submitState === 'invalidated'
              ? `${s.srInvalidated}${s.invalidatedTitle}`
              : feedback ?? '';

  return (
    <section
      className="pb-quick-report"
      aria-labelledby="pb-quick-report-title"
      onClick={(e) => e.stopPropagation()}
    >
      {/* Pre-existing live status region per handoff A11y rule */}
      <div className="report-sr-only" role="status" aria-live="polite" aria-atomic="true">
        {statusAnnouncement}
      </div>

      <div className="pb-quick-inset">
        <div className="pb-quick-header">
          <h2 id="pb-quick-report-title" className="pb-quick-title">
            {context.reason === 'zero_converted' ? s.quickTitleZeroConverted : s.quickTitle}
          </h2>
          <p id="pb-quick-lead" className="pb-quick-lead">
            {s.quickLead}{' '}
            <a href={`${termsHref(lang)}#bug-report-privacy`} className="report-inline-link">
              {s.quickDetailLink}
            </a>
          </p>
        </div>

        <div className="report-disclosure-group">
        <button
          type="button"
          className="report-disclosure-btn"
          aria-expanded={showDetails}
          aria-controls="pb-quick-detail-panel"
          onClick={() => setShowDetails((prev) => !prev)}
        >
          <span>{s.quickDetailToggle}</span>
          <span className="t-acc-chevron" data-open={showDetails ? 'true' : 'false'}>
            <ChevronDown size={16} aria-hidden="true" />
          </span>
        </button>

        <div id="pb-quick-detail-panel" className="report-disclosure-body" hidden={!showDetails}>
          <ul className="pb-quick-list">
            <li>
              <span className="pb-quick-key">{s.quickKeyDiag}:</span>{' '}
              <span className="pb-quick-val">{diagTriple}</span>
            </li>
            <li>
              <span className="pb-quick-key">{s.quickKeySource}:</span>{' '}
              <span className="pb-quick-val">{srcText}</span>
            </li>
            <li>
              <span className="pb-quick-key">{s.quickKeyTarget}:</span>{' '}
              <span className="pb-quick-val">{dstText}</span>
            </li>
            <li>
              <span className="pb-quick-key">{s.quickKeyDirection}:</span>{' '}
              <span className="pb-quick-val">{derivedDir}</span>
            </li>
            {context.sourceBasis && (
              <li>
                <span className="pb-quick-key">{s.quickKeyBasis}:</span>{' '}
                <span className="pb-quick-val">
                  {basisLabels[context.sourceBasis]} ({context.sourceBasis})
                </span>
              </li>
            )}
            {context.declaredFormat && (
              <li>
                <span className="pb-quick-key">{s.quickKeyDeclared}:</span>{' '}
                <span className="pb-quick-val">JE pack_format {context.declaredFormat}</span>
              </li>
            )}
            {context.declaredMinimum && (
              <li>
                <span className="pb-quick-key">{s.quickKeyDeclared}:</span>{' '}
                <span className="pb-quick-val">BE min_engine_version {context.declaredMinimum}</span>
              </li>
            )}
            {context.referenceVersion && (
              <li>
                <span className="pb-quick-key">{s.quickKeyReference}:</span>{' '}
                <span className="pb-quick-val">{context.referenceVersion}</span>
              </li>
            )}
            <li>
              <span className="pb-quick-key">{s.quickKeySizeCount}:</span>{' '}
              <span className="pb-quick-val">{sizeCountText}</span>
            </li>
            <li>
              <span className="pb-quick-key">{s.quickKeyApp}:</span>{' '}
              <span className="pb-quick-val">v{APP_VERSION}</span>
            </li>
            <li>
              <span className="pb-quick-key">{s.quickKeyEnv}:</span>{' '}
              <span className="pb-quick-val">{formatCoarseEnv(coarseEnv)}</span>
            </li>
            <li>
              <span className="pb-quick-key">{s.quickKeyExcluded}:</span>{' '}
              <span className="pb-quick-val">{s.quickValExcluded}</span>
            </li>
          </ul>

          {submitState === 'ready' && (
            <>
              <div className="report-action-row">
                <button type="button" className="report-pill-tonal is-compact" onClick={copyQuick}>
                  {s.copyReport}
                </button>
                <button type="button" className="report-pill-tonal is-compact" onClick={saveQuick}>
                  {s.downloadReport}
                </button>
              </div>
              {feedback && <p className="report-inline-feedback">{feedback}</p>}
            </>
          )}
        </div>
      </div>
      </div>

      {isPending && (
        <p className="report-hint-v2 pb-quick-inset" aria-busy="true">
          {s.submittingHint}
        </p>
      )}

      {submitState === 'confirmed' && (
        <div className="pb-quick-inset">
          <p ref={statusHeadingRef} tabIndex={-1} className="pb-quick-title">
            <span className="report-sr-only">{s.srConfirmed}</span>
            {s.quickConfirmedTitle}
          </p>
          <p className="pb-quick-lead">{s.confirmedBody}</p>
          {receiptId && (
            <div className="report-receipt-pill">
              <div className="report-receipt-pill-meta">
                <span className="report-receipt-pill-label">{s.receiptPillLabel}</span>
                <code className="report-receipt-code">{receiptId}</code>
              </div>
              <button
                type="button"
                className="report-receipt-copy-pill"
                onClick={copyReceiptCode}
              >
                {receiptCopied ? s.copiedReceipt : s.copyReceipt}
              </button>
            </div>
          )}
        </div>
      )}

      {submitState === 'ack_unconfirmed' && (
        <div className="report-status-panel is-unconfirmed">
          <div className="report-status-copy">
            <p className="report-status-heading">
              <span className="report-sr-only">{s.srAckUnconfirmed}</span>
              {s.ackUnconfirmedTitle}
            </p>
            <p className="report-status-body">{s.ackUnconfirmedBody}</p>
          </div>
          <div className="report-status-actions">
            <div className="report-status-actions-left">
              <button type="button" className="report-pill-tonal" onClick={copyQuick}>
                {s.copyReport}
              </button>
              <button type="button" className="report-pill-tonal" onClick={saveQuick}>
                {s.downloadReport}
              </button>
            </div>
            <button
              ref={retryBtnRef}
              type="button"
              className="report-pill-primary"
              onClick={() => void handleSubmit()}
            >
              {s.resendAnyway}
            </button>
          </div>
          {feedback && <p className="report-inline-feedback">{feedback}</p>}
        </div>
      )}

      {submitState === 'unknown' && (
        <div className="report-status-panel is-unconfirmed">
          <div className="report-status-copy">
            <p className="report-status-heading">
              <span className="report-sr-only">{s.srUnknown}</span>
              {s.unknownTitle}
            </p>
            <p className="report-status-body">{s.unknownBody}</p>
          </div>
          <div className="report-status-actions">
            <div className="report-status-actions-left">
              <button type="button" className="report-pill-tonal" onClick={copyQuick}>
                {s.copyReport}
              </button>
              <button type="button" className="report-pill-tonal" onClick={saveQuick}>
                {s.downloadReport}
              </button>
            </div>
            <button
              ref={retryBtnRef}
              type="button"
              className="report-pill-primary"
              onClick={() => void handleSubmit()}
            >
              {s.resendAnyway}
            </button>
          </div>
          {feedback && <p className="report-inline-feedback">{feedback}</p>}
        </div>
      )}

      {submitState === 'rejected' && (
        <div className="report-status-panel is-failed" role="alert">
          <div className="report-status-copy">
            <p className="report-status-heading">
              <span className="report-sr-only">{s.srRejected}</span>
              {s.rejectedTitle}
            </p>
            <p className="report-status-body">
              {s.rejectedBody}
              {retryAfterSec ? ` ${s.rejectedRetryAfter.replace('{sec}', String(retryAfterSec))}` : ''}
            </p>
          </div>
          <div className="report-status-actions">
            <div className="report-status-actions-left">
              <button type="button" className="report-pill-tonal" onClick={copyQuick}>
                {s.copyReport}
              </button>
              <button type="button" className="report-pill-tonal" onClick={saveQuick}>
                {s.downloadReport}
              </button>
            </div>
            <button
              ref={retryBtnRef}
              type="button"
              className="report-pill-primary"
              onClick={() => void handleSubmit()}
            >
              {s.retrySubmit}
            </button>
          </div>
          {feedback && <p className="report-inline-feedback">{feedback}</p>}
        </div>
      )}

      {submitState === 'invalidated' && (
        <div className="report-status-panel is-unconfirmed">
          <div className="report-status-copy">
            <p ref={statusHeadingRef} tabIndex={-1} className="report-status-heading">
              <span className="report-sr-only">{s.srInvalidated}</span>
              {s.invalidatedTitle}
            </p>
            <p className="report-status-body">{s.invalidatedBody}</p>
          </div>
        </div>
      )}

      {copyFallbackOpen && (
        <textarea
          readOnly
          className="report-copy-fallback"
          rows={6}
          value={quickText}
          aria-label={s.preview}
          onFocus={(e) => e.currentTarget.select()}
        />
      )}

      {showConsentRow ? (
        <div className="pb-quick-actions">
          <a
            href={fullReportHref}
            data-astro-prefetch="tap"
            className="report-pill-ghost"
            onClick={onFullReportClick}
          >
            {s.quickFullLink}
          </a>
          <button
            type="button"
            className="report-pill-primary"
            aria-describedby="pb-quick-lead"
            disabled={isPending}
            aria-busy={isPending}
            onClick={() => void handleSubmit()}
          >
            {isPending && <span className="report-spinner" aria-hidden="true" />}
            <span>{isPending ? s.submitting : s.quickConsentBtn}</span>
          </button>
        </div>
      ) : (
        <div className="pb-quick-actions">
          <a
            href={fullReportHref}
            data-astro-prefetch="tap"
            className="report-pill-ghost"
            onClick={onFullReportClick}
          >
            {s.quickFullLink}
          </a>
        </div>
      )}
    </section>
  );
}
