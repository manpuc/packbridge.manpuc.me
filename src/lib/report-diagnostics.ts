import { isAnalyticsErrorName, isAnalyticsErrorSite, type AnalyticsErrorName, type AnalyticsErrorSite } from './analytics';
import type { Translation } from './i18n/types';
import type { ConversionOptions, ConversionResult, PackReport, WorkerCrashReason } from './pack/types';
import { isReadFailure, PackReadError, readFailures, zipReadFailure, type ReadFailure } from './pack/read-failure';
import type { LastConversion } from './report';

// Match *entire* processor messages locally. The report is composed only of
// constants in this file, never from a log, filename, error or matched substring.
// Order is deliberate: show one reproducible example, ahead of generic skips.
const examples = [
  { code: 'gui_image', text: 'GUI image processing failed', step: 'image_processing', category: 'gui', option: 'gui' },
  { code: 'gui_size', text: 'Invalid GUI sheet size or encoding. No sprites extracted', step: 'sprite_split', category: 'gui', option: 'gui' },
  { code: 'gui_sheet', text: 'Invalid Bedrock GUI sheet size or encoding', step: 'sprite_split', category: 'gui', option: 'gui' },
  { code: 'block_png', match: 'Invalid or corrupt leaf texture', text: 'Invalid or corrupt block texture', step: 'png_decode', category: 'block' },
  { code: 'display_png', text: 'Invalid Java item or block PNG', step: 'png_decode', category: 'item_or_block' },
  { code: 'tga', text: 'TGA decode failed', step: 'tga_decode', category: 'texture' },
  { code: 'atlas_image', match: 'Invalid or legacy non-mipmappable block texture',
    text: 'Image unreadable or incompatible with target atlas', step: 'atlas_prepare', category: 'texture' },
  { code: 'water_image', text: 'Invalid water image or incomplete water frame', step: 'frame_validation', category: 'block' },
  { code: 'java_sound', match: 'Invalid sounds.json format', text: 'Invalid Java sound event definitions', step: 'definition_read', category: 'sound' },
  { code: 'bedrock_sound', match: 'Invalid sound_definitions.json format', text: 'Invalid Bedrock sound definitions', step: 'definition_read', category: 'sound' },
  { code: 'sound_type', match: 'Skipped unsupported sound type, path, namespace or unresolved event; No supported sound definitions',
    text: 'No supported sound definitions or resolvable events', step: 'event_resolution', category: 'sound' },
  { code: 'lang_json', text: 'Invalid language JSON format', step: 'definition_read', category: 'language' },
  { code: 'model_geometry', match: 'Model has no custom elements/cubes to convert', text: 'Model has no custom elements or cubes', step: 'geometry_read', category: 'model', option: 'model' },
  { code: 'model_layer', match: 'Adult drowned conversion requires the matching Java drowned_outer_layer.png',
    text: 'Required matching outer layer missing', step: 'layer_pairing', category: 'model', option: 'model' },
  { code: 'gui_disabled', text: 'GUI conversion disabled', step: 'option_gate', category: 'gui', option: 'gui' },
  { code: 'font_disabled', match: 'Font conversion is disabled (Beta)', text: 'Font conversion disabled', step: 'option_gate', category: 'font', option: 'font' },
  { code: 'pbr_disabled', match: 'PBR/Shader map conversion is disabled (Beta)', text: 'PBR map conversion disabled', step: 'option_gate', category: 'material', option: 'pbr' },
  { code: 'model_disabled', match: '3D Model conversion is disabled (Beta)', text: '3D model conversion disabled', step: 'option_gate', category: 'model', option: 'model' },
  { code: 'model_disabled_layer', match: '3D Model conversion is disabled (Beta); adult drowned texture was skipped',
    text: '3D model conversion disabled', step: 'option_gate', category: 'model', option: 'model' },
  { code: 'gui_unmapped', match: 'Unmapped 1.20.2+ GUI sprite for this Bedrock target',
    text: 'No Bedrock mapping for this Java GUI sprite', step: 'mapping', category: 'gui' },
  { code: 'ui_unmapped', match: 'Unmapped or unsupported Bedrock UI texture for target Java version',
    text: 'No supported Java mapping for this Bedrock UI texture', step: 'mapping', category: 'gui' },
  { code: 'unmapped', text: 'Unsupported or unmapped file', step: 'mapping', category: 'unknown' },
] as const;

