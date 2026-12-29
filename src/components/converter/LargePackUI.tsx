import { useEffect, useId, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { AlertCircle, AlertTriangle } from '@/components/ui/Icons';
import { SPRING_SNAPPY } from '@/lib/motion';
import type { Language } from '@/lib/i18n/config';
import {
  formatPackMetrics,
  getLargePackStrings,
  type LargePackStrings,
  type PackLimitReason,
  type PackLoadAssessment,
} from '@/lib/i18n/large-pack';

export type { PackLimitReason, PackLoadAssessment, PackLoadStatus, PackMetrics } from '@/lib/i18n/large-pack';

function resolveWarningBody(reason: PackLimitReason | undefined, s: LargePackStrings): string {
  switch (reason) {
    case 'file_count': return s.warningBodyFileCount;
    case 'expanded_size': return s.warningBodyExpandedSize;
    default: return s.warningBodyMixed;
  }
}

function resolvePcHint(reason: PackLimitReason | undefined, s: LargePackStrings): string {
  switch (reason) {
    case 'file_count': return s.pcHintFileCount;
    case 'expanded_size': return s.pcHintExpandedSize;
    default: return s.pcHintMixed;
  }
}

function resolveRejectionReason(reason: PackLimitReason | undefined, s: LargePackStrings): string {
  switch (reason) {
    case 'file_count': return s.rejectReasonFileCount;
    case 'expanded_size': return s.rejectReasonExpandedSize;
    case 'compression_ratio': return s.rejectReasonCompressionRatio;
    default: return s.rejectReasonMixed;
  }
}

function LargePackSwitch({
  checked,
  onChange,
  ariaLabelledBy,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  ariaLabelledBy?: string;
}) {
  const [isPressed, setIsPressed] = useState(false);

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby={ariaLabelledBy}
      className="pb-large-switch"
      data-checked={checked ? 'true' : 'false'}
      onPointerDown={() => setIsPressed(true)}
      onPointerUp={() => setIsPressed(false)}
      onPointerLeave={() => setIsPressed(false)}
      onPointerCancel={() => setIsPressed(false)}
      onClick={(e) => {
        e.stopPropagation();
        onChange(!checked);
      }}
    >
      <motion.div
        initial={false}
        animate={{
          x: checked ? 20 : 0,
          scaleX: isPressed ? 1.2 : 1,
          scaleY: isPressed ? 0.88 : 1,
        }}
        transition={SPRING_SNAPPY}
        className="pb-large-switch-thumb"
        style={{ transformOrigin: checked ? 'right center' : 'left center' }}
      />
    </button>
  );
}

/**
 * Mobile Variant A (In-Card Confirmation):
 * Renders directly inside the converter flow right above the action area
 * when a pack is flagged as high-load (`assessment.status === 'large'`).
 * Normal packs (`status === 'normal'`) render nothing.
 */
export interface LargePackMobileCardNoticeProps {
  assessment: PackLoadAssessment;
  lang: Language;
  onContinueLargeMode: () => void;
  onCancel: () => void;
}

export function LargePackMobileCardNotice({
  assessment,
  lang,
  onContinueLargeMode,
  onCancel,
}: LargePackMobileCardNoticeProps) {
  const headingId = useId();
  if (assessment.status !== 'large') return null;

  const s = getLargePackStrings(lang);
  const metricsText = formatPackMetrics(assessment.metrics, s, lang);

  return (
    <section
      className="pb-large-notice pb-large-notice-mobile"
      aria-labelledby={headingId}
      role="region"
    >
      <div className="pb-large-heading is-warning" id={headingId}>
        <AlertTriangle size={16} strokeWidth={2.4} className="pb-large-icon" aria-hidden="true" />
        <span className="pb-large-sr-prefix">{s.warningLabel}: </span>
        <span>{s.warningTitle}</span>
      </div>

      <p className="pb-large-body">{resolveWarningBody(assessment.reason, s)}</p>

      {metricsText && <p className="pb-large-metrics">{metricsText}</p>}

      <p className="pb-large-footnote">{s.perPackNote}</p>

      <div className="pb-large-actions-stack">
        <button
          type="button"
          className="primary pb-large-primary-pill"
          onClick={onContinueLargeMode}
        >
          {s.btnContinueLargeMode}
        </button>
        <button
          type="button"
          className="converter-reset-square converter-cancel-pill pb-large-cancel-pill"
          onClick={onCancel}
        >
          {s.btnCancel}
        </button>
      </div>
    </section>
  );
}

/**
 * Mobile Variant B (Confirmation Dialog):
 * Keeps the loaded converter card unchanged until the user taps Start,
 * then opens an accessible modal confirmation before conversion begins.
 */
export interface LargePackConfirmDialogProps {
  open: boolean;
  assessment: PackLoadAssessment;
  lang: Language;
  onContinueLargeMode: () => void;
  onCancel: () => void;
}

