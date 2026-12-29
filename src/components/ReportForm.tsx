import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Check, ChevronDown } from '@/components/ui/Icons';
import type { Language } from '@/lib/i18n';
import { APP_VERSION, getReportStrings, LAST_CONVERSION_KEY, termsHref } from '@/lib/i18n/report';
import {
  buildFullReportPayload,
  CREDIT_NAME_MAX_CHARS,
  createAttemptId,
  formatCoarseEnv,
  formatFileSize,
  formatFullReportText,
  generateIdempotencyKey,
  generateMockReceiptId,
  getCoarseEnv,
  getVersionOptions,
  isValidLastConversion,
  maskLogForReport,
  REPORT_LOG_SUBMIT_LIMIT,
  submitReportOnce,
  validateCreditDisplayName,
  type CoarseEnv,
  type CreditNameValidationError,
  type LastConversion,
  type MockSubmitMode,
  type ReportAutoKey,
  type ReportEdition,
  type ReportKind,
  type ReportSubmitState,
  type SourceBasis,
} from '@/lib/report';
import { FluidSegmentedControl } from '@/components/ui/FluidSegmentedControl';
import { TonalSelect } from '@/components/ui/TonalSelect';

export type { LastConversion };

// shortcut: existing endpoint retained as transport adapter default until receiver investigation concludes
const REPORT_ENDPOINT = 'https://formspree.io/f/moejyrpk';
const COOLDOWN_KEY = 'pb_report_last_sent';
const COOLDOWN_MS = 45000;
const TIME_TRAP_MS = 2500;

interface ReportFormProps {
  lang: Language;
  homeHref?: string;
  backToHome: string;
}

const DEV_SAMPLE_CONVERSION: LastConversion = {
  attemptId: 'dev-sample-conversion',
  source: 'conversion_error',
  stage: 'convert',
  reason: 'conversion_error',
  detail: 'models_uv',
  sizeBand: '10-50 MiB',
  countBand: '501-2000',
  countKind: 'target',
  sourceEdition: 'java',
  sourceVersion: '1.21.4',
  targetEdition: 'bedrock',
  targetVersion: '1.26.70',
  declaredFormat: '46',
  sourceBasis: 'format_candidate',
  referenceVersion: '1.21.4',
  direction: 'java-to-bedrock',
  fileName: 'sample_voxel_pack_1_21.zip',
  fileSize: Math.round(14.8 * 1024 * 1024),
  log: '[DIAG] phase=models\n[DIAG] path=C:\\Users\\example\\sample_voxel_pack_1_21\\assets\\minecraft\\models\\item\\diamond_sword.json\n[DIAG] converted=412/1240',
};

const DEV_SAMPLE_LIMIT: LastConversion = {
  attemptId: 'dev-sample-limit',
  source: 'limit_rejected',
  stage: 'preview',
  reason: 'too_many_files',
  detail: 'entry_cap',
  sizeBand: '>100 MiB',
  countBand: '>=25001',
  countKind: 'scanned',
  sourceEdition: '',
  sourceVersion: '',
  targetEdition: '',
  targetVersion: '',
  direction: '',
  fileName: 'sample_oversized_hd_pack.zip',
  fileSize: 148 * 1024 * 1024,
  log: '[REJECT] preview / too_many_files / entry_cap',
};

const DEV_SAMPLE_BEDROCK_MIN: LastConversion = {
  attemptId: 'dev-sample-be-min',
  source: 'conversion_error',
  stage: 'convert',
  reason: 'conversion_error',
  detail: 'runtime_error',
  sizeBand: '<10 MiB',
  countBand: '101-500',
  countKind: 'target',
  sourceEdition: 'bedrock',
  sourceVersion: '1.21.50',
  targetEdition: 'java',
  targetVersion: '1.21.4',
  declaredMinimum: '1.21.60',
  sourceBasis: 'minimum',
  referenceVersion: '1.21.50',
  direction: 'bedrock-to-java',
  fileName: 'sample_be_pack.mcpack',
  fileSize: 4 * 1024 * 1024,
  log: '[DIAG] bedrock_min=1.21.60 ref=1.21.50',
};