const toggles = {
  gui: 'enableGuiConversion', model: 'enableModelConversion', font: 'enableFontConversion', pbr: 'enablePbrConversion',
} as const;

// No free-form classifier. Recognize only unwrapped, well-known resource folders.
function textureRole(path: string) {
  if (typeof path !== 'string') return 'unknown';
  const match = /^(?:assets\/[a-z0-9_.-]+\/)?textures\/(blocks?|items?|entity|gui|ui)\//i.exec(path);
  switch (match?.[1].toLowerCase()) {
    case 'block': case 'blocks': return 'block';
    case 'item': case 'items': return 'item';
    case 'entity': return 'entity_texture';
    case 'ui': case 'gui': return 'gui';
    default: return 'unknown';
  }
}

type Example = typeof examples[number];
export type ZeroConversionObservation = {
  coversAll: boolean;
  code: Example['code'];
  enabled?: boolean;
  role?: ReturnType<typeof textureRole>;
};

const priority = new Map<string, number>(examples.map((example, index) =>
  ['match' in example ? example.match : example.text, index]
));

export function observeZeroConversion(candidates: ConversionResult[], options: ConversionOptions): ZeroConversionObservation | undefined {
  let index: number = examples.length;
  let role: ZeroConversionObservation['role'];
  for (const detail of candidates) {
    if ((detail.status !== 'skipped' && detail.status !== 'error') || !detail.reason) continue;
    const rank = priority.get(detail.reason);
    if (rank === undefined || rank > index) continue;
    if (rank < index) role = undefined;
    index = rank;
    if (examples[index].code === 'unmapped' || examples[index].category === 'texture') {
      const current = textureRole(detail.filename);
      role = !role || role === current ? current : 'unknown';
    }
  }
  const example: Example | undefined = examples[index];
  if (!example) return;
  const message = 'match' in example ? example.match : example.text;
  const sample = { code: example.code, coversAll: candidates.every(d => d.status !== 'converted' && d.reason === message) };
  if ('option' in example) return { ...sample, enabled: options[toggles[example.option]] };
  return role ? { ...sample, role } : sample;
}

// An example is useful in a report, but only give specific advice if it
// accounts for every candidate. Metadata and icons are not candidates.
export function zeroConversionMessage(
  t: Translation,
  report: Pick<PackReport, 'zeroConversionReason' | 'convertibleCandidateCount' | 'zeroConversionObservation'>,
): string {
  const { zeroConversionReason: reason, convertibleCandidateCount: count } = report;
  if (reason === 'NO_CONVERTIBLE_ASSETS' && count === 0) return t.errorZeroNoAssets;
  if (!count || (reason !== 'UNSUPPORTED_TARGET' && reason !== 'FORMAT_OR_DECODE_FAILED')) return t.errorZeroConverted;

  const fallback = reason === 'UNSUPPORTED_TARGET' ? t.errorZeroTarget : t.errorZeroFormat;
  const observation = report.zeroConversionObservation;
  if (!observation?.coversAll) return fallback;
  const example = examples.find(item => item.code === observation.code);
  if (!example) return fallback;

  if (reason === 'FORMAT_OR_DECODE_FAILED') {
    return example.step === 'png_decode' ? t.errorZeroPng : fallback;
  }
  if (example.code === 'unmapped') return t.errorZeroUnmapped;
  if (example.step === 'option_gate' && observation.enabled === false) {
    const label = t[toggles[example.option]];
    if (label) return t.errorZeroDisabled.replace('{option}', label).replace('{beta}', t.betaFeatures);
  }
  return fallback;
}

export interface DiagnosticEvidence {
  observation?: ZeroConversionObservation;
  readFailure?: ReadFailure | 'file_unreadable' | 'file_read';
  workerFailure?: WorkerCrashReason;
  // Allowlisted error class name / fixed site only (see analytics.ts).
  errorName?: AnalyticsErrorName;
  errorSite?: AnalyticsErrorSite;
}

