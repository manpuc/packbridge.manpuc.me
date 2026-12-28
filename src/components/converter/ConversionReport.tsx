import { useState, useEffect, useMemo, useRef, type ChangeEvent } from 'react';
import { motion } from 'framer-motion';
import { ChevronDown, Search, Download } from '@/components/ui/Icons';
import { SPRING_SNAPPY, SPRING_MORPH, FADE_FAST } from '@/lib/motion';
import { PackFallbackIcon } from './DropZone';
import type { PackReport, ConversionResult } from '@/lib/pack/types';
import type { Translation } from '@/lib/i18n';

import { trackEvent } from '@/lib/analytics';

interface ConversionReportCardProps {
  report: PackReport;
  inputWarnings: string[];
  downloadUrl: string | null;
  fileName: string;
  direction: string;
  iconUrl?: string | null;
  story?: { sourceText: string; targetText: string } | null;
  showDetails: boolean;
  onToggleDetails: () => void;
  onReconvert: () => void;
  onReset: () => void;
  t: Translation;
}

interface ConversionReportDrawerProps {
  subpackText?: string;
  report: PackReport;
  inputWarnings: string[];
  fileName: string;
  direction: string;
  showDetails: boolean;
  t: Translation;
}

const glideTransition = SPRING_MORPH;
const filterThumbTransition = SPRING_SNAPPY;
const ctaMorphTransition = SPRING_MORPH;
const ctaTextTransition = FADE_FAST;
const PAGE_SIZE = 10;

export function ConversionReportCard({
  report,
  inputWarnings,
  downloadUrl,
  fileName,
  direction,
  iconUrl,
  story,
  showDetails,
  onToggleDetails,
  onReconvert,
  onReset,
  t
}: ConversionReportCardProps) {
  const [iconError, setIconError] = useState(false);
  const downloadAnimTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setIconError(false);
  }, [iconUrl]);

  useEffect(() => {
    return () => {
      if (downloadAnimTimerRef.current !== null) {
        window.clearTimeout(downloadAnimTimerRef.current);
      }
    };
  }, []);

  const nonConvertedCount = useMemo(() => {
    return report.details.filter((d: ConversionResult) => d.status !== 'converted' || Boolean(d.warning)).length;
  }, [report.details]);

  const outputExt = direction.endsWith('bedrock') ? 'mcpack' : 'zip';
  const outputFileName = `${fileName.replace(/\.(zip|mcpack)$/i, '')}_converted.${outputExt}`;
  const detailTitle = nonConvertedCount === report.skippedCount ? t.unsupportedTitle : t.reportTitle;
  const toggleLabel = nonConvertedCount ? `${detailTitle} (${nonConvertedCount})` : t.reportTitle;

  return (
    <>
      <div className="report-pack-header">
        <motion.div
          layoutId="pb-pack-icon"
          layout="position"
          transition={glideTransition}
          className="report-pack-icon-wrap"
        >
          {iconUrl && !iconError ? (
            <img
              src={iconUrl}
              alt="Pack Icon"
              className="report-pack-icon-img"
              onError={() => setIconError(true)}
            />
          ) : (
            <div className="report-pack-icon-fallback">
              <PackFallbackIcon />
            </div>
          )}
        </motion.div>
        <div className="converter-pack-meta">
          <h2 className="report-pack-name" title={outputFileName}>
            {outputFileName}
          </h2>
          <p className="converter-pack-sub" style={{ fontVariantNumeric: 'tabular-nums' }}>
            {t.countTotal} {report.totalFiles} · {t.countConverted} {report.convertedCount}
            {story ? ` · ${story.sourceText} → ${story.targetText}` : ''}
          </p>
          <p className="converter-pack-sub">{t.conversionCountNote}</p>
        </div>
      </div>

      <motion.div
        key="complete-body"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.2, ease: "easeOut" }}
        className="report-complete-body"
      >
        {inputWarnings.map(message => (
          <p key={message} role="status" className="converter-message is-warning">{message}</p>
        ))}
        {downloadUrl && (
          <motion.a
            layoutId="pb-primary-cta"
            transition={ctaMorphTransition}
            style={{ borderRadius: 23 }}
            whileTap={{ scale: 0.98 }}
            href={downloadUrl}
            download={outputFileName}
            onClick={(e) => {
              const el = e.currentTarget;
              el.classList.remove('is-downloading');
              void el.offsetWidth;
              el.classList.add('is-downloading');
              if (downloadAnimTimerRef.current !== null) {
                window.clearTimeout(downloadAnimTimerRef.current);
              }
              downloadAnimTimerRef.current = window.setTimeout(() => {
                el.classList.remove('is-downloading');
                downloadAnimTimerRef.current = null;
              }, 700);
              trackEvent('pack_download', { format: outputExt, direction });
            }}
            className="report-download-btn primary"
          >
            <motion.span
              key="cta-download"
              layout="position"
              initial={{ opacity: 0, filter: 'blur(3px)' }}
              animate={{ opacity: 1, filter: 'blur(0px)' }}
              transition={ctaTextTransition}
              className="cta-label-inner"
            >
              <Download size={17} className="report-btn-icon" aria-hidden="true" />
              <span>{t.btnDownload}</span>
            </motion.span>
          </motion.a>
        )}

        <div className="report-utility-row">
          <button
            type="button"
            className="report-ghost-btn"
            onClick={onToggleDetails}
            aria-expanded={showDetails}
          >
            <span>{toggleLabel}</span>
            <span className="t-acc-chevron" data-open={showDetails ? "true" : "false"} aria-hidden="true">
              <ChevronDown size={16} />
            </span>
          </button>

          <div className="report-utility-actions">
            <button
              type="button"
              className="report-ghost-btn"
              onClick={onReconvert}
            >
              <span>{t.btnReconvert}</span>
            </button>
            <button
              type="button"
              className="report-ghost-btn is-muted"
              onClick={onReset}
            >
              <span>{t.btnReset}</span>
            </button>
          </div>
        </div>
      </motion.div>
    </>
  );
}

