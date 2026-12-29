import { useId } from 'react';
import type { Language } from '@/lib/i18n';
import { formatPackMetrics, getLargePackStrings } from '@/lib/i18n/large-pack';
import { MAX_SAFE_ENTRY_COUNT, MAX_SAFE_FILE_COUNT, type ZipLoad, type ZipPreviewLimitReason } from '@/lib/pack/security';

export type PackLoadAssessment =
  | { status: 'large'; mobile: boolean; metrics: ZipLoad }
  | { status: 'rejected'; reason: ZipPreviewLimitReason; file: Pick<File, 'name' | 'size'> };

export function LargePackMobileCardNotice({ metrics, lang, onContinue, onCancel, disabled }: {
  metrics: ZipLoad;
  lang: Language;
  onContinue: React.MouseEventHandler<HTMLButtonElement>;
  onCancel: () => void;
  disabled: boolean;
}) {
  const headingId = useId();
  const s = getLargePackStrings(lang);
  return (
    <section className="pb-large-notice pb-large-notice-mobile" aria-labelledby={headingId}>
      <div role="status" aria-atomic="true" className="pb-large-heading is-warning" id={headingId}>
        <span className="converter-announcement">{s.warningLabel} </span>
        {s.warningTitle}
      </div>
      <p className="pb-large-body" id={headingId + '-body'}>{s.warningBody}</p>
      <p className="pb-large-metrics">{formatPackMetrics(metrics, lang)}</p>
      <p className="pb-large-footnote">{s.perPackNote}</p>
      <div className="pb-large-actions-stack">
        <button type="button" className="primary pb-large-primary-pill" disabled={disabled}
          aria-describedby={headingId + '-body'} onClick={onContinue}>
          {s.btnContinue}
        </button>
        <button type="button" className="converter-reset-square converter-cancel-pill pb-large-cancel-pill" onClick={onCancel}>
          {s.btnCancel}
        </button>
      </div>
    </section>
  );
}

export function PackSafetyRejection({ reason, lang, onPickAnotherFile, onReset }: {
  reason: ZipPreviewLimitReason;
  lang: Language;
  onPickAnotherFile: () => void;
  onReset: () => void;
}) {
  const headingId = useId();
  const s = getLargePackStrings(lang);
  const limit = reason === 'too_many_entries' ? MAX_SAFE_ENTRY_COUNT : MAX_SAFE_FILE_COUNT;
  return (
    <section className="pb-large-notice pb-large-reject" role="alert" aria-labelledby={headingId}>
      <div className="pb-large-heading is-danger" id={headingId}>
        <span className="converter-announcement">{s.rejectLabel} </span>
        {s.rejectTitle}
      </div>
      <p className="pb-large-body">{s.reasons[reason].replace('{limit}', limit.toLocaleString(lang))}</p>
      <div className="pb-large-steps-wrap">
        <p className="pb-large-steps-title">{s.rejectActionsTitle}</p>
        <ul className="pb-large-steps">
          {s.rejectSteps.map(step => <li key={step}>{step}</li>)}
        </ul>
      </div>
      <div className="pb-large-reject-actions">
        <button type="button" className="converter-reset-square converter-cancel-pill pb-large-cancel-pill" onClick={onReset}>
          {s.btnBackToStart}
        </button>
        <button type="button" className="primary pb-large-primary-pill" onClick={onPickAnotherFile}>
          {s.btnPickAnotherFile}
        </button>
      </div>
    </section>
  );
}
