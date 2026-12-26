import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, AlertCircle } from 'lucide-react';

const PACK_FALLBACK_COLORS = [
  '#5b9a3d', '#4f8c34', '#68ab45', '#529136',
  '#70b24d', '#5c9b3c', '#497d2f', '#63a341',
  '#8f603a', '#7b502e', '#9a6941', '#744b2b',
  '#6b4426', '#895b36', '#724929', '#633e22',
];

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
import type { Translation } from '@/lib/i18n';

interface SourceInfo {
  editionLabel: string;
  versionName?: string;
  isAutoDetected: boolean;
  isEditionDetected: boolean;
}

interface ConversionStory {
  sourceText: string;
  targetText: string;
}

interface DropZoneProps {
  file: File | null;
  iconUrl: string | null;
  error: string | null;
  warning: string | null;
  notice?: string | null;
  isProcessing: boolean;
  progress?: { processed: number; total: number } | null;
  dropOrigin?: { x: number; y: number; seq: number } | null;
  sourceInfo?: SourceInfo | null;
  story?: ConversionStory | null;
  targetControls?: React.ReactNode;
  betaSection?: React.ReactNode;
  completeCard?: React.ReactNode;
  completeDrawer?: React.ReactNode;
  onFileSelect: (file: File, inputMethod?: 'drop' | 'file_picker', coords?: { x: number; y: number }) => void;
  onEmptyDrop?: () => void;
  onPickerOpen?: () => void;
  onConvert: () => void;
  onReset: () => void;
  t: Translation;
}

const springTransition = { type: "spring", stiffness: 400, damping: 30 } as const;
const glideTransition = { type: "spring", stiffness: 360, damping: 34 } as const;
const heightTransition = { type: "spring", stiffness: 280, damping: 30, mass: 0.9 } as const;

