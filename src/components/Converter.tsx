import { useState, useCallback, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence, MotionConfig, LayoutGroup } from 'framer-motion';
import { convertPackWithWorker, WORKER_FILE, WorkerLoadError, type WorkerAttempt, type WorkerConversionError } from '@/lib/pack/worker-client';
import type { PackReport, ConversionDirection, ConversionOptions } from '@/lib/pack/types';
import type { Translation, Language } from '@/lib/i18n';
import { JAVA_VERSIONS, BEDROCK_VERSIONS, DEFAULT_JAVA_VERSION_ID, DEFAULT_BEDROCK_VERSION_ID, resolveTargetVersionAfterDetect, getJavaVersionByPackFormat, getBedrockVersionByEngineVersion, extractPackFormat, detectEditionAutoSwitch } from '@/lib/pack/versions';
import { parseJsonc } from '@/lib/pack/metadata';
import { useFileDrop } from '@/hooks/useFileDrop';
import { Bug } from 'lucide-react';
import { getReportStrings, reportHref, LAST_CONVERSION_KEY } from '@/lib/i18n/report';
import {
  trackEvent,
  getSizeTier,
  getDurationTier,
  getFileCountTier,
  getLocalConversionCount,
  incrementLocalConversionCount,
  getUsageTier,
  categorizeError,
  getConversionErrorMessageForAnalytics,
  analyzeReportSafety,
  getZeroConversionReasonForAnalytics,
  getZeroConversionMetricsForAnalytics,
  getWorkerAttemptForAnalytics,
  getWorkerCrashReasonForAnalytics,
  getWorkerErrorFileForAnalytics,
  getWorkerFileForAnalytics,
  getWorkerRecoveryForAnalytics,
  getWorkerRetryForAnalytics,
  getExtClass
} from '@/lib/analytics';
import { LARGE_FILE_WARN_THRESHOLD_BYTES, MAX_PRELOAD_BUFFER_BYTES, inspectZipPreview, type ZipPreviewMetadata, type ZipPreviewLimitError } from '@/lib/pack/security';

// Sub-components
import { TargetControls, BetaFeaturesSection } from './converter/DirectionSettings';
import { DropZone, PackUploadIcon } from './converter/DropZone';
import { ConversionReportCard, ConversionReportDrawer } from './converter/ConversionReport';
import { InAppBrowserNotice } from './converter/InAppBrowserNotice';

interface ConverterProps {
  t: Translation;
  lang: Language;
  initialDirection?: ConversionDirection;
  initialJavaVersion?: string;
  initialBedrockVersion?: string;
  initialSourceJavaVersion?: string;
  initialSourceBedrockVersion?: string;
}