export default function ReportForm({ lang, homeHref = `/${lang}`, backToHome }: ReportFormProps) {
  const s = getReportStrings(lang);
  const isDev = import.meta.env.DEV;

  const [kind, setKind] = useState<ReportKind>('conversion');
  const [summary, setSummary] = useState('');
  const [expected, setExpected] = useState('');
  const [steps, setSteps] = useState('');
  const [contact, setContact] = useState('');
  const [gotcha, setGotcha] = useState('');

  // Optional Source / Target ([JE][VERSION] から [BE][VERSION]) + Basis metadata
  const [sourceEdition, setSourceEdition] = useState<ReportEdition>('');
  const [sourceVersion, setSourceVersion] = useState('');
  const [targetEdition, setTargetEdition] = useState<ReportEdition>('');
  const [targetVersion, setTargetVersion] = useState('');
  const [sourceBasis, setSourceBasis] = useState<SourceBasis | undefined>(undefined);
  const [declaredFormat, setDeclaredFormat] = useState<string | undefined>(undefined);
  const [declaredMinimum, setDeclaredMinimum] = useState<string | undefined>(undefined);
  const [referenceVersion, setReferenceVersion] = useState<string | undefined>(undefined);
  const [autoFilledConv, setAutoFilledConv] = useState(false);

  const [ctx, setCtx] = useState<LastConversion | null>(null);
  const [coarseEnv, setCoarseEnv] = useState<CoarseEnv>({ browser: 'unknown', os: 'unknown' });
  // Handoff: file name, raw log, and full UA are OFF by default
  const [include, setInclude] = useState<Record<ReportAutoKey, boolean>>({
    diag: true,
    version: true,
    env: true,
    rawLog: false,
    file: false,
  });

  const [showAuto, setShowAuto] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [submitState, setSubmitState] = useState<ReportSubmitState>('ready');
  const [receiptId, setReceiptId] = useState<string | null>(null);
  const [retryAfterSec, setRetryAfterSec] = useState<number | undefined>(undefined);
  const [touched, setTouched] = useState(false);
  const [validationNotice, setValidationNotice] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [copyFallbackOpen, setCopyFallbackOpen] = useState(false);

  // Separate post-receipt Contributor Credit opt-in (only active after `confirmed`)
  const [creditOptIn, setCreditOptIn] = useState(false);
  const [creditName, setCreditName] = useState('');
  const [creditTouched, setCreditTouched] = useState(false);
  const [creditStatus, setCreditStatus] = useState<'idle' | 'submitted' | 'withdrawn'>('idle');
  const [showCreditDisclosure, setShowCreditDisclosure] = useState(false);
  const [receiptCopied, setReceiptCopied] = useState(false);

  const [mockMode, setMockMode] = useState<MockSubmitMode>(isDev ? 'confirmed' : 'off');

  const mountTimeRef = useRef<number>(Date.now());
  const inFlightRef = useRef(false);
  const idempotencyKeyRef = useRef<string>(generateIdempotencyKey());
  const sendEpochRef = useRef(0);
  const mockTimerRef = useRef<number | null>(null);
  const confirmedHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const retryBtnRef = useRef<HTMLButtonElement | null>(null);
  const summaryWrapRef = useRef<HTMLDivElement | null>(null);
  const creditWrapRef = useRef<HTMLDivElement | null>(null);
  const shakeTimerRef = useRef<number | null>(null);

  const triggerShake = (wrap: HTMLElement | null) => {
    if (!wrap) return;
    const input = wrap.querySelector<HTMLElement>('.t-input');
    if (!input) return;
    input.classList.remove('is-shaking');
    void input.offsetWidth;
    input.classList.add('is-shaking');
    const cs = getComputedStyle(wrap);
    const ms = (name: string, fb: number) => {
      const v = parseFloat(cs.getPropertyValue(name));
      return Number.isFinite(v) ? v : fb;
    };
    const shakeMs = ms('--shake-dur-a', 80) * 2 + ms('--shake-dur-b', 60) * 2;
    if (shakeTimerRef.current !== null) window.clearTimeout(shakeTimerRef.current);
    shakeTimerRef.current = window.setTimeout(() => {
      input.classList.remove('is-shaking');
      shakeTimerRef.current = null;
    }, shakeMs + 20);
  };

  const markDraftEdited = () => {
    if (submitState === 'ack_unconfirmed' || submitState === 'unknown' || submitState === 'rejected') {
      // Editing after a non-confirmed attempt requires a fresh idempotency key and fresh consent
      idempotencyKeyRef.current = generateIdempotencyKey();
      setSubmitState('ready');
      setRetryAfterSec(undefined);
    }
  };

  const applyContext = (next: LastConversion | null, isAutoFill: boolean) => {
    setCtx(next);
    if (next) {
      setKind('conversion');
      const srcEd = next.sourceEdition ?? '';
      const srcVer = srcEd ? (next.sourceVersion ?? '') : '';
      const dstEd = next.targetEdition ?? '';
      const dstVer = dstEd ? (next.targetVersion ?? '') : '';
      setSourceEdition(srcEd);
      setSourceVersion(srcVer);
      setTargetEdition(dstEd);
      setTargetVersion(dstVer);
      setSourceBasis(srcEd && srcVer ? next.sourceBasis : undefined);
      setDeclaredFormat(srcEd === 'java' && srcVer ? next.declaredFormat : undefined);
      setDeclaredMinimum(srcEd === 'bedrock' && srcVer ? next.declaredMinimum : undefined);
      setReferenceVersion(srcEd && srcVer ? next.referenceVersion : undefined);
      setAutoFilledConv(isAutoFill && Boolean(srcEd || dstEd));
    } else {
      setSourceEdition('');
      setSourceVersion('');
      setTargetEdition('');
      setTargetVersion('');
      setSourceBasis(undefined);
      setDeclaredFormat(undefined);
      setDeclaredMinimum(undefined);
      setReferenceVersion(undefined);
      setAutoFilledConv(false);
    }
    setInclude({ diag: true, version: true, env: true, rawLog: false, file: false });
  };

  useEffect(() => {
    setCoarseEnv(getCoarseEnv());
    mountTimeRef.current = Date.now();
    try {
      const raw = sessionStorage.getItem(LAST_CONVERSION_KEY);
      if (raw) {
        const parsed: unknown = JSON.parse(raw);
        if (isValidLastConversion(parsed)) {
          applyContext(parsed, true);
        } else {
          // Discard malformed / stale storage values per handoff
          sessionStorage.removeItem(LAST_CONVERSION_KEY);
        }
      } else if (isDev) {
        // Note: `from` query param alone is neither permission nor consent; in DEV it loads a fictional mock only.
        const from = new URLSearchParams(window.location.search).get('from');
        if (from === 'conversion') applyContext(DEV_SAMPLE_CONVERSION, true);
        else if (from === 'limit') applyContext(DEV_SAMPLE_LIMIT, true);
      }
    } catch {
      /* ignore */
    }
    return () => {
      if (mockTimerRef.current !== null) window.clearTimeout(mockTimerRef.current);
      if (shakeTimerRef.current !== null) window.clearTimeout(shakeTimerRef.current);
    };
  }, [isDev]);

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

  const kindLabel =
    kind === 'conversion' ? s.kindConversion : kind === 'ui' ? s.kindUi : s.kindOther;

  const draft = useMemo(
    () => ({
      kind,
      summary,
      expected,
      steps,
      contact,
      sourceEdition,
      sourceVersion,
      targetEdition,
      targetVersion,
      sourceBasis,
      declaredFormat,
      declaredMinimum,
      referenceVersion,
    }),
    [
      kind,
      summary,
      expected,
      steps,
      contact,
      sourceEdition,
      sourceVersion,
      targetEdition,
      targetVersion,
      sourceBasis,
      declaredFormat,
      declaredMinimum,
      referenceVersion,
    ]
  );

  const fullReportText = useMemo(
    () =>
      formatFullReportText(draft, ctx, coarseEnv, include, {
        kind: s.kind,
        kindLabel,
        summary: s.summary,
        expected: s.expected,
        steps: s.steps,
        contact: s.emailLabel,
        anonymousValue: s.anonymousValue,
        sourceLabel: s.sourceLabel,
        targetLabel: s.targetLabel,
        directionLabel: s.quickKeyDirection,
        basisLabel: s.quickKeyBasis,
        declaredLabel: s.quickKeyDeclared,
        referenceLabel: s.quickKeyReference,
        unselectedText: s.unselectedText,
        editionJavaLong: s.editionJavaLong,
        editionBedrockLong: s.editionBedrockLong,
        basisLabels,
        fieldDiag: s.fieldDiag,
        fieldRawLog: s.fieldRawLog,
        fieldFile: s.fieldFile,
        fieldEnv: s.fieldEnv,
        fieldVersion: s.fieldVersion,
      }),
    [draft, ctx, coarseEnv, include, s, kindLabel, basisLabels]
  );

  // Source / target mutation helpers honoring handoff rules:
  // - Changing one side resets only that side's version & related basis; opposite side preserved.
  // - Clearing source version drops declaredFormat / declaredMinimum / referenceVersion.
  // - User correction switches sourceBasis to 'user_correction' and never secretly re-attaches old inferred data.
  const handleSourceEditionChange = (next: ReportEdition) => {
    markDraftEdited();
    setSourceEdition(next);
    setSourceVersion('');
    setDeclaredFormat(undefined);
    setDeclaredMinimum(undefined);
    setReferenceVersion(undefined);
    setSourceBasis(next ? (autoFilledConv ? 'user_correction' : 'manual') : undefined);
  };

  const handleSourceVersionChange = (next: string) => {
    markDraftEdited();
    setSourceVersion(next);
    if (!next) {
      setDeclaredFormat(undefined);
      setDeclaredMinimum(undefined);
      setReferenceVersion(undefined);
      setSourceBasis(undefined);
    } else {
      setDeclaredFormat(undefined);
      setDeclaredMinimum(undefined);
      setReferenceVersion(undefined);
      setSourceBasis(autoFilledConv ? 'user_correction' : 'manual');
    }
  };

  const handleTargetEditionChange = (next: ReportEdition) => {
    markDraftEdited();
    setTargetEdition(next);
    setTargetVersion('');
  };

  const handleTargetVersionChange = (next: string) => {
    markDraftEdited();
    setTargetVersion(next);
  };

  const clearSourceOnly = () => {
    markDraftEdited();
    setSourceEdition('');
    setSourceVersion('');
    setSourceBasis(undefined);
    setDeclaredFormat(undefined);
    setDeclaredMinimum(undefined);
    setReferenceVersion(undefined);
  };

  const clearTargetOnly = () => {
    markDraftEdited();
    setTargetEdition('');
    setTargetVersion('');
  };

  const clearConversionPair = () => {
    markDraftEdited();
    setSourceEdition('');
    setSourceVersion('');
    setTargetEdition('');
    setTargetVersion('');
    setSourceBasis(undefined);
    setDeclaredFormat(undefined);
    setDeclaredMinimum(undefined);
    setReferenceVersion(undefined);
    setAutoFilledConv(false);
  };

  const runSubmit = async () => {
    // Synchronous lock before first async operation prevents double submit
    if (inFlightRef.current || submitState === 'invalidated') return;

    setTouched(true);
    setValidationNotice(null);
    setFeedback(null);
    setRetryAfterSec(undefined);

    if (!summary.trim()) {
      document.getElementById('report-summary')?.focus();
      triggerShake(summaryWrapRef.current);
      return;
    }

    if (gotcha.trim()) {
      setReceiptId(generateMockReceiptId());
      setSubmitState('confirmed');
      return;
    }

    const useMock = isDev && mockMode !== 'off';

    if (!useMock) {
      const elapsed = Date.now() - mountTimeRef.current;
      if (elapsed < TIME_TRAP_MS) {
        setValidationNotice(s.spamFast);
        return;
      }

      try {
        const lastSent = Number(sessionStorage.getItem(COOLDOWN_KEY) || '0');
        if (Date.now() - lastSent < COOLDOWN_MS) {
          setValidationNotice(s.spamCooldown);
          return;
        }
      } catch {
        /* ignore */
      }
    }

    inFlightRef.current = true;
    const epoch = ++sendEpochRef.current;
    const frozenPayload = buildFullReportPayload(draft, ctx, coarseEnv, include, kindLabel);
    const idempotencyKey = idempotencyKeyRef.current;

    setSubmitState('pending');

    if (useMock) {
      if (mockTimerRef.current !== null) window.clearTimeout(mockTimerRef.current);
      if (mockMode === 'pending') return;
      mockTimerRef.current = window.setTimeout(() => {
        if (sendEpochRef.current !== epoch) return;
        inFlightRef.current = false;
        if (mockMode === 'confirmed') {
          setReceiptId(generateMockReceiptId());
          setCreditOptIn(false);
          setCreditName('');
          setCreditTouched(false);
          setCreditStatus('idle');
          setSubmitState('confirmed');
          requestAnimationFrame(() => confirmedHeadingRef.current?.focus());
        } else if (mockMode === 'rejected') {
          setRetryAfterSec(30);
          setSubmitState('rejected');
          requestAnimationFrame(() => retryBtnRef.current?.focus());
        } else if (mockMode === 'invalidated') {
          setSubmitState('invalidated');
        } else {
          setSubmitState(mockMode);
          requestAnimationFrame(() => retryBtnRef.current?.focus());
        }
      }, 600);
      return;
    }

    const outcome = await submitReportOnce(frozenPayload, {
      endpoint: REPORT_ENDPOINT,
      idempotencyKey,
    });

    if (sendEpochRef.current !== epoch) return;
    inFlightRef.current = false;

    if (outcome.status === 'confirmed') {
      try {
        sessionStorage.setItem(COOLDOWN_KEY, String(Date.now()));
      } catch {
        /* ignore */
      }
      setReceiptId(outcome.receiptId);
      setCreditOptIn(false);
      setCreditName('');
      setCreditTouched(false);
      setCreditStatus('idle');
      setSubmitState('confirmed');
      requestAnimationFrame(() => confirmedHeadingRef.current?.focus());
    } else if (outcome.status === 'rejected') {
      setRetryAfterSec(outcome.retryAfterSec);
      setSubmitState('rejected');
      requestAnimationFrame(() => retryBtnRef.current?.focus());
    } else {
      setSubmitState(outcome.status);
      requestAnimationFrame(() => retryBtnRef.current?.focus());
    }
  };

  const handleSubmit = (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    void runSubmit();
  };

  const copyFullReport = async () => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('clipboard_unavailable');
      await navigator.clipboard.writeText(fullReportText);
      setCopyFallbackOpen(false);
      setFeedback(s.copiedReport);
    } catch {
      setCopyFallbackOpen(true);
      setFeedback(s.copyFallbackHint);
    }
  };

  const downloadFullReport = () => {
    try {
      const blob = new Blob([fullReportText], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const dateStr = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `packbridge-report-${dateStr}.txt`;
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
    } catch {
      setReceiptCopied(false);
    }
  };

  const resetForNewReport = () => {
    sendEpochRef.current += 1;
    inFlightRef.current = false;
    idempotencyKeyRef.current = generateIdempotencyKey();
    setSubmitState('ready');
    setReceiptId(null);
    setRetryAfterSec(undefined);
    setSummary('');
    setExpected('');
    setSteps('');
    setTouched(false);
    setFeedback(null);
    setValidationNotice(null);
    setCopyFallbackOpen(false);
    setCreditOptIn(false);
    setCreditName('');
    setCreditTouched(false);
    setCreditStatus('idle');
    setReceiptCopied(false);
  };

  const switchDevSample = (nextCtx: LastConversion | null, nextKind?: ReportKind) => {
    const hasFreeText = Boolean(summary.trim() || expected.trim() || steps.trim());
    if (hasFreeText && !window.confirm(s.confirmOverwriteDraft)) {
      return;
    }
    sendEpochRef.current += 1;
    inFlightRef.current = false;
    idempotencyKeyRef.current = generateIdempotencyKey();
    applyContext(nextCtx ? { ...nextCtx, attemptId: createAttemptId() } : null, Boolean(nextCtx));
    if (nextKind) setKind(nextKind);
    setSubmitState('ready');
    setFeedback(null);
    setCopyFallbackOpen(false);
  };

  const creditValidation = validateCreditDisplayName(creditName);
  const creditErrorText = (reason: CreditNameValidationError): string => {
    switch (reason) {
      case 'empty': return s.creditErrEmpty;
      case 'too_long': return s.creditErrTooLong;
      case 'whitespace': return s.creditErrWhitespace;
      case 'control_or_bidi': return s.creditErrControl;
      case 'contact': return s.creditErrContact;
      case 'url': return s.creditErrUrl;
      case 'markup': return s.creditErrMarkup;
    }
  };

  const handleCreditSubmit = (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    setCreditTouched(true);
    if (!creditOptIn || !creditValidation.valid || !receiptId) {
      if (creditOptIn && !creditValidation.valid) {
        document.getElementById('report-credit-name')?.focus();
        triggerShake(creditWrapRef.current);
      }
      return;
    }
    // Independent post-receipt request (mocked; never alters the confirmed bug report)
    setCreditStatus('submitted');
  };

  const isPending = submitState === 'pending';
  const summaryError = touched && !summary.trim();
  const hasSource = Boolean(sourceEdition || sourceVersion);
  const hasTarget = Boolean(targetEdition || targetVersion);
  const hasAnyConv = hasSource || hasTarget;
  const srcVersionOpts = getVersionOptions(sourceEdition);
  const dstVersionOpts = getVersionOptions(targetEdition);

  const basisSummaryParts: string[] = [];
  if (sourceEdition && sourceVersion && sourceBasis) {
    basisSummaryParts.push(`${s.quickKeyBasis}: ${basisLabels[sourceBasis]}`);
  }
  if (sourceEdition === 'java' && sourceVersion && declaredFormat && sourceBasis !== 'user_correction') {
    basisSummaryParts.push(`JE pack_format ${declaredFormat}`);
  }
  if (sourceEdition === 'bedrock' && sourceVersion && declaredMinimum && sourceBasis !== 'user_correction') {
    basisSummaryParts.push(`BE min_engine_version ${declaredMinimum}`);
  }
  if (sourceEdition && sourceVersion && referenceVersion && sourceBasis !== 'user_correction') {
    basisSummaryParts.push(`${s.quickKeyReference}: ${referenceVersion}`);
  }

  const autoRows: { key: ReportAutoKey; label: string; value: string; show: boolean }[] = [
    {
      key: 'diag',
      label: s.fieldDiag,
      value: ctx ? `${ctx.stage} / ${ctx.reason} / ${ctx.detail} (${ctx.sizeBand}, ${ctx.countBand})` : '',
      show: Boolean(ctx),
    },
    { key: 'version', label: s.fieldVersion, value: `v${APP_VERSION}`, show: true },
    { key: 'env', label: s.fieldEnv, value: formatCoarseEnv(coarseEnv), show: true },
    {
      key: 'rawLog',
      label: s.fieldRawLog,
      value: ctx?.log ? `${maskLogForReport(ctx.log).length} chars` : '',
      show: Boolean(ctx?.log),
    },
    {
      key: 'file',
      label: s.fieldFile,
      value: ctx ? `${ctx.fileName} · ${formatFileSize(ctx.fileSize)}` : '',
      show: Boolean(ctx?.fileName),
    },
  ];

  const visibleAutoRows = autoRows.filter((r) => r.show);
  const selectedAttachCount = visibleAutoRows.filter((r) => include[r.key]).length;
  const autoCountLabel = s.autoCount
    .replace('{selected}', String(selectedAttachCount))
    .replace('{total}', String(visibleAutoRows.length));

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

  // Post-receipt `confirmed` view: separate independent Contributor Credit step lives ONLY here
  if (submitState === 'confirmed') {
    const showCreditErr = creditTouched && !creditValidation.valid;
    return (
      <div className="report-shell">
        <div className="report-sr-only" role="status" aria-live="polite" aria-atomic="true">
          {statusAnnouncement}
        </div>

        <section className="report-surface report-sent-panel">
          <div className="report-sent-hero">
            <Check size={32} className="report-sent-check" aria-hidden="true" />
            <h2 ref={confirmedHeadingRef} tabIndex={-1} className="report-sent-heading">
              <span className="report-sr-only">{s.srConfirmed}</span>
              {s.confirmedThanksTitle}
            </h2>
            <p className="report-sent-body">{s.confirmedBody}</p>

            {receiptId && (
              <>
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
                <p className="report-hint-v2" style={{ maxWidth: '48ch' }}>{s.receiptHint}</p>
              </>
            )}

            <div className="report-sent-actions">
              <button type="button" className="report-pill-tonal" onClick={resetForNewReport}>
                {s.again}
              </button>
              <a href={homeHref} className="report-pill-primary">
                <ArrowLeft size={16} aria-hidden="true" />
                <span>{backToHome}</span>
              </a>
            </div>
          </div>

          {/* Independent post-receipt Contributor Credit opt-in (collapsed by default) */}
          {receiptId && (
            <section className="report-sent-credit-wrap" aria-labelledby="report-credit-heading">
              <button
                type="button"
                id="report-credit-heading"
                className="report-disclosure-btn"
                aria-expanded={showCreditDisclosure}
                aria-controls="report-credit-panel"
                onClick={() => setShowCreditDisclosure((prev) => !prev)}
              >
                <span>{s.creditDisclosureLabel}</span>
                <span className="t-acc-chevron" data-open={showCreditDisclosure ? 'true' : 'false'}>
                  <ChevronDown size={16} aria-hidden="true" />
                </span>
              </button>

              <div id="report-credit-panel" className="report-disclosure-body" hidden={!showCreditDisclosure}>
                {creditStatus === 'submitted' ? (
                  <div className="report-status-panel is-success">
                    <div className="report-status-copy">
                      <p className="report-status-heading">{s.creditSubmittedTitle}</p>
                      <p className="report-status-body">
                        {s.creditSubmittedBody} ({creditName})
                      </p>
                    </div>
                    <div className="report-action-row" style={{ justifyContent: 'flex-end' }}>
                      <button
                        type="button"
                        className="report-pill-tonal is-compact"
                        onClick={() => {
                          setCreditStatus('withdrawn');
                          setCreditOptIn(false);
                        }}
                      >
                        {s.creditWithdrawBtn}
                      </button>
                    </div>
                  </div>
                ) : (
                  <form onSubmit={handleCreditSubmit} noValidate className="report-credit-inline">
                    {creditStatus === 'withdrawn' && (
                      <p className="report-hint-v2" role="status">
                        {s.creditWithdrawnNotice}
                      </p>
                    )}

                    <label className="report-credit-check">
                      <input
                        type="checkbox"
                        id="report-credit-optin"
                        checked={creditOptIn}
                        onChange={(e) => {
                          setCreditOptIn(e.target.checked);
                          setCreditTouched(false);
                        }}
                      />
                      <span className="report-credit-text">
                        <span>{s.creditOptInLabel}</span>
                        <span className="report-credit-policy">{s.creditPolicy}</span>
                      </span>
                    </label>

                    {creditOptIn && (
                      <div className="report-credit-expand">
                        <div ref={creditWrapRef} className={`report-field t-input-wrap${showCreditErr ? ' is-error' : ''}`}>
                          <label className="report-label" htmlFor="report-credit-name">
                            <span>{s.creditNameLabel}</span>
                            <span className="report-optional">{creditName.length}/{CREDIT_NAME_MAX_CHARS}</span>
                          </label>
                          <div className={`t-input${showCreditErr ? ' is-error' : ''}`}>
                            <input
                              id="report-credit-name"
                              type="text"
                              className="report-input-tonal"
                              maxLength={32}
                              value={creditName}
                              placeholder={s.creditNamePlaceholder}
                              aria-invalid={showCreditErr}
                              aria-describedby={showCreditErr ? 'report-credit-error' : undefined}
                              onChange={(e) => {
                                setCreditName(e.target.value);
                                if (!creditTouched) setCreditTouched(true);
                              }}
                            />
                          </div>
                          {showCreditErr && !creditValidation.valid && (
                            <p id="report-credit-error" className="report-error" role="alert">
                              {creditErrorText(creditValidation.reason)}
                            </p>
                          )}
                        </div>
                        <div className="report-action-row" style={{ justifyContent: 'flex-end' }}>
                          <button
                            type="submit"
                            className="report-pill-tonal is-compact"
                            disabled={!creditValidation.valid}
                          >
                            {s.creditSubmitBtn}
                          </button>
                        </div>
                      </div>
                    )}
                  </form>
                )}
              </div>
            </section>
          )}
        </section>
      </div>
    );
  }

  const isNamed = Boolean(contact.trim());
  const submitLabel = isPending
    ? s.submitting
    : isNamed
      ? s.submitDirect
      : s.submitAnonymous;

  return (
    <div className="report-shell">
      {/* Pre-existing live status region per handoff A11y rule */}
      <div className="report-sr-only" role="status" aria-live="polite" aria-atomic="true">
        {statusAnnouncement}
      </div>

      <form className="report-surface report-form-v2" onSubmit={handleSubmit} noValidate>
        <input
          type="text"
          name="_gotcha"
          value={gotcha}
          onChange={(e) => setGotcha(e.target.value)}
          style={{ display: 'none', position: 'absolute', left: '-9999px' }}
          tabIndex={-1}
          autoComplete="off"
          aria-hidden="true"
        />

        {/* Stage 1: Core report content (required summary only) */}
        <div className="report-field">
          <span className="report-label" id="report-kind-label">{s.kind}</span>
          <FluidSegmentedControl
            value={kind}
            onChange={(val) => {
              if (!isPending) {
                markDraftEdited();
                setKind(val);
              }
            }}
            ariaLabelledBy="report-kind-label"
            role="radiogroup"
            options={[
              { value: 'conversion', label: s.kindConversion, id: 'report-kind-conversion' },
              { value: 'ui', label: s.kindUi, id: 'report-kind-ui' },
              { value: 'other', label: s.kindOther, id: 'report-kind-other' },
            ]}
          />
        </div>

        <div ref={summaryWrapRef} className={`report-field t-input-wrap${summaryError ? ' is-error' : ''}`}>
          <label className="report-label" htmlFor="report-summary">
            <span>{s.summary}</span>
            <span className="report-optional report-required-tag">{s.summaryRequiredTag}</span>
          </label>
          <div className={`t-input${summaryError ? ' is-error' : ''}`}>
            <input
              id="report-summary"
              type="text"
              className="report-input-tonal"
              value={summary}
              maxLength={140}
              placeholder={s.summaryPlaceholder}
              aria-required="true"
              aria-invalid={summaryError}
              aria-describedby={summaryError ? 'report-summary-error' : undefined}
              disabled={isPending}
              onChange={(e) => {
                markDraftEdited();
                setSummary(e.target.value);
                if (e.target.value.trim()) {
                  summaryWrapRef.current?.querySelector('.t-input')?.classList.remove('is-shaking');
                }
              }}
            />
          </div>
          {summaryError && (
            <p id="report-summary-error" className="report-error" role="alert">
              {s.summaryRequired}
            </p>
          )}
        </div>

        <div className="report-field">
          <label className="report-label" htmlFor="report-expected">
            <span>{s.expected}</span>
            <span className="report-optional">{s.optional}</span>
          </label>
          <textarea
            id="report-expected"
            className="report-input-tonal report-textarea-tonal"
            rows={2}
            value={expected}
            placeholder={s.expectedPlaceholder}
            disabled={isPending}
            onChange={(e) => {
              markDraftEdited();
              setExpected(e.target.value);
            }}
          />
        </div>

        <div className="report-field">
          <label className="report-label" htmlFor="report-steps">
            <span>{s.steps}</span>
            <span className="report-optional">{s.optional}</span>
          </label>
          <textarea
            id="report-steps"
            className="report-input-tonal report-textarea-tonal"
            rows={2}
            value={steps}
            placeholder={s.stepsPlaceholder}
            disabled={isPending}
            onChange={(e) => {
              markDraftEdited();
              setSteps(e.target.value);
            }}
          />
        </div>

        {/* Stage 2: Optional conversion pair ([JE][VER] から [BE][VER]) + basis + individual clear */}
        <section className="report-conv-section report-section-space" aria-labelledby="report-conv-heading">
          <div className="report-conv-header">
            <div className="report-conv-title-wrap">
              <span id="report-conv-heading" className="report-label">{s.convInfoHeading}</span>
              <span className="report-optional">{s.optional}</span>
              {autoFilledConv && hasAnyConv && (
                <span className="report-conv-auto">{s.autoFilledBadge}</span>
              )}
            </div>
            {hasAnyConv && !isPending && (
              <div className="report-conv-clear-group">
                {hasSource && hasTarget && (
                  <>
                    <button type="button" className="report-clear-link" onClick={clearSourceOnly}>
                      {s.clearSourceBtn}
                    </button>
                    <button type="button" className="report-clear-link" onClick={clearTargetOnly}>
                      {s.clearTargetBtn}
                    </button>
                  </>
                )}
                <button type="button" className="report-clear-link" onClick={clearConversionPair}>
                  {s.clearConvBtn}
                </button>
              </div>
            )}
          </div>

          <div className="report-conv-flow">
            <div className="report-conv-side">
              <TonalSelect
                id="report-src-edition"
                selectClassName={`report-conv-select${sourceEdition ? '' : ' is-unselected'}`}
                aria-label={`${s.sourceLabel} ${s.editionPlaceholder}`}
                value={sourceEdition}
                disabled={isPending}
                onValueChange={(next) => handleSourceEditionChange(next as ReportEdition)}
              >
                <option value="">{s.editionPlaceholder}</option>
                <option value="java">{s.editionJava}</option>
                <option value="bedrock">{s.editionBedrock}</option>
              </TonalSelect>

              <TonalSelect
                id="report-src-version"
                selectClassName={`report-conv-select${sourceVersion ? '' : ' is-unselected'}`}
                aria-label={`${s.sourceLabel} ${s.versionPlaceholder}`}
                value={sourceVersion}
                disabled={isPending || !sourceEdition}
                onValueChange={handleSourceVersionChange}
              >
                <option value="">{s.versionPlaceholder}</option>
                {srcVersionOpts.map((v) => (
                  <option key={v.id} value={v.id}>{v.name}</option>
                ))}
              </TonalSelect>
            </div>

            <span className="report-conv-connector" aria-hidden="true">{s.convConnector}</span>

            <div className="report-conv-side">
              <TonalSelect
                id="report-dst-edition"
                selectClassName={`report-conv-select${targetEdition ? '' : ' is-unselected'}`}
                aria-label={`${s.targetLabel} ${s.editionPlaceholder}`}
                value={targetEdition}
                disabled={isPending}
                onValueChange={(next) => handleTargetEditionChange(next as ReportEdition)}
              >
                <option value="">{s.editionPlaceholder}</option>
                <option value="java">{s.editionJava}</option>
                <option value="bedrock">{s.editionBedrock}</option>
              </TonalSelect>

              <TonalSelect
                id="report-dst-version"
                selectClassName={`report-conv-select${targetVersion ? '' : ' is-unselected'}`}
                aria-label={`${s.targetLabel} ${s.versionPlaceholder}`}
                value={targetVersion}
                disabled={isPending || !targetEdition}
                onValueChange={handleTargetVersionChange}
              >
                <option value="">{s.versionPlaceholder}</option>
                {dstVersionOpts.map((v) => (
                  <option key={v.id} value={v.id}>{v.name}</option>
                ))}
              </TonalSelect>
            </div>
          </div>

          {basisSummaryParts.length > 0 && (
            <p className="report-conv-basis">{basisSummaryParts.join(' · ')}</p>
          )}
        </section>

        <div className="report-disclosure-group">
          <button
            type="button"
            id="report-auto-toggle"
            className="report-disclosure-btn"
            aria-expanded={showAuto}
            aria-controls="report-auto-panel"
            onClick={() => setShowAuto((prev) => !prev)}
          >
            <span>{s.auto}</span>
            <span className="report-disclosure-count">{autoCountLabel}</span>
            <span className="t-acc-chevron" data-open={showAuto ? 'true' : 'false'}>
              <ChevronDown size={16} aria-hidden="true" />
            </span>
          </button>

          <div id="report-auto-panel" className="report-disclosure-body" hidden={!showAuto}>
            <p className="report-hint-v2">{ctx ? s.autoHint : s.autoEmpty}</p>

            <ul className="report-attach-list">
              {visibleAutoRows.map((r) => (
                <li key={r.key}>
                  <label className="report-attach-row">
                    <input
                      type="checkbox"
                      checked={include[r.key]}
                      disabled={isPending}
                      onChange={(e) => {
                        markDraftEdited();
                        setInclude((prev) => ({ ...prev, [r.key]: e.target.checked }));
                      }}
                    />
                    <span className="report-attach-label">{r.label}</span>
                    <span className="report-attach-value" title={r.value}>{r.value}</span>
                  </label>
                </li>
              ))}
            </ul>

            {ctx && include.rawLog && ctx.log.length > REPORT_LOG_SUBMIT_LIMIT && (
              <p className="report-hint-v2">{s.truncated}</p>
            )}

            <button
              type="button"
              className="report-disclosure-btn"
              aria-expanded={showPreview}
              aria-controls="report-preview-panel"
              onClick={() => setShowPreview((prev) => !prev)}
            >
              <span>{s.preview}</span>
              <span className="t-acc-chevron" data-open={showPreview ? 'true' : 'false'}>
                <ChevronDown size={16} aria-hidden="true" />
              </span>
            </button>
            <div id="report-preview-panel" hidden={!showPreview}>
              <pre className="report-code-box">{fullReportText}</pre>
            </div>

            {submitState === 'ready' && (
              <>
                <div className="report-action-row">
                  <button type="button" className="report-pill-tonal is-compact" onClick={copyFullReport}>
                    {s.copyReport}
                  </button>
                  <button type="button" className="report-pill-tonal is-compact" onClick={downloadFullReport}>
                    {s.downloadReport}
                  </button>
                </div>
                {feedback && <p className="report-inline-feedback">{feedback}</p>}
              </>
            )}
          </div>
        </div>

        {/* Stage 3: Optional contact only (omitted if blank; credit opt-in is strictly post-receipt) */}
        <div className="report-field report-section-space">
          <label className="report-label" htmlFor="report-email">
            <span>{s.emailLabel}</span>
            <span className="report-optional">{s.optional}</span>
          </label>
          <input
            id="report-email"
            type="text"
            className="report-input-tonal"
            value={contact}
            placeholder={s.emailPlaceholder}
            autoComplete="email"
            disabled={isPending}
            onChange={(e) => {
              markDraftEdited();
              setContact(e.target.value);
            }}
          />
          <p id="report-transport-note" className="pb-quick-meta-note">
            <span>{s.quickTransportNote}</span>{' '}
            <a href={`${termsHref(lang)}#bug-report-privacy`} className="report-inline-link">
              {s.storagePolicyLink}
            </a>
          </p>
        </div>

        {validationNotice && (
          <p className="report-error" role="alert">
            {validationNotice}
          </p>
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
                <button type="button" className="report-pill-tonal" onClick={copyFullReport}>
                  {s.copyReport}
                </button>
                <button type="button" className="report-pill-tonal" onClick={downloadFullReport}>
                  {s.downloadReport}
                </button>
              </div>
              <button
                ref={retryBtnRef}
                type="button"
                className="report-pill-primary"
                onClick={() => void runSubmit()}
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
                <button type="button" className="report-pill-tonal" onClick={copyFullReport}>
                  {s.copyReport}
                </button>
                <button type="button" className="report-pill-tonal" onClick={downloadFullReport}>
                  {s.downloadReport}
                </button>
              </div>
              <button
                ref={retryBtnRef}
                type="button"
                className="report-pill-primary"
                onClick={() => void runSubmit()}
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
                <button type="button" className="report-pill-tonal" onClick={copyFullReport}>
                  {s.copyReport}
                </button>
                <button type="button" className="report-pill-tonal" onClick={downloadFullReport}>
                  {s.downloadReport}
                </button>
              </div>
              <button
                ref={retryBtnRef}
                type="button"
                className="report-pill-primary"
                onClick={() => void runSubmit()}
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
              <p className="report-status-heading">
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
            rows={7}
            value={fullReportText}
            aria-label={s.preview}
            onFocus={(e) => e.currentTarget.select()}
          />
        )}

        {(submitState === 'ready' || submitState === 'pending') && (
          <div className="report-submit-area">
            {isPending && (
              <p className="report-hint-v2" aria-busy="true">
                {s.submittingHint}
              </p>
            )}
            <button
              id="report-submit"
              type="submit"
              className="report-pill-primary is-full"
              aria-describedby="report-transport-note"
              disabled={isPending}
              aria-busy={isPending}
            >
              {isPending && <span className="report-spinner" aria-hidden="true" />}
              <span>{submitLabel}</span>
            </button>
          </div>
        )}
      </form>

      {isDev && (
        <aside className="report-dev-bar" aria-label="Preview mock controls">
          <div className="report-dev-row">
            <span className="report-dev-label">DEV モック7状態（外部送信なし）</span>
            <select
              className="report-dev-select"
              aria-label="Mock submit outcome"
              value={mockMode}
              onChange={(e) => {
                const next = e.target.value as MockSubmitMode;
                setMockMode(next);
                if (submitState !== 'ready') {
                  if (next === 'confirmed') setReceiptId(generateMockReceiptId());
                  if (next === 'rejected') setRetryAfterSec(30);
                  setSubmitState(next === 'off' ? 'ready' : next);
                }
              }}
            >
              <option value="confirmed">confirmed（受領票＋掲載希望分離）</option>
              <option value="ack_unconfirmed">ack_unconfirmed（応答あり・未照合）</option>
              <option value="unknown">unknown（タイムアウト・結果不明）</option>
              <option value="rejected">rejected（保存前拒否・再試行時刻）</option>
              <option value="pending">pending（同期ロック固定）</option>
              <option value="invalidated">invalidated（試行失効）</option>
            </select>
          </div>
          <div className="report-dev-row">
            <span className="report-dev-label">架空サンプル</span>
            <div className="report-dev-actions">
              <button
                type="button"
                className="report-dev-btn"
                onClick={() => switchDevSample(DEV_SAMPLE_CONVERSION, 'conversion')}
              >
                JE変換失敗
              </button>
              <button
                type="button"
                className="report-dev-btn"
                onClick={() => switchDevSample(DEV_SAMPLE_BEDROCK_MIN, 'conversion')}
              >
                BE下限・参照候補
              </button>
              <button
                type="button"
                className="report-dev-btn"
                onClick={() => switchDevSample(DEV_SAMPLE_LIMIT, 'conversion')}
              >
                読み込み拒否
              </button>
              <button
                type="button"
                className="report-dev-btn"
                onClick={() => switchDevSample(null, 'ui')}
              >
                変換なし（未選択）
              </button>
            </div>
          </div>
        </aside>
      )}
    </div>
  );
}
