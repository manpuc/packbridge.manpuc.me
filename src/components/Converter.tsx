import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence, MotionConfig, LayoutGroup } from 'framer-motion';
import { SPRING_MORPH } from '@/lib/motion';
import { TonalSelect } from '@/components/ui/TonalSelect';
import { convertPackWithWorker, WORKER_FILE, WorkerLoadError, type WorkerAttempt, type WorkerConversionError } from '@/lib/pack/worker-client';
import type { PackReport, ConversionDirection, ConversionOptions } from '@/lib/pack/types';
import type { Translation, Language } from '@/lib/i18n';
import { JAVA_VERSIONS, BEDROCK_VERSIONS, DEFAULT_JAVA_VERSION_ID, DEFAULT_BEDROCK_VERSION_ID, resolveTargetVersionAfterDetect, detectEditionAutoSwitch } from '@/lib/pack/versions';
import { selectSubpack, type InvalidSubpack, type Subpack } from '@/lib/pack/subpacks';
import { inspectPack, resolveBedrockSource, type PackInput } from '@/lib/pack/pack-input';
import { observeReadFailure, observeZeroConversion, zeroConversionMessage, type DiagnosticEvidence } from '@/lib/report-diagnostics';
import { useFileDrop } from '@/hooks/useFileDrop';
import { getReportStrings, reportHref, LAST_CONVERSION_KEY } from '@/lib/i18n/report';
import {
  createAttemptId,
  capturePreflightRejection,
  getCandidateCountBand,
  getCountBand,
  getPackValidationCode,
  getSizeBand,
  type DiagDetail,
  REPORT_PREVIEW,
  type LastConversion,
  type MockSubmitMode,
  type ReportContextSource,
  type ReportEdition,
  type ReportSelection,
  type SourceBasis,
} from '@/lib/report';
import {
  trackEvent,
  type PackLoadBand,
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
import { LARGE_PACK_BYTES, MAX_PRELOAD_BUFFER_BYTES, inspectZipPreview, isLargePack, type ZipSafetyError } from '@/lib/pack/security';
import { getLargePackStrings } from '@/lib/i18n/large-pack';
import type { PackLoadAssessment } from './converter/LargePackUI';

// Sub-components
import { TargetControls, BetaFeaturesSection } from './converter/DirectionSettings';
import { DropZone, PackUploadIcon } from './converter/DropZone';
import { QuickReport } from './converter/QuickReport';
import { PreviewPacks } from './converter/PreviewPacks';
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

function packErrorMessage(code: string, t: Translation) {
  switch (code) {
    case 'SUBPACK_REQUIRED':
    case 'SUBPACK_INVALID': return t.subpackRequired;
    case 'SUBPACK_MISSING': return t.subpackUnavailable;
    case 'INVALID_PACK_MULTIPLE': return t.errorMultiplePacks;
    case 'INVALID_PACK_JAVA': return t.errorJavaStructure;
    case 'INVALID_PACK_BEDROCK': return t.errorBedrockStructure;
    case 'UNSUPPORTED_PACK_VERSION': return t.errorUnsupportedVersion;
    case 'INVALID_PACK_EDITION':
    case 'INVALID_PACK': return t.errorInvalidPack;
  }
}

function subpackLabel({ name, folderName }: Subpack) {
  return name === folderName ? name : name + ' (' + folderName + ')';
}

function subpackWarnings(t: Translation, invalid: InvalidSubpack[] = []) {
  const reasons = new Set(invalid.map(item => item.reason));
  return [...reasons].map(reason => {
    const names = [...new Set(invalid.filter(item => item.reason === reason && item.folderName).map(item => item.folderName))];
    return t[reason] + (names.length ? ' ' + names.slice(0, 3).join(', ') + (names.length > 3 ? '…' : '') : '');
  });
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
  const [requestedDirection, setDirection] = useState<ConversionDirection>(initialDirection);
  const [file, setFile] = useState<File | null>(null);
  const [pack, setPack] = useState<PackInput | null>(null);
  // Pack-specific decisions must never be applied to the next upload.
  const [selectedSubpackFolder, setSelectedSubpackFolder] = useState<string | null>(null);
  const [extractBaseOnly, setExtractBaseOnly] = useState(false);
  const subpackSelect = useRef<HTMLSelectElement>(null);
  const subpackWrapRef = useRef<HTMLDivElement>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [report, setReport] = useState<(PackReport & { direction: ConversionDirection }) | null>(null);
  const [showReportDetails, setShowReportDetails] = useState(false);
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const [javaTarget, setSelectedJavaVersion] = useState(initialJavaVersion);
  const [bedrockTarget, setSelectedBedrockVersion] = useState(initialBedrockVersion);
  const [manualJava, setSourceJavaVersion] = useState<string>();
  const [manualBedrock, setSourceBedrockVersion] = useState<string>();
  const [iconUrl, setIconUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [load, setLoad] = useState<PackLoadAssessment | null>(null);
  const [reportContext, setReportContext] = useState<LastConversion | null>(null);
  const [devQuickMock, setDevQuickMock] = useState<MockSubmitMode>(REPORT_PREVIEW ? 'ack_unconfirmed' : 'off');
  const [progress, setProgress] = useState<{ processed: number; total: number } | null>(null);
  const [enableGuiConversion, setEnableGuiConversion] = useState(false);
  const [enableAudioReencode, setEnableAudioReencode] = useState(false);
  const [enablePbrConversion, setEnablePbrConversion] = useState(false);
  const [enableModelConversion, setEnableModelConversion] = useState(true);
  const [enableFontConversion, setEnableFontConversion] = useState(false);
  const [dropOrigin, setDropOrigin] = useState<{ x: number; y: number; seq: number } | null>(null);

  const lastInputMethodRef = useRef<'drop' | 'file_picker'>('drop');
  const fileBufferRef = useRef<ArrayBuffer | null>(null);
  const manualJavaVersionRef = useRef(false);
  const manualBedrockVersionRef = useRef(false);
  const attemptSeqRef = useRef(0);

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

      // An explicit saved preference, including OFF, takes precedence over the UI default.
      const savedModel = localStorage.getItem(`${BETA_KEY_PREFIX}model_v2`);
      if (savedModel !== null) setEnableModelConversion(savedModel === 'true');

      setEnableFontConversion(localStorage.getItem(`${BETA_KEY_PREFIX}font`) === 'true');
    } catch (e) {
      // Ignore localStorage errors (e.g., in incognito mode)
    }
  }, []);

  const clearConvertError = () => {
    if (reportContext?.stage !== 'convert') return;
    attemptSeqRef.current += 1;
    setError(null);
    setReportContext(null);
    try { sessionStorage.removeItem(LAST_CONVERSION_KEY); } catch { /* storage disabled */ }
  };

  const saveRejection = useCallback((context: LastConversion) => {
    setReportContext(context);
    try { sessionStorage.setItem(LAST_CONVERSION_KEY, JSON.stringify(context)); } catch { /* storage disabled */ }
  }, []);

  const persistBeta = (key: string, setter: (v: boolean) => void) => (v: boolean) => {
    setter(v);
    clearConvertError();
    try {
      localStorage.setItem(`${BETA_KEY_PREFIX}${key}`, String(v));
    } catch { /* ignore */ }
  };

  const clearInput = useCallback(() => {
    attemptSeqRef.current += 1;
    fileBufferRef.current = null;
    setPack(null);
    setSelectedSubpackFolder(null);
    setExtractBaseOnly(false);
    setFile(null);
    setReport(null);
    setShowReportDetails(false);
    setIconUrl(null);
    setDownloadUrl(null);
    setSourceJavaVersion(undefined);
    setSourceBedrockVersion(undefined);
    setLoad(null);
    setError(null);
    setReportContext(null);
    try { sessionStorage.removeItem(LAST_CONVERSION_KEY); } catch { /* ignore */ }
  }, []);

  const handleFile = useCallback((selectedFile: File, inputMethod: 'drop' | 'file_picker' = 'drop', coords?: { x: number; y: number }) => {
    if (isProcessing) return;
    clearInput();
    lastInputMethodRef.current = inputMethod;
    const lowerName = selectedFile.name.toLowerCase();

    if (lowerName.endsWith('.zip') || lowerName.endsWith('.mcpack')) {
      if (inputMethod === 'drop' && coords && (coords.x !== 0 || coords.y !== 0)) {
        setDropOrigin((prev) => ({ x: coords.x, y: coords.y, seq: (prev?.seq ?? 0) + 1 }));
      } else {
        setDropOrigin(null);
      }
      setFile(selectedFile);

      trackEvent('file_selected', {
        format: lowerName.endsWith('.mcpack') ? 'mcpack' : 'zip',
        size_tier: getSizeTier(selectedFile.size),
        input_method: inputMethod,
      });
    } else {
      setError(t.errorInvalidFile);
      saveRejection(capturePreflightRejection(selectedFile, 'unsupported_extension', 'unknown'));
      trackEvent('file_rejected', {
        stage: 'extension_check',
        reason: 'unsupported_extension',
        pack_load: 'unknown',
        ext_class: getExtClass(selectedFile.name),
        input_method: inputMethod,
        ...(selectedFile.size > 0 ? { size_tier: getSizeTier(selectedFile.size) } : {}),
      });
    }
  }, [t, isProcessing, clearInput, saveRejection]);

  const handleEmptyDrop = useCallback(() => {
    if (isProcessing) return;
    clearInput();
    setError(t.errorInvalidFile);
    trackEvent('file_rejected', {
      stage: 'extension_check',
      reason: 'empty_drop',
      pack_load: 'unknown',
      ext_class: 'folder_or_none',
      input_method: 'drop',
    });
  }, [t.errorInvalidFile, isProcessing, clearInput]);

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
    if (!file) return;

    let isMounted = true;
    const attemptSeq = attemptSeqRef.current;
    let currentIconUrl: string | null = null;
    fileBufferRef.current = null;

    const loadZipAndIcon = async () => {
      let packLoad: PackLoadBand = file.size >= LARGE_PACK_BYTES ? 'large' : 'unknown';
      let readStage: 'file' | 'zip' | 'pack' = 'file';
      try {
        const rawBuffer = await file.arrayBuffer();
        if (!isMounted || attemptSeq !== attemptSeqRef.current) return;

        readStage = 'zip';
        const preview = inspectZipPreview(rawBuffer);
        readStage = 'pack';
        packLoad = isLargePack(preview) ? 'large' : 'standard';
        const input = inspectPack(preview);
        if (input.editions.length === 1 && !(input.editions[0] === 'java' ? input.javaChoices : input.bedrockChoices).length) {
          throw new Error('UNSUPPORTED_PACK_VERSION');
        }

        if (file.size <= MAX_PRELOAD_BUFFER_BYTES) {
          fileBufferRef.current = rawBuffer;
        }
        if (packLoad === 'large') {
          const { entryCount, expandedSizeBytes, archiveSizeBytes } = preview;
          // Match the phone layout in either orientation, not a narrow mouse window.
          const mobile = window.matchMedia('(pointer: coarse) and (hover: none)').matches &&
            Math.min(window.innerWidth, window.innerHeight) <= 600;
          setLoad({ status: 'large', mobile, metrics: { entryCount, expandedSizeBytes, archiveSizeBytes } });
        }
        setPack(input);

        if (preview.iconBytes) {
          const blob = new Blob([new Uint8Array(preview.iconBytes)], { type: 'image/png' });
          currentIconUrl = URL.createObjectURL(blob);
          setIconUrl(currentIconUrl);
        }
      } catch (e) {
        if (!isMounted || attemptSeq !== attemptSeqRef.current) return;
        const code = e instanceof Error ? e.message : '';
        const packError = packErrorMessage(code, t);
        const limit = (e as Partial<ZipSafetyError>)?.safetyReason;
        const isNotFound = e instanceof Error && e.name === 'NotFoundError';
        const isSubpackGuidance =
          code === 'SUBPACK_REQUIRED' || code === 'SUBPACK_INVALID' || code === 'SUBPACK_MISSING';

        if (limit && limit !== 'compression_ratio') packLoad = 'large';
        const reason = limit ?? (code === 'UNSUPPORTED_PACK_VERSION'
          ? 'unsupported_version' : packError ? 'invalid_pack' : 'corrupt_or_unreadable');
        const rejectCtx = isNotFound || isSubpackGuidance ? null : capturePreflightRejection(file, reason, packLoad, e, readStage);
        clearInput();
        if (rejectCtx) saveRejection(rejectCtx);
        if (limit) {
          setLoad({ status: 'rejected', reason: limit, file: { name: file.name, size: file.size } });
        } else {
          setError(packError ?? (isNotFound ? (t.errorFileExpired || t.errorConversion) : t.errorInvalidArchive));
        }
        trackEvent('file_rejected', {
          stage: limit ? 'safety_limit' : packError ? 'pack_validation' : 'archive_parse',
          pack_load: packLoad,
          reason,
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
  }, [file, t, clearInput, saveRejection]);

  // Use the same declarations and compatibility list as the Worker. Changing
  // the target must not reset a user's choice among matching source releases.
  const direction = (pack && detectEditionAutoSwitch(requestedDirection, pack.editions)) ?? requestedDirection;
  const fromJava = direction.startsWith('java');
  const javaDefault = pack?.javaDefault?.id ?? (direction === initialDirection ? initialSourceJavaVersion : undefined);
  const bedrockDefault = pack?.engine?.join('.') ?? (direction === initialDirection ? initialSourceBedrockVersion : undefined);
  const sourceJavaVersion = manualJava ?? javaDefault;
  const bedrockSource = resolveBedrockSource(pack, manualBedrock ?? bedrockDefault);
  const sourceBedrockVersion = bedrockSource.id;
  const sourceChoices = (fromJava ? pack?.javaChoices : pack?.bedrockChoices) ?? [];
  const sourceDefault = fromJava ? javaDefault : bedrockDefault;
  const automaticSource = !!pack && (fromJava ? !!pack.javaDefault && !manualJava : !!pack.engine && !manualBedrock);
  const unsupported = pack && !sourceChoices.length;
  const selectedJavaVersion = sourceJavaVersion
    ? resolveTargetVersionAfterDetect(direction, 'java', sourceJavaVersion, javaTarget, manualJavaVersionRef.current, initialJavaVersion)
    : javaTarget;
  const selectedBedrockVersion = sourceBedrockVersion
    ? resolveTargetVersionAfterDetect(direction, 'bedrock', bedrockSource.unlisted ? 'unknown' : sourceBedrockVersion,
      bedrockTarget, manualBedrockVersionRef.current, initialBedrockVersion)
    : bedrockTarget;
  const javaMcpack = pack?.editions.length === 1 && fromJava && file?.name.toLowerCase().endsWith('.mcpack');
  const subpacks = direction === 'bedrock-to-java' && (pack?.subpacks.declaredCount || pack?.subpacks.hasMismatch)
    ? pack.subpacks : null;
  const isMismatchOnly = Boolean(subpacks && subpacks.hasMismatch && subpacks.validSubpacks.length === 0);

  const selection = subpacks ? selectSubpack(subpacks, { selectedSubpackFolder, extractBaseOnly }) : null;
  const applied = report?.subpack ?? selection?.applied;
  const subpackText = applied?.mode === 'base-only' ? t.extractBaseOnly
    : applied ? t.subpack + ' · ' + subpackLabel(applied) : undefined;
  const inputWarnings = (report?.inputWarnings ?? []).map(code => t[code]);
  inputWarnings.push(...subpackWarnings(t, report?.invalidSubpacks));
  if (javaMcpack) inputWarnings.push(t.warnJavaMcpack);
  const warning = [
    file && !pack && file.size >= LARGE_PACK_BYTES && getLargePackStrings(initialLang).pcHint,
    ...(pack?.warnings.map(code => t[code]) ?? []),
    isMismatchOnly && !extractBaseOnly && error !== t.subpackUnavailable && t.subpackUnavailable,
    ...subpackWarnings(t, subpacks?.invalidFolders),
    !fromJava && !unsupported && bedrockSource.unlisted && t.warnUnlistedBedrock,
    javaMcpack && t.warnJavaMcpack,
  ].filter(Boolean).join(' ') || null;

  const triggerSubpackShake = useCallback(() => {
    const wrap = subpackWrapRef.current;
    if (!wrap) return;
    const input = wrap.querySelector<HTMLElement>('.t-input');
    wrap.classList.add('is-error');
    if (!input) return;
    input.classList.add('is-error');
    input.classList.remove('is-shaking');
    void input.offsetWidth;
    input.classList.add('is-shaking');
    const cs = getComputedStyle(wrap);
    const ms = (name: string, fb: number) => {
      const v = parseFloat(cs.getPropertyValue(name));
      return Number.isFinite(v) ? v : fb;
    };
    const shakeMs = ms('--shake-dur-a', 80) * 2 + ms('--shake-dur-b', 60) * 2;
    window.setTimeout(() => input.classList.remove('is-shaking'), shakeMs + 20);
  }, []);

  // Revoke previous download Blob URL when replaced or on unmount
  useEffect(() => {
    return () => {
      if (downloadUrl) URL.revokeObjectURL(downloadUrl);
    };
  }, [downloadUrl]);

  // A full report can be opened before converting or after a clean download.
  // Keep only the selected versions unless a result needs actual diagnostics.
  const versionFields = useMemo(() => {
    if (!pack || unsupported) return null;
    const snapSrcEd: ReportEdition = fromJava ? 'java' : 'bedrock';
    const snapDstEd: ReportEdition = direction.endsWith('java') ? 'java' : 'bedrock';
    const snapDstVer = direction.endsWith('java') ? selectedJavaVersion : selectedBedrockVersion;
    const hasJavaDeclaration = Boolean(pack.range && !pack.range.incomplete);
    const snapDeclaredFormat =
      fromJava && hasJavaDeclaration && pack.range
        ? pack.range.min === pack.range.max
          ? String(pack.range.min)
          : `${pack.range.min}-${pack.range.max}`
        : undefined;
    const snapDeclaredMinimum =
      !fromJava && pack.bedrockDeclared && pack.engine ? pack.engine.join('.') : undefined;

    let snapSourceBasis: SourceBasis = 'unknown';
    let snapSrcVer = '';
    let snapReferenceVersion: string | undefined;
    if (fromJava) {
      if (manualJava) {
        snapSourceBasis = 'manual';
        snapSrcVer = manualJava;
        snapReferenceVersion = manualJava;
      } else if (pack.javaDefault) {
        snapSourceBasis = 'format_candidate';
        snapSrcVer = pack.javaDefault.id;
        snapReferenceVersion = pack.javaDefault.id;
      }
      // Do NOT send fallback initialSourceJavaVersion as sourceVersion when source was unknown
    } else {
      if (manualBedrock) {
        snapSourceBasis = 'manual';
        snapSrcVer = manualBedrock;
        snapReferenceVersion = bedrockSource.schemaId;
      } else if (pack.bedrockDeclared && pack.engine) {
        snapSourceBasis = 'minimum';
        snapSrcVer = bedrockSource.unlisted ? '' : bedrockSource.schemaId ?? '';
        snapReferenceVersion = bedrockSource.schemaId;
      }
    }

    return {
      sourceEdition: snapSrcEd,
      sourceVersion: snapSrcVer,
      targetEdition: snapDstEd,
      targetVersion: snapDstVer,
      declaredFormat: snapDeclaredFormat,
      declaredMinimum: snapDeclaredMinimum,
      sourceBasis: snapSourceBasis,
      referenceVersion: snapReferenceVersion,
    };
  }, [pack, unsupported, fromJava, direction, selectedJavaVersion, selectedBedrockVersion,
      manualJava, manualBedrock, bedrockSource.schemaId, bedrockSource.unlisted]);

  useEffect(() => {
    if (!versionFields || reportContext || report) return;
    const selection: ReportSelection = { source: 'selection', ...versionFields };
    try { sessionStorage.setItem(LAST_CONVERSION_KEY, JSON.stringify(selection)); } catch { /* storage disabled */ }
  }, [versionFields, reportContext, report]);

  const startConversion = async () => {
    if (!file || !pack || !versionFields || isProcessing) return;
    if (selection?.error) {
      setError(packErrorMessage(selection.error, t) ?? t.errorInvalidPack);
      triggerSubpackShake();
      subpackSelect.current?.focus();
      return;
    }
    setIsProcessing(true);
    setProgress(null);
    setError(null);
    setReportContext(null);
    const attemptSeq = ++attemptSeqRef.current;
    const startTime = Date.now();

    const packLoad = load?.status === 'large' ? 'large' : 'standard';
    const freezeSnapshot = (
      log: string,
      { fileCount, ...diagnostic }: Pick<LastConversion,
        'stage' | 'reason' | 'detail' | 'zeroConversionReason' | 'candidateCountBand' | 'packValidationCode'
      > & DiagnosticEvidence & { source: ReportContextSource; fileCount?: number }
    ) => {
      const MAX_LOG_CHARS = 100_000;
      const cappedLog = log.length > MAX_LOG_CHARS
        ? `${log.slice(0, MAX_LOG_CHARS)}\n... [truncated ${log.length - MAX_LOG_CHARS} chars]`
        : log;
      const payload: LastConversion = {
        packLoad,
        attemptId: createAttemptId(),
        ...diagnostic,
        sizeBand: getSizeBand(file.size),
        countBand: typeof fileCount === 'number' ? getCountBand(fileCount) : 'unknown',
        countKind: typeof fileCount === 'number' ? 'target' : 'unknown',
        ...versionFields,
        direction: `${direction} (java ${selectedJavaVersion}, bedrock ${selectedBedrockVersion})`,
        fileName: file.name,
        fileSize: file.size,
        log: cappedLog,
      };
      setReportContext(payload);
      try {
        sessionStorage.setItem(LAST_CONVERSION_KEY, JSON.stringify(payload));
      } catch { /* ignore */ }
    };

    // 匿名利用回数の取得（成功時にのみインクリメント、UUID不保持）
    const prevCount = getLocalConversionCount();
    const workerFile = getWorkerFileForAnalytics(WORKER_FILE) ?? 'unknown';
    const sameEditionSourceVersions = {
      source_java_version: direction === 'java-to-java' ? sourceJavaVersion : undefined,
      source_bedrock_version: direction === 'bedrock-to-bedrock' && !bedrockSource.unlisted ? sourceBedrockVersion : undefined,
    };

    trackEvent('conversion_start', {
      pack_load: packLoad,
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
        sourceJavaVersionId: fromJava ? sourceJavaVersion : undefined,
        sourceBedrockVersionId: fromJava ? undefined : sourceBedrockVersion,
        enableGuiConversion,
        enableAudioReencode,
        enablePbrConversion,
        enableModelConversion,
        enableFontConversion,
        ...(subpacks && { selectedSubpackFolder, extractBaseOnly }),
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

      if (attemptSeq !== attemptSeqRef.current) return;

      // Zero-converted guard: if no files were converted, treat as failure and offer Quick Report
      if (result.report.convertedCount === 0) {
        const observation = observeZeroConversion(result.report.details, options);
        setError(zeroConversionMessage(t, result.report, observation));
        const zeroConversionReason = getZeroConversionReasonForAnalytics(result.report.zeroConversionReason);
        freezeSnapshot(
          result.report.details
            .filter((d) => d.status !== 'converted')
            .map((d) => `[${d.status}] ${d.filename}: ${d.reason ?? ''}`)
            .join('\n'),
          {
            source: 'zero_converted',
            stage: 'convert',
            reason: 'zero_converted',
            detail: 'zero_output',
            zeroConversionReason,
            candidateCountBand: getCandidateCountBand(result.report.convertibleCandidateCount),
            observation,
            fileCount: result.report.totalFiles,
          }
        );
        trackEvent('conversion_failed', {
          pack_load: packLoad,
          direction,
          java_version: selectedJavaVersion,
          bedrock_version: selectedBedrockVersion,
          ...sameEditionSourceVersions,
          error_category: 'ZERO_CONVERTED',
          error_message: 'ZERO_CONVERTED',
          zero_converted_reason: zeroConversionReason,
          ...getZeroConversionMetricsForAnalytics(result.report),
          opt_audio_reencode: enableAudioReencode,
          size_tier: getSizeTier(file.size),
          worker_file: getWorkerFileForAnalytics(result.workerFile) ?? workerFile,
          worker_attempt: completedWorkerAttempt,
        });
        return;
      }

      const url = URL.createObjectURL(result.blob);
      setDownloadUrl(url);
      setReport({ ...result.report, direction });
      incrementLocalConversionCount();

      const nonCleanDetails = result.report.details.filter((d) => d.status !== 'converted' || Boolean(d.warning));
      if (nonCleanDetails.length > 0 || result.report.errorCount > 0 || result.report.skippedCount > 0) {
        freezeSnapshot(
          nonCleanDetails
            .map((d) => `[${d.status === 'converted' ? 'warn' : d.status}] ${d.filename}: ${d.reason ?? ''}`)
            .join('\n'),
          {
            source: 'conversion_warning',
            stage: 'complete',
            reason: 'partial_warning',
            detail: 'skipped_or_warned',
            fileCount: result.report.totalFiles,
          }
        );
      }

      const safety = analyzeReportSafety(result.report);
      trackEvent('conversion_success', {
        pack_load: packLoad,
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
      if (attemptSeq !== attemptSeqRef.current) return;
      const code = err instanceof Error ? err.message : '';
      const isNotFound = err instanceof Error && (err.name === 'NotFoundError' || /could not be found/i.test(code));
      if (err instanceof WorkerLoadError) {
        setError(t.errorWorkerLoad);
      } else {
        setError(packErrorMessage(code, t) ?? (isNotFound ? (t.errorFileExpired || t.errorConversion)
          : code.includes('Invalid or corrupted ZIP archive') ? t.errorInvalidArchive : t.errorConversion));
      }
      const workerErr = err instanceof Error ? (err as WorkerConversionError) : undefined;
      const workerDiag = workerErr?.workerDiagnostics;
      const errorCategory = categorizeError(err);
      const workerFailure = getWorkerCrashReasonForAnalytics(workerDiag?.worker_crash_reason);
      if (!isNotFound) {
        const packValidationCode = workerFailure || err instanceof WorkerLoadError ? undefined : getPackValidationCode(code);
        const detail: DiagDetail =
          err instanceof WorkerLoadError
            ? 'worker_init'
            : errorCategory === 'OUT_OF_MEMORY'
              ? 'memory_limit'
              : errorCategory === 'INVALID_ARCHIVE'
                ? 'zip_parse'
                : 'runtime_error';
        freezeSnapshot(
          `[fatal] ${err instanceof Error ? `${err.message}\n${err.stack ?? ''}` : String(err)}`,
          {
            source: 'conversion_error',
            stage: 'convert',
            readFailure: observeReadFailure(err),
            workerFailure,
            ...(packValidationCode ? {
              packValidationCode,
              reason: packValidationCode === 'UNSUPPORTED_PACK_VERSION' ? 'unsupported_version' : 'invalid_pack',
              detail: packValidationCode === 'UNSUPPORTED_PACK_VERSION' ? 'version_unsupported' : 'pack_validation',
            } : { reason: err instanceof WorkerLoadError ? 'worker_load' : 'conversion_error', detail }),
          }
        );
      }

      const workerAttempt =
        getWorkerAttemptForAnalytics(workerDiag?.worker_attempt) ??
        getWorkerAttemptForAnalytics(workerErr?.workerAttempt) ??
        lastWorkerAttempt;

      trackEvent('conversion_failed', {
        pack_load: packLoad,
        direction,
        java_version: selectedJavaVersion,
        bedrock_version: selectedBedrockVersion,
        ...sameEditionSourceVersions,
        error_category: errorCategory,
        error_message: getConversionErrorMessageForAnalytics(err),
        opt_audio_reencode: enableAudioReencode,
        size_tier: getSizeTier(file.size),
        worker_crash_reason: workerFailure,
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

  // Dev-only preview trigger (?previewError=conversion | ?previewError=limit)
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const previewError = new URLSearchParams(window.location.search).get('previewError');
    if (previewError === 'conversion') {
      const sample: LastConversion = {
        attemptId: 'dev-preview-conversion',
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
        log: '[DIAG] convert / conversion_error / models_uv',
      };
      setError(t.errorConversion);
      setReportContext(sample);
      try {
        sessionStorage.setItem(LAST_CONVERSION_KEY, JSON.stringify(sample));
      } catch { /* ignore */ }
    } else if (previewError === 'limit') {
      const sample: LastConversion = {
        attemptId: 'dev-preview-limit',
        source: 'limit_rejected',
        stage: 'preview',
        reason: 'too_many_files',
        detail: 'file_cap',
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
        log: '[REJECT] preview / too_many_files / file_cap',
      };
      setError(t.errorArchiveLimit);
      setReportContext(sample);
      try {
        sessionStorage.setItem(LAST_CONVERSION_KEY, JSON.stringify(sample));
      } catch { /* ignore */ }
    }
  }, [t.errorConversion, t.errorArchiveLimit]);

  const rs = getReportStrings(initialLang);
  const isLimitError = load?.status === 'rejected' || error === t.errorArchiveLimit || error === t.errorInvalidArchive;
  const isPackRejectError =
    error === t.errorUnsupportedVersion ||
    error === t.errorInvalidPack ||
    error === t.errorMultiplePacks ||
    error === t.errorJavaStructure ||
    error === t.errorBedrockStructure;
  const showErrorReport =
    error === t.errorInvalidFile ||
    error === t.errorConversion ||
    error === t.errorWorkerLoad ||
    reportContext?.reason === 'zero_converted' ||
    isLimitError ||
    isPackRejectError;
  const showQuickReport = showErrorReport && Boolean(reportContext);
  const showCompletedReportLink =
    !showQuickReport &&
    Boolean(report && (report.errorCount > 0 || report.skippedCount > 0 || report.details.some((d) => d.warning)));
  const reportEntry = isLimitError ? 'limit' : 'conversion';
  const reportEntryHref = reportHref(initialLang) + '?from=' + reportEntry;
  const openReport = (source: 'error_banner' | 'report_summary') => {
    if (reportContext) {
      try {
        sessionStorage.setItem(LAST_CONVERSION_KEY, JSON.stringify({ ...reportContext, reportEntry }));
      } catch { /* The form also works without saved context. */ }
    }
    trackEvent('report_click', { source });
  };

  const reset = () => {
    if (file && !report && !isProcessing) {
      trackEvent('file_abandoned', {
        reason: 'manual_reset',
        pack_load: load?.status === 'large' || file.size >= LARGE_PACK_BYTES ? 'large' : pack ? 'standard' : 'unknown',
        has_warning: !!warning || load?.status === 'large',
      });
    }
    clearInput();
    setDropOrigin(null);
    setProgress(null);
    setDirection(initialDirection);
  };

  const reconvert = () => {
    attemptSeqRef.current += 1;
    if (downloadUrl) URL.revokeObjectURL(downloadUrl);
    setDownloadUrl(null);
    setReport(null);
    setShowReportDetails(false);
    setError(null);
    setReportContext(null);
    setProgress(null);
    try { sessionStorage.removeItem(LAST_CONVERSION_KEY); } catch { /* ignore */ }
  };

  const targetJava = direction.endsWith('java');
  const sourceVersion = fromJava ? sourceJavaVersion : sourceBedrockVersion;
  const sourceName = sourceChoices.find(v => v.id === sourceVersion)?.name ?? sourceVersion;
  const targetName = targetJava
    ? JAVA_VERSIONS.find(v => v.id === selectedJavaVersion)?.name
    : BEDROCK_VERSIONS.find(v => v.id === selectedBedrockVersion)?.name;
  const story = pack ? {
    sourceText: [fromJava ? 'Java' : 'Bedrock', sourceName].filter(Boolean).join(' ') +
      (subpackText ? ' · ' + subpackText : ''),
    targetText: [targetJava ? 'Java' : 'Bedrock', targetName].filter(Boolean).join(' '),
  } : null;

  const targetControls = pack && (
    <TargetControls
      direction={direction}
      setDirection={next => {
        if (next !== direction && subpacks) {
          setSelectedSubpackFolder(null);
          setExtractBaseOnly(false);
          setError(null);
        }
        clearConvertError();
        setDirection(next);
      }}
      selectedJavaVersion={selectedJavaVersion}
      setSelectedJavaVersion={(v) => {
        manualJavaVersionRef.current = true;
        clearConvertError();
        setSelectedJavaVersion(v);
      }}
      selectedBedrockVersion={selectedBedrockVersion}
      setSelectedBedrockVersion={(v) => {
        manualBedrockVersionRef.current = true;
        clearConvertError();
        setSelectedBedrockVersion(v);
      }}
      sourceVersion={sourceVersion}
      sourceDefault={sourceDefault}
      sourceChoices={sourceChoices}
      sourceHint={fromJava
        ? (pack.javaDefault && !pack.range?.incomplete && sourceChoices.length > 1 ? t.sourceChoices : undefined)
        : (pack.engine ? t.engineMinimum + ' ' + pack.engine.join('.') : undefined)}
      setSourceVersion={(v) => {
        clearConvertError();
        (fromJava ? setSourceJavaVersion : setSourceBedrockVersion)(v === sourceDefault || !v ? undefined : v);
      }}
      isEditionDetected={pack.editions.length === 1}
      t={t}
    >
      {subpacks && subpacks.validSubpacks.length > 1 && (() => {
        const hasSubpackErr = !extractBaseOnly && (error === t.subpackRequired || error === t.subpackUnavailable);
        return (
          <div
            ref={subpackWrapRef}
            className={`converter-field t-input-wrap${hasSubpackErr ? ' is-error' : ''}`}
            style={extractBaseOnly ? { opacity: 0.45 } : undefined}
          >
            <label htmlFor="subpack-select" className="converter-field-label subpack-field-label">
              <span className="pb-req-mark" aria-hidden="true">*</span>
              <span>{t.subpack}</span>
            </label>
            <TonalSelect
              id="subpack-select"
              selectRef={subpackSelect}
              wrapperClassName={`t-input${hasSubpackErr ? ' is-error' : ''}`}
              value={extractBaseOnly ? '' : selectedSubpackFolder ?? ''}
              disabled={extractBaseOnly}
              required={!extractBaseOnly}
              aria-invalid={hasSubpackErr}
              aria-describedby={hasSubpackErr ? 'converter-error' : undefined}
              onValueChange={(v) => {
                setSelectedSubpackFolder(v);
                setError(null);
                clearConvertError();
              }}
            >
              <option disabled value="">{extractBaseOnly ? t.extractBaseOnly : t.subpackPrompt}</option>
              {subpacks.validSubpacks.map(item => (
                <option key={item.folderName} value={item.folderName}>{subpackLabel(item)}</option>
              ))}
              <option value="" disabled>{t.subpackAll}</option>
            </TonalSelect>
          </div>
        );
      })()}
    </TargetControls>
  );

  const betaSection = (
    <BetaFeaturesSection
      direction={direction}
      baseOnly={subpacks ? {
        checked: extractBaseOnly,
        onChange: checked => {
          setExtractBaseOnly(checked);
          setError(null);
          clearConvertError();
        },
      } : undefined}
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
                transition={SPRING_MORPH}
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

        {/* Keep the production child list identical, without even a placeholder for the picker. */}
        {import.meta.env.PB_REPORT_PREVIEW === true && REPORT_PREVIEW && initialLang === 'ja' && initialDirection === 'java-to-bedrock' ? (
          <>
            <InAppBrowserNotice t={t} />
            <PreviewPacks disabled={isProcessing} onLoad={file => handleFile(file, 'file_picker')} />
          </>
        ) : <InAppBrowserNotice t={t} />}

        <LayoutGroup id="pb-converter">
          <DropZone
            file={load?.status === 'rejected' ? load.file : file}
            load={load}
            lang={initialLang}
            iconUrl={iconUrl}
            canConvert={!!pack && !unsupported}
            error={unsupported ? t.errorUnsupportedVersion : error}
            warning={warning}
            isProcessing={isProcessing}
            progress={progress}
            dropOrigin={dropOrigin}
            isAutoDetected={automaticSource}
            story={story}
            targetControls={targetControls}
            betaSection={betaSection}
            completeCard={report ? (
              <ConversionReportCard
                report={report}
                inputWarnings={inputWarnings}
                downloadUrl={downloadUrl}
                fileName={file?.name || 'pack'}
                direction={report.direction}
                iconUrl={iconUrl}
                story={story}
                showDetails={showReportDetails}
                onToggleDetails={() => setShowReportDetails((v) => !v)}
                onReconvert={reconvert}
                onReset={reset}
                t={t}
              />
            ) : null}
            completeDrawer={report ? (
              <ConversionReportDrawer
                report={report}
                subpackText={subpackText}
                inputWarnings={inputWarnings}
                fileName={file?.name || 'pack'}
                direction={report.direction}
                showDetails={showReportDetails}
                t={t}
              />
            ) : null}
            quickReportSlot={showQuickReport && reportContext ? (
              <QuickReport
                key={reportContext.attemptId + devQuickMock}
                lang={initialLang}
                context={reportContext}
                fullReportHref={reportEntryHref}
                devMockMode={devQuickMock}
                onFullReportClick={() => openReport('error_banner')}
              />
            ) : null}
            onFileSelect={handleFile}
            onEmptyDrop={handleEmptyDrop}
            onConvert={startConversion}
            onReset={reset}
            t={t}
          />

          {REPORT_PREVIEW && showQuickReport && (
            <aside className="report-dev-bar" aria-label={rs.testOnly}>
              <div className="report-dev-row">
                <span className="report-dev-label">{rs.testOnly}</span>
                <select
                  className="report-dev-select"
                  aria-label={rs.testOnly}
                  value={devQuickMock}
                  onChange={(e) => setDevQuickMock(e.target.value as MockSubmitMode)}
                >
                  <option value="confirmed">{rs.srConfirmed} confirmed</option>
                  <option value="ack_unconfirmed">{rs.srAckUnconfirmed} ack_unconfirmed</option>
                  <option value="unknown">{rs.srUnknown} unknown</option>
                  <option value="rejected">{rs.srRejected} rejected</option>
                  <option value="pending">{rs.submitting} pending</option>
                  <option value="invalidated">{rs.srInvalidated} invalidated</option>
                </select>
              </div>
            </aside>
          )}

          {showCompletedReportLink && (
            <motion.a
              layout="position"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              href={reportEntryHref}
              data-astro-prefetch="tap"
              className="report-entry"
              id="report-entry"
              onClick={() => openReport('report_summary')}
            >
              {rs.reportThis}
            </motion.a>
          )}

          <motion.div
            layout="position"
            style={{
              fontSize: '13px',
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