export function ConversionReportDrawer({
  subpackText,
  report,
  inputWarnings,
  fileName,
  direction,
  showDetails,
  t
}: ConversionReportDrawerProps) {
  const [hasEverOpened, setHasEverOpened] = useState(showDetails);
  const [filterType, setFilterType] = useState<'all' | 'error' | 'skipped' | 'warning'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);

  useEffect(() => {
    if (showDetails && !hasEverOpened) setHasEverOpened(true);
  }, [showDetails, hasEverOpened]);

  const nonConvertedDetails = useMemo(() => {
    return report.details.filter(d => d.status !== 'converted' || d.warning)
      .map(d => d.subpackReason ? { ...d, reason: t[d.subpackReason] } : d);
  }, [report.details, t]);

  const warningCount = useMemo(() => {
    return nonConvertedDetails.filter((d) => d.warning).length;
  }, [nonConvertedDetails]);

  const filteredDetails = useMemo(() => {
    if (!hasEverOpened) return [];
    const query = searchQuery.trim().toLowerCase();
    return nonConvertedDetails.filter((d: ConversionResult) => {
      if (filterType === 'warning') {
        if (!d.warning) return false;
      } else if (filterType !== 'all' && d.status !== filterType) {
        return false;
      }
      if (!query) return true;
      const nameMatch = d.filename.toLowerCase().includes(query);
      const reasonMatch = d.reason ? d.reason.toLowerCase().includes(query) : false;
      return nameMatch || reasonMatch;
    });
  }, [nonConvertedDetails, filterType, searchQuery, hasEverOpened]);

  const totalPages = Math.max(1, Math.ceil(filteredDetails.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const paginatedDetails = useMemo(() => {
    if (!hasEverOpened) return [];
    const start = (currentPage - 1) * PAGE_SIZE;
    return filteredDetails.slice(start, start + PAGE_SIZE);
  }, [filteredDetails, currentPage, hasEverOpened]);

  const handleExportTxt = () => {
    const lines: string[] = [
      'PackBridge Conversion Report',
      `Target: ${fileName}`,
      `Direction: ${direction}`,
      `Date: ${new Date().toLocaleString()}`,
      `Input files: ${report.totalFiles}`,
      `Results: Converted ${report.convertedCount} | Skipped ${report.skippedCount} | Errors ${report.errorCount}`,
      t.conversionCountNote,
      ...(subpackText ? [subpackText] : []),
      ...inputWarnings.map(message => '[WARN] ' + message),
      `--------------------------------------------------`,
      '',
    ];

    for (const item of nonConvertedDetails) {
      const tag = item.status === 'skipped' ? '[SKIP]' : item.status === 'converted' ? '[WARN]' : '[ERROR]';
      lines.push(`${tag} ${item.filename}${item.reason ? ` - ${item.reason}` : ''}`);
    }

    const blob = new Blob([lines.join('\r\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const base = fileName.replace(/\.(zip|mcpack)$/i, '');
    a.download = `${base}_unsupported_files.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleSearchChange = (e: ChangeEvent<HTMLInputElement>) => {
    setSearchQuery(e.target.value);
    setPage(1);
  };

  const handleFilterChange = (type: 'all' | 'error' | 'skipped' | 'warning') => {
    setFilterType(type);
    setPage(1);
  };

  const exportButton = (
    <button
      type="button"
      className="report-export-btn"
      onClick={handleExportTxt}
      title={t.btnExportTxt}
    >
      <span>{t.btnExportTxt}</span>
    </button>
  );

  // One input may split into several results. The bar describes outcomes.
  const total = report.convertedCount + report.skippedCount + report.errorCount;
  const okPct = total > 0 ? (report.convertedCount / total) * 100 : 0;
  const skipPct = total > 0 ? (report.skippedCount / total) * 100 : 0;
  const errPct = total > 0 ? (report.errorCount / total) * 100 : 0;
  const hasIssues = nonConvertedDetails.length > 0;

  return (
    <div className="t-acc-panel" data-open={showDetails ? "true" : "false"}>
        <div className="t-acc-panel-inner">
          <div className="report-detail-panel">
            <div className="report-ratio-wrap">
              <div className="report-ratio-bar" aria-hidden="true">
                {okPct > 0 && <div className="report-ratio-seg is-ok" style={{ width: `${okPct}%` }} />}
                {skipPct > 0 && <div className="report-ratio-seg is-skip" style={{ width: `${skipPct}%` }} />}
                {errPct > 0 && <div className="report-ratio-seg is-err" style={{ width: `${errPct}%` }} />}
              </div>
              <div className="report-ratio-counts">
                <span>{t.countTotal} {report.totalFiles}</span>
                <span className="report-ratio-main">
                  {t.countConverted} {report.convertedCount}
                </span>
                <span>
                  {t.countSkipped} {report.skippedCount} · {t.countErrors} {report.errorCount}
                </span>
              </div>
            </div>

            <p className="converter-pack-sub">{t.conversionCountNote}</p>
            {hasIssues && hasEverOpened ? (
              <>
                <div className="report-controls" style={{ marginTop: 0, marginBottom: 0 }}>
                  <div className="report-search-box">
                    <Search size={15} className="report-search-icon" aria-hidden="true" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={handleSearchChange}
                      placeholder={t.reportSearchPlaceholder}
                      aria-label={t.reportSearchPlaceholder}
                      className="report-search-input"
                    />
                  </div>

                  <div className="report-filter-bar">
                    <div className="report-filter-tabs">
                      {([
                        { value: 'all' as const, label: `${t.reportFilterAll} (${nonConvertedDetails.length})`, show: true },
                        { value: 'error' as const, label: `${t.statusError} (${report.errorCount})`, show: report.errorCount > 0 },
                        { value: 'skipped' as const, label: `${t.statusSkipped} (${report.skippedCount})`, show: report.skippedCount > 0 },
                        { value: 'warning' as const, label: `${t.statusWarning} (${warningCount})`, show: warningCount > 0 },
                      ]).filter((opt) => opt.show).map((opt) => {
                        const isActive = filterType === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            className={`report-filter-btn ${isActive ? 'active' : ''}`}
                            aria-pressed={isActive}
                            onClick={() => handleFilterChange(opt.value)}
                          >
                            {isActive && (
                              <motion.span
                                layoutId="report-filter-thumb"
                                className="report-filter-thumb"
                                transition={filterThumbTransition}
                                aria-hidden="true"
                              />
                            )}
                            <span className="report-filter-label">{opt.label}</span>
                          </button>
                        );
                      })}
                    </div>

                    {exportButton}
                  </div>
                </div>

                {filteredDetails.length === 0 ? (
                  <div style={{ textAlign: 'center', padding: '20px 12px', color: 'var(--color-text-muted)', fontSize: '13px' }}>
                    {t.reportNoMatches}
                  </div>
                ) : (
                  <div className="report-list">
                    {paginatedDetails.map((detail: ConversionResult, idx: number) => (
                      <div key={`${detail.filename}-${detail.status}-${idx}`} className="report-item">
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', minWidth: 0, flex: 1 }}>
                          <span style={{ fontWeight: 600, wordBreak: 'break-all', fontSize: '13px' }}>{detail.filename}</span>
                          {detail.reason && (
                            <span style={{ fontSize: '12px', color: 'var(--color-text-muted)', wordBreak: 'break-word' }}>
                              {detail.reason}
                            </span>
                          )}
                        </div>
                        <span
                          className={`report-status-text ${detail.status === 'error' ? 'is-error' : 'is-warning'}`}
                        >
                          {detail.status === 'skipped' ? t.statusSkipped : detail.status === 'converted' ? t.statusWarning : t.statusError}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {totalPages > 1 && (
                  <div className="report-pagination">
                    <button
                      type="button"
                      className="report-page-btn"
                      disabled={currentPage <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      {t.reportPrev}
                    </button>
                    <span>
                      {currentPage} / {totalPages}
                    </span>
                    <button
                      type="button"
                      className="report-page-btn"
                      disabled={currentPage >= totalPages}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    >
                      {t.reportNext}
                    </button>
                  </div>
                )}
              </>
            ) : null}
            {!hasIssues && (inputWarnings.length || subpackText ? exportButton : (
              <p className="report-clean-note">{t.summaryTitle}</p>
            ))}
          </div>
        </div>
      </div>
  );
}
