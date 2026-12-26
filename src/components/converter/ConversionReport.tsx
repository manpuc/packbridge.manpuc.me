import { useState, useEffect, useMemo, type ChangeEvent } from 'react';
import { motion } from 'framer-motion';
import { ChevronDown, Search, ChevronLeft, ChevronRight, FileDown } from 'lucide-react';
import { PackFallbackIcon } from './DropZone';
import type { PackReport, ConversionResult } from '@/lib/pack/types';
import type { Translation } from '@/lib/i18n';

import { trackEvent } from '@/lib/analytics';

interface ConversionReportCardProps {
  report: PackReport;
  downloadUrl: string | null;
  fileName: string;
  direction: string;
  iconUrl?: string | null;
  story?: { sourceText: string; targetText: string } | null;
  showDetails: boolean;
  onToggleDetails: () => void;
  onReset: () => void;
  t: Translation;
}

interface ConversionReportDrawerProps {
  report: PackReport;
  fileName: string;
  direction: string;
  showDetails: boolean;
  t: Translation;
}

const glideTransition = { type: "spring", stiffness: 360, damping: 34 } as const;
const PAGE_SIZE = 20;

export function ConversionReportCard({
  report,
  downloadUrl,
  fileName,
  direction,
  iconUrl,
  story,
  showDetails,
  onToggleDetails,
  onReset,
  t
}: ConversionReportCardProps) {
  const [iconError, setIconError] = useState(false);

  useEffect(() => {
    setIconError(false);
  }, [iconUrl]);

  const nonConvertedCount = useMemo(() => {
    return report.details.filter((d: ConversionResult) => d.status !== 'converted' || Boolean(d.warning)).length;
  }, [report.details]);

  const outputExt = direction.endsWith('bedrock') ? 'mcpack' : 'zip';
  const outputFileName = `${fileName.replace(/\.(zip|mcpack)$/i, '')}_converted.${outputExt}`;
  const hasIssues = nonConvertedCount > 0;
  const toggleLabel = hasIssues
    ? `${t.unsupportedTitle} (${nonConvertedCount})`
    : t.reportTitle;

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
            {`${report.convertedCount} / ${report.totalFiles} ${t.countConverted}`}
            {story ? ` · ${story.sourceText} → ${story.targetText}` : ''}
          </p>
        </div>
      </div>

      <motion.div
        key="complete-body"
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22, ease: "easeOut" }}
        className="report-complete-body"
      >
        {downloadUrl && (
          <a
            href={downloadUrl}
            download={outputFileName}
            onClick={() => {
              trackEvent('pack_download', { format: outputExt, direction });
            }}
            className="report-download-btn primary"
          >
            <svg
              width="17"
              height="17"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="report-btn-icon"
              aria-hidden="true"
            >
              <path d="M12 5v14" />
              <path d="M6.5 13.5 12 19l5.5-5.5" />
            </svg>
            <span>{t.btnDownload}</span>
          </a>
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

          <button
            type="button"
            className="report-ghost-btn"
            onClick={onReset}
          >
            <span>{t.btnReset}</span>
          </button>
        </div>
      </motion.div>
    </>
  );
}

export function ConversionReportDrawer({
  report,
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
    return report.details.filter((d: ConversionResult) => d.status !== 'converted' || Boolean(d.warning));
  }, [report.details]);

  const warningCount = useMemo(() => {
    return nonConvertedDetails.filter((d: ConversionResult) => d.status === 'converted' && Boolean(d.warning)).length;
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
      `PackBridge Conversion Report - Skipped / Error Files`,
      `Target: ${fileName}`,
      `Direction: ${direction}`,
      `Date: ${new Date().toLocaleString()}`,
      `Summary: Total ${report.totalFiles} | Converted ${report.convertedCount} | Skipped ${report.skippedCount} | Errors ${report.errorCount}`,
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

  const total = report.totalFiles;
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
                <span className="report-ratio-main">
                  {t.countConverted} {report.convertedCount} / {report.totalFiles}
                </span>
                <span>
                  {t.countSkipped} {report.skippedCount} · {t.countErrors} {report.errorCount}
                </span>
              </div>
            </div>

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
                      <button
                        type="button"
                        className={`report-filter-btn ${filterType === 'all' ? 'active' : ''}`}
                        aria-pressed={filterType === 'all'}
                        onClick={() => handleFilterChange('all')}
                      >
                        {t.reportFilterAll} ({nonConvertedDetails.length})
                      </button>
                      {report.errorCount > 0 && (
                        <button
                          type="button"
                          className={`report-filter-btn ${filterType === 'error' ? 'active' : ''}`}
                          aria-pressed={filterType === 'error'}
                          onClick={() => handleFilterChange('error')}
                        >
                          {t.statusError} ({report.errorCount})
                        </button>
                      )}
                      {report.skippedCount > 0 && (
                        <button
                          type="button"
                          className={`report-filter-btn ${filterType === 'skipped' ? 'active' : ''}`}
                          aria-pressed={filterType === 'skipped'}
                          onClick={() => handleFilterChange('skipped')}
                        >
                          {t.statusSkipped} ({report.skippedCount})
                        </button>
                      )}
                      {warningCount > 0 && (
                        <button
                          type="button"
                          className={`report-filter-btn ${filterType === 'warning' ? 'active' : ''}`}
                          aria-pressed={filterType === 'warning'}
                          onClick={() => handleFilterChange('warning')}
                        >
                          {t.statusWarning} ({warningCount})
                        </button>
                      )}
                    </div>

                    <button
                      type="button"
                      className="report-export-btn"
                      onClick={handleExportTxt}
                      title={t.btnExportTxt}
                    >
                      <FileDown size={14} aria-hidden="true" />
                      <span>{t.btnExportTxt}</span>
                    </button>
                  </div>
                </div>

                {filteredDetails.length === 0 ? (
                  <div style={{ textAlign: 'center', padding: '20px 12px', color: 'var(--color-text-muted)', fontSize: '13px' }}>
                    {t.reportNoMatches}
                  </div>
                ) : (
                  <div className="report-list" style={{ maxHeight: '320px', overflowY: 'auto' }}>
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
                          {detail.status === 'skipped' ? 'SKIP' : detail.status === 'converted' ? 'WARN' : 'ERR'}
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
                      <ChevronLeft size={14} aria-hidden="true" /> {t.reportPrev}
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
                      {t.reportNext} <ChevronRight size={14} aria-hidden="true" />
                    </button>
                  </div>
                )}
              </>
            ) : !hasIssues ? (
              <p className="report-clean-note">{t.summaryTitle}</p>
            ) : null}
          </div>
        </div>
      </div>
  );
}
