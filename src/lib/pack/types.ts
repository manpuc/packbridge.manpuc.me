import type { AppliedSubpack, InvalidSubpack, SubpackSkip } from './subpacks';
import type { InputWarning } from './pack-input';

export type PackType = 'java' | 'bedrock';

export interface ConversionResult {
  filename: string;
  status: 'converted' | 'skipped' | 'error';
  warning?: boolean;
  reason?: string;
  subpackReason?: SubpackSkip;
  outputPath?: string;
}

export type ZeroConversionReason =
  | 'UNSUPPORTED_TARGET'
  | 'FORMAT_OR_DECODE_FAILED'
  | 'NO_CONVERTIBLE_ASSETS'
  | 'MIXED_OR_UNKNOWN';

export type WorkerCrashReason =
  | 'WORKER_STARTUP_FAILED'
  | 'WORKER_RUNTIME_ERROR'
  | 'WORKER_MESSAGE_ERROR';

export type WorkerRetryStatus = 'WORKER_RETRY_STARTED';

export type WorkerRecoveryStatus = 'WORKER_RETRY_RECOVERED';

export type WorkerAttempt = 1 | 2;

export type WorkerErrorFileCategory = 'worker_script' | 'app_asset' | 'other_script';

export interface PackReport {
  inputWarnings?: InputWarning[];
  subpack?: AppliedSubpack;
  invalidSubpacks?: InvalidSubpack[];
  totalFiles: number;
  convertedCount: number;
  skippedCount: number;
  errorCount: number;
  details: ConversionResult[];
  zeroConversionReason?: ZeroConversionReason;
  // Zero-conversion diagnostics (counts and detected format only, no file names).
  convertibleCandidateCount?: number;
  detectedPackFormat?: number | null;
}

export type ConversionDirection = 'java-to-bedrock' | 'bedrock-to-java' | 'java-to-java' | 'bedrock-to-bedrock';

export interface ConversionOptions {
  direction: ConversionDirection;
  javaVersionId?: string;
  bedrockVersionId?: string;
  sourceJavaVersionId?: string;
  sourceBedrockVersionId?: string;
  selectedSubpackFolder?: string | null;
  extractBaseOnly?: boolean;
  enableGuiConversion: boolean;
  enableAudioReencode: boolean;
  enableModelConversion?: boolean;
  enableFontConversion?: boolean;
  enablePbrConversion?: boolean;
}