export function DropZone({
  file,
  iconUrl,
  error,
  warning,
  notice,
  isProcessing,
  progress,
  dropOrigin,
  sourceInfo,
  story,
  targetControls,
  betaSection,
  completeCard,
  completeDrawer,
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
  const [cardHeight, setCardHeight] = useState<number | 'auto'>('auto');
  const [enableHeightAnim, setEnableHeightAnim] = useState(false);
  const inAppBrowser = useInAppBrowser();
  const isComplete = Boolean(completeCard);
  const holdUploadForLanding = landingSeq !== null && landingSeq === dropOrigin?.seq && Boolean(file) && !error && !isProcessing && !isComplete;

  useEffect(() => {
    setIconError(false);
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

    const size = 44;
    const half = size / 2;
    const sx = dropOrigin.x - half;
    const sy = dropOrigin.y - half;
    const ex = tx - half;
    const ey = ty - half;

    const dist = Math.hypot(ex - sx, ey - sy);
    const cx = sx + (ex - sx) * 0.48;
    const cy = Math.max(24, Math.min(sy, ey) - Math.min(144, Math.max(96, dist * 0.58)));
    const evalB = (u: number) => {
      const inv = 1 - u;
      const x = inv * inv * sx + 2 * inv * u * cx + u * u * ex;
      const y = inv * inv * sy + 2 * inv * u * cy + u * u * ey;
      const dxdt = 2 * inv * (cx - sx) + 2 * u * (ex - cx);
      const dydt = 2 * inv * (cy - sy) + 2 * u * (ey - cy);
      return { x, y, angle: Math.atan2(dydt, dxdt) * (180 / Math.PI) };
    };

    const tile = document.createElement('div');
    tile.setAttribute('aria-hidden', 'true');
    tile.style.cssText = 'position:fixed;left:0;top:0;width:44px;height:44px;border-radius:13px;background:var(--color-surface);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);border:1.5px solid rgba(0,122,255,0.45);color:#007aff;box-shadow:0 8px 20px rgba(0,122,255,0.18);display:flex;align-items:center;justify-content:center;pointer-events:none;z-index:9999;';
    tile.innerHTML = '<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H7a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7z"/><path d="M14 2v5h5"/><circle cx="10" cy="14" r="1.5"/></svg>';
    document.body.appendChild(tile);

    const launch = evalB(0);
    const dirSign = tx >= dropOrigin.x ? 1 : -1;
    const windEnd = 0.16;
    const frames: Keyframe[] = [
      { transform: `translate(${sx}px, ${sy}px) rotate(${launch.angle}deg) scale(1, 1)`, opacity: 1, offset: 0 },
      { transform: `translate(${sx - dirSign * 9}px, ${sy + 5}px) rotate(${launch.angle}deg) scale(0.88, 1.14)`, opacity: 1, offset: windEnd },
    ];
    const steps = 16;
    const flySpan = 0.82 - windEnd;
    for (let i = 1; i <= steps; i++) {
      const u = i / steps;
      const easeU = u * u * (0.4 + 0.6 * u);
      const pt = evalB(easeU);
      const stretch = 1 + Math.sin(u * Math.PI) * 0.22;
      const squash = 1 / Math.sqrt(stretch);
      const shrink = 1 - u * (1 - 0.42);
      frames.push({
        transform: `translate(${pt.x}px, ${pt.y}px) rotate(${pt.angle}deg) scale(${(stretch * shrink).toFixed(3)}, ${(squash * shrink).toFixed(3)})`,
        opacity: u > 0.85 ? 1 - (u - 0.85) / 0.15 : 1,
        offset: windEnd + u * flySpan,
      });
    }
    frames.push({ transform: `translate(${ex}px, ${ey}px) scale(0.32)`, opacity: 0, offset: 1 });

    const anims: Animation[] = [];
    const fly = tile.animate(frames, { duration: 440, easing: 'linear', fill: 'forwards' });
    fly.onfinish = () => tile.remove();
    anims.push(fly);

    anims.push(cardEl.animate([
      { transform: 'translate(0, 0) rotate(0deg) scale(1)' },
      { transform: `translate(${-dirSign * 3}px, 0) rotate(${-dirSign * 1.3}deg) scale(1)`, offset: 0.24 },
      { transform: `translate(${dirSign * 1.8}px, 2.5px) rotate(${dirSign * 0.7}deg) scale(1)`, offset: 0.84 },
      { transform: 'translate(0, 0) rotate(0deg) scale(1)', offset: 1 },
    ], { duration: 480, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }));

    anims.push(slotEl.animate([
      { transform: 'scale(1) translateY(0)', offset: 0 },
      { transform: 'scale(1) translateY(0)', offset: 0.54 },
      { transform: 'scale(0.90, 0.88) translateY(2.5px)', offset: 0.64 },
      { transform: 'scale(1.06, 1.04) translateY(-1px)', offset: 0.82 },
      { transform: 'scale(1) translateY(0)', offset: 1 },
    ], { duration: 580, easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)' }));

    if (portalRingRef.current) {
      anims.push(portalRingRef.current.animate([
        { transform: 'scale(0.92)', opacity: 0, offset: 0.62 },
        { transform: 'scale(1.12)', opacity: 0.5, offset: 0.75 },
        { transform: 'scale(1.42)', opacity: 0, offset: 1 },
      ], { duration: 580, easing: 'ease-out' }));
    }

    const swapTimer = window.setTimeout(() => {
      setLandingSeq(null);
    }, 310);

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

  const fileSizeLabel = file ? `${(file.size / (1024 * 1024)).toFixed(2)} MB` : '';
  const metaParts: string[] = [];
  if (fileSizeLabel) metaParts.push(fileSizeLabel);
  if (sourceInfo?.isAutoDetected) metaParts.push(t.autoDetected);

  return (
    <motion.div
      key="input"
      layout="position"
      initial={{ opacity: 0 }}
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
                    style={{ background: 'rgba(255, 59, 48, 0.12)', color: 'var(--color-danger)' }}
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

            <span className="dropzone-select-pill" aria-hidden="true">
              {t.btnSelectFile}
            </span>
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
              <AnimatePresence mode="wait">
                {!holdUploadForLanding && iconUrl && !iconError ? (
                  <motion.img
                    key="pack-icon"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0, transition: { duration: 0.14, ease: "easeIn" } }}
                    transition={glideTransition}
                    src={iconUrl}
                    alt="Pack Icon"
                    className="converter-pack-icon-img"
                    onError={() => setIconError(true)}
                  />
                ) : (
                  <motion.div
                    key="file-icon"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0, transition: { duration: 0.14, ease: "easeIn" } }}
                    transition={glideTransition}
                    className="converter-pack-icon-fallback"
                  >
                    <PackFallbackIcon />
                  </motion.div>
                )}
              </AnimatePresence>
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

          <motion.div
            key="loaded-body"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, ease: "easeOut" }}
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
              <p role="alert" className="converter-message is-error">{error}</p>
            )}
            {!error && warning && (
              <p className="converter-message is-warning">{warning}</p>
            )}
            {inAppBrowser.isInApp && (
              <p role="alert" className="converter-message is-warning">
                {t.inAppBrowserNotice} {t.inAppBrowserAction}
              </p>
            )}

            {targetControls}

            <div className="converter-actions">
              <button
                type="button"
                className="converter-reset-square"
                onClick={onReset}
                aria-label={t.btnReset}
                title={t.btnReset}
              >
                <X size={18} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="primary converter-start-btn"
                onClick={onConvert}
              >
                {t.btnConvert}
              </button>
            </div>
          </motion.div>
        </>
      )}
      </div>
      </motion.div>

      <div>
        {isComplete ? completeDrawer : !isProcessing && betaSection}
      </div>
    </motion.div>
  );
}
