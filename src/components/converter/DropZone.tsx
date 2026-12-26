import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Upload, X, RefreshCw, FileArchive, AlertCircle } from 'lucide-react';
import { useInAppBrowser } from '@/lib/inAppBrowser';
import type { Translation } from '@/lib/i18n';

interface DropZoneProps {
  file: File | null;
  iconUrl: string | null;
  error: string | null;
  warning: string | null;
  notice?: string | null;
  canConvert: boolean;
  isProcessing: boolean;
  progress?: { processed: number; total: number } | null;
  dropOrigin?: { x: number; y: number; seq: number } | null;
  onFileSelect: (file: File, inputMethod?: 'drop' | 'file_picker', coords?: { x: number; y: number }) => void;
  onEmptyDrop?: () => void;
  onPickerOpen?: () => void;
  onConvert: () => void;
  onReset: () => void;
  t: Translation;
}

const springTransition = { type: "spring", stiffness: 400, damping: 30 } as const;

export function DropZone({
  file,
  iconUrl,
  error,
  warning,
  notice,
  canConvert,
  isProcessing,
  progress,
  dropOrigin,
  onFileSelect,
  onEmptyDrop,
  onPickerOpen,
  onConvert,
  onReset,
  t
}: DropZoneProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dropzoneRef = useRef<HTMLDivElement>(null);
  const slotWrapRef = useRef<HTMLDivElement>(null);
  const portalRingRef = useRef<HTMLDivElement>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [landingSeq, setLandingSeq] = useState<number | null>(null);
  const inAppBrowser = useInAppBrowser();
  const holdUploadForLanding = landingSeq !== null && landingSeq === dropOrigin?.seq && Boolean(file) && !error && !isProcessing;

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

  return (
    <motion.div
      key="input"
      layout
      initial={{ opacity: 0, scale: 0.96 }}
      animate={
        error
          ? { opacity: 1, scale: 1, x: [0, -6, 6, -4, 4, 0] }
          : { opacity: 1, scale: 1, x: 0 }
      }
      exit={{ opacity: 0, scale: 0.96, y: -10 }}
      transition={{ ...springTransition, x: { duration: 0.35, ease: "easeOut" } }}
      className="card"
    >
      <motion.div
        ref={dropzoneRef}
        layout
        transition={springTransition}
        role="button"
        tabIndex={isProcessing ? -1 : 0}
        className={`dropzone ${file ? 'active' : ''} ${isDragOver ? 'dragover' : ''} ${error ? 'has-error' : ''}`}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
        onClick={() => {
          if (!isProcessing) {
            onPickerOpen?.();
            fileInputRef.current?.click();
          }
        }}
        onKeyDown={(e) => {
          if (!isProcessing && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            onPickerOpen?.();
            fileInputRef.current?.click();
          }
        }}
        whileTap={isProcessing ? undefined : { scale: 0.99 }}
        style={{ cursor: isProcessing ? 'default' : 'pointer' }}
      >
        <input
          type="file"
          ref={fileInputRef}
          onChange={handleFileChange}
          accept=".zip,.mcpack"
          style={{ display: 'none' }}
          disabled={isProcessing}
        />
        <motion.div layout="position" transition={springTransition}>
          <div ref={slotWrapRef} className="dropzone-slot-wrap">
            <div ref={portalRingRef} className="dropzone-portal-ring" aria-hidden="true" />
            <AnimatePresence mode="wait">
              {isProcessing ? (
                <motion.div
                  key="processing-icon"
                  initial={{ scale: 0.85, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.85, opacity: 0, transition: { duration: 0.14, ease: "easeIn" } }}
                  transition={springTransition}
                  className="dropzone-icon-container"
                >
                  <RefreshCw className="dropzone-icon spin" aria-hidden="true" />
                </motion.div>
              ) : error ? (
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
              ) : !holdUploadForLanding && iconUrl ? (
                <motion.img
                  key="pack-icon"
                  initial={{ scale: 0.76, opacity: 0, y: -5, rotate: -4 }}
                  animate={{ scale: 1, opacity: 1, y: 0, rotate: 0 }}
                  exit={{ scale: 0.85, opacity: 0, y: 4, transition: { duration: 0.15, ease: "easeIn" } }}
                  transition={springTransition}
                  src={iconUrl}
                  alt="Pack Icon"
                  style={{
                    width: '80px',
                    height: '80px',
                    borderRadius: '16px',
                    objectFit: 'cover',
                    boxShadow: '0 12px 28px rgba(0,0,0,0.16)',
                    border: '2px solid var(--color-surface)'
                  }}
                />
              ) : !holdUploadForLanding && file ? (
                <motion.div
                  key="file-icon"
                  initial={{ scale: 0.76, opacity: 0, y: -5 }}
                  animate={{ scale: 1, opacity: 1, y: 0 }}
                  exit={{ scale: 0.85, opacity: 0, y: 4, transition: { duration: 0.14, ease: "easeIn" } }}
                  transition={springTransition}
                  className="dropzone-icon-container"
                >
                  <FileArchive className="dropzone-icon" aria-hidden="true" />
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
                  <Upload className="dropzone-icon" aria-hidden="true" />
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </motion.div>

        <motion.div
          layout="position"
          transition={springTransition}
          style={{ display: 'flex', flexDirection: 'column', gap: '8px', width: '100%', alignItems: 'center' }}
        >
          <AnimatePresence mode="wait">
            <motion.p
              key={isProcessing ? 'processing' : file ? file.name : 'empty-title'}
              layout="position"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.15 }}
              style={{
                fontWeight: 700,
                fontSize: '18px',
                wordBreak: 'break-word',
                padding: '0 8px'
              }}
            >
              {isProcessing ? (
                t.dropzoneProcessing
              ) : file ? (
                file.name
              ) : (
                <>
                  <span className="dropzone-title-desktop">{t.dropzoneTitle}</span>
                  <span className="dropzone-title-mobile">{t.dropzoneTitleMobile || t.dropzoneTitle}</span>
                </>
              )}
            </motion.p>
          </AnimatePresence>

          <div style={{ maxWidth: '100%' }}>
            <p
              style={{
                color: 'var(--color-text-muted)',
                fontSize: '14px',
                lineHeight: 1.5,
                padding: '0 8px'
              }}
            >
              {isProcessing ? (
                progress && progress.total > 0 ? (
                  <span>{`${progress.processed} / ${progress.total} (${progressPercent}%)`}</span>
                ) : (
                  <span>{t.dropzoneProcessing}</span>
                )
              ) : error || warning || notice ? (
                <>
                  {error && <span role="alert" style={{ color: 'var(--color-danger)', fontWeight: 600 }}>{error} </span>}
                  {warning && <span role="status" style={{ color: 'var(--color-warning)', fontWeight: 600 }}>{warning} </span>}
                  {notice && <span role="status" style={{ color: 'var(--color-accent-blue)', fontWeight: 600 }}>{notice}</span>}
                </>
              ) : (
                file ? `${(file.size / (1024 * 1024)).toFixed(2)} MB` : t.dropzoneSubtitle
              )}
            </p>
            {inAppBrowser.isInApp && file && !isProcessing && (
              <p
                role="alert"
                style={{
                  margin: '8px 0 0',
                  padding: '0 8px',
                  color: 'var(--color-warning)',
                  fontSize: '14px',
                  lineHeight: 1.5,
                  fontWeight: 600,
                  textAlign: 'center',
                }}
              >
                {t.inAppBrowserNotice} {t.inAppBrowserAction}
              </p>
            )}
          </div>

          <AnimatePresence initial={false} mode="wait">
            {isProcessing ? (
              <motion.div
                key="processing-bar-wrapper"
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                style={{ width: '100%' }}
              >
                <div style={{ paddingTop: '16px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px', width: '100%' }}>
                  <div
                    className="dropzone-progress-bar"
                    role="progressbar"
                    aria-label={t.dropzoneProcessing}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={progressPercent ?? undefined}
                  >
                    {progressPercent !== null ? (
                      <motion.div
                        className="dropzone-progress-indicator"
                        initial={{ width: 0 }}
                        animate={{ width: `${progressPercent}%` }}
                        transition={{ ease: "easeOut", duration: 0.15 }}
                      />
                    ) : (
                      <div className="dropzone-progress-indeterminate" />
                    )}
                  </div>
                </div>
              </motion.div>
            ) : file ? (
              <motion.div
                key="action-buttons"
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                style={{ width: '100%' }}
              >
                <div
                  onPointerDown={(e) => e.stopPropagation()}
                  style={{ display: 'flex', gap: '12px', paddingTop: '16px', paddingBottom: '4px', justifyContent: 'center' }}
                >
                  <button
                    type="button"
                    className="secondary dropzone-reset-btn"
                    onClick={(e: React.MouseEvent) => { e.stopPropagation(); onReset(); }}
                    style={{ padding: '12px', minWidth: '48px', width: '48px', justifyContent: 'center' }}
                    aria-label="Reset selection"
                  >
                    <X size={20} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="primary"
                    disabled={!canConvert}
                    onClick={(e: React.MouseEvent) => { e.stopPropagation(); onConvert(); }}
                  >
                    {t.btnConvert}
                  </button>
                </div>
              </motion.div>
            ) : null}
          </AnimatePresence>
        </motion.div>
      </motion.div>
    </motion.div>
  );
}