export default function Converter({
  t,
  lang: initialLang,
  initialDirection = 'java-to-bedrock',
  initialJavaVersion = DEFAULT_JAVA_VERSION_ID,
  initialBedrockVersion = DEFAULT_BEDROCK_VERSION_ID,
  initialSourceJavaVersion,
  initialSourceBedrockVersion,
}: ConverterProps) {
  const [direction, setDirection] = useState<ConversionDirection>(initialDirection);
  const [file, setFile] = useState<File | null>(null);
  const [zipPreview, setZipPreview] = useState<Omit<ZipPreviewMetadata, 'iconBytes'> | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [report, setReport] = useState<PackReport | null>(null);
  const [showReportDetails, setShowReportDetails] = useState(false);
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const [selectedJavaVersion, setSelectedJavaVersion] = useState(initialJavaVersion);
  const [selectedBedrockVersion, setSelectedBedrockVersion] = useState(initialBedrockVersion);
  const [sourceJavaVersion, setSourceJavaVersion] = useState(initialSourceJavaVersion ?? initialJavaVersion);
  const [sourceBedrockVersion, setSourceBedrockVersion] = useState(initialSourceBedrockVersion ?? initialBedrockVersion);
  const [iconUrl, setIconUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ processed: number; total: number } | null>(null);
  const [isAutoDetected, setIsAutoDetected] = useState(false);
  const [enableGuiConversion, setEnableGuiConversion] = useState(false);
  const [enableAudioReencode, setEnableAudioReencode] = useState(false);
  const [enablePbrConversion, setEnablePbrConversion] = useState(false);
  const [enableModelConversion, setEnableModelConversion] = useState(false);
  const [enableFontConversion, setEnableFontConversion] = useState(false);
  const [dropOrigin, setDropOrigin] = useState<{ x: number; y: number; seq: number } | null>(null);

  const lastInputMethodRef = useRef<'drop' | 'file_picker'>('drop');
  const fileBufferRef = useRef<ArrayBuffer | null>(null);
  const autoSwitchedFileRef = useRef<File | null>(null);
  const manualJavaVersionRef = useRef(false);
  const manualBedrockVersionRef = useRef(false);

  const BETA_KEY_PREFIX = 'pb_beta_v2_';

  // Load saved beta preferences on mount
  useEffect(() => {
    try {
      const savedGui = localStorage.getItem(`${BETA_KEY_PREFIX}gui`);
      if (savedGui !== null) setEnableGuiConversion(savedGui === 'true');

      const savedAudioReencode = localStorage.getItem(`${BETA_KEY_PREFIX}audio_reencode`);
      if (savedAudioReencode !== null) setEnableAudioReencode(savedAudioReencode === 'true');

      const savedPbr = localStorage.getItem(`${BETA_KEY_PREFIX}pbr`);
      if (savedPbr !== null) setEnablePbrConversion(savedPbr === 'true');

      // model_v2: new key so model conversion starts OFF once after the
      // broken-rendering warning was added; other BETA settings are kept.
      const savedModel = localStorage.getItem(`${BETA_KEY_PREFIX}model_v2`);
      if (savedModel !== null) setEnableModelConversion(savedModel === 'true');

      setEnableFontConversion(localStorage.getItem(`${BETA_KEY_PREFIX}font`) === 'true');
    } catch (e) {
      // Ignore localStorage errors (e.g., in incognito mode)
    }
  }, []);

  const persistBeta = (key: string, setter: (v: boolean) => void) => (v: boolean) => {
    setter(v);
    try {
      localStorage.setItem(`${BETA_KEY_PREFIX}${key}`, String(v));
    } catch { /* ignore */ }
  };

  const handleFile = useCallback((selectedFile: File, inputMethod: 'drop' | 'file_picker' = 'drop', coords?: { x: number; y: number }) => {
    lastInputMethodRef.current = inputMethod;
    fileBufferRef.current = null;
    autoSwitchedFileRef.current = null;
    setNotice(null);
    try { sessionStorage.removeItem(LAST_CONVERSION_KEY); } catch { /* ignore */ }
    const lowerName = selectedFile.name.toLowerCase();

    if (lowerName.endsWith('.zip') || lowerName.endsWith('.mcpack')) {
      if (inputMethod === 'drop' && coords && (coords.x !== 0 || coords.y !== 0)) {
        setDropOrigin((prev) => ({ x: coords.x, y: coords.y, seq: (prev?.seq ?? 0) + 1 }));
      } else {
        setDropOrigin(null);
      }
      setFile(selectedFile);
      setZipPreview(null); // Reset preview, will be loaded in preview useEffect
      setIconUrl(null);
      setReport(null);
      setShowReportDetails(false);
      setDownloadUrl(null);
      setError(null);
      setSourceJavaVersion(initialSourceJavaVersion ?? initialJavaVersion);
      setSourceBedrockVersion(initialSourceBedrockVersion ?? initialBedrockVersion);
      setIsAutoDetected(false);

      if (selectedFile.size > LARGE_FILE_WARN_THRESHOLD_BYTES) {
        const mb = (selectedFile.size / (1024 * 1024)).toFixed(0);
        const largeFileWarn = initialLang === 'ja'
          ? `ファイルサイズが大容量（${mb}MB）です。端末のメモリ状況によって処理が遅延またはクラッシュする可能性があります。`
          : `Large file (${mb}MB). May cause high memory usage or crash depending on device resources.`;
        setWarning(largeFileWarn);
      } else {
        setWarning(null);
      }

      trackEvent('file_selected', {
        format: lowerName.endsWith('.mcpack') ? 'mcpack' : 'zip',
        size_tier: getSizeTier(selectedFile.size),
        input_method: inputMethod,
      });
    } else {
      setError(t.errorInvalidFile);
      setWarning(null);
      trackEvent('file_rejected', {
        stage: 'extension_check',
        reason: 'unsupported_extension',
        ext_class: getExtClass(selectedFile.name),
        input_method: inputMethod,
        ...(selectedFile.size > 0 ? { size_tier: getSizeTier(selectedFile.size) } : {}),
      });
    }
  }, [t, initialLang]);

  const handleEmptyDrop = useCallback(() => {
    setError(t.errorInvalidFile);
    setWarning(null);
    trackEvent('file_rejected', {
      stage: 'extension_check',
      reason: 'empty_drop',
      ext_class: 'folder_or_none',
      input_method: 'drop',
    });
  }, [t.errorInvalidFile]);

  // Window-wide drag and drop hook
  const onFileDrop = useCallback((files: FileList, coords?: { x: number; y: number }) => {
    const droppedFile = files[0];
    if (droppedFile) {
      handleFile(droppedFile, 'drop', coords);
    } else {
      handleEmptyDrop();
    }
  }, [handleFile, handleEmptyDrop]);

  const { isDragging } = useFileDrop({
    onDrop: onFileDrop,
    onEmptyDrop: handleEmptyDrop,
  });

  // Load ZIP once when file changes (with safety limits against Zip Bombs)
  useEffect(() => {
    if (!file) {
      setIconUrl(null);
      setZipPreview(null);
      setIsAutoDetected(false);
      return;
    }

    let isMounted = true;
    let currentIconUrl: string | null = null;
    fileBufferRef.current = null;

    const loadZipAndIcon = async () => {
      try {
        const rawBuffer = await file.arrayBuffer();
        if (!isMounted) return;

        let preview: ZipPreviewMetadata;
        try {
          preview = inspectZipPreview(rawBuffer);
        } catch (previewErr) {
          const safetyReason = (previewErr as Partial<ZipPreviewLimitError> | null)?.safetyReason;
          if (safetyReason === 'too_many_files' || safetyReason === 'uncompressed_too_large') {
            setError(t.errorConversion);
            setFile(null);
            trackEvent('file_rejected', {
              stage: 'safety_limit',
              reason: safetyReason,
              ext_class: getExtClass(file.name),
              input_method: lastInputMethodRef.current,
              size_tier: getSizeTier(file.size),
            });
            return;
          }
          throw previewErr;
        }

        if (file.size <= MAX_PRELOAD_BUFFER_BYTES) {
          fileBufferRef.current = rawBuffer;
        }
        setZipPreview({
          fileKeys: preview.fileKeys,
          packMcmetaText: preview.packMcmetaText,
          manifestText: preview.manifestText,
        });

        if (preview.iconBytes) {
          const blob = new Blob([new Uint8Array(preview.iconBytes)], { type: 'image/png' });
          currentIconUrl = URL.createObjectURL(blob);
          setIconUrl(currentIconUrl);
        } else {
          setIconUrl(null);
        }
      } catch (e) {
        console.error("Failed to process file", e);
        if (!isMounted) return;
        setError(t.errorInvalidFile);
        setWarning(null);
        setFile(null);
        trackEvent('file_rejected', {
          stage: 'archive_parse',
          reason: 'corrupt_or_unreadable',
          ext_class: getExtClass(file.name),
          input_method: lastInputMethodRef.current,
          size_tier: getSizeTier(file.size),
        });
      }
    };

    loadZipAndIcon();
    return () => {
      isMounted = false;
      fileBufferRef.current = null;
      if (currentIconUrl) URL.revokeObjectURL(currentIconUrl);
    };
  }, [file, t.errorConversion, t.errorInvalidFile]);

  // Content Analysis & Version Detection (re-evaluates on direction change without re-unzipping)
  useEffect(() => {
    if (!file || !zipPreview) return;

    const analyzeZipMetadata = () => {
      try {
        const hasMcmeta = zipPreview.packMcmetaText !== null;
        const hasManifest = zipPreview.manifestText !== null;

        const isVersionUpdate = direction === 'java-to-java' || direction === 'bedrock-to-bedrock';
        let actualSource = direction.startsWith('java') ? 'java' : 'bedrock';

        if (isVersionUpdate) {
          if (hasManifest || file.name.toLowerCase().endsWith('.mcpack')) {
            actualSource = 'bedrock';
            if (direction !== 'bedrock-to-bedrock') setDirection('bedrock-to-bedrock');
          } else if (hasMcmeta) {
            actualSource = 'java';
            if (direction !== 'java-to-java') setDirection('java-to-java');
          }
        }

        const sourceEdition = actualSource;

        if (!isVersionUpdate && autoSwitchedFileRef.current !== file) {
          const switched = detectEditionAutoSwitch(direction, hasMcmeta, hasManifest, file.name);
          if (switched) {
            autoSwitchedFileRef.current = file;
            setDirection(switched);
            setNotice(
              switched === 'bedrock-to-java'
                ? (t.noticeAutoSwitchedToBedrockToJava || null)
                : (t.noticeAutoSwitchedToJavaToBedrock || null)
            );
            return;
          }
        }

        const isLargeFile = file.size > LARGE_FILE_WARN_THRESHOLD_BYTES;
        const mb = (file.size / (1024 * 1024)).toFixed(0);
        const largeFileWarn = isLargeFile
          ? (initialLang === 'ja'
            ? `ファイルサイズが大容量（${mb}MB）です。端末のメモリ状況によって処理が遅延またはクラッシュする可能性があります。`
            : `Large file (${mb}MB). May cause high memory usage or crash depending on device resources.`)
          : null;

        let editionWarn: string | null = null;
        if (sourceEdition === 'java' && (hasManifest || file.name.toLowerCase().endsWith('.mcpack'))) {
          editionWarn = t.warnPossibleBedrock;
        } else if (sourceEdition === 'bedrock' && hasMcmeta) {
          editionWarn = t.warnPossibleJava;
        }

        // Check if archive seems to contain any Minecraft pack structure
        let notPackWarn: string | null = null;
        const fileKeys = zipPreview.fileKeys;

        const hasImageFiles = fileKeys.some(k => {
          const l = k.toLowerCase();
          return l.endsWith('.png') || l.endsWith('.tga') || l.endsWith('.jpg') || l.endsWith('.jpeg') || l.endsWith('.webp');
        });
        const hasSoundFiles = fileKeys.some(k => {
          const l = k.toLowerCase();
          return l.endsWith('.ogg') || l.endsWith('.wav') || l.endsWith('.mp3') || l.endsWith('.fsb');
        });
        const hasModelOrFontFiles = fileKeys.some(k => {
          const l = k.toLowerCase();
          return (l.includes('assets/') || l.includes('textures/') || l.includes('font/') || l.includes('models/')) &&
            (l.endsWith('.json') || l.endsWith('.jem') || l.endsWith('.jpm') || l.endsWith('.ttf') || l.endsWith('.otf'));
        });

        const hasJavaAssetsDir = fileKeys.some(k => {
          const l = k.toLowerCase();
          return l.includes('assets/minecraft/') || l.startsWith('assets/');
        });
        const hasBedrockTexturesDir = fileKeys.some(k => {
          const l = k.toLowerCase();
          return l.includes('textures/') || l.includes('sounds/') || l.includes('ui/') || l.includes('models/');
        });

        // Check for Datapack-only zip (has pack.mcmeta + data/ but no assets/)
        const isDatapackOnly = Boolean(hasMcmeta && fileKeys.some(k => k.toLowerCase().includes('data/')) && !hasJavaAssetsDir);

        // A valid texture pack must have resource files (textures, sounds, or models) and Minecraft resource structure
        const isMinecraftPack = !isDatapackOnly && (
          ((hasMcmeta || hasJavaAssetsDir) && (hasImageFiles || hasSoundFiles || hasModelOrFontFiles)) ||
          ((hasManifest || hasBedrockTexturesDir) && (hasImageFiles || hasSoundFiles || hasModelOrFontFiles))
        );

        if (!isMinecraftPack) {
          notPackWarn = t.warnNotMinecraftPack;
        }

        const warnings: string[] = [];
        if (largeFileWarn) warnings.push(largeFileWarn);
        if (editionWarn) warnings.push(editionWarn);
        if (notPackWarn) warnings.push(notPackWarn);

        if (warnings.length > 0) {
          setWarning(warnings.join(' '));
        } else {
          setWarning(null);
        }

        // Version Extraction
        try {
          if (sourceEdition === 'java' && zipPreview.packMcmetaText !== null) {
            const json = parseJsonc(zipPreview.packMcmetaText) as Record<string, any>;
            const rawFormat = extractPackFormat(json?.pack);
            if (rawFormat !== null) {
              const detected = getJavaVersionByPackFormat(rawFormat);
              if (detected) {
                setSourceJavaVersion(detected);
                setSelectedJavaVersion((current) =>
                  resolveTargetVersionAfterDetect(direction, 'java', detected, current, manualJavaVersionRef.current)
                );
                setIsAutoDetected(true);
              }
            }
          } else if (sourceEdition === 'bedrock' && zipPreview.manifestText !== null) {
            const json = parseJsonc(zipPreview.manifestText) as Record<string, any>;
            if (Array.isArray(json?.header?.min_engine_version)) {
              const detected = getBedrockVersionByEngineVersion(json.header.min_engine_version);
              if (detected) {
                setSourceBedrockVersion(detected);
                setSelectedBedrockVersion((current) =>
                  resolveTargetVersionAfterDetect(direction, 'bedrock', detected, current, manualBedrockVersionRef.current)
                );
                setIsAutoDetected(true);
              }
            }
          }
        } catch (verError) {
          console.warn("Failed to detect version from file", verError);
        }
      } catch (e) {
        console.error("Failed to analyze metadata", e);
      }
    };

    analyzeZipMetadata();
  }, [file, zipPreview, direction, t, initialLang]);

  // Revoke previous download Blob URL when replaced or on unmount
  useEffect(() => {
    return () => {
      if (downloadUrl) URL.revokeObjectURL(downloadUrl);
    };
  }, [downloadUrl]);

  // A pack format can identify several Java releases with different mob slots.
  const sourceFormat = direction === 'java-to-java' && isAutoDetected
    ? JAVA_VERSIONS.find(v => v.id === sourceJavaVersion)?.packFormat : undefined;
  const sourceChoices = JAVA_VERSIONS.filter(v => v.packFormat === sourceFormat);
  const automaticSource = isAutoDetected && (!sourceChoices.length || sourceChoices[0].id === sourceJavaVersion);

  const startConversion = async () => {
    if (!file || isProcessing) return;
    setIsProcessing(true);
    setProgress(null);
    setError(null);
    const startTime = Date.now();

    // 匿名利用回数の取得（成功時にのみインクリメント、UUID不保持）
    const prevCount = getLocalConversionCount();
    const workerFile = getWorkerFileForAnalytics(WORKER_FILE) ?? 'unknown';
    const sameEditionSourceVersions = {
      source_java_version: direction === 'java-to-java' && isAutoDetected ? sourceJavaVersion : undefined,
      source_bedrock_version: direction === 'bedrock-to-bedrock' && isAutoDetected ? sourceBedrockVersion : undefined,
    };

    trackEvent('conversion_start', {
      direction,
      java_version: selectedJavaVersion,
      bedrock_version: selectedBedrockVersion,
      ...sameEditionSourceVersions,
      detection: automaticSource ? 'auto_detected' : 'manual_changed',
      opt_gui: enableGuiConversion,
      opt_audio_reencode: enableAudioReencode,
      user_type: prevCount === 0 ? 'first_time' : 'repeat',
      usage_tier: getUsageTier(prevCount + 1),
      ui_lang: initialLang,
      worker_file: workerFile,
    });

    let lastWorkerAttempt: WorkerAttempt | undefined;

    try {
      const options: ConversionOptions = {
        direction,
        javaVersionId: selectedJavaVersion,
        bedrockVersionId: selectedBedrockVersion,
        sourceJavaVersionId: (isAutoDetected || (initialSourceJavaVersion && direction === initialDirection)) && direction.startsWith('java') ? sourceJavaVersion : undefined,
        sourceBedrockVersionId: (isAutoDetected || (initialSourceBedrockVersion && direction === initialDirection)) && direction.startsWith('bedrock') ? sourceBedrockVersion : undefined,
        enableGuiConversion,
        enableAudioReencode,
        enablePbrConversion,
        enableModelConversion,
        enableFontConversion
      };
      const preloadedBuffer = fileBufferRef.current;
      fileBufferRef.current = null;
      const result = await convertPackWithWorker(
        file,
        options,
        (processed, total) => {
          setProgress({ processed, total });
        },
        preloadedBuffer,
        (recovery) => {
          lastWorkerAttempt = getWorkerAttemptForAnalytics(recovery.worker_attempt) ?? 2;
          trackEvent('worker_retry_recovered', {
            direction,
            java_version: selectedJavaVersion,
            bedrock_version: selectedBedrockVersion,
            ...sameEditionSourceVersions,
            worker_recovery: getWorkerRecoveryForAnalytics(recovery.worker_recovery) ?? 'WORKER_RETRY_RECOVERED',
            worker_file: getWorkerFileForAnalytics(recovery.worker_file) ?? workerFile,
            worker_attempt: 2,
          });
        },
        (retry) => {
          lastWorkerAttempt = getWorkerAttemptForAnalytics(retry.worker_attempt) ?? 2;
          trackEvent('worker_retry_started', {
            direction,
            java_version: selectedJavaVersion,
            bedrock_version: selectedBedrockVersion,
            ...sameEditionSourceVersions,
            worker_retry: getWorkerRetryForAnalytics(retry.worker_retry) ?? 'WORKER_RETRY_STARTED',
            worker_file: getWorkerFileForAnalytics(retry.worker_file) ?? workerFile,
            worker_attempt: 2,
          });
        }
      );

      const completedWorkerAttempt = getWorkerAttemptForAnalytics(result.workerAttempt) ?? lastWorkerAttempt ?? 1;
      lastWorkerAttempt = completedWorkerAttempt;

      // Zero-converted guard: if no files were converted, prevent producing an empty pack
      if (result.report.convertedCount === 0) {
        setError(t.errorZeroConverted);
        saveContext(result.report.details
          .filter((d) => d.status !== 'converted')
          .map((d) => `[${d.status}] ${d.filename}: ${d.reason ?? ''}`)
          .join('\n'));
        trackEvent('conversion_failed', {
          direction,
          java_version: selectedJavaVersion,
          bedrock_version: selectedBedrockVersion,
          ...sameEditionSourceVersions,
          error_category: 'ZERO_CONVERTED',
          error_message: 'ZERO_CONVERTED',
          zero_converted_reason: getZeroConversionReasonForAnalytics(result.report.zeroConversionReason),
          ...getZeroConversionMetricsForAnalytics(result.report),
          opt_audio_reencode: enableAudioReencode,
          size_tier: getSizeTier(file.size),
          worker_file: getWorkerFileForAnalytics(result.workerFile) ?? workerFile,
          worker_attempt: completedWorkerAttempt,
        });
        return;
      }

      setReport(result.report);
      if (downloadUrl) URL.revokeObjectURL(downloadUrl);
      const url = URL.createObjectURL(result.blob);
      setDownloadUrl(url);
      incrementLocalConversionCount();

      const nonCleanDetails = result.report.details.filter((d) => d.status !== 'converted' || Boolean(d.warning));
      if (nonCleanDetails.length > 0 || result.report.errorCount > 0 || result.report.skippedCount > 0) {
        saveContext(nonCleanDetails
          .map((d) => `[${d.status === 'converted' ? 'warn' : d.status}] ${d.filename}: ${d.reason ?? ''}`)
          .join('\n'));
      } else {
        try { sessionStorage.removeItem(LAST_CONVERSION_KEY); } catch { /* ignore */ }
      }

      const safety = analyzeReportSafety(result.report);
      trackEvent('conversion_success', {
        direction,
        java_version: selectedJavaVersion,
        bedrock_version: selectedBedrockVersion,
        ...sameEditionSourceVersions,
        duration_tier: getDurationTier(Date.now() - startTime),
        file_count_tier: getFileCountTier(result.report.totalFiles),
        has_audio: safety.hasAudio,
        has_animations: safety.hasAnimations,
        opt_audio_reencode: enableAudioReencode,
        skip_reason_top: safety.skipReasonTop,
        worker_file: getWorkerFileForAnalytics(result.workerFile) ?? workerFile,
        worker_attempt: completedWorkerAttempt,
      });
    } catch (err) {
      console.error(err);
      const isNotFound = err instanceof Error && (err.name === 'NotFoundError' || /could not be found/i.test(err.message));
      if (err instanceof WorkerLoadError) {
        setError(t.errorWorkerLoad);
      } else {
        setError(isNotFound ? (t.errorFileExpired || t.errorConversion) : t.errorConversion);
      }
      if (!isNotFound) {
        saveContext(`[fatal] ${err instanceof Error ? `${err.message}\n${err.stack ?? ''}` : String(err)}`);
      }

      const workerErr = err instanceof Error ? (err as WorkerConversionError) : undefined;
      const workerDiag = workerErr?.workerDiagnostics;
      const errorCategory = categorizeError(err);
      const workerAttempt =
        getWorkerAttemptForAnalytics(workerDiag?.worker_attempt) ??
        getWorkerAttemptForAnalytics(workerErr?.workerAttempt) ??
        lastWorkerAttempt;

      trackEvent('conversion_failed', {
        direction,
        java_version: selectedJavaVersion,
        bedrock_version: selectedBedrockVersion,
        ...sameEditionSourceVersions,
        error_category: errorCategory,
        error_message: getConversionErrorMessageForAnalytics(err, file.name),
        opt_audio_reencode: enableAudioReencode,
        size_tier: getSizeTier(file.size),
        worker_crash_reason: getWorkerCrashReasonForAnalytics(workerDiag?.worker_crash_reason),
        worker_event_kind: workerDiag?.worker_event_kind,
        worker_file: getWorkerFileForAnalytics(workerDiag?.worker_file) ?? workerFile,
        worker_error_file: getWorkerErrorFileForAnalytics(workerDiag?.worker_error_file),
        worker_phase: workerDiag?.worker_phase,
        worker_attempt: workerAttempt,
      });
    } finally {
      setIsProcessing(false);
    }
  };

  const saveContext = (log: string) => {
    if (!file) return;
    const MAX_LOG_CHARS = 100_000;
    const cappedLog = log.length > MAX_LOG_CHARS
      ? `${log.slice(0, MAX_LOG_CHARS)}\n... [truncated ${log.length - MAX_LOG_CHARS} chars]`
      : log;
    try {
      sessionStorage.setItem(LAST_CONVERSION_KEY, JSON.stringify({
        direction: `${direction} (java ${selectedJavaVersion}, bedrock ${selectedBedrockVersion})`,
        fileName: file.name,
        fileSize: file.size,
        log: cappedLog,
      }));
    } catch { /* ignore */ }
  };

  const rs = getReportStrings(initialLang);
  const showErrorReport = error === t.errorConversion || error === t.errorWorkerLoad || error === t.errorZeroConverted;
  const showReportEntry =
    showErrorReport ||
    (report && (report.errorCount > 0 || report.skippedCount > 0 || report.details.some((d) => d.warning)));

  const reset = () => {
    if (file && !report && !isProcessing) {
      trackEvent('file_abandoned', {
        reason: 'manual_reset',
        has_warning: !!warning,
      });
    }
    if (downloadUrl) URL.revokeObjectURL(downloadUrl);
    if (iconUrl) URL.revokeObjectURL(iconUrl);
    try { sessionStorage.removeItem(LAST_CONVERSION_KEY); } catch { /* ignore */ }
    fileBufferRef.current = null;
    autoSwitchedFileRef.current = null;
    setDropOrigin(null);
    setFile(null);
    setZipPreview(null);
    setIconUrl(null);
    setNotice(null);
    setReport(null);
    setShowReportDetails(false);
    setProgress(null);
    setDownloadUrl(null);
    setError(null);
    setWarning(null);
    setDirection(initialDirection);
    setSourceJavaVersion(initialSourceJavaVersion ?? initialJavaVersion);
    setSourceBedrockVersion(initialSourceBedrockVersion ?? initialBedrockVersion);
    setIsAutoDetected(false);
  };

  const sourceEdition = direction.startsWith('java') ? 'java' : 'bedrock';
  const isVersionUpdate = direction === 'java-to-java' || direction === 'bedrock-to-bedrock';
  const targetEdition = isVersionUpdate ? sourceEdition : (sourceEdition === 'java' ? 'bedrock' : 'java');
  const isEditionDetected = Boolean(
    file &&
      zipPreview &&
      (zipPreview.packMcmetaText !== null ||
        zipPreview.manifestText !== null ||
        file.name.toLowerCase().endsWith('.mcpack'))
  );
  const sourceEditionLabel = sourceEdition === 'java' ? 'Java' : 'Bedrock';
  const targetEditionLabel = targetEdition === 'java' ? 'Java' : 'Bedrock';
  const sourceVersionObj =
    sourceEdition === 'java'
      ? JAVA_VERSIONS.find((v) => v.id === sourceJavaVersion)
      : BEDROCK_VERSIONS.find((v) => v.id === sourceBedrockVersion);
  const targetVersionObj =
    targetEdition === 'java'
      ? JAVA_VERSIONS.find((v) => v.id === selectedJavaVersion)
      : BEDROCK_VERSIONS.find((v) => v.id === selectedBedrockVersion);
  const detectedVersionName = isAutoDetected ? sourceVersionObj?.name : undefined;

  const sourceInfo = file
    ? {
        editionLabel: sourceEditionLabel,
        versionName: detectedVersionName,
        isAutoDetected: automaticSource,
        isEditionDetected,
      }
    : null;

  const story = file
    ? {
        sourceText: detectedVersionName
          ? `${sourceEditionLabel} ${detectedVersionName}`
          : sourceEditionLabel,
        targetText: targetVersionObj
          ? `${targetEditionLabel} ${targetVersionObj.name}`
          : targetEditionLabel,
      }
    : null;

  const targetControls = (
    <TargetControls
      direction={direction}
      setDirection={(d) => {
        setNotice(null);
        setDirection(d);
      }}
      selectedJavaVersion={selectedJavaVersion}
      setSelectedJavaVersion={(v) => {
        manualJavaVersionRef.current = true;
        setSelectedJavaVersion(v);
      }}
      selectedBedrockVersion={selectedBedrockVersion}
      setSelectedBedrockVersion={(v) => {
        manualBedrockVersionRef.current = true;
        setSelectedBedrockVersion(v);
      }}
      sourceJavaVersion={sourceJavaVersion}
      javaSourceChoices={sourceChoices}
      setSourceJavaVersion={setSourceJavaVersion}
      isEditionDetected={isEditionDetected}
      t={t}
    />
  );

  const betaSection = (
    <BetaFeaturesSection
      direction={direction}
      enableGuiConversion={enableGuiConversion}
      setEnableGuiConversion={persistBeta('gui', setEnableGuiConversion)}
      enableAudioReencode={enableAudioReencode}
      setEnableAudioReencode={persistBeta('audio_reencode', setEnableAudioReencode)}
      enablePbrConversion={enablePbrConversion}
      setEnablePbrConversion={persistBeta('pbr', setEnablePbrConversion)}
      enableModelConversion={enableModelConversion}
      setEnableModelConversion={persistBeta('model_v2', setEnableModelConversion)}
      enableFontConversion={enableFontConversion}
      setEnableFontConversion={persistBeta('font', setEnableFontConversion)}
      t={t}
    />
  );

  return (
    <MotionConfig reducedMotion="user">
      <div
        className="converter-root"
        style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}
      >
        <AnimatePresence>
          {isDragging && typeof document !== 'undefined' && createPortal(
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2, ease: "easeOut" }}
              className="drag-overlay"
            >
              <motion.div
                initial={{ scale: 0.92, opacity: 0, y: 16 }}
                animate={{ scale: 1, opacity: 1, y: 0 }}
                exit={{ scale: 0.95, opacity: 0, y: 10 }}
                transition={{ type: "spring", stiffness: 350, damping: 28 }}
                className="drag-content"
              >
                <motion.div
                  className="drag-icon-wrapper"
                  animate={{ y: [-3, 3, -3] }}
                  transition={{ repeat: Infinity, duration: 2.2, ease: "easeInOut" }}
                >
                  <PackUploadIcon size={38} className="drag-icon" />
                </motion.div>
                <h2 style={{ fontSize: '24px', fontWeight: 800 }}>{t.dropzoneTitle}</h2>
                <p style={{ fontSize: '15px', color: 'var(--color-text-muted)' }}>{t.dropzoneSubtitle}</p>
              </motion.div>
            </motion.div>,
            document.body
          )}
        </AnimatePresence>

        <InAppBrowserNotice t={t} />

        <LayoutGroup id="pb-converter">
          <DropZone
            file={file}
            iconUrl={iconUrl}
            error={error}
            warning={warning}
            notice={notice}
            isProcessing={isProcessing}
            progress={progress}
            dropOrigin={dropOrigin}
            sourceInfo={sourceInfo}
            story={story}
            targetControls={targetControls}
            betaSection={betaSection}
            completeCard={report ? (
              <ConversionReportCard
                report={report}
                downloadUrl={downloadUrl}
                fileName={file?.name || 'pack'}
                direction={direction}
                iconUrl={iconUrl}
                story={story}
                showDetails={showReportDetails}
                onToggleDetails={() => setShowReportDetails((v) => !v)}
                onReset={reset}
                t={t}
              />
            ) : null}
            completeDrawer={report ? (
              <ConversionReportDrawer
                report={report}
                fileName={file?.name || 'pack'}
                direction={direction}
                showDetails={showReportDetails}
                t={t}
              />
            ) : null}
            onFileSelect={handleFile}
            onEmptyDrop={handleEmptyDrop}
            onConvert={startConversion}
            onReset={reset}
            t={t}
          />

          {showReportEntry && (
            <motion.a
              layout="position"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              href={`${reportHref(initialLang)}?from=conversion`}
              data-astro-prefetch="tap"
              className="report-entry"
              id="report-entry"
              onClick={() => {
                trackEvent('report_click', {
                  source: showErrorReport ? 'error_banner' : 'report_summary',
                });
              }}
            >
              <Bug size={16} />{rs.reportThis}
            </motion.a>
          )}

          <motion.div
            layout="position"
            style={{
              fontSize: '12px',
              color: 'var(--color-text-muted)',
              textAlign: 'center',
              lineHeight: '1.5',
              maxWidth: '500px',
              margin: '0 auto'
            }}
          >
            {t.disclaimerPerfect}
          </motion.div>
        </LayoutGroup>

        <style>{`
        .spin { animation: spin 1s linear infinite; }
        @keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
      `}</style>
      </div>
    </MotionConfig>
  );
}