export function LargePackConfirmDialog({
  open,
  assessment,
  lang,
  onContinueLargeMode,
  onCancel,
}: LargePackConfirmDialogProps) {
  const headingId = useId();
  const descId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    const raf = requestAnimationFrame(() => dialogRef.current?.focus({ preventScroll: true }));

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCancel();
        return;
      }
      if (event.key === 'Tab' && dialogRef.current) {
        const focusables = dialogRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('keydown', handleKeyDown);
      previousFocusRef.current?.focus?.();
    };
  }, [open, onCancel]);

  if (!open || assessment.status !== 'large') return null;

  const s = getLargePackStrings(lang);
  const metricsText = formatPackMetrics(assessment.metrics, s, lang);

  return (
    <div
      className="pb-large-dialog-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div
        ref={dialogRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={headingId}
        aria-describedby={descId}
        tabIndex={-1}
        className="pb-large-dialog"
      >
        <div className="pb-large-heading is-warning is-dialog" id={headingId}>
          <AlertTriangle size={18} strokeWidth={2.4} className="pb-large-icon" aria-hidden="true" />
          <span className="pb-large-sr-prefix">{s.warningLabel}: </span>
          <span>{s.warningTitle}</span>
        </div>

        <p className="pb-large-body" id={descId}>
          {resolveWarningBody(assessment.reason, s)}
        </p>

        {metricsText && <p className="pb-large-metrics">{metricsText}</p>}

        <p className="pb-large-footnote">{s.perPackNote}</p>

        <div className="pb-large-actions-stack">
          <button
            type="button"
            className="primary pb-large-primary-pill"
            onClick={onContinueLargeMode}
          >
            {s.btnContinueLargeMode}
          </button>
          <button
            type="button"
            className="converter-reset-square converter-cancel-pill pb-large-cancel-pill"
            onClick={onCancel}
          >
            {s.btnCancel}
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * PC Subtle Guidance + Manual Per-Pack Switch:
 * Never forces a confirmation dialog and never turns Large Pack Mode ON automatically.
 * Passing `variant="none"` renders nothing so PC Option A and Option B can be compared cleanly.
 */
export interface LargePackPcNoticeProps {
  assessment: PackLoadAssessment;
  lang: Language;
  largeModeEnabled: boolean;
  onLargeModeChange: (enabled: boolean) => void;
  variant?: 'inline' | 'none';
}

export function LargePackPcNotice({
  assessment,
  lang,
  largeModeEnabled,
  onLargeModeChange,
  variant = 'inline',
}: LargePackPcNoticeProps) {
  const labelId = useId();
  if (assessment.status !== 'large' || variant === 'none') return null;

  const s = getLargePackStrings(lang);
  const metricsText = formatPackMetrics(assessment.metrics, s, lang);

  return (
    <div className="pb-large-pc" role="status" aria-live="polite">
      <div className="pb-large-pc-hint">
        <AlertTriangle size={15} strokeWidth={2.4} className="pb-large-icon is-warning" aria-hidden="true" />
        <div className="pb-large-pc-hint-body">
          <p className="pb-large-pc-hint-text">
            <span className="pb-large-sr-prefix">{s.warningLabel}: </span>
            {resolvePcHint(assessment.reason, s)}
          </p>
          {metricsText ? <p className="pb-large-pc-metrics">{metricsText}</p> : null}
        </div>
      </div>

      <div className="pb-large-pc-toggle-group">
        <div
          className="beta-option-row pb-large-pc-row"
          onClick={() => onLargeModeChange(!largeModeEnabled)}
        >
          <span id={labelId} className="pb-large-pc-label">
            {s.pcToggleLabel}
          </span>
          <LargePackSwitch
            checked={largeModeEnabled}
            onChange={onLargeModeChange}
            ariaLabelledBy={labelId}
          />
        </div>
        <div className="t-acc-panel" data-open={largeModeEnabled ? 'true' : 'false'}>
          <div className="t-acc-panel-inner">
            <p className="beta-option-desc">{s.pcToggleDesc}</p>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Absolute Safety-Limit Rejection View:
 * Renders inside the single converter card when a pack exceeds safety limits (`status === 'rejected'`).
 * Never renders a Continue button (even in BETA). Calmly explains the reason and next steps.
 */
export interface PackSafetyRejectionProps {
  assessment: PackLoadAssessment;
  lang: Language;
  onPickAnotherFile: () => void;
  onReset: () => void;
}

export function PackSafetyRejection({
  assessment,
  lang,
  onPickAnotherFile,
  onReset,
}: PackSafetyRejectionProps) {
  const headingId = useId();
  if (assessment.status !== 'rejected') return null;

  const s = getLargePackStrings(lang);
  const metricsText = formatPackMetrics(assessment.metrics, s, lang);

  return (
    <section
      className="pb-large-notice pb-large-reject"
      role="alert"
      aria-labelledby={headingId}
    >
      <div className="pb-large-heading is-danger" id={headingId}>
        <AlertCircle size={16} strokeWidth={2.4} className="pb-large-icon" aria-hidden="true" />
        <span className="pb-large-sr-prefix">{s.rejectLabel}: </span>
        <span>{s.rejectTitle}</span>
      </div>

      <p className="pb-large-body">{resolveRejectionReason(assessment.reason, s)}</p>

      {metricsText && <p className="pb-large-metrics">{metricsText}</p>}

      <div className="pb-large-steps-wrap">
        <p className="pb-large-steps-title">{s.rejectActionsTitle}</p>
        <ul className="pb-large-steps">
          {s.rejectSteps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ul>
      </div>

      <div className="pb-large-reject-actions">
        <button
          type="button"
          className="converter-reset-square converter-cancel-pill pb-large-cancel-pill"
          onClick={onReset}
        >
          {s.btnBackToStart}
        </button>
        <button
          type="button"
          className="primary pb-large-primary-pill"
          onClick={onPickAnotherFile}
        >
          {s.btnPickAnotherFile}
        </button>
      </div>
    </section>
  );
}