export function observeReadFailure(error: unknown, step?: 'file' | 'zip' | 'pack'): DiagnosticEvidence['readFailure'] {
  const isDOMError = typeof DOMException !== 'undefined' && error instanceof DOMException;
  if (step === 'file') return isDOMError && error.name === 'NotReadableError' ? 'file_unreadable' : 'file_read';
  if (step === 'zip') return isDOMError ? undefined : zipReadFailure(error);
  if (error instanceof PackReadError) return error.readFailure;
}

const workerErrors = {
  WORKER_STARTUP_FAILED: 'Conversion worker failed to start',
  WORKER_RUNTIME_ERROR: 'Uncaught exception in conversion worker',
  WORKER_MESSAGE_ERROR: 'Failed to transfer a message to or from the conversion worker',
} as const;

export function technicalFields(ctx: LastConversion): Record<string, string> {
  // Re-validate at the report boundary: the snapshot may come from sessionStorage.
  const nameFields: Record<string, string> = {};
  if (isAnalyticsErrorName(ctx.errorName)) nameFields.error_name = ctx.errorName;
  if (isAnalyticsErrorSite(ctx.errorSite)) nameFields.error_site = ctx.errorSite;
  if (ctx.stage === 'convert' && ctx.reason === 'zero_converted' && ctx.detail === 'zero_output') {
    if (ctx.zeroConversionReason === 'NO_CONVERTIBLE_ASSETS') {
      return { error_step: 'resource_selection', error_message: 'No convertible resource pack assets found' };
    }
    const sample = ctx.observation;
    const example = examples.find(e => e.code === sample?.code);
    if (!sample || !example) return { error_message: 'unknown' };
    const category = example.code === 'unmapped' || example.category === 'texture'
      ? ['block', 'item', 'entity_texture', 'gui'].find(role => role === sample.role) ?? example.category
      : example.category;
    const fields: Record<string, string> = {
      error_step: example.step, asset_category: category, error_message: example.text,
    };
    if ('option' in example) {
      // A disabled feature cannot have run its processor (or vice versa).
      const ran = example.step !== 'option_gate';
      if (typeof sample.enabled !== 'boolean') fields.related_option = 'unknown';
      else if (sample.enabled !== ran) return { error_message: 'unknown' };
      else fields.related_option = example.option + (ran ? '_on' : '_off');
    }
    return fields;
  }

  const issue = ctx.readFailure;
  if (ctx.stage !== 'complete' && ctx.detail === 'zip_parse') {
    if (issue === 'file_read') return { error_step: 'file_read', error_message: 'unknown', ...nameFields };
    if (issue === 'file_unreadable') return { error_step: 'file_read', error_message: 'Browser could not read the selected file' };
    if (isReadFailure(issue) && issue.startsWith('zip_')) return { error_step: 'zip_read', error_message: readFailures[issue] };
    return { error_message: 'unknown', ...nameFields };
  }
  if (ctx.stage !== 'complete' && ctx.reason === 'invalid_pack' && ctx.detail === 'pack_validation' &&
      ctx.packValidationCode === 'INVALID_PACK' && isReadFailure(issue)) {
    if (issue === 'bedrock_modules') return { error_step: 'metadata_validation', error_message: readFailures[issue] };
    if (issue === 'java_metadata' || issue === 'bedrock_metadata') {
      return { error_step: 'metadata_parse', error_message: readFailures[issue] };
    }
    if (issue === 'no_entries' || (ctx.stage === 'convert' && issue === 'input_content')) {
      return { error_step: 'resource_validation', error_message: readFailures[issue] };
    }
    if (ctx.stage === 'convert' && issue === 'output_content') {
      return { error_step: 'output_validation', error_message: readFailures[issue] };
    }
  }
  if (ctx.stage === 'convert' && (ctx.reason === 'worker_load' || ctx.reason === 'conversion_error')) {
    const code = ctx.workerFailure;
    if (typeof code === 'string' && Object.hasOwn(workerErrors, code)) {
      return { error_step: 'worker', error_message: workerErrors[code], ...nameFields };
    }
    return { error_message: 'unknown', ...nameFields };
  }
  return {};
}
