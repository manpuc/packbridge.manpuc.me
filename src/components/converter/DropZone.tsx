import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { AlertCircle } from '@/components/ui/Icons';
import { SPRING_SNAPPY, SPRING_MORPH, FADE_FAST } from '@/lib/motion';

const PACK_FALLBACK_COLORS = [
  '#5b9a3d', '#4f8c34', '#68ab45', '#529136',
  '#70b24d', '#5c9b3c', '#497d2f', '#63a341',
  '#8f603a', '#7b502e', '#9a6941', '#744b2b',
  '#6b4426', '#895b36', '#724929', '#633e22',
];

const PACK_FALLBACK_SVG_HTML = `<svg width="100%" height="100%" viewBox="0 0 4 4" shape-rendering="crispEdges" aria-hidden="true">${PACK_FALLBACK_COLORS.map((color, i) => `<rect x="${i % 4}" y="${Math.floor(i / 4)}" width="1" height="1" fill="${color}"/>`).join('')}</svg>`;

export function PackFallbackIcon({ className }: { className?: string }) {
  return (
    <svg
      width="100%"
      height="100%"
      viewBox="0 0 4 4"
      shapeRendering="crispEdges"
      className={className}
      aria-hidden="true"
    >
      {PACK_FALLBACK_COLORS.map((color, i) => (
        <rect key={i} x={i % 4} y={Math.floor(i / 4)} width="1" height="1" fill={color} />
      ))}
    </svg>
  );
}

export function PackUploadIcon({ className, size }: { className?: string; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className ? `pack-upload-svg ${className}` : 'pack-upload-svg'}
      style={{ overflow: 'visible' }}
      aria-hidden="true"
    >
      <path className="pack-upload-tray" d="M4.25 14.35V15.1C4.25 17.45 6.15 19.35 8.5 19.35H15.5C17.85 19.35 19.75 17.45 19.75 15.1V14.35" />
      <g className="pack-upload-arrow">
        <path className="pack-upload-head" d="M7.6 8.95L11.2 5.25Q12 4.45 12.8 5.25L16.4 8.95" />
        <path className="pack-upload-stem" d="M12 13.85V5.1" />
      </g>
    </svg>
  );
}
import { useInAppBrowser } from '@/lib/inAppBrowser';
import type { Language, Translation } from '@/lib/i18n';
import { getLargePackStrings } from '@/lib/i18n/large-pack';
import { LargePackMobileCardNotice, PackSafetyRejection, type PackLoadAssessment } from './LargePackUI';

interface ConversionStory {
  sourceText: string;
  targetText: string;
}

interface DropZoneProps {
  file: Pick<File, 'name' | 'size'> | null;
  lang: Language;
  load: PackLoadAssessment | null;
  iconUrl: string | null;
  error: string | null;
  warning: string | null;
  isProcessing: boolean;
  progress?: { processed: number; total: number } | null;
  dropOrigin?: { x: number; y: number; seq: number } | null;
  isAutoDetected: boolean;
  canConvert: boolean;
  story?: ConversionStory | null;
  targetControls?: React.ReactNode;
  betaSection?: React.ReactNode;
  completeCard?: React.ReactNode;
  completeDrawer?: React.ReactNode;
  quickReportSlot?: React.ReactNode;
  onFileSelect: (file: File, inputMethod?: 'drop' | 'file_picker', coords?: { x: number; y: number }) => void;
  onEmptyDrop?: () => void;
  onPickerOpen?: () => void;
  onConvert: () => void;
  onReset: () => void;
  t: Translation;
}

const springTransition = SPRING_SNAPPY;
const glideTransition = SPRING_MORPH;
const heightTransition = SPRING_SNAPPY;
const ctaMorphTransition = SPRING_MORPH;
const ctaTextTransition = FADE_FAST;

