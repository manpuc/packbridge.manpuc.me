import { FlateErrorCode } from 'fflate';

// Add a closed reason to the existing public error without forwarding library text,
// a filename, the raw exception or the ZIP method number across the worker boundary.
export const readFailures = {
  zip_method: 'Unsupported ZIP compression method',
  zip_duplicate: 'Duplicate ZIP entry or file and folder conflict',
  zip_invalid: 'Invalid ZIP data',
  zip_truncated: 'Unexpected end of compressed data',
  zip_block: 'Invalid DEFLATE block type',
  zip_length: 'Invalid DEFLATE length or literal',
  zip_distance: 'Invalid DEFLATE distance',
  zip_utf8: 'Invalid UTF-8 data while reading ZIP entries',
  java_metadata: 'Java metadata did not parse as a JSON object',
  bedrock_metadata: 'Bedrock metadata did not parse as a JSON object',
  bedrock_modules: 'Bedrock manifest lists modules but no resource module',
  no_entries: 'No recognized resource entries in the pack structure',
  input_content: 'No verifiable input resource content',
  output_content: 'Output resource paths found but no valid resource content',
} as const;

export type ReadFailure = keyof typeof readFailures;

export function isReadFailure(value: unknown): value is ReadFailure {
  return typeof value === 'string' && Object.hasOwn(readFailures, value);
}

export class PackReadError extends Error {
  constructor(message: string, readonly readFailure?: ReadFailure) {
    super(message);
  }
}

// Called at the ZIP reader, never on a general conversion exception.
export function zipReadFailure(error: unknown): ReadFailure | undefined {
  if (!(error instanceof Error)) return;
  if (error.message === 'Invalid or corrupted ZIP archive: duplicate path') return 'zip_duplicate';
  switch ((error as Error & { code?: number }).code) {
    case FlateErrorCode.UnknownCompressionMethod: return 'zip_method';
    case FlateErrorCode.InvalidZipData: return 'zip_invalid';
    case FlateErrorCode.UnexpectedEOF: return 'zip_truncated';
    case FlateErrorCode.InvalidBlockType: return 'zip_block';
    case FlateErrorCode.InvalidLengthLiteral: return 'zip_length';
    case FlateErrorCode.InvalidDistance: return 'zip_distance';
    case FlateErrorCode.InvalidUTF8: return 'zip_utf8';
  }
}