export function DropZone({
  file,
  lang,
  load,
  iconUrl,
  error,
  warning,
  isProcessing,
  progress,
  dropOrigin,
  isAutoDetected,
  canConvert,
  story,
  targetControls,
  betaSection,
  completeCard,
  completeDrawer,
  quickReportSlot,
  onFileSelect,
  onEmptyDrop,
  onPickerOpen,
  onConvert,
  onReset,
  t
}: DropZoneProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dropzoneRef = useRef<HTMLDivElement>(null);
  const cardContentRef = useRef<HTMLDivElement>(null);
  const hasMeasuredRef = useRef(false);
  const slotWrapRef = useRef<HTMLDivElement>(null);
  const portalRingRef = useRef<HTMLDivElement>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [landingSeq, setLandingSeq] = useState<number | null>(null);
  const [iconError, setIconError] = useState(false);
  const [iconLoaded, setIconLoaded] = useState(false);
  const [cardHeight, setCardHeight] = useState<number | 'auto'>('auto');
  const [enableHeightAnim, setEnableHeightAnim] = useState(false);
  const inAppBrowser = useInAppBrowser();
  const isComplete = Boolean(completeCard);
  const holdUploadForLanding = landingSeq !== null && landingSeq === dropOrigin?.seq && Boolean(file) && !error && !isProcessing && !isComplete;
  const showRealIcon = Boolean(iconUrl && !iconError && !holdUploadForLanding && iconLoaded);

  useEffect(() => {
    setIconError(false);
    setIconLoaded(false);
  }, [iconUrl]);

  useEffect(() => {
    const el = cardContentRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    let rafId = 0;

    const updateHeight = () => {
      const nextHeight = el.offsetHeight;
      if (nextHeight <= 0) return;
      if (!hasMeasuredRef.current) {
        hasMeasuredRef.current = true;
        setCardHeight(nextHeight);
        rafId = requestAnimationFrame(() => setEnableHeightAnim(true));
      } else {
        setCardHeight(nextHeight);
      }
    };

    updateHeight();
    const observer = new ResizeObserver(updateHeight);
    observer.observe(el);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, []);

  useEffect(() => {
    if (!dropOrigin || typeof window === 'undefined') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const slotEl = slotWrapRef.current;
    const cardEl = dropzoneRef.current;
    if (!slotEl || !cardEl) return;

    setLandingSeq(dropOrigin.seq);
    const slotRect = slotEl.getBoundingClientRect();
    const tx = slotRect.left + slotRect.width / 2;
    const ty = slotRect.top + slotRect.height / 2;

    const size = 52;
    const half = size / 2;
    const sx = dropOrigin.x - half;
    const sy = dropOrigin.y - half;
    const ex = tx - half;
    const ey = ty - half;

    const dist = Math.hypot(ex - sx, ey - sy);
    const cx = sx + (ex - sx) * 0.42;
    const cy = Math.min(sy, ey) - Math.min(36, dist * 0.18);

    const tile = document.createElement('div');
    tile.setAttribute('aria-hidden', 'true');
    tile.style.cssText = 'position:fixed;left:0;top:0;width:52px;height:52px;border-radius:12px;overflow:hidden;box-shadow:0 12px 28px rgba(0,0,0,0.22);pointer-events:none;z-index:9999;';
    tile.innerHTML = PACK_FALLBACK_SVG_HTML;
    document.body.appendChild(tile);

    const dirSign = ex >= sx ? -1 : 1;
    const steps = 24;
    const frames: Keyframe[] = [];
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const e = 1 - Math.pow(1 - u, 4.2);
      const inv = 1 - e;
      const x = inv * inv * sx + 2 * inv * e * cx + e * e * ex;
      const y = inv * inv * sy + 2 * inv * e * cy + e * e * ey;
      const rot = (1 - e) * (dirSign * 7);
      const sc = 0.86 + e * 0.14;
      frames.push({
        transform: `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px) rotate(${rot.toFixed(2)}deg) scale(${sc.toFixed(3)})`,
        offset: u,
      });
    }

    const anims: Animation[] = [];
    const fly = tile.animate(frames, { duration: 420, easing: 'linear', fill: 'forwards' });
    fly.onfinish = () => {
      tile.remove();
      setLandingSeq(null);
    };
    anims.push(fly);

    anims.push(cardEl.animate([
      { transform: 'translateY(0)' },
      { transform: 'translateY(2.5px)', offset: 0.68 },
      { transform: 'translateY(0)' },
    ], { duration: 460, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }));

    if (portalRingRef.current) {
      anims.push(portalRingRef.current.animate([
        { transform: 'scale(0.96)', opacity: 0, offset: 0 },
        { transform: 'scale(1)', opacity: 0, offset: 0.62 },
        { transform: 'scale(1.02)', opacity: 0.85, offset: 0.7 },
        { transform: 'scale(1.42)', opacity: 0, offset: 1 },
      ], { duration: 680, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }));
    }

    const swapTimer = window.setTimeout(() => {
      setLandingSeq(null);
    }, 460);

    return () => {
      window.clearTimeout(swapTimer);
      anims.forEach((a) => { try { a.cancel(); } catch {} });
      tile.remove();
    };
  }, [dropOrigin]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0];
    if (selectedFile) {
      onFileSelect(selectedFile, 'file_picker');
    }
    // 同じファイルを連続選択した場合でも onChange が発火するようクリア
    e.target.value = '';
  };

  const onDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    if (!isDragOver) setIsDragOver(true);
  };

  const onDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    (e.nativeEvent as unknown as { _pbHandled?: boolean })._pbHandled = true;
    setIsDragOver(false);
    const droppedFile = e.dataTransfer.files?.[0];
    if (droppedFile) {
      onFileSelect(droppedFile, 'drop', { x: e.clientX, y: e.clientY });
    } else {
      const hasFilesType = Boolean(
        e.dataTransfer?.types && Array.from(e.dataTransfer.types).some(type => type.toLowerCase() === 'files')
      );
      if (hasFilesType) {
        onEmptyDrop?.();
      }
    }
  };

  const progressPercent = progress && progress.total > 0
    ? Math.min(100, Math.round((progress.processed / progress.total) * 100))
    : null;

  const openPicker = () => {
    if (!isProcessing) {
      onPickerOpen?.();
      fileInputRef.current?.click();
    }
  };

  const handlePickerKeyDown = (e: React.KeyboardEvent) => {
    if (!isProcessing && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      openPicker();
    }
  };

  const handleConvert = (event: React.MouseEvent<HTMLButtonElement>) => {
    // Keep the keyboard's place when the start button unmounts.
    if (event.detail === 0 && event.currentTarget === document.activeElement) {
      dropzoneRef.current?.focus({ preventScroll: true });
    }
    onConvert();
  };

  const fileSizeLabel = file
    ? file.size < 1024 * 1024
      ? `${Math.max(1, Math.round(file.size / 1024))} KB`
      : `${(file.size / (1024 * 1024)).toFixed(2)} MB`
    : '';
  const metaParts: string[] = [];
  if (fileSizeLabel) metaParts.push(fileSizeLabel);
  if (isAutoDetected) metaParts.push(t.autoDetected);
  const hasQuickReport = !isComplete && !isProcessing && Boolean(quickReportSlot);

  return (
    <motion.div
      key="input"
      layout="position"
      initial={false}
      animate={
        error
          ? { opacity: 1, x: [0, -6, 6, -4, 4, 0] }
          : { opacity: 1, x: 0 }
      }
      exit={{ opacity: 0 }}
      transition={{ ...glideTransition, x: { duration: 0.35, ease: "easeOut" } }}
      className="converter-input-stack"
    >
      <motion.div
        ref={dropzoneRef}
        role="group"
        aria-label={t.heading}
        tabIndex={-1}
        className={`card converter-card ${isComplete ? 'is-complete' : !file ? 'is-empty' : ''} ${!isComplete && isProcessing ? 'is-processing' : ''} ${!isComplete && isDragOver ? 'dragover' : ''} ${!isComplete && error ? 'has-error' : ''}`}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
        initial={false}
        animate={{ height: cardHeight }}
        transition={enableHeightAnim ? heightTransition : { duration: 0 }}
      >
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleFileChange}
        accept=".zip,.mcpack"
        style={{ display: 'none' }}
        disabled={isProcessing}
      />

      {/* The progress bar exposes its value on demand. Announce only phase changes. */}
      <span role="status" aria-atomic="true" className="converter-announcement">
        {isProcessing ? t.dropzoneProcessing : isComplete ? `${t.summaryTitle} ${t.btnDownload}` : null}
      </span>

      <AnimatePresence>
        {!isComplete && file && isProcessing && (
          progressPercent !== null ? (
            <motion.div
              key="progress-determinate"
              className="converter-processing-fill"
              initial={{ width: 0, opacity: 1 }}
              animate={{ width: `${progressPercent}%`, opacity: 1 }}
              exit={{ opacity: 0, transition: { duration: 0.2, ease: "easeOut" } }}
              transition={{ ease: "easeOut", duration: 0.16 }}
              aria-hidden="true"
            />
          ) : (
            <motion.div
              key="progress-indeterminate"
              className="converter-processing-fill is-indeterminate"
              initial={{ opacity: 1 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0, transition: { duration: 0.2, ease: "easeOut" } }}
              aria-hidden="true"
            />
          )
        )}
      </AnimatePresence>

      <div
        ref={cardContentRef}
        className={`converter-card-inner ${isComplete ? 'is-complete' : !file ? 'is-empty' : isProcessing ? 'is-processing' : 'is-loaded'}`}
      >

      {isComplete ? (
        completeCard
      ) : !file ? (
        <>
          <motion.div
            transition={glideTransition}
            role="button"
            tabIndex={0}
            className={`dropzone dropzone-empty ${isDragOver ? 'dragover' : ''} ${error ? 'has-error' : ''}`}
            onClick={openPicker}
            onKeyDown={handlePickerKeyDown}
            whileTap={{ scale: 0.99 }}
          >
            <div ref={slotWrapRef} className="dropzone-slot-wrap">
              <div ref={portalRingRef} className="dropzone-portal-ring" aria-hidden="true" />
              <AnimatePresence mode="wait">
                {error ? (
                  <motion.div
                    key="error-icon"
                    initial={{ scale: 0.75, opacity: 0, rotate: -10 }}
                    animate={{ scale: 1, opacity: 1, rotate: 0 }}
                    exit={{ scale: 0.85, opacity: 0, transition: { duration: 0.14, ease: "easeIn" } }}
                    transition={{ type: "spring", stiffness: 450, damping: 20 }}
                    className="dropzone-icon-container"
                    style={{ color: 'var(--color-danger)' }}
                  >
                    <AlertCircle className="dropzone-icon" style={{ color: 'var(--color-danger)' }} aria-hidden="true" />
                  </motion.div>
                ) : (
                  <motion.div
                    key="upload-icon"
                    initial={{ scale: 0.88, opacity: 0, y: -4 }}
                    animate={{ scale: 1, opacity: 1, y: 0 }}
                    exit={{ scale: 0.72, opacity: 0, y: 7, transition: { duration: 0.08, ease: "easeOut" } }}
                    transition={springTransition}
                    className="dropzone-icon-container"
                  >
                    <PackUploadIcon className="dropzone-icon" />
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            <div className="dropzone-empty-text">
              <p className="dropzone-empty-title">
                <span className="dropzone-title-desktop">{t.dropzoneTitle}</span>
                <span className="dropzone-title-mobile">{t.dropzoneTitleMobile || t.dropzoneTitle}</span>
              </p>
              <p className="dropzone-empty-sub">
                {error ? (
                  <span role="alert" style={{ color: 'var(--color-danger)', fontWeight: 600 }}>{error}</span>
                ) : (
                  t.dropzoneSubtitle
                )}
              </p>
            </div>

            <motion.span
              layoutId="pb-primary-cta"
              transition={ctaMorphTransition}
              style={{ borderRadius: 23 }}
              className="dropzone-select-pill"
              aria-hidden="true"
            >
              <motion.span
                key="cta-select"
                layout="position"
                initial={{ opacity: 0, filter: 'blur(3px)' }}
                animate={{ opacity: 1, filter: 'blur(0px)' }}
                transition={ctaTextTransition}
                className="cta-label-inner"
              >
                {t.btnSelectFile}
              </motion.span>
            </motion.span>
          </motion.div>
        </>
      ) : isProcessing ? (
        <>
          <div
            className="converter-processing-body"
            role="progressbar"
            aria-label={t.dropzoneProcessing}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progressPercent ?? undefined}
          >
            <div className="converter-processing-left">
              <motion.div
                layoutId="pb-pack-icon"
                layout="position"
                transition={glideTransition}
                ref={slotWrapRef}
                className="dropzone-slot-wrap converter-pack-icon-wrap"
              >
                <div ref={portalRingRef} className="dropzone-portal-ring" aria-hidden="true" />
                {iconUrl && !iconError ? (
                  <img
                    src={iconUrl}
                    alt="Pack Icon"
                    className="converter-pack-icon-img"
                    onError={() => setIconError(true)}
                  />
                ) : (
                  <div className="converter-pack-icon-fallback">
                    <PackFallbackIcon />
                  </div>
                )}
              </motion.div>
              <div className="converter-pack-meta">
                <motion.p
                  layoutId="pb-pack-name"
                  layout="position"
                  transition={glideTransition}
                  className="converter-pack-name"
                >
                  {file.name}
                </motion.p>
                <p className="converter-pack-sub">
                  {story ? `${story.sourceText} → ${story.targetText}` : t.dropzoneProcessing}
                </p>
              </div>
            </div>

            <div className="converter-processing-readout">
              <span className="converter-processing-pct">
                {progressPercent !== null ? `${progressPercent}%` : '…'}
              </span>
              <span className="converter-processing-count">
                {progress && progress.total > 0
                  ? `${progress.processed} / ${progress.total}`
                  : t.dropzoneProcessing}
              </span>
            </div>
          </div>
        </>
      ) : (
        <>
          <div
            role="button"
            tabIndex={0}
            className="converter-pack-header"
            onClick={openPicker}
            onKeyDown={handlePickerKeyDown}
          >
            <motion.div
              layoutId="pb-pack-icon"
              layout="position"
              transition={glideTransition}
              ref={slotWrapRef}
              className="dropzone-slot-wrap converter-pack-icon-wrap"
            >
              <div ref={portalRingRef} className="dropzone-portal-ring" aria-hidden="true" />
              <div style={{ position: 'relative', width: '100%', height: '100%', opacity: holdUploadForLanding ? 0 : 1 }}>
                <motion.div
                  className="converter-pack-icon-fallback"
                  initial={false}
                  animate={{ opacity: showRealIcon ? 0 : 1 }}
                  transition={{ duration: 0.28, ease: "easeOut" }}
                >
                  <PackFallbackIcon />
                </motion.div>
                {iconUrl && !iconError && (
                  <motion.img
                    key={iconUrl}
                    ref={(img) => {
                      if (img && img.complete && img.naturalWidth > 0) {
                        setIconLoaded(true);
                      }
                    }}
                    src={iconUrl}
                    alt="Pack Icon"
                    className="converter-pack-icon-img converter-pack-icon-overlay"
                    initial={false}
                    animate={{ opacity: showRealIcon ? 1 : 0 }}
                    transition={{ duration: 0.28, ease: "easeOut" }}
                    onLoad={() => setIconLoaded(true)}
                    onError={() => setIconError(true)}
                  />
                )}
              </div>
            </motion.div>

            <div className="converter-pack-meta">
              <motion.p
                layoutId="pb-pack-name"
                layout="position"
                transition={glideTransition}
                className="converter-pack-name"
              >
                {file.name}
              </motion.p>
              <p className="converter-pack-sub">{metaParts.join(' · ')}</p>
            </div>
          </div>

          {load?.status === 'rejected' ? (
            <PackSafetyRejection reason={load.reason} lang={lang} onPickAnotherFile={openPicker} onReset={onReset} />
          ) : (
          <motion.div
            key="loaded-body"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            className="converter-loaded-body"
          >
            {story && (
              <div className="converter-story" aria-live="polite">
                <span>{story.sourceText}</span>
                <span className="converter-story-arrow" aria-hidden="true">→</span>
                <span className="converter-story-target">{story.targetText}</span>
              </div>
            )}

            {error && (
              <p id="converter-error" role="alert" className="converter-message is-error">{error}</p>
            )}
            <p role="status" aria-atomic="true" className={warning ? 'converter-message is-warning' : 'converter-announcement'}>
              {warning}
            </p>
            {inAppBrowser.isInApp && (
              <p role="alert" className="converter-message is-warning">
                {t.inAppBrowserNotice} {t.inAppBrowserAction}
              </p>
            )}

            {targetControls}

            {betaSection}

            {load?.status === 'large' && !load.mobile && (
              <p className="pb-large-pc-hint-text" role="status">{getLargePackStrings(lang).pcHint}</p>
            )}
            {load?.status === 'large' && load.mobile ? (
              <LargePackMobileCardNotice
                lang={lang}
                metrics={load.metrics}
                disabled={!canConvert}
                onContinue={handleConvert}
                onCancel={onReset}
              />
            ) : (
            <div className="converter-actions">
              <button
                type="button"
                className="converter-reset-square converter-cancel-pill"
                onClick={onReset}
                aria-label={t.btnReset}
                title={t.btnReset}
              >
                {t.btnCancel}
              </button>
              <motion.button
                type="button"
                layoutId="pb-primary-cta"
                transition={ctaMorphTransition}
                style={{ borderRadius: 23 }}
                whileTap={canConvert ? { scale: 0.98 } : undefined}
                className={hasQuickReport ? 'secondary converter-start-btn is-demoted' : 'primary converter-start-btn'}
                disabled={!canConvert}
                onClick={handleConvert}
              >
                <motion.span
                  key="cta-convert"
                  layout="position"
                  initial={{ opacity: 0, filter: 'blur(3px)' }}
                  animate={{ opacity: 1, filter: 'blur(0px)' }}
                  transition={ctaTextTransition}
                  className="cta-label-inner"
                >
                  {t.btnConvert}
                </motion.span>
              </motion.button>
            </div>
            )}
          </motion.div>
          )}
        </>
      )}
      {hasQuickReport ? quickReportSlot : null}
      </div>
      </motion.div>

      <div>
        {isComplete ? completeDrawer : null}
      </div>
    </motion.div>
  );
}
