import { observeZeroConversion } from '../report-diagnostics';
import { PackReadError, zipReadFailure } from './read-failure';
import { unzipSync, zipSync, strToU8, strFromU8, type Zippable } from 'fflate';
import type { ConversionOptions, ConversionResult, PackReport, ZeroConversionReason } from './types';
import { bedrockBlockParticle, displayTextureFormat, unboundBlockParticle, getActiveMappings, getFallbackMappings, getTargetContext, loadLegacyJavaMappings, loadMappings, namedAtlasSprites } from './rules';
import { unavailableSprite, unverifiedFallback } from './processors/texture-versions';
import { expandCommandBlock, makeLegacyCommandModel, planLegacyCommandModel, planJavaPackReferences, planJavaSpriteAliases, unsupportedCommandState, validCommandFace } from './processors/java-pack-references';
import { applySubpack, selectSubpack, subpackReasons } from './subpacks';
import { resolveJavaOverlays } from './processors/java-overlays';
import { planSceneSheets, SCENE_MATERIAL_WARNING } from './processors/scene-sheets';
import { bedrockSlots, planBedrockAtlas, resolveSubpackImages } from './processors/bedrock-atlas';
import { alignBedSheet, isBedSheet, javaBedPath, planBedSheets, unverifiedBedrockBed, usesBedSheet } from './processors/bed';
import { javaTextureForFormat, unavailableEntityRole } from './java-texture-aliases';
import { javaOceanAppearance, legacyWater, oceanAppearance, planBedrockWater } from './processors/water';
import { extractEmbeddedOggFromFsb5 } from './fsb';
import {
  formatLocaleCode,
  parseLangEntries,
  parseJsonLangEntries,
  mapLangEntries,
  mapJavaLangEntries,
  serializeLangEntries,
  serializeJsonLangEntries,
} from './processors/lang';
import { planSoundReferences } from './processors/sound-references';
import {
  alignJavaConduit,
  prepareJavaAtlasImage,
  generateTerrainTexture,
  getBedrockLeafSpec,
  synthesizeBedrockLeafTextures,
  isBedrockOpaqueLeafPath,
  isBedrockCarriedLeafPath,
} from './processors/blocks';
import {
  generateItemTexture,
  DIAL_ITEM_SPECS,
  classifyJavaDialPath,
  classifyBedrockDialPath,
  stitchDialAtlas,
  sliceDialAtlas,
  stripPotionLiquid,
  composePotionBottle,
  BEDROCK_POTION_EFFECTS,
  POTION_WATER_COLOR,
  type DialItemKind,
} from './processors/items';
import {
  parseJavaAnimation,
  generateJavaAnimation,
  expandBedrockFlipbookEntry,
  getVanillaJavaAnimationMcmeta,
  type FlipbookEntry,
} from './processors/animation';
import { JAVA_VERSIONS, BEDROCK_VERSIONS, DEFAULT_BEDROCK_VERSION_ID } from './versions';
import { MAX_PACK_METADATA_BYTES, hasResourceContent, inspectPack, resolveBedrockSource, packRoot as findPackRoot, resourceEdition } from './pack-input';
import {
  isBedrockPaintingColor, isPackedPainting, packPaintings, PAINTING_ATLAS, PAINTING_MAP_WARNING, unpackPaintings,
} from './processors/paintings';
import { planJavaEquipment } from './processors/java-equipment';
import { convertMobLayer, hasIndexedBedrockSheet, mobVersions } from './processors/mob-sheets';
import { alignVanillaSheet, bundledMobDefinitions, createVanillaReferences } from './processors/vanilla-references';
import { createFontAssetFilter } from './processors/font-scope';
import { normalizeLegacyPath, downgradeLegacyPath, migrateJavaPath } from './legacy';
import { generateUUID, generateManifestContent, generateMcmetaContent, parseJsonc } from './metadata';
import { planJavaGui, incompatibleUiSizing } from './processors/gui-inputs';
import { guiMapPath, joinHotbar, patchGuiSheet, type GuiImage, type GuiSource, type GuiPart } from './processors/gui-sheets';
import {
  processGuiSpriteSheet,
  WIDGETS_MAPPINGS,
  HOTBAR_SLICE_MAPPINGS,
  compareBedrockVersion,
  bedrockGuiAvailable,
  bedrockSelection,
  getLegacyIconsToBedrockMappings,
  getModernJavaToBedrockGuiPath,
  getBedrockToModernJavaGuiPath,
  getJavaSheetToModernSprites,
  getJavaModernSpriteSheetTarget,
  getBedrockGuiSheetTarget,
  migrateJavaGuiContainerPath,
  migrateJavaGuiSpritePath,
  guiSpriteColor,
  type BedrockSemver,
} from './processors/gui';
import { decideCollisionAction } from '../../../scripts/collision-guard';
import { isStaticMobMetadata, planSameEditionMobs } from './processors/same-edition-mobs';
import { createModelAssetFilter, getBedrockModelBindings, getJavaCemBindings, isVanillaEntityTexture } from './processors/model-texture-scope';
import {
  convertVanillaEntityTexture,
  mountMaterialMap,
  sameVisibleSaddle,
  isUnsupportedSaddlePath,
  JAVA_DONKEY_BODY,
  JAVA_DONKEY_SADDLE,
  LEGACY_BEDROCK_SADDLE_WARNING,
  UNSUPPORTED_JAVA_SADDLE_WARNING,
} from './processors/vanilla-entity-textures';
import { convertLeatherTexture, getJavaLeatherOverlays, isJavaLeatherIcon } from './processors/leather-textures';
import { createFoxTextureConverter, hasBedrockFoxModel, isFoxTexturePath } from './processors/fox-textures';
import {
  BEDROCK_DROWNED_TGA,
  convertAdultDrownedTexture,
  hasBedrockDrownedModel,
  isAdultDrownedTexturePath,
  JAVA_DROWNED_BODY,
  JAVA_DROWNED_OUTER,
} from './processors/drowned-textures';
import { convertTgaToPng, decodeImageToRgbaSync, decodePngToRgbaSync, decodeTgaToRgba, encodeRgbaToPngSync, getPngDimensions, isValidPngHeader, normalizeJavaBlockAtlasPng } from './processors/image';
import { convertPackIcon, webImageFormat } from './processors/pack-icon';
import { reencodeAudio, resetAudioReencodeSession } from './processors/audio';
import {
  javaToBedrockGeometryDetailed,
  bedrockToJavaModels,
  extractBedrockGeometriesFromJson,
  isBedrockModelPath,
  isJavaModelPath,
  isJavaCemPartPath,
  type ExtractedBedrockGeometry
} from './processors/models';
import {
  compositeSnowyGrassSide,
  compositeJavaGrassSideToBedrockTga,
  splitBedrockGrassSideForJava,
} from './processors/grass';
import {
  classifyBedrockPbrPath,
  classifyJavaLabPbrPath,
  convertBedrockMerToLabPbrSpec,
  convertBedrockNormalToLabPbr,
  convertBedrockHeightmapToLabPbr,
  convertLabPbrSpecToBedrockMer,
  convertLabPbrNormalToBedrock,
  synthesizeUniformLabPbrSpec,
  synthesizeUniformColorPng,
  parseTextureSetJson,
  generateBedrockTextureSetJson,
  type ParsedTextureSet
} from './processors/pbr';
import {
  isPanoramaPath,
  isJavaOverworldSkyPath,
  getBedrockCubemapIndex,
  migrateJavaSkyPath,
  migrateJavaSkyProperties,
  convertJavaSkyToBedrockCubemap,
  composeBedrockCubemapToOptiFineSky,
} from './processors/sky';
import {
  effectBackgroundMetadata,
  cropInset1pxIfLegacySlotSprite,
  padInset1pxIfLegacySlotSprite,
  isJavaContainerSheetPath,
  isMappedContainerSheet,
  isSharedBedrockThemeContainer,
  isBedrockContainerThemeOrPartPath,
  javaSlotItem,
  getModernJavaContainerToBedrockPath,
  getBedrockContainerToModernJavaPaths,
  migrateJavaContainerSlotPath,
  sliceJavaContainerSheetForModernJava,
  getJavaContainerModernSpriteTarget,
  extractBedrockContainerAssetsFromJava,
  synthesizeJavaContainersFromBedrock,
} from './processors/container-gui';
import { isSafePath, isSystemHiddenFile, createZipSafetyFilter, type ZipSafetyTracker } from './security';

type ZeroConversionEvidence = 'UNSUPPORTED_TARGET' | 'FORMAT_OR_DECODE_FAILED' | 'NON_RESOURCE';

const MEDIA_EXTENSIONS = new Set(['.png', '.ogg', '.mp3', '.fsb', '.jpg', '.jpeg', '.webp']);

// Java 26.1 (pack format 84) moved the unpatterned shield into the shield directory.
const PLAIN_SHIELD = 'assets/minecraft/textures/entity/shield/shield_base_nopattern';
const FLAT_SHIELD = 'assets/minecraft/textures/entity/shield_base_nopattern';
const INVALID_BE_SHIELD = /^textures\/entity\/(?:shield\/)?shield_base(?:_nopattern)?(?:_(?:normal|mers?|heightmap)(?:_weak)?|\.texture_set)?\.(?:png|tga|json(?:\.json)?)$/i;
const SNOW_SIDE = 'textures/blocks/grass_side_snowed.png';
// One Bedrock sheet serves multiple kinds of precipitation. The old
// rain.png mapping is not a UV conversion, in either direction.
const WEATHER = /^(?:assets\/minecraft\/)?textures\/environment\/(?:weather|rain|snow)(?:(?:_(?:[ns]|normal|mers?|heightmap)(?:_weak)?)?\.(?:png|tga)(?:\.mcmeta)?|\.texture_set\.json(?:\.json)?)$/i;
const WEATHER_WARNING = 'Bedrock weather sheet and separate Java rain and snow use different layouts. Splitting or assembling precipitation is not verified. The underlying pack supplies the weather.';
const BE_ZOMBIE_VILLAGER = /^textures\/entity\/(?:zombie_villager\/zombie_villager|zombie_villager2\/zombie-villager)\.png$/i;
const BE_ZOMBIE = /^textures\/entity\/zombie\/(?:zombie|husk)\.png$/i;
const PBR_SIZE_WARNING = 'PBR map must match the source size of the converted color texture';
const JAVA_CONDUIT = /^assets\/minecraft\/textures\/entity\/conduit\/(?:base|open_eye|closed_eye)\.png$/;

function getFileCompressionLevel(path: string): 0 | 1 {
  const dotIdx = path.lastIndexOf('.');
  if (dotIdx !== -1) {
    const ext = path.slice(dotIdx).toLowerCase();
    if (MEDIA_EXTENSIONS.has(ext)) {
      return 0; // STORE
    }
  }
  return 1; // DEFLATE Level 1
}

export async function convertBuffer(
  fileBuffer: ArrayBuffer,
  fileName: string,
  options: ConversionOptions,
  onProgress?: (processedCount: number, totalFiles: number) => void
): Promise<{ buffer: Uint8Array; report: PackReport }> {
  const { direction } = options;
  if (options.enableAudioReencode) {
    resetAudioReencodeSession();
  }

  const tracker: ZipSafetyTracker = { totalUncompressedBytes: 0, fileCount: 0 };
  const directoryKeys = new Set<string>();
  let sourceFiles: Record<string, Uint8Array>;
  try {
    sourceFiles = unzipSync(new Uint8Array(fileBuffer), {
      filter: createZipSafetyFilter(tracker, directoryKeys)
    });
  } catch (err) {
    if (err instanceof Error && (err as { isZipSafetyError?: boolean }).isZipSafetyError) {
      throw err;
    }
    throw new PackReadError('Invalid or corrupted ZIP archive', zipReadFailure(err));
  }
  fileBuffer = null as unknown as ArrayBuffer;
  if (Object.keys(sourceFiles).some((k) => k.includes('\\'))) {
    const normalizedFiles: Record<string, Uint8Array> = Object.create(null);
    for (const [rawKey, val] of Object.entries(sourceFiles)) {
      const normKey = rawKey.replace(/\\/g, '/');
      if (!isSafePath(normKey) || isSystemHiddenFile(normKey)) continue;
      if (!Object.hasOwn(normalizedFiles, normKey) || !rawKey.includes('\\')) {
        normalizedFiles[normKey] = val;
      }
    }
    sourceFiles = normalizedFiles;
  }
  const targetFiles: Zippable = Object.create(null);
  const heldOriginals: [bytes: Uint8Array, detail: ConversionResult, archiveName?: string][] = [];

  const report: PackReport = {
    totalFiles: 0,
    convertedCount: 0,
    skippedCount: 0,
    errorCount: 0,
    details: [],
  };
  const zeroConversionEvidence = new WeakMap<ConversionResult, ZeroConversionEvidence>();
  const recordClassifiedSkip = (filename: string, reason: string, evidence: ZeroConversionEvidence, warning = false) => {
    const detail: ConversionResult = { filename, status: 'skipped', reason, ...(warning ? { warning } : {}) };
    report.skippedCount++;
    report.details.push(detail);
    zeroConversionEvidence.set(detail, evidence);
    return detail;
  };
  // Scoped accounting ledger for saddle, drowned, and shared PBR source paths:
  // deduplicates skip accounting per source path and ensures conversion success
  // always wins over skip conflicts without changing output-based convertedCount.
  const trackedSkipDetails = new Map<string, ConversionResult>();
  const trackedConvertedSources = new Set<string>();
  const pendingTrackedSkips = new Map<string, {
    filename: string;
    reason: string;
    evidence?: ZeroConversionEvidence;
    warning?: boolean;
  }>();
  const recordTrackedSkip = (
    filename: string,
    reason: string,
    evidence?: ZeroConversionEvidence,
    warning = false,
  ) => {
    if (trackedConvertedSources.has(filename)) return;
    const existing = trackedSkipDetails.get(filename);
    if (existing) {
      if (warning && !existing.warning) {
        existing.warning = true;
        existing.reason = reason;
        if (evidence) zeroConversionEvidence.set(existing, evidence);
      }
      return;
    }
    const detail: ConversionResult = { filename, status: 'skipped', reason, ...(warning ? { warning } : {}) };
    report.skippedCount++;
    report.details.push(detail);
    if (evidence) zeroConversionEvidence.set(detail, evidence);
    trackedSkipDetails.set(filename, detail);
  };
  const holdOriginal = (path: string, content: Uint8Array, reason: string) => {
    recordTrackedSkip(path, reason, 'UNSUPPORTED_TARGET', true);
    const detail = trackedSkipDetails.get(path);
    if (detail) heldOriginals.push([content, detail]);
  };
  const deferTrackedSkip = (
    filename: string,
    reason: string,
    evidence?: ZeroConversionEvidence,
    warning = false,
  ) => {
    if (trackedConvertedSources.has(filename)) return;
    const prev = pendingTrackedSkips.get(filename);
    if (!prev || (warning && !prev.warning)) {
      pendingTrackedSkips.set(filename, { filename, reason, evidence, warning });
    }
  };
  const recordTrackedConverted = (detail: ConversionResult) => {
    trackedConvertedSources.add(detail.filename);
    pendingTrackedSkips.delete(detail.filename);
    const prevSkip = trackedSkipDetails.get(detail.filename);
    if (prevSkip) {
      const idx = report.details.indexOf(prevSkip);
      if (idx !== -1) report.details.splice(idx, 1);
      report.skippedCount--;
      trackedSkipDetails.delete(detail.filename);
    }
    report.details.push(detail);
  };

  // Filter out directories from file count so totalFiles accurately reflects actual files.
  // Sort deterministically so conversion results never depend on ZIP entry order.
  let filePaths = Object.keys(sourceFiles)
    .filter(p => !p.endsWith('/'))
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  report.totalFiles = filePaths.length;

  const packRoot = findPackRoot(filePaths);
  const readMetadata = (name: string) => {
    const bytes = sourceFiles[packRoot + name];
    return bytes && bytes.length <= MAX_PACK_METADATA_BYTES ? strFromU8(bytes) : null;
  };
  const packInput = inspectPack({
    root: packRoot, fileKeys: filePaths, directoryKeys: [...directoryKeys],
    packMcmetaText: readMetadata('pack.mcmeta'), manifestText: readMetadata('manifest.json'),
  }, sourceFiles);
  const fromJava = direction.startsWith('java');
  const sourceEdition = fromJava ? 'java' : 'bedrock';
  if (!packInput.editions.includes(sourceEdition)) throw new Error('INVALID_PACK_EDITION');

  if (direction === 'bedrock-to-java') {
    const { applied, error } = selectSubpack(packInput.subpacks, options);
    if (error) throw new Error(error);
    if (applied) report.subpack = applied;
    if (packInput.subpacks.invalidFolders.length) report.invalidSubpacks = packInput.subpacks.invalidFolders;
  }

  const detectedSourcePackFormat = fromJava ? packInput.range?.max ?? null : null;
  const detectedSourceMinPackFormat = fromJava ? packInput.range?.min : undefined;
  const detectedSourceBedrockMinEngine = !fromJava ? packInput.engine : undefined;
  const selectedJava = fromJava ? packInput.javaChoices.find(v => v.id === options.sourceJavaVersionId) : undefined;
  const sourceJavaVersion = selectedJava ?? (fromJava ? packInput.javaDefault : undefined);
  const bedrockSource = fromJava ? undefined : resolveBedrockSource(packInput, options.sourceBedrockVersionId);
  const sourceBedrockId = bedrockSource?.id;
  if (fromJava && options.sourceJavaVersionId && !selectedJava ||
      !fromJava && options.sourceBedrockVersionId && options.sourceBedrockVersionId !== sourceBedrockId) {
    packInput.warnings.push('warnSourceIgnored');
  }
  if (bedrockSource?.unlisted) packInput.warnings.push('warnUnlistedBedrock');
  if (packInput.warnings.length) report.inputWarnings = packInput.warnings;
  if (!(fromJava ? packInput.javaChoices : packInput.bedrockChoices).length) throw new Error('UNSUPPORTED_PACK_VERSION');

  // Cross-edition mapping tables use the resolved source on the input side.
  const javaId = direction === 'java-to-bedrock' && sourceJavaVersion ? sourceJavaVersion.id : options.javaVersionId;
  const bedrockInput = direction === 'bedrock-to-java' ? bedrockSource : undefined;
  const bedrockId = bedrockInput?.schemaId ?? options.bedrockVersionId;
  const targetJavaVersion = JAVA_VERSIONS.find(v => v.id === javaId) ?? JAVA_VERSIONS[0];
  const targetBedrockVersion = BEDROCK_VERSIONS.find(v => v.id === bedrockId) ??
    BEDROCK_VERSIONS.find(v => v.id === DEFAULT_BEDROCK_VERSION_ID) ?? BEDROCK_VERSIONS[0];
  // A table can have an exact key (e.g. 1.16.200) outside the selectable versions.
  await loadMappings(targetJavaVersion.id, bedrockInput?.id ?? bedrockId ?? targetBedrockVersion.id, direction);
  const sourcePackFormat = sourceJavaVersion?.packFormat ?? detectedSourcePackFormat ?? targetJavaVersion.packFormat;
  const sourceBedrockMinEngine: BedrockSemver = bedrockSource?.engine ?? targetBedrockVersion.minEngineVersion;

  const overlayEntries = fromJava ? packInput.overlays : [];
  const header = !fromJava ? packInput.be?.header : undefined;
  const packName = header?.name || (fileName || 'pack').replace(/\.(zip|mcpack)$/i, '');
  const packDescription = (fromJava ? packInput.je?.pack?.description : header?.description) ?? 'Converted by PackBridge';
  const headerUuid = typeof header?.uuid === 'string' ? header.uuid : generateUUID();
  const moduleUuid = !fromJava && typeof packInput.resource?.uuid === 'string' ? packInput.resource.uuid : generateUUID();

  const convertedBlockTextures = new Set<string>();
  const convertedItemTextures = new Set<string>();
  const allTargetTextures = new Set<string>();
  const supportedLanguages = new Set<string>();
  const mergedLangs = new Map<string, Map<string, string>>();
  const mergedLangPrimaryKeys = new Map<string, Set<string>>();
  const pendingBedrockFlipbooks: Array<{ sourcePath: string; entry: FlipbookEntry }> = [];
  const extraItemTextureEntries: Record<string, string> = Object.create(null);

  // A second edition in the same ZIP is not part of the selected pack.
  const otherDeclaration = fromJava ? 'manifest.json' : 'pack.mcmeta';
  if (sourceFiles[packRoot + otherDeclaration] ||
      packInput.warnings.some(code => code === 'warnMixedPack' || code === 'warnJavaStructure' || code === 'warnBedrockStructure')) {
    const javaLayers = new Set(packInput.overlays.map(o => o.directory));
    filePaths = filePaths.filter(path => {
      if (!path.startsWith(packRoot)) return true;
      const rel = path.slice(packRoot.length);
      const foreign = packInput.editions.length > 1 && (fromJava
        ? /^pack_icon\.(?:png|tga)$/i.test(rel)
        : rel === 'pack.png' || /^[\w-]+\/(?:assets\/|pack\.(?:mcmeta|png)$)/.test(rel) && javaLayers.has(rel.split('/', 1)[0]));
      const kind = resourceEdition(rel, true);
      if (!foreign && rel !== otherDeclaration && (!kind || kind === sourceEdition)) return true;
      recordClassifiedSkip(path, 'Belongs to the other edition in this archive', 'NON_RESOURCE', true);
      delete sourceFiles[path];
      return false;
    });
  }
  const changingJavaVersion = direction === 'java-to-java' && (sourceJavaVersion
    ? sourceJavaVersion.id !== targetJavaVersion.id : sourcePackFormat !== targetJavaVersion.packFormat);
  const overlaySources = direction === 'bedrock-to-java'
    ? applySubpack(packRoot, filePaths, sourceFiles, packInput.subpacks, report.subpack, (path, reason) => {
        const detail = recordClassifiedSkip(path, subpackReasons[reason], 'NON_RESOURCE', reason === 'subpackInvalid');
        detail.subpackReason = reason;
      })
    : direction === 'java-to-bedrock' || changingJavaVersion
      ? resolveJavaOverlays(overlayEntries, sourcePackFormat, changingJavaVersion ? targetJavaVersion.packFormat : undefined,
        packRoot, filePaths, sourceFiles, (path, reason, conflict) => recordClassifiedSkip(path, reason, 'NON_RESOURCE', conflict))
      : undefined;
  const oldLayer = direction === 'bedrock-to-java' && compareBedrockVersion(sourceBedrockMinEngine, [1, 16, 100]) < 0;
  const images = direction === 'bedrock-to-java'
    ? resolveSubpackImages(sourceFiles, packRoot, overlaySources ?? new Map(), holdOriginal, sourceBedrockId,
      targetJavaVersion, !oldLayer, options.enableModelConversion === true) : undefined;
  const layerImages = overlaySources?.size ? images : undefined;
  if (overlaySources || images) filePaths = Object.keys(sourceFiles).filter(p => !p.endsWith('/')).sort();
  const holdInvalidImage = (path: string, content: Uint8Array, reason: string) => {
    const source = overlaySources?.get(path) ?? path;
    const detail = recordClassifiedSkip(source, reason, 'FORMAT_OR_DECODE_FAILED', true);
    heldOriginals.push([content, detail]);
  };
  // Exclude disguised textures before atlas and PBR discovery. Otherwise
  // the browser can consume a JPEG as a normal map and count the source twice.
  let hasInvalidImages = false;
  for (const path of filePaths) {
    const content = sourceFiles[path];
    const format = webImageFormat(content);
    if (!format || !path.startsWith(packRoot) || !/(?:^|\/)textures\/.+\.(?:png|tga)$/i.test(path)) continue;
    holdInvalidImage(path, content, format + ' data in a PNG or TGA texture. Cannot safely infer its material channels');
    delete sourceFiles[path];
    hasInvalidImages = true;
  }
  if (hasInvalidImages) filePaths = filePaths.filter(p => sourceFiles[p]);
  const layerSkips = report.details.length;
  const javaSourcePaths = direction === 'java-to-bedrock' || changingJavaVersion
    ? new Set(filePaths) : undefined;
  const needsLegacyLangMap =
    (direction === 'bedrock-to-java' && targetJavaVersion.packFormat < 4) ||
    (direction === 'java-to-java' && (sourcePackFormat < 4 || targetJavaVersion.packFormat < 4 || filePaths.some((p) => p.toLowerCase().endsWith('.lang')))) ||
    (direction === 'java-to-bedrock' && (sourcePackFormat < 4 || filePaths.some((p) => p.toLowerCase().endsWith('.lang'))));
  if (needsLegacyLangMap) {
    await loadLegacyJavaMappings();
  }

  const hasModernSpritesInSource =
    direction === 'java-to-java' &&
    filePaths.some((p) => p.startsWith(packRoot) && p.substring(packRoot.length).startsWith('assets/minecraft/textures/gui/sprites/'));
  const shouldSplitLegacyJavaGui =
    changingJavaVersion &&
    targetJavaVersion.packFormat >= 18 &&
    (sourcePackFormat < 18 || (!hasModernSpritesInSource && (detectedSourceMinPackFormat ?? sourcePackFormat) < 18));
  const effectiveSourceJavaFormat = Math.min(sourcePackFormat, detectedSourceMinPackFormat ?? sourcePackFormat);
  const shouldComposeLegacyJavaGui =
    direction === 'java-to-java' &&
    targetJavaVersion.packFormat < 18 &&
    (sourcePackFormat >= 18 || (!sourceJavaVersion && detectedSourcePackFormat === null && hasModernSpritesInSource));
  const javaGui = direction === 'java-to-bedrock' || changingJavaVersion || shouldComposeLegacyJavaGui
    ? planJavaGui(sourceFiles, packRoot, filePaths, sourcePackFormat, sourceJavaVersion?.id ?? '',
        direction === 'java-to-bedrock' ? targetBedrockVersion : targetJavaVersion, shouldSplitLegacyJavaGui, shouldComposeLegacyJavaGui)
    : undefined;

  // Tridents postdate Java's plural folders. A supplied model can still
  // name that file explicitly. Keep its reference distinct from item/trident.
  const customTridentIcon = (path: string) => changingJavaVersion && sourcePackFormat >= 4 &&
    targetJavaVersion.packFormat >= 4 && /^assets\/minecraft\/textures\/items\/trident(?:_[ns])?\.png(?:\.mcmeta)?$/.test(path);
  const formatTargetJavaPath = (jPath: string): string => {
    if (customTridentIcon(jPath)) return jPath;
    if (direction === 'java-to-java' && !changingJavaVersion && /^assets\/minecraft\/textures\/(?:blocks?|items?)\//.test(jPath)) return jPath;
    if (direction === 'bedrock-to-java' || changingJavaVersion) {
      jPath = javaTextureForFormat(jPath, targetJavaVersion.packFormat, targetJavaVersion.id);
      if (jPath.startsWith('assets/minecraft/textures/entity/bed/') && (!fromJava || usesBedSheet(sourceJavaVersion))) {
        jPath = javaBedPath(jPath, targetJavaVersion);
      }
    }
    const formatted = targetJavaVersion.packFormat <= 3
      ? downgradeLegacyPath(jPath, targetJavaVersion.packFormat)
      : normalizeLegacyPath(jPath, targetJavaVersion.packFormat, targetJavaVersion.id);
    if (targetJavaVersion.packFormat >= 4 && formatted.startsWith('assets/')) {
      return formatted.toLowerCase();
    }
    return formatted;
  };

  const isValidJavaAssetPath = (jPath: string): boolean => {
    if (targetJavaVersion.packFormat >= 4 && jPath.startsWith('assets/')) {
      return /^assets\/[a-z0-9_.-]+\/[a-z0-9/._-]+$/.test(jPath);
    }
    return true;
  };

  const bedrockPbrSets = new Map<string, {
    baseName: string;
    dir: string;
    hasMer: boolean;
    hasSubsurface: boolean;
    hasNormal: boolean;
    hasHeightmap: boolean;
  }>();
  interface PendingBedrockPbrGroup {
    baseBedrockTexturePath: string;
    textureSetSourcePath?: string;
    parsedTs?: ParsedTextureSet;
    conflictingColor?: boolean;
    colorAliasFile?: { sourcePath: string; relPath: string; bytes: Uint8Array };
    colorAliasOwned?: boolean;
    colorUniform?: [number, number, number, number];
    boundUniform?: boolean;
    merFile?: { sourcePath: string; bytes: Uint8Array; isTga: boolean; priority: number; hasSubsurface: boolean };
    merUniform?: { values: [number, number, number, number]; hasSubsurface: boolean };
    normalFile?: { sourcePath: string; bytes: Uint8Array; isTga: boolean; priority: number };
    heightmapFile?: { sourcePath: string; bytes: Uint8Array; isTga: boolean; priority: number };
    extraUnsupportedFiles?: string[];
  }
  const activeFiles = function* (excluded?: ReadonlySet<string>): IterableIterator<[string, Uint8Array]> {
    for (const path of filePaths) {
      if (!path.startsWith(packRoot)) continue;
      const relative = path.slice(packRoot.length);
      if (!excluded?.has(relative)) yield [relative, sourceFiles[path]];
    }
  };
  const javaOcean = changingJavaVersion && targetJavaVersion.id === '1.12.2' && sourceJavaVersion &&
    (selectedJava || (detectedSourceMinPackFormat ?? 0) >= 6)
    ? javaOceanAppearance(sourceJavaVersion.id, activeFiles()) : undefined;
  const crossEdition = direction === 'java-to-bedrock' || direction === 'bedrock-to-java';
  const scenes = planSceneSheets(
    activeFiles(),
    fromJava ? sourceJavaVersion ?? { id: '', packFormat: sourcePackFormat } : sourceBedrockId ?? '',
    direction.endsWith('-java') ? targetJavaVersion : targetBedrockVersion.id,
  );
  const changingBedrockVersion = direction === 'bedrock-to-bedrock' && !!sourceBedrockId && sourceBedrockId !== targetBedrockVersion.id;
  const explicitUiTgas = changingBedrockVersion && options.enableGuiConversion &&
    compareBedrockVersion(sourceBedrockMinEngine, [1, 16, 0]) < 0 &&
    compareBedrockVersion(targetBedrockVersion.minEngineVersion, [1, 16, 0]) >= 0
    ? new Set(filePaths.filter(p => p.startsWith(packRoot + 'textures/ui/') && /\.tga$/i.test(p)).map(p => p.slice(packRoot.length).replace(/\.tga$/i, '.png')))
    : undefined;
  const targetSlots = direction === 'java-to-bedrock' || changingBedrockVersion ? bedrockSlots(targetBedrockVersion.id) : undefined;
  const bedrockAtlas = direction === 'bedrock-to-java' || changingBedrockVersion
    ? planBedrockAtlas(activeFiles(), bedrockSource, targetSlots, changingBedrockVersion ? targetBedrockVersion.id : undefined,
        layerImages?.materials, layerImages?.channels) : undefined;
  const toLegacyCube = options.enableModelConversion && targetJavaVersion.id === '1.8.0' &&
    (changingJavaVersion && !!sourceJavaVersion || direction === 'bedrock-to-java' && !bedrockSource?.unlisted &&
      !!bedrockSlots(sourceBedrockId));
  const command18 = toLegacyCube
    ? planLegacyCommandModel(activeFiles(), sourceJavaVersion?.packFormat, bedrockAtlas?.bound) : undefined;
  const missingSprite = (path: string) => !command18?.(path) && unavailableSprite(path, targetJavaVersion.id);
  // One strip can animate unrelated blocks introduced in different versions.
  // Resolve its owner before PBR and animation lookup, not after writing files.
  if (direction === 'bedrock-to-java' && bedrockAtlas) {
    for (const [path, slot] of bedrockAtlas.bound) {
      // A single declared strip also needs archiving when its only target is absent.
      if (!slot.face || (!slot.strip && !slot.peers?.length && !bedrockAtlas.warnings.has(path))) continue;
      const missing: string[] = [];
      const [first, ...peers] = [slot, ...(slot.peers ?? [])].filter(face => {
        const sprite = getTargetContext(face.canonical, direction);
        if (sprite && !missingSprite(formatTargetJavaPath(sprite))) return true;
        missing.push(face.tile);
        return false;
      });
      if (!first) {
        bedrockAtlas.bound.delete(path);
        bedrockAtlas.hidden.add(path);
        bedrockAtlas.held.set(path, 'No matching Java ' + (path.startsWith('textures/items/') ? 'item' : 'block face') + ' in this version: ' + missing.join(', '));
      } else if (missing.length) {
        slot.canonical = first.canonical;
        slot.tile = first.tile;
        slot.peers = peers;
        bedrockAtlas.warn(path, 'Shared material preserved for available faces only. Missing target: ' + missing.join(', '));
      }
    }
  }
  const javaReferences = changingJavaVersion
    ? planJavaPackReferences(activeFiles(), sourcePackFormat, targetJavaVersion, formatTargetJavaPath, sourceJavaVersion?.id)
    : undefined;
  const javaSprites = direction === 'java-to-bedrock' && targetSlots ? planJavaSpriteAliases(activeFiles(), sourcePackFormat) : undefined;
  const toBedrock = direction === 'java-to-bedrock';
  // The oldest texture set emitted by generateBedrockTextureSetJson is 1.16.100.
  // Keep the physical source maps intact before a single cube becomes four faces.
  const holdBedrockMaterials = toBedrock && options.enablePbrConversion &&
    compareBedrockVersion(targetBedrockVersion.minEngineVersion, [1, 16, 100]) < 0;
  const cube = 'assets/minecraft/textures/blocks/command_block.png';
  const command = sourceJavaVersion?.id === '1.8.0' && (toBedrock || changingJavaVersion)
    ? expandCommandBlock(sourceFiles, packRoot, toBedrock, changingJavaVersion || !!targetSlots,
        !!options.enablePbrConversion && !holdBedrockMaterials,
        !!(javaReferences?.referenced.has(cube) || javaSprites?.aliases.has(cube)))
    : undefined;
  if (command) filePaths = Object.keys(sourceFiles).filter(p => !p.endsWith('/')).sort();
  const layerColors = new Map<string, string>();
  const extraColors = new Set<string>();
  const replacedColors: [string, Uint8Array, string][] = [];
  const layerOriginals = new Map<string, Uint8Array>();
  const reportSource = (path: string) => {
    const source = layerColors.get(path) ?? command?.originals.get(path) ?? path;
    return overlaySources?.get(source) ?? source;
  };
  const soundChanges = planSoundReferences(
    activeFiles(),
    direction.startsWith('java-')
      ? { id: sourceJavaVersion?.id, packFormat: sourcePackFormat }
      : { id: sourceBedrockId, minEngineVersion: sourceBedrockMinEngine },
    direction.endsWith('-java') ? targetJavaVersion : targetBedrockVersion,
  );
  const skipModelAsset = !options.enableModelConversion && crossEdition
    ? createModelAssetFilter(direction, activeFiles())
    : undefined;
  const isFontAsset = crossEdition ? createFontAssetFilter(toBedrock, activeFiles) : undefined;
  const knownJavaSourceFormat = sourceJavaVersion?.packFormat ?? detectedSourcePackFormat ??
    JAVA_VERSIONS.find(version => version.id === options.javaVersionId)?.packFormat;
  const knownBedrockSourceVersion = bedrockSource?.engine ??
    BEDROCK_VERSIONS.find(version => version.id === options.bedrockVersionId)?.minEngineVersion;
  const vanillaPair = crossEdition && (toBedrock
    ? knownJavaSourceFormat === 104 && targetBedrockVersion.id === '1.26.70'
    : targetJavaVersion.packFormat === 104 && knownBedrockSourceVersion?.join('.') === '1.26.70');
  const isBedrock26ZombieSheepToJava264 = crossEdition && !toBedrock &&
    targetJavaVersion.packFormat === 104 &&
    knownBedrockSourceVersion !== undefined &&
    knownBedrockSourceVersion[0] === 1 &&
    knownBedrockSourceVersion[1] === 26 &&
    knownBedrockSourceVersion[2] >= 60 &&
    knownBedrockSourceVersion[2] <= 71;
  // Leather has the same 26.4 layout for every Bedrock 1.26.60..1.26.71 source; kept separate so vanillaPair is not widened.
  const isBedrock26LeatherToJava264 = isBedrock26ZombieSheepToJava264;
  // Do not infer a source from a default target, or extend the other vanilla gates.
  const referenceEngine = toBedrock ? options.bedrockVersionId ?? DEFAULT_BEDROCK_VERSION_ID
    : sourceBedrockId;
  const referenceBedrock = referenceEngine === '1.26.60' || referenceEngine === '1.26.70';
  const beds = (crossEdition || changingJavaVersion && usesBedSheet(targetJavaVersion)) &&
    filePaths.some(p => p.includes('textures/entity/bed/'))
    ? planBedSheets(activeFiles(), sourceJavaVersion, targetJavaVersion, referenceEngine, fromJava, crossEdition) : undefined;
  const bedWarning = beds?.warning;
  const alignedBeds = new Set<string>();
  const conduitPair = toBedrock && referenceBedrock && !!sourceJavaVersion && sourcePackFormat >= 63 && sourcePackFormat <= 104;
  const referencePair = crossEdition && (toBedrock ? sourceJavaVersion?.id : options.javaVersionId) === '26.4.0' && referenceBedrock;
  // Java 26.3 and 26.4 share the four leather item models, layers and tint bindings.
  const javaLeatherIcons = toBedrock && (vanillaPair || referencePair ||
    (sourceJavaVersion?.id === '26.3.0' && referenceBedrock));
  const displayVersionWarning = 'No verified item or block texture for this version pair';
  const displaySupported = (required: number) =>
    (toBedrock ? sourceJavaVersion?.packFormat ?? detectedSourcePackFormat ?? 0 : targetJavaVersion.packFormat) >= required &&
    ['1.26.50', '1.26.60', '1.26.70'].includes(toBedrock ? targetBedrockVersion.id : sourceBedrockId ?? '');
  const sheetPair = crossEdition && options.enableModelConversion
    ? mobVersions(toBedrock ? sourceJavaVersion : targetJavaVersion, referenceEngine) : undefined;
  const mobPair = sheetPair?.horseOnly ? undefined : sheetPair;
  const aliasLayout = toBedrock ? !!mobPair : targetJavaVersion.packFormat >= 4;
  const equipment = sourceJavaVersion && sourcePackFormat >= 42 &&
      (toBedrock ? options.enableModelConversion : changingJavaVersion && targetJavaVersion.packFormat < 42)
    ? planJavaEquipment(activeFiles(), sourcePackFormat,
        options.enableModelConversion && aliasLayout ? path => sourceFiles[packRoot + path] : undefined) : undefined;
  const sameEditionMobs = crossEdition ? undefined : direction === 'java-to-java'
    ? planSameEditionMobs('java', sourceJavaVersion?.id, targetJavaVersion.id, activeFiles, options.enableModelConversion === true, equipment, javaReferences?.referenced)
    : planSameEditionMobs('bedrock', bedrockSource, targetBedrockVersion.id, activeFiles, options.enableModelConversion === true);
  // These adult nets are shared across the sampled renderers. Keep unrelated gates narrow.
  const sharedAdultSheets = !!mobPair || isBedrock26ZombieSheepToJava264;
  const indexedSheet = hasIndexedBedrockSheet(referenceEngine);
  const indexedSheep = crossEdition && options.enableModelConversion && indexedSheet &&
    (!toBedrock || !!sourceJavaVersion) && filePaths.some(p => p.includes('textures/entity/sheep/sheep'));
  const bundled = !toBedrock && mobPair?.babies
    ? await bundledMobDefinitions(activeFiles(), mobPair.bedrock) : undefined;
  const sheetBindings = (vanillaPair || isBedrock26ZombieSheepToJava264 || referencePair || sheetPair || indexedSheep) && options.enableModelConversion
    ? (toBedrock ? getJavaCemBindings(activeFiles()) : getBedrockModelBindings(activeFiles(bundled), indexedSheep))
    : undefined;
  const modelBindings = sheetPair?.horseOnly ? undefined : sheetBindings;
  const readReferences = () => (referencePair || sheetPair) && sheetBindings
    ? createVanillaReferences(toBedrock, activeFiles(bundled), sheetBindings, referencePair, sheetPair)
    : undefined;
  let referenceFor = readReferences();
  const foxPairs = crossEdition && options.enableModelConversion
    ? [...activeFiles()].filter(([path]) => isFoxTexturePath(path, toBedrock))
    : [];
  const foxModelOverride = foxPairs.length > 0 && mobPair && (toBedrock
    ? [...(modelBindings?.identifiers ?? [])].some(name => /^fox(?:$|_|[0-9])/.test(name))
    : !!modelBindings?.identifiers.has('minecraft:fox') || hasBedrockFoxModel(activeFiles(bundled)));
  const convertFox = createFoxTextureConverter(foxPairs, toBedrock, mobPair, path =>
    foxModelOverride || !!modelBindings?.textures.has(path.toLowerCase().replace(/\.(?:png|tga)$/, '')));
  const mergedVanillaTextures = new Map<string, string>();
  // A Java collar or eye sheet may precede some of its users in the ZIP.
  // In reverse, all users must agree before we emit that single shared file.
  const saddledBodies = new Set<string>();
  const sharedInputs = new Map<string, Uint8Array>();
  const sharedOutputs = new Map<string, { source: string; bytes?: Uint8Array; conflict: boolean; owners: ConversionResult[] }>();
  const rememberSharedMask = (shared: string, bytes: Uint8Array | undefined, owner: ConversionResult, tack = false) => {
    const existing = sharedOutputs.get(shared);
    if (!existing) {
      sharedOutputs.set(shared, { source: owner.filename, bytes, conflict: false, owners: [owner] });
      return;
    }
    const first = existing.bytes;
    if (first && bytes) {
      const identical = bytes.length === first.length && bytes.every((v, i) => v === first[i]);
      existing.conflict ||= !identical && (!tack || !sameVisibleSaddle(first, bytes));
      if (!existing.conflict && owner.filename < existing.source) {
        existing.source = owner.filename;
        existing.bytes = bytes;
      }
    } else if (first || bytes) existing.conflict = true;
    existing.owners.push(owner);
  };
  const leatherOverlays = javaLeatherIcons
    ? getJavaLeatherOverlays(path => sourceFiles[packRoot + path]) : undefined;
  let pendingDonkeySaddle: { path: string; bytes: Uint8Array } | undefined;
  let pendingDrownedOuter: { path: string; bytes: Uint8Array } | undefined;
  // The 12 adult box nets agree in all eight sampled Bedrock releases.
  // Keep the legacy single-PNG PBR path only. A full Java pair or the
  // Bedrock TGA must use the color remap even when material maps are present.
  const sampledDrowned = !!mobPair && mobPair.java.packFormat >= 4;
  let legacyDrownedPbr = false;
  if (!vanillaPair && sampledDrowned && options.enablePbrConversion) {
    const layer = toBedrock ? JAVA_DROWNED_OUTER : BEDROCK_DROWNED_TGA;
    for (const [rel] of activeFiles()) {
      if (!/\/zombie\/drowned[_.]/i.test(rel)) continue;
      if (rel.toLowerCase() === layer) {
        legacyDrownedPbr = false;
        break;
      }
      const base = toBedrock ? classifyJavaLabPbrPath(rel)?.baseJavaTexturePath
        : classifyBedrockPbrPath(rel)?.baseBedrockTexturePath;
      if (base && isAdultDrownedTexturePath(base, toBedrock)) legacyDrownedPbr = true;
    }
  }
  const remapDrowned = vanillaPair || (sampledDrowned && !legacyDrownedPbr);
  const adultDrownedPair = !!options.enableModelConversion && remapDrowned;
  const drownedModelOverride = adultDrownedPair && (toBedrock
    ? [...(modelBindings?.identifiers ?? [])].some(name => !/baby/.test(name) && /^drowned(?:$|_|[0-9])/.test(name))
    : [...(modelBindings?.identifiers ?? [])].some(name => name === 'minecraft:drowned' || name === 'drowned') ||
      hasBedrockDrownedModel(activeFiles(bundled)));
  const hasBedrockDrownedTga = adultDrownedPair && !toBedrock &&
    [...activeFiles()].some(([rel]) => rel.toLowerCase() === BEDROCK_DROWNED_TGA);

  const supersededGuiImages = new Set<string>();
  const incompatibleUiImages = new Set<string>();
  const unsupportedMaterialMaps = new Map<string, string>();
  const layerAliasWarning = 'The active texture_set selects another color';
  const excludeImplicit = layerImages?.excludeImplicit ?? new Map<string, 'both'>();
  const javaPaintings = new Map<string, { sourcePath: string; bytes: Uint8Array }>();
  let unpackedPaintingAtlas = false;
  const MAGMA_PBR_WARNING = 'Cannot align the magma cube PBR map to the shared target UV faces';
  const MUZZLE_WARNING = 'Flat cow model: only the front of the raised muzzle fits on the face';
  const pendingBedrockPbrGroups = new Map<string, PendingBedrockPbrGroup>();
  let bedrockWater: ReturnType<typeof planBedrockWater> | undefined;
  let ocean: ReturnType<typeof oceanAppearance>;
  interface ClaimedPbrEntry {
    face?: boolean;
    sharedColor?: boolean;
    unsupportedReason?: string;
    unsupportedEvidence?: ZeroConversionEvidence;
    unsupportedWarning?: boolean;
  }
  const claimedBedrockPbrFiles = new Map<string, ClaimedPbrEntry>();
  const claimedBedrockColorAliases = new Map<string, ClaimedPbrEntry>();
  const markPbrClaim = (
    claims: Map<string, ClaimedPbrEntry>,
    lowerRel: string,
    isUnsupportedSaddle: boolean,
  ) => {
    const prev = claims.get(lowerRel);
    if (isUnsupportedSaddle) {
      claims.set(lowerRel, {
        unsupportedReason: LEGACY_BEDROCK_SADDLE_WARNING,
        unsupportedEvidence: 'UNSUPPORTED_TARGET',
        unsupportedWarning: true,
      });
    } else if (!prev) {
      claims.set(lowerRel, {});
    }
  };

  if (direction === 'bedrock-to-java') {
    const bedrockActiveFiles = new Map<string, { sourcePath: string; relPath: string; bytes: Uint8Array }>();
    const bedrockReadableFiles = new Map<string, { sourcePath: string; relPath: string; bytes: Uint8Array }>();
    for (const p of filePaths) {
      if (!isSafePath(p) || p.includes('__MACOSX') || p.split('/').pop()?.startsWith('.') || !p.startsWith(packRoot)) continue;
      const rel = p.substring(packRoot.length);
      const lowerRel = rel.toLowerCase();
      if (options.enableFontConversion !== true && isFontAsset?.(rel)) continue;
      bedrockReadableFiles.set(lowerRel, { sourcePath: p, relPath: rel, bytes: sourceFiles[p] });
      if (skipModelAsset?.(rel) || isFoxTexturePath(rel, false) || INVALID_BE_SHIELD.test(rel)) continue;
      if (beds?.shadowed(rel)) continue;
      bedrockActiveFiles.set(lowerRel, { sourcePath: p, relPath: rel, bytes: sourceFiles[p] });
    }

    bedrockWater = planBedrockWater(bedrockActiveFiles, options.enablePbrConversion === true);
    if (targetJavaVersion.packFormat <= 3) ocean = oceanAppearance(bedrockActiveFiles, sourceBedrockId);

    const resolveBedrockTextureRef = (tsDir: string, ref: string) => {
      const clean = ref.trim().replace(/\\/g, '/').replace(/^\.\//, '').replace(/\.(png|tga)$/i, '');
      if (!clean) return null;
      const candidate = clean.startsWith('textures/') ? clean : `${tsDir}${clean}`;
      if (!isSafePath(`${candidate}.png`)) return null;
      const lowerCand = candidate.toLowerCase();
      const pngHit = bedrockReadableFiles.get(`${lowerCand}.png`);
      if (pngHit) return { ...pngHit, isTga: false };
      const tgaHit = bedrockReadableFiles.get(`${lowerCand}.tga`);
      if (tgaHit) return { ...tgaHit, isTga: true };
      return null;
    };

    const findAllBedrockTextureRefs = (tsDir: string, ref: string) => {
      const clean = ref.trim().replace(/\\/g, '/').replace(/^\.\//, '').replace(/\.(png|tga)$/i, '');
      if (!clean) return [];
      const candidate = clean.startsWith('textures/') ? clean : `${tsDir}${clean}`;
      if (!isSafePath(`${candidate}.png`)) return [];
      const lowerCand = candidate.toLowerCase();
      return [
        bedrockReadableFiles.get(`${lowerCand}.png`),
        bedrockReadableFiles.get(`${lowerCand}.tga`),
      ].filter((hit): hit is { sourcePath: string; relPath: string; bytes: Uint8Array } => Boolean(hit));
    };

    const isOwnedBedrockColorAlias = (relPath: string) => {
      if (skipModelAsset?.(relPath)) return false;
      const activeB2J = getActiveMappings().bedrock_to_java;
      const fallbackB2J = getFallbackMappings().bedrock_to_java;
      const colorNormPng = relPath.replace(/\.tga$/i, '.png').toLowerCase();
      const colorStem = colorNormPng.replace(/\.png$/i, '');
      return !(
        (referencePair && isBedrockPaintingColor(colorNormPng)) ||
        layerImages && (layerImages.references.has(colorNormPng) || bedrockAtlas?.bound.has(colorNormPng)) ||
        Object.hasOwn(activeB2J, colorNormPng) ||
        Object.hasOwn(fallbackB2J, colorNormPng) ||
        bedrockActiveFiles.has(`${colorStem}.texture_set.json`) ||
        bedrockActiveFiles.has(`${colorStem}.texture_set.json.json`)
      );
    };

    const readable = new Map<string, boolean>();
    for (const [lowerRel, entry] of bedrockActiveFiles.entries()) {
      if (lowerRel.endsWith('.json') && incompatibleUiSizing(lowerRel, entry.bytes)) {
        incompatibleUiImages.add(lowerRel.slice(0, -5) + '.png');
      }
      if (lowerRel.endsWith('.tga') && (lowerRel.startsWith('textures/ui/') ||
          lowerRel === 'textures/gui/icons.tga' || lowerRel === 'textures/gui/gui.tga')) {
        const pngPath = lowerRel.slice(0, -4) + '.png';
        const png = bedrockActiveFiles.get(pngPath);
        if (png) supersededGuiImages.add(decodePngToRgbaSync(png.bytes) ? lowerRel : pngPath);
      }
      if (!/\.texture_set\.json(?:\.json)?$/i.test(lowerRel)) continue;
      const baseBedrockTexturePath = entry.relPath.replace(/\.texture_set\.json(?:\.json)?$/i, '.png');
      const groupKey = baseBedrockTexturePath.toLowerCase();
      const absent = unavailableEntityRole(groupKey, undefined, targetJavaVersion.packFormat);
      if (absent) bedrockAtlas?.held.set(groupKey, absent);
      const lastSlash = entry.relPath.lastIndexOf('/');
      const tsDir = lastSlash !== -1 ? entry.relPath.slice(0, lastSlash + 1) : '';
      const parsedTs = parseTextureSetJson(strFromU8(entry.bytes));
      const baseStem = groupKey.slice(0, -4);
      const direct = bedrockActiveFiles.get(groupKey) ?? bedrockActiveFiles.get(baseStem + '.tga');
      const colorHit = parsedTs?.color ? resolveBedrockTextureRef(tsDir, parsedTs.color) : undefined;
      const normHit = parsedTs?.normal ? resolveBedrockTextureRef(tsDir, parsedTs.normal) : undefined;
      const hHit = parsedTs?.heightmap ? resolveBedrockTextureRef(tsDir, parsedTs.heightmap) : undefined;
      const merHit = parsedTs?.mer ? resolveBedrockTextureRef(tsDir, parsedTs.mer) : undefined;
      const conflict = typeof parsedTs?.conflictingMer === 'string' ? parsedTs.conflictingMer : undefined;
      // A layer may replace a single channel referenced by a base definition.
      const materialPath = /^textures\/(?:blocks?|items?|entity|particle)\//.test(groupKey);
      const layerScope = layerImages && materialPath;
      const channels = [colorHit, normHit, hHit, merHit, conflict && resolveBedrockTextureRef(tsDir, conflict)];
      if (layerScope && channels.some(hit => hit && (overlaySources?.has(hit.sourcePath) ||
          layerImages.excludeImplicit.has(hit.relPath.toLowerCase().replace(/\.tga$/, '.png'))))) {
        layerImages.materials.add(groupKey);
      }
      const slot = bedrockAtlas?.bound.get(groupKey);
      const blockFace = slot?.face;
      // A declared sheep or trident color must reach the same renderer path
      // whether it came from a root texture_set or a selected subpack.
      const modelSet = indexedSheet && options.enableModelConversion &&
        /^textures\/entity\/(?:sheep\/sheep|trident(?:_riptide)?)\.png$/.test(groupKey);
      // The two inputs to the snow composite must both honor explicit
      // colors, even when the root also supplies a same-stem PNG.
      const snowSet = groupKey === SNOW_SIDE || (groupKey === 'textures/blocks/dirt.png' &&
        bedrockActiveFiles.has('textures/blocks/grass_side_snowed.texture_set.json'));
      // A declared constant competes with the same direct image in the
      // root as in an overlay. Model layouts still require actual texels.
      const directUniform = materialPath && direct && parsedTs?.colorUniform;
      const layerMaterial = (modelSet || snowSet || directUniform || layerScope && layerImages.materials.has(groupKey)) &&
        !blockFace && !bedrockWater?.bindings.has(groupKey) && !bedrockAtlas?.held.has(groupKey) &&
        !bedrockAtlas?.hidden.has(groupKey);
      // An explicit set owns all channel choices. A suffix alone cannot add
      // a map to it, or replace a missing reference with an unrelated one.
      if (layerMaterial) {
        excludeImplicit.set(groupKey, 'both');
        for (const file of [entry, ...channels]) {
          if (file) layerOriginals.set(overlaySources?.get(file.sourcePath) ?? file.sourcePath, file.bytes);
        }
      }
      // A direct file is a fallback only. A broken reference must not attach
      // the selected maps to that fallback. A valid alias supplies the color
      // even if the user disabled normal/specular conversion.
      const actor = groupKey.startsWith('textures/entity/');
      const unreadable = layerMaterial && !oldLayer && channels.some(hit => {
        if (!hit) return false;
        if (!readable.has(hit.sourcePath)) readable.set(hit.sourcePath, !!decodeImageToRgbaSync(hit.bytes));
        return !readable.get(hit.sourcePath);
      });
      const badHeight = (parsedTs?.heightmap || parsedTs?.heightmapUniform !== undefined) &&
        (parsedTs?.normal || /^textures\/(?:items?|entity)\//.test(groupKey));
      const missing = (!colorHit && !parsedTs?.colorUniform) || (parsedTs?.normal && !normHit) ||
        (parsedTs?.heightmap && !hHit) || (parsedTs?.mer && !merHit);
      const invalidSet = layerMaterial && (oldLayer ? 'Texture sets require Bedrock 1.16.100 or later'
        : !parsedTs?.color && !parsedTs?.colorUniform ? 'Invalid texture_set. Expected a color image or four color channels'
        : parsedTs.conflictingMer ? 'Invalid texture_set. MER and MERS cannot both be active'
        : unreadable ? 'Unreadable texture_set reference. No maps attached to the fallback'
        : badHeight ? 'Unsupported texture_set heightmap for this object or normal map'
        : parsedTs?.colorUniform && classifyBedrockDialPath(groupKey) ? 'A constant color cannot supply clock or compass frames. Kept the dial input'
        : actor && parsedTs?.colorUniform ? 'Uniform actor color has no verified UV layout. Kept the fallback image'
        : missing && directUniform && !layerScope ? 'Missing texture_set channel. No maps attached to the fallback'
        : missing ? 'Unmapped PBR texture_set reference. Missing subpack color or channel. No maps attached to the fallback'
        : undefined);
      if (invalidSet) bedrockAtlas?.held.set(lowerRel, invalidSet);
      const replacesColor = layerMaterial && !invalidSet && (parsedTs?.colorUniform ||
        colorHit && colorHit.relPath.toLowerCase().replace(/\.tga$/, '.png') !== groupKey);
      // Multi-output actors (e.g. sheep) and padded sheets (zombies) are
      // consumed before the PBR pass. Feed their regular UV converter the
      // resolved color while keeping physical files available to other sets.
      const routed = actor && replacesColor && colorHit && !referenceFor?.(groupKey)?.blocked &&
        !scenes.has(entry.relPath) && !isFoxTexturePath(groupKey, false) && groupKey !== PAINTING_ATLAS;
      if (routed && colorHit) {
        const rolePath = direct?.sourcePath ?? packRoot + baseBedrockTexturePath;
        if (direct) replacedColors.push([direct.sourcePath, direct.bytes, layerAliasWarning]);
        else extraColors.add(rolePath);
        sourceFiles[rolePath] = colorHit.isTga && /\.png$/i.test(rolePath) ? convertTgaToPng(colorHit.bytes)! : colorHit.bytes;
        layerColors.set(rolePath, colorHit.sourcePath);
        const alias = colorHit.relPath.toLowerCase();
        if (isOwnedBedrockColorAlias(alias) && !referenceFor?.(alias)) claimedBedrockColorAliases.set(alias, { face: true });
      } else if (direct && replacesColor && !actor) {
        // The selected color overrides both formats of the same fallback.
        unsupportedMaterialMaps.set(groupKey, layerAliasWarning);
        unsupportedMaterialMaps.set(baseStem + '.tga', layerAliasWarning);
      }
      const hasDirectColor = !!routed || !!direct && !replacesColor;

      if (bedrockAtlas && blockFace && parsedTs?.color && !hasDirectColor && !colorHit) {
        bedrockAtlas.held.set(groupKey, 'Missing atlas color. No material substituted');
      }
      if (command18 && blockFace && !hasDirectColor && colorHit && bedrockAtlas) {
        if ([slot, ...(slot.peers ?? [])].some(f => command18('assets/minecraft/' + f.canonical)) &&
            !validCommandFace(colorHit.bytes)) {
          bedrockAtlas.held.set(groupKey, 'Invalid Java 1.8 command block color. Expected square frames');
        }
      }
      const heldMaterial = bedrockAtlas?.held.get(groupKey) ?? bedrockAtlas?.held.get(lowerRel);
      // An unsupported material can still share images with an active one.
      // Exclude only its dedicated aliases from standalone output.
      const sheet = referenceFor?.(baseBedrockTexturePath, true);
      const weather = WEATHER.test(groupKey);
      const scene = scenes.get(entry.relPath);
      const sceneHold = scene && 'hold' in scene ? scene.hold : undefined;
      const ignoreAliases = !!heldMaterial || !!sceneHold || weather || !!sheet?.model && !sheet.custom && (!!sheet.blocked || !options.enablePbrConversion);
      const materialWarning = heldMaterial || sceneHold || (weather ? WEATHER_WARNING : sheet?.blocked ? sheet.blocked
        : ignoreAliases ? 'Model texture_set alias requires PBR conversion (Beta)'
        : referencePair && groupKey === PAINTING_ATLAS ? PAINTING_MAP_WARNING
        : /^textures\/(?:ui|gui)\//.test(lowerRel) ? 'No LabPBR target for Bedrock UI materials' : undefined);
      if (materialWarning) {
        if (options.enablePbrConversion && !weather && !sceneHold && !heldMaterial) {
          recordClassifiedSkip(entry.sourcePath, materialWarning, 'UNSUPPORTED_TARGET', true);
        }
        for (const ref of [ignoreAliases && !routed && parsedTs?.color, parsedTs?.mer, parsedTs?.normal, parsedTs?.heightmap, invalidSet && conflict]) {
          if (!ref || (!ignoreAliases && ref === parsedTs?.color)) continue;
          for (const hit of findAllBedrockTextureRefs(tsDir, ref)) {
            const rel = hit.relPath.toLowerCase();
            if (heldMaterial ? bedrockAtlas?.bound.has(rel.replace(/\.tga$/, '.png')) :
                ignoreAliases && /^textures\/(?:blocks?|items?)\//.test(rel)) continue;
            if (!isOwnedBedrockColorAlias(rel) || referenceFor?.(rel) ||
                getBedrockToModernJavaGuiPath(rel, targetJavaVersion.packFormat) ||
                getBedrockGuiSheetTarget(rel, targetJavaVersion.packFormat) ||
                getBedrockContainerToModernJavaPaths(rel, targetJavaVersion.packFormat).length) continue;
            const base = classifyBedrockPbrPath(rel)?.baseBedrockTexturePath;
            if (!invalidSet && base && (bedrockActiveFiles.has(base) || bedrockActiveFiles.has(base.slice(0, -4) + '.tga'))) continue;
            if (heldMaterial) bedrockAtlas?.held.set(rel, heldMaterial);
            else unsupportedMaterialMaps.set(rel, materialWarning);
          }
        }
        continue;
      }
      const group: PendingBedrockPbrGroup = pendingBedrockPbrGroups.get(groupKey) || { baseBedrockTexturePath };
      const isUnsupportedSaddleGroup = vanillaPair && options.enableModelConversion === true && isUnsupportedSaddlePath(baseBedrockTexturePath, false);
      const recordExtraUnsupported = (sourcePath: string) => {
        if (!group.extraUnsupportedFiles) group.extraUnsupportedFiles = [];
        if (!group.extraUnsupportedFiles.includes(sourcePath)) {
          group.extraUnsupportedFiles.push(sourcePath);
        }
      };
      group.textureSetSourcePath = entry.sourcePath;
      if (parsedTs) {
        group.parsedTs = parsedTs;
        if (parsedTs.color) {
          if (hasDirectColor && !routed && colorHit?.relPath.toLowerCase().replace(/\.tga$/, '.png') !== groupKey) {
            group.conflictingColor = true;
          }
          if (blockFace && bedrockAtlas) {
            for (const hit of findAllBedrockTextureRefs(tsDir, parsedTs.color)) {
              const key = hit.relPath.toLowerCase();
              if (key.replace(/\.tga$/, '.png') === groupKey || (!hasDirectColor && hit.sourcePath === colorHit?.sourcePath)) continue;
              if (!bedrockAtlas.bound.has(key.replace(/\.tga$/, '.png')) && isOwnedBedrockColorAlias(key)) {
                bedrockAtlas.held.set(key, 'Inactive or conflicting atlas color. Preserved outside the Java textures');
              }
            }
          }
          if (colorHit && !hasDirectColor && colorHit.relPath.replace(/\.(png|tga)$/i, '').toLowerCase() !== baseStem) {
            group.colorAliasFile = { sourcePath: colorHit.sourcePath, relPath: colorHit.relPath, bytes: colorHit.bytes };
            const lower = colorHit.relPath.toLowerCase();
            if (isOwnedBedrockColorAlias(lower) && !(blockFace && bedrockAtlas?.bound.has(lower.replace(/\.tga$/, '.png')))) {
              group.colorAliasOwned = true;
              markPbrClaim(claimedBedrockColorAliases, lower, isUnsupportedSaddleGroup);
              if (blockFace || layerMaterial) claimedBedrockColorAliases.get(lower)!.face = true;
            }
          }
          if (isUnsupportedSaddleGroup) {
            for (const aliasHit of findAllBedrockTextureRefs(tsDir, parsedTs.color)) {
              if (aliasHit.relPath.replace(/\.(png|tga)$/i, '').toLowerCase() === baseStem) continue;
              if (!isOwnedBedrockColorAlias(aliasHit.relPath)) continue;
              markPbrClaim(claimedBedrockColorAliases, aliasHit.relPath.toLowerCase(), true);
              if (aliasHit.sourcePath !== group.colorAliasFile?.sourcePath || !group.colorAliasOwned) {
                recordExtraUnsupported(aliasHit.sourcePath);
              }
            }
          }
        } else if (parsedTs.colorUniform) {
          group.colorUniform = parsedTs.colorUniform;
          group.boundUniform = !!layerMaterial;
        }

        if (parsedTs.mer) {
          if (merHit) {
            group.merFile = {
              sourcePath: merHit.sourcePath,
              bytes: merHit.bytes,
              isTga: merHit.isTga,
              priority: 2,
              hasSubsurface: Boolean(parsedTs.hasSubsurface)
            };
            const merLower = merHit.relPath.toLowerCase();
            if (bedrockActiveFiles.has(merLower)) {
              markPbrClaim(claimedBedrockPbrFiles, merLower, isUnsupportedSaddleGroup);
            }
          }
          if (isUnsupportedSaddleGroup) {
            for (const extraHit of findAllBedrockTextureRefs(tsDir, parsedTs.mer)) {
              const extraLower = extraHit.relPath.toLowerCase();
              if (bedrockActiveFiles.has(extraLower)) {
                markPbrClaim(claimedBedrockPbrFiles, extraLower, true);
              }
              if (extraHit.sourcePath !== merHit?.sourcePath) {
                recordExtraUnsupported(extraHit.sourcePath);
              }
            }
          }
        } else if (parsedTs.merUniform) {
          group.merUniform = { values: parsedTs.merUniform, hasSubsurface: Boolean(parsedTs.hasSubsurface) };
        }

        if (parsedTs.normal) {
          if (normHit) {
            group.normalFile = { sourcePath: normHit.sourcePath, bytes: normHit.bytes, isTga: normHit.isTga, priority: 2 };
            const normLower = normHit.relPath.toLowerCase();
            if (bedrockActiveFiles.has(normLower)) {
              markPbrClaim(claimedBedrockPbrFiles, normLower, isUnsupportedSaddleGroup);
            }
          }
          if (isUnsupportedSaddleGroup) {
            for (const extraHit of findAllBedrockTextureRefs(tsDir, parsedTs.normal)) {
              const extraLower = extraHit.relPath.toLowerCase();
              if (bedrockActiveFiles.has(extraLower)) {
                markPbrClaim(claimedBedrockPbrFiles, extraLower, true);
              }
              if (extraHit.sourcePath !== normHit?.sourcePath) {
                recordExtraUnsupported(extraHit.sourcePath);
              }
            }
          }
        }
        if (parsedTs.heightmap) {
          if (hHit) {
            group.heightmapFile = { sourcePath: hHit.sourcePath, bytes: hHit.bytes, isTga: hHit.isTga, priority: 2 };
            const hLower = hHit.relPath.toLowerCase();
            if (bedrockActiveFiles.has(hLower)) {
              markPbrClaim(claimedBedrockPbrFiles, hLower, isUnsupportedSaddleGroup);
            }
          }
          if (isUnsupportedSaddleGroup) {
            for (const extraHit of findAllBedrockTextureRefs(tsDir, parsedTs.heightmap)) {
              const extraLower = extraHit.relPath.toLowerCase();
              if (bedrockActiveFiles.has(extraLower)) {
                markPbrClaim(claimedBedrockPbrFiles, extraLower, true);
              }
              if (extraHit.sourcePath !== hHit?.sourcePath) {
                recordExtraUnsupported(extraHit.sourcePath);
              }
            }
          }
        }
      }
      if (options.enablePbrConversion || (layerMaterial && group.colorUniform)) {
        pendingBedrockPbrGroups.set(groupKey, group);
      } else if (group.colorAliasFile && (blockFace || layerMaterial)) {
        // The color is still required if the player disables material conversion.
        const { colorAliasFile, colorAliasOwned } = group;
        pendingBedrockPbrGroups.set(groupKey, { baseBedrockTexturePath, colorAliasFile, colorAliasOwned });
      }
    }
    if (extraColors.size) filePaths = filePaths.concat([...extraColors]).sort();
    // Some states cache an unsaddled or untamed base for comparison.
    if (layerColors.size) referenceFor = readReferences();
    // A PBR reference may read a diffuse image without owning its direct output.
    for (const [rel, claim] of claimedBedrockPbrFiles) {
      claim.sharedColor = !classifyBedrockPbrPath(rel) && (!isOwnedBedrockColorAlias(rel) || !!referenceFor?.(rel));
    }
  }
  const javaOutputPngDims = new Map<string, { width: number; height: number }>();
  const pendingJavaFlipbooks: Array<{ sourcePath: string; javaPngPath: string; entry: FlipbookEntry; warning?: string }> = [];
  const writtenJavaMcmetas = new Map<string, string>();
  const pendingBedrockHotbarParts = new Map<string, GuiImage>();
  const pendingJavaSkyFiles = new Map<string, { sourcePath: string; bytes: Uint8Array }>();
  const pendingBedrockCubemap = new Map<number, { sourcePath: string; bytes: Uint8Array; isTga: boolean }>();
  const pendingJavaContainers = new Map<string, { sourcePath: string; bytes: Uint8Array }>();
  const pendingBedrockContainerUi = new Map<string, { sourcePath: string; bytes: Uint8Array; isTga: boolean; emittedAsModernSprite?: boolean }>();
  const pendingGuiSheets = new Map<string, { base?: GuiSource; parts: GuiPart[] }>();
  const guiSheet = (out: string) => {
    if (!pendingGuiSheets.has(out)) pendingGuiSheets.set(out, { parts: [] });
    return pendingGuiSheets.get(out)!;
  };
  const sheetPath = (name: string) => `assets/minecraft/textures/gui/${name}.png`;
  const pendingBedrockLegacyGuiSheets: Array<GuiImage & { relativePath: string }> = [];
  const skipGui = (path: string, reason: string) => recordClassifiedSkip(path, reason, 'UNSUPPORTED_TARGET', true);
  let pendingJavaGrassSide: { sourcePath: string; bytes: Uint8Array } | null = null;
  let pendingJavaGrassSideOverlay: { sourcePath: string; bytes: Uint8Array } | null = null;
  const pendingJavaDialFrames = new Map<DialItemKind, Map<number, { sourcePath: string; bytes: Uint8Array }>>();
  const pendingJavaDialStrips = new Map<DialItemKind, { sourcePath: string; bytes: Uint8Array }>();
  const pendingBedrockDialAtlases = new Map<DialItemKind, { sourcePath: string; bytes: Uint8Array; isTga: boolean; priority: number }>();
  const pendingBedrockDialIcons: Array<{ kind: DialItemKind; sourcePath: string }> = [];
  const pendingBedrockModels: Array<{ sourcePath: string; relativePath: string; rawText: string }> = [];
  const pendingJavaModels: Array<{ sourcePath: string; relativePath: string; rawText: string }> = [];
  const lowPriorityFallbackTargets = new Set<string>();
  const tgaWrittenTargets = new Set<string>();
  const targetFileWinners = new Map<string, string>();
  const targetFileDetails = new Map<string, ConversionResult>();
  // Only a committed vanilla crop/pad changes the input height. Custom models keep the color layout.
  const originalZombieHeights = new Map<string, number>();
  const originalConduitSizes = new Map<string, { width: number; height: number }>();
  const writtenColorLayout = (target: string, changeHeight = false) => {
    const file = targetFiles[target];
    if (!Array.isArray(file) || !(file[0] instanceof Uint8Array)) return null;
    // Read our emitted TGA header without decoding the entire sheet again for each map.
    const data = file[0];
    const dims = target.endsWith('.tga') && data.length >= 18
      ? { width: data[12] | (data[13] << 8), height: data[14] | (data[15] << 8) }
      : getPngDimensions(data);
    if (!dims) return null;
    const winner = targetFileWinners.get(target);
    const sourceHeight = changeHeight ? (dims.height === dims.width ? dims.width / 2 : dims.width)
      : winner ? originalZombieHeights.get(winner) : undefined;
    return { width: dims.width, height: dims.height, sourceHeight: sourceHeight ?? dims.height };
  };
  let pendingPackIcon: { path: string; iconName: string; content: Uint8Array; isRoot: boolean } | null = null;
  let pendingSameEditionMetadata: {
    path: string;
    outputPath: string;
    bytes: Uint8Array;
    warning: boolean;
    reason?: string;
  } | null = null;

  const demoteReplacedDetail = (outPath: string, replacementSource: string) => {
    const prevDetail = targetFileDetails.get(outPath);
    if (prevDetail && prevDetail.status === 'converted') {
      prevDetail.status = 'skipped';
      prevDetail.warning = true;
      prevDetail.reason = `Output path collision with ${reportSource(replacementSource)} (replaced)`;
      report.skippedCount++;
    }
  };

  const writeSlicedOutputs = (
    sourcePath: string,
    files: Record<string, Uint8Array>,
    mcmetas?: Record<string, string>,
    overwrite = false
  ) => {
    for (const [outPath, outData] of Object.entries(files)) {
      if (!isSafePath(outPath)) continue;
      if (!overwrite && targetFiles[outPath]) continue;
      const alreadyWritten = Boolean(targetFiles[outPath]);
      if (alreadyWritten) {
        demoteReplacedDetail(outPath, sourcePath);
      }
      targetFiles[outPath] = [outData, { level: getFileCompressionLevel(outPath) }];
      targetFileWinners.set(outPath, sourcePath);
      if (!overwrite) {
        lowPriorityFallbackTargets.add(outPath);
      } else {
        lowPriorityFallbackTargets.delete(outPath);
      }
      allTargetTextures.add(outPath);
      if (!alreadyWritten) report.convertedCount++;
      const detail: ConversionResult = { filename: sourcePath, status: 'converted', outputPath: outPath };
      report.details.push(detail);
      targetFileDetails.set(outPath, detail);
      const mcmeta = mcmetas?.[`${outPath}.mcmeta`];
      if (mcmeta && (overwrite || !targetFiles[`${outPath}.mcmeta`])) {
        const mcmetaWritten = Boolean(targetFiles[`${outPath}.mcmeta`]);
        if (mcmetaWritten) {
          demoteReplacedDetail(`${outPath}.mcmeta`, sourcePath);
        }
        targetFiles[`${outPath}.mcmeta`] = [strToU8(mcmeta), { level: getFileCompressionLevel(`${outPath}.mcmeta`) }];
        if (!mcmetaWritten) report.convertedCount++;
        const mcmetaDetail: ConversionResult = { filename: sourcePath, status: 'converted', outputPath: `${outPath}.mcmeta` };
        report.details.push(mcmetaDetail);
        targetFileDetails.set(`${outPath}.mcmeta`, mcmetaDetail);
      }
    }
  };

  const writeBedrockContainerSprites = (
    sourcePath: string,
    isTga: boolean,
    bytes: Uint8Array,
    jPaths: string[],
    suppressCorruptSkip: boolean
  ): boolean => {
    const pngBytes = convertTgaToPng(bytes);
    if (pngBytes && getPngDimensions(pngBytes)) {
      let wroteAny = false;
      for (const jp of jPaths) {
        const formattedJp = formatTargetJavaPath(jp);
        const replacingTga = !isTga && tgaWrittenTargets.has(formattedJp);
        if (isSafePath(formattedJp) && isValidJavaAssetPath(formattedJp) && (!targetFiles[formattedJp] || replacingTga)) {
          if (replacingTga) {
            demoteReplacedDetail(formattedJp, sourcePath);
          }
          const outBytes =
            targetJavaVersion.packFormat >= 18 && targetJavaVersion.packFormat < 46
              ? padInset1pxIfLegacySlotSprite(formattedJp, pngBytes)
              : pngBytes;
          targetFiles[formattedJp] = [outBytes, { level: getFileCompressionLevel(formattedJp) }];
          targetFileWinners.set(formattedJp, sourcePath);
          allTargetTextures.add(formattedJp);
          if (isTga) tgaWrittenTargets.add(formattedJp);
          else tgaWrittenTargets.delete(formattedJp);
          if (!replacingTga) report.convertedCount++;
          const detail: ConversionResult = { filename: sourcePath, status: 'converted', outputPath: formattedJp };
          report.details.push(detail);
          targetFileDetails.set(formattedJp, detail);
          wroteAny = true;
        }
      }
      if (isTga && !wroteAny) {
        report.skippedCount++;
        report.details.push({ filename: sourcePath, status: 'skipped', reason: 'PNG equivalent already present' });
      }
      return true;
    }
    if (!suppressCorruptSkip) {
      report.skippedCount++;
      report.details.push({ filename: sourcePath, status: 'skipped', reason: 'Invalid or corrupt UI image' });
    }
    return false;
  };

  let snowSource: Uint8Array | undefined;

  const keepSourceForSky =
    direction === 'java-to-bedrock' &&
    filePaths.some(
      (p) => p.startsWith(packRoot) && isJavaOverworldSkyPath(p.substring(packRoot.length)) && p.toLowerCase().endsWith('.properties')
    );
  let sourcePackMcmetaPath: string | null = null;
  let sourceManifestPath: string | null = null;

  const guiSpriteWinningSourceBases = new Map<string, string>();
  const guiSpriteTarget = (color: string) => {
    const migrated = migrateJavaGuiSpritePath(color, targetJavaVersion.packFormat);
    return changingJavaVersion && migrated?.startsWith('assets/minecraft/textures/gui/sprites/container/') &&
      targetJavaVersion.packFormat >= 18 ? migrateJavaContainerSlotPath(migrated, targetJavaVersion.packFormat) : migrated;
  };
  if (direction === 'java-to-java') {
    for (const p of filePaths) {
      if (!p.startsWith(packRoot)) continue;
      const rel = p.substring(packRoot.length);
      if (!rel.startsWith('assets/minecraft/textures/gui/sprites/') || !rel.endsWith('.png')) continue;
      if (changingJavaVersion && guiSpriteColor(rel) !== rel) continue;
      const migrated = guiSpriteTarget(rel);
      if (migrated === null) continue;
      if (migrated === rel || !guiSpriteWinningSourceBases.has(migrated)) {
        guiSpriteWinningSourceBases.set(migrated, rel);
      }
    }
  }

  // An original OGG must win before either fallback can claim its output.
  if (options.enableAudioReencode) {
    const fallback = /\.(?:mp3|wav)$/i;
    filePaths.sort((a, b) => Number(fallback.test(a)) - Number(fallback.test(b)));
  }

  // Generated faces and virtual colors share inputs. Held files were processed above.
  let processedCount = command || direction === 'bedrock-to-java'
    ? report.totalFiles - filePaths.length + (command?.extra.size ?? 0) + extraColors.size : 0;
  let lastProgressTime = performance.now();

  for (const path of filePaths) {
    if (!command?.extra.has(path) && !extraColors.has(path)) processedCount++;
    const now = performance.now();
    if (now - lastProgressTime > 50 || path === filePaths[filePaths.length - 1]) {
      onProgress?.(processedCount, report.totalFiles);
      lastProgressTime = now;
    }

    const content = sourceFiles[path];
    if (!keepSourceForSky) {
      delete sourceFiles[path];
    }
    if (!path.startsWith(packRoot)) {
      report.skippedCount++;
      report.details.push({ filename: path, status: 'skipped', reason: 'Outside of pack root directory' });
      continue;
    }

    let relativePath = path.substring(packRoot.length);
    if (/^pack(?:_icon)?\.(?:(?:png|jpg|jpeg|tga|webp)\.[^/]+|jpg|jpeg|webp)$/i.test(relativePath)) {
      holdInvalidImage(path, content, 'Nonstandard or double extension is not a valid pack icon name');
      continue;
    }
    const guiSkip = javaGui?.skips.get(relativePath);
    if (guiSkip) {
      skipGui(path, guiSkip);
      continue;
    }
    if (javaGui?.consumed.has(relativePath)) continue;
    const guiMaps = javaGui?.maps.get(relativePath);
    relativePath = javaGui?.aliases.get(relativePath) ?? relativePath;

    // Resolve the winning color before processing its animations or LabPBR
    // maps. The file index remains available after earlier bytes are released.
    const spriteBase = (javaSprites || toBedrock && equipment?.aliases.size) && relativePath.replace(/(?:_[ns])?\.png(?:\.mcmeta)?$/, '.png');
    const spriteRole = spriteBase && (javaSprites?.aliases.get(spriteBase) ?? equipment?.aliases.get(spriteBase));
    const customIcon = (customTridentIcon(relativePath) && javaReferences?.referenced.has('assets/minecraft/textures/items/trident.png')) ||
      (spriteBase === 'assets/minecraft/textures/items/trident.png' && !!spriteRole);
    const unavailable = (crossEdition || changingJavaVersion) && !customIcon &&
      unavailableEntityRole(relativePath, fromJava ? sourcePackFormat : undefined, toBedrock ? undefined : targetJavaVersion.packFormat);
    if (unavailable) {
      holdOriginal(path, content, unavailable);
      continue;
    }
    const mob = sameEditionMobs?.get(relativePath);
    if (mob?.skip) {
      const detail = recordClassifiedSkip(path, mob.skip, 'UNSUPPORTED_TARGET', true);
      if (mob.archive) heldOriginals.push([content, detail, relativePath.replace(/^assets\/minecraft\/textures\/entity\//, '')]);
      continue;
    }
    if (spriteRole) {
      relativePath = spriteRole.slice(0, -4) + relativePath.slice(spriteBase.length - 4);
    } else if (spriteBase && javaSprites?.hidden.has(spriteBase)) {
      recordTrackedSkip(path, 'Java item or block selects a different model texture', 'UNSUPPORTED_TARGET', true);
      continue;
    }
    if (javaSourcePaths && !mob && !spriteRole && !customIcon) {
      // Up to 1.21.2 these UI placeholders live in item/. Resolve them
      // before ordinary item/PBR handling can emit an orphan texture set.
      const slot = javaSlotItem(relativePath);
      if (slot?.legacyItem && !javaReferences?.referenced.has(slot.legacyItem)) {
        const color = slot.legacyItem;
        if (toBedrock && options.enableGuiConversion) {
          const out = slot.bedrockPath;
          if (!out || !bedrockGuiAvailable(out, targetBedrockVersion.minEngineVersion)) {
            skipGui(path, 'No separate slot image in target Bedrock. A shared UI overlay cannot be inferred');
          } else if (relativePath !== color) {
            skipGui(path, 'No Bedrock UI material or animation target for the slot');
          } else if (targetFiles[out]) {
            skipGui(path, 'Output collision with an explicit GUI slot');
          } else {
            writeSlicedOutputs(path, { [out]: content });
          }
          continue;
        }
        if (changingJavaVersion && targetJavaVersion.packFormat >= 46) {
          const dest = migrateJavaContainerSlotPath(color, targetJavaVersion.packFormat);
          if (javaSourcePaths.has(packRoot + dest) || !javaSourcePaths.has(packRoot + color)) {
            skipGui(path, 'Missing or superseded legacy slot color. Kept the target sprite and its companions');
            continue;
          }
          relativePath = dest.slice(0, -4) + relativePath.slice(color.length - 4);
        }
      }
      const waterSource = /^assets\/minecraft\/textures\/(blocks?)\/(water_(?:flow|still|overlay))(?:_[ns])?\.png(?:\.mcmeta)?$/.exec(relativePath);
      if (waterSource && (waterSource[2] !== 'water_overlay' || javaOcean)) {
        const versionFolder = sourcePackFormat <= 3 ? 'blocks' : 'block';
        const preferred = `${packRoot}assets/minecraft/textures/${versionFolder}/${waterSource[2]}.png`;
        const color = relativePath.replace(/(?:_[ns])?\.png(?:\.mcmeta)?$/, '.png');
        if (!javaSourcePaths.has(packRoot + color) || (waterSource[1] !== versionFolder && javaSourcePaths.has(preferred))) {
          recordTrackedSkip(path, 'No matching water color in the selected Java folder', 'UNSUPPORTED_TARGET', true);
          continue;
        }
      }
      let primary = javaTextureForFormat(relativePath, sourcePackFormat, sourceJavaVersion?.id);
      if (/^assets\/minecraft\/textures\/(?:blocks?|items?)\/[^/]+\.png(?:\.mcmeta)?$/.test(primary)) {
        primary = sourcePackFormat < 4
          ? downgradeLegacyPath(primary, sourcePackFormat)
          : normalizeLegacyPath(primary, sourcePackFormat, sourceJavaVersion?.id);
      }
      if (javaLeatherIcons && /\/items?\/leather_/i.test(relativePath)) {
        const icon = relativePath.toLowerCase().replace('/items/', '/item/').replace(/\.tga$/, '.png');
        if (isJavaLeatherIcon(icon.replace(/_[ns]\.png$/, '.png'))) primary = icon;
      }
      if (primary !== relativePath && !skipModelAsset?.(relativePath)) {
        const color = primary.replace(/(?:_[ns])?\.png(?:\.mcmeta)?$/, '.png');
        if (javaSourcePaths.has(packRoot + color) || javaSourcePaths.has(packRoot + primary) ||
            equipment?.blocked.has(color.slice(0, -4))) {
          recordTrackedSkip(path, 'Output path collision. Primary Java texture for this version is already present', 'UNSUPPORTED_TARGET', true);
          continue;
        }
      }
    }

    if (direction === 'bedrock-to-java') {
      if (supersededGuiImages.has(relativePath.toLowerCase())) {
        skipGui(path, 'GUI PNG/TGA collision. Kept the valid PNG or the TGA fallback');
        continue;
      }
      if (incompatibleUiImages.has(relativePath.toLowerCase().replace(/\.tga$/, '.png'))) {
        skipGui(path, 'Custom UI scaling cannot be used for a fixed Java GUI region');
        continue;
      }
      if (/^(?:ui\/.*|textures\/(?:ui|gui)\/.*)\.json$/i.test(relativePath) &&
          !/\.texture_set\.json(?:\.json)?$/i.test(relativePath)) {
        skipGui(path, 'Bedrock UI JSON layout, bindings and scaling cannot be applied to Java screens');
        continue;
      }
    }

    if (crossEdition && WEATHER.test(relativePath)) {
      holdOriginal(path, content, WEATHER_WARNING);
      continue;
    }
    const scene = scenes.get(relativePath);
    if (scene) {
      if ('hold' in scene) holdOriginal(path, content, scene.hold);
      else if ('mergedInto' in scene) {
        report.details.push({ filename: path, status: 'converted', outputPath: scene.mergedInto, reason: 'Merged into a shared sheet' });
      } else {
        writeSlicedOutputs(path, scene.files, undefined, true);
        if (scene.warning) {
          const detail = targetFileDetails.get(Object.keys(scene.files)[0])!;
          detail.warning = true;
          detail.reason = scene.warning;
          if (scene.keep) heldOriginals.push([content, detail]);
        }
      }
      continue;
    }
    if (beds?.shadowed(relativePath)) {
      recordTrackedSkip(path, 'Bed color collision. Kept the name referenced by the source edition and its material maps', 'UNSUPPORTED_TARGET', true);
      continue;
    }
    const sound = soundChanges.get(relativePath);
    if (sound?.skip) {
      recordClassifiedSkip(path, sound.skip, 'UNSUPPORTED_TARGET', true);
      continue;
    }
    const fontAsset = isFontAsset?.(relativePath);
    if (fontAsset && options.enableFontConversion !== true) {
      recordClassifiedSkip(path, 'Font conversion is disabled (Beta)', 'UNSUPPORTED_TARGET', true);
      continue;
    }

    if (direction === 'java-to-bedrock') {
      // Upgrade legacy Java source to modern layout so Bedrock mappings can resolve.
      // Never apply Java 1.13 reverse-renames on the Bedrock path (pack_format 4 is shared by 1.13 and 1.14).
      relativePath = normalizeLegacyPath(relativePath, sourcePackFormat === 4 ? 5 : sourcePackFormat);
    }

    // Resolve the source version before LabPBR classification, including the companions.
    if (toBedrock) {
      const shield = /^(assets\/minecraft\/textures\/entity\/(?:shield\/)?shield_base(?:_nopattern)?)((?:_[ns])?\.png)$/i.exec(relativePath);
      if (shield) {
        const expected = sourcePackFormat < 84 ? FLAT_SHIELD : PLAIN_SHIELD;
        if (shield[1].toLowerCase() !== expected) {
          recordTrackedSkip(path, 'Only the plain shield at ' + expected + '.png maps to Bedrock shield.png for this Java version', 'UNSUPPORTED_TARGET', true);
          continue;
        }
        relativePath = PLAIN_SHIELD + shield[2].toLowerCase();
      }
    } else if (direction === 'bedrock-to-java' && INVALID_BE_SHIELD.test(relativePath)) {
      recordTrackedSkip(path, 'Bedrock uses textures/entity/shield.png for the plain shield', 'UNSUPPORTED_TARGET', true);
      continue;
    }

    const atlasPath = relativePath.toLowerCase().replace(/\.tga$/, '.png');
    const atlasSlot = direction === 'bedrock-to-java' ? bedrockAtlas?.bound.get(atlasPath) : undefined;
    if (layerImages && /^textures\/blocks?\/(?:dirt|grass_side_snowed)\.png$/.test(atlasSlot?.canonical ?? atlasPath) &&
        !bedrockAtlas?.held.has(atlasPath) && !decodeImageToRgbaSync(content)) {
      holdOriginal(path, content, 'Unreadable dirt or snowy grass image. Not used for composition');
      continue;
    }
    if (changingBedrockVersion) {
      const base = classifyBedrockPbrPath(atlasPath)?.baseBedrockTexturePath ?? atlasPath;
      if (bedrockAtlas?.dropped.has(atlasPath) || (!bedrockAtlas?.custom.has(base) &&
          (unavailableSprite(base, targetBedrockVersion.id) && !unavailableSprite(base, bedrockSource?.schemaId) ||
            displayTextureFormat(base) && targetBedrockVersion.minEngineVersion[1] < 26))) {
        recordTrackedSkip(path, bedrockAtlas?.warnings.get(atlasPath) ?? displayVersionWarning, 'UNSUPPORTED_TARGET', true);
        continue;
      }
    }
    if (crossEdition && (atlasSlot || /_spear|dried_ghast_|_particle/i.test(relativePath))) {
      const color = toBedrock ? classifyJavaLabPbrPath(relativePath)?.baseJavaTexturePath
        : classifyBedrockPbrPath(relativePath)?.baseBedrockTexturePath;
      const base = color ?? relativePath.replace(/\.mcmeta$/, '');
      const role = (color && bedrockAtlas?.bound.get(color.toLowerCase())?.canonical) ?? atlasSlot?.canonical ?? base;
      if (unboundBlockParticle(role)) {
        holdOriginal(path, content, 'Block particle in an unbound folder. Kept outside the active atlas');
        continue;
      }
      const required = displayTextureFormat(role);
      if (required && !displaySupported(required)) {
        recordTrackedSkip(path, displayVersionWarning, 'UNSUPPORTED_TARGET', true);
        continue;
      }
      if (required && toBedrock && !color && !relativePath.endsWith('.mcmeta') &&
          (!relativePath.endsWith('.png') || !decodePngToRgbaSync(content))) {
        recordTrackedSkip(path, 'Invalid Java item or block PNG', 'FORMAT_OR_DECODE_FAILED', true);
        continue;
      }
    }
    const foxAsset = crossEdition && isFoxTexturePath(relativePath, toBedrock);
    if (crossEdition && !options.enableModelConversion && isAdultDrownedTexturePath(relativePath, toBedrock)) {
      recordTrackedSkip(path, '3D Model conversion is disabled (Beta); adult drowned texture was skipped', 'UNSUPPORTED_TARGET', true);
      continue;
    }
    if (skipModelAsset?.(relativePath) || (foxAsset && !options.enableModelConversion)) {
      recordTrackedSkip(path, '3D Model conversion is disabled (Beta)', 'UNSUPPORTED_TARGET');
      continue;
    }

    if (holdBedrockMaterials && classifyJavaLabPbrPath(relativePath.replace(/\.mcmeta$/i, ''))) {
      holdOriginal(path, content, 'Texture sets require Bedrock 1.16.100 or later');
      continue;
    }

    if (toBedrock && equipment?.definitions.has(relativePath)) {
      recordClassifiedSkip(path, 'Java equipment definitions are not Bedrock geometry. Check the worn layers separately',
        'UNSUPPORTED_TARGET', equipment.definitions.get(relativePath));
      continue;
    }
    const customLayer = toBedrock && !spriteRole && equipment?.blocked.size &&
      equipment.blocked.has(relativePath.replace(/(?:_[ns])?\.png(?:\.mcmeta)?$/, ''));
    if (customLayer && (!relativePath.startsWith('assets/minecraft/') || /(?:_[ns]\.png|\.mcmeta)$/.test(relativePath))) {
      recordTrackedSkip(path, 'No matching standard worn layer for this custom equipment map', 'UNSUPPORTED_TARGET', true);
      continue;
    }

    try {
      if (referencePair && toBedrock && isPackedPainting(relativePath)) {
        if (!relativePath.endsWith('.png') || /_[ns]\.png$/.test(relativePath)) {
          recordClassifiedSkip(path, PAINTING_MAP_WARNING, 'UNSUPPORTED_TARGET', true);
        } else {
          javaPaintings.set(relativePath, { sourcePath: path, bytes: content });
        }
        continue;
      }
      if (referencePair && !toBedrock && relativePath.toLowerCase().replace(/\.tga$/, '.png') === PAINTING_ATLAS) {
        if (unpackedPaintingAtlas) {
          recordClassifiedSkip(path, 'Preferred painting atlas already present', 'UNSUPPORTED_TARGET', true);
          continue;
        }
        const result = unpackPaintings(content);
        if (!result) {
          recordClassifiedSkip(path, 'Invalid painting atlas; expected an integer multiple of 256x256', 'FORMAT_OR_DECODE_FAILED', true);
          continue;
        }
        const first = report.details.length;
        writeSlicedOutputs(path, result.files, undefined, true);
        if (result.warning) {
          report.details[first].warning = true;
          report.details[first].reason = result.warning;
        }
        unpackedPaintingAtlas = true;
        continue;
      }

      const isFlipbook = /^(?:textures\/)?flipbook_textures\.json$/i.test(relativePath);
      let vanillaTextureWarning = fontAsset ? 'Font asset copied without glyph or layout conversion (Beta)' : bedrockAtlas?.warnings.get(atlasPath);
      if (direction === 'bedrock-to-java' && vanillaTextureWarning && atlasPath.endsWith('.json') && !isFlipbook && !bedrockWater?.missing) {
        recordClassifiedSkip(path, vanillaTextureWarning, 'UNSUPPORTED_TARGET', true);
        continue;
      }
      if (crossEdition && options.enableModelConversion && (
          !mobPair && /^(?:assets\/minecraft\/)?textures\/entity\/(?:blaze|dolphin|slime|frostbite|cow|horse2?|(?:zombie_)?villager2?|phantom|zombie\/(?:drowned|frostbite|zombie_baby))[./_]/i.test(relativePath) ||
          !indexedSheet && /^(?:assets\/minecraft\/)?textures\/entity\/(?:sheep|trident|armor_?stand)[./_]/i.test(relativePath))) {
        vanillaTextureWarning = 'Unverified renderer for this version pair. The fallback path and UVs may not be used in game';
      }
      if (/^(?:assets\/minecraft\/)?textures\/entity\/chest\/(?:double_normal|ender|(?:normal|trapped)(?:_double|_left|_right)?)\.(?:png|tga)$/i.test(relativePath) &&
          (direction.startsWith('java-') && sourcePackFormat >= 5) !== (direction.endsWith('-java') && targetJavaVersion.packFormat >= 5)) {
        vanillaTextureWarning = 'Java 1.15 changed chest UVs and split double chests. Original sheet preserved without rebuilding the layout';
      }
      if (/^(?:assets\/minecraft\/)?textures\/(?:entity\/sign(?:s\/oak)?|block\/oak_sign)\.(?:png|tga)$/i.test(relativePath) &&
          (direction.startsWith('java-') && sourcePackFormat >= 88) !== (direction.endsWith('-java') && targetJavaVersion.packFormat >= 88)) {
        vanillaTextureWarning = 'Java 26.2 uses a different oak sign block model. Original sheet preserved without rebuilding the layout';
      }
      // The four indexed armor icons also use the same dye mask in Bedrock 1.26.60.
      const convertLeather = vanillaPair || isBedrock26LeatherToJava264 ||
        (javaLeatherIcons && isJavaLeatherIcon(relativePath));
      if (mobPair && !convertLeather && /^(?:assets\/minecraft\/)?textures\/models\/armor\/(?:cloth_[12]|leather_(?:layer_)?[12](?:_overlay)?)\.(?:png|tga)$/i.test(relativePath)) {
        vanillaTextureWarning = 'Armor image preserved without converting the dye mask and fixed trim for this version pair';
      }
      const reference = customLayer ? undefined : referenceFor?.(relativePath);
      if (reference?.preferTga && /\.png$/i.test(relativePath)) {
        recordTrackedSkip(path, 'Preferred Bedrock model TGA is present', 'UNSUPPORTED_TARGET', true);
        continue;
      }
      const adultSheep = /^(?:assets\/minecraft\/)?textures\/entity\/sheep\/sheep(?:_wool(?:_undercoat)?|_fur)?\.(?:png|tga)$/i.test(relativePath);
      const adultSheet = adultSheep ? indexedSheep || sharedAdultSheets : sharedAdultSheets &&
        /^(?:assets\/minecraft\/)?textures\/entity\/zombie\/(?:zombie|husk)\.(?:png|tga)$/i.test(relativePath);
      if (direction === 'bedrock-to-java' && options.enableModelConversion && adultSheep && !adultSheet) {
        const source = reportSource(path);
        holdOriginal(path, layerOriginals.get(source) ?? content,
          'Unverified Bedrock sheep layout. A combined body and wool sheet cannot be used as the Java body');
        continue;
      }
      const adultDrowned = (adultDrownedPair || legacyDrownedPbr) && isAdultDrownedTexturePath(relativePath, toBedrock);
      if (adultDrowned && legacyDrownedPbr) {
        vanillaTextureWarning = 'Legacy drowned PBR bundle retained without remapping its inner and outer UVs';
      }
      if (!customLayer && (convertLeather || foxAsset || adultSheet || (adultDrowned && adultDrownedPair) || reference?.companion)) {
        if (leatherOverlays?.has(relativePath)) {
          recordTrackedSkip(path, 'Unused by the Java leather item model', 'UNSUPPORTED_TARGET');
          continue;
        }
        if (toBedrock && reference?.shared && reference.companion === relativePath) {
          sharedInputs.set(relativePath, content);
          continue;
        }
        const merged = mergedVanillaTextures.get(relativePath);
        if (merged) {
          report.details.push({ filename: path, status: 'converted', outputPath: merged, reason: 'Merged with the matching texture' });
          continue;
        }
        if (hasBedrockDrownedTga && relativePath.toLowerCase() === 'textures/entity/zombie/drowned.png') {
          recordTrackedSkip(path, 'Preferred Bedrock drowned.tga is present', 'UNSUPPORTED_TARGET');
          continue;
        }
        if (toBedrock && relativePath === JAVA_DONKEY_SADDLE && sourceFiles[packRoot + JAVA_DONKEY_BODY]) {
          pendingDonkeySaddle = { path, bytes: content };
          continue;
        }
        if (toBedrock && relativePath === JAVA_DROWNED_OUTER && sourceFiles[packRoot + JAVA_DROWNED_BODY]) {
          pendingDrownedOuter = { path, bytes: content };
          continue;
        }
        const readPeer = (peer: string) => {
          if (toBedrock && equipment?.blocked.has(peer.replace(/\.png$/, ''))) return undefined;
          if (leatherOverlays?.has(peer)) return leatherOverlays.get(peer);
          return sharedInputs.get(peer) ?? sourceFiles[packRoot + peer] ??
            (peer === JAVA_DONKEY_SADDLE ? pendingDonkeySaddle?.bytes : peer === JAVA_DROWNED_OUTER ? pendingDrownedOuter?.bytes : undefined);
        };
        const leather = convertLeather ? convertLeatherTexture(relativePath, content, toBedrock, readPeer) : undefined;
        const drowned = adultDrowned && adultDrownedPair
          ? convertAdultDrownedTexture(
              relativePath, content, toBedrock, readPeer,
              (texture) => drownedModelOverride || !!modelBindings?.textures.has(texture.replace(/\.(?:tga|png)$/i, '').toLowerCase()),
            )
          : undefined;
        const allowVanillaEntity = vanillaPair || adultSheet ||
          (isBedrock26ZombieSheepToJava264 && /^textures\/entity\/sheep\/sheep_baby\.(?:png|tga)$/i.test(relativePath));
        const layered = reference?.companion && !reference.blocked && (!toBedrock || relativePath.endsWith('.png'))
          ? convertMobLayer(content, reference, reference.companion, toBedrock, reference.baseSkin ?? (toBedrock && !reference.legacyTrim ? readPeer(reference.companion) : undefined))
          : undefined;
        if (sheetPair?.horseV2 && reference?.material === 'tack' && layered && !layered.warning) {
          layered.warning = 'Mapped horse_v2 saddle faces. Legacy saddle material and rider visibility are unverified';
        }
        const special = foxAsset ? convertFox(relativePath) : leather ?? drowned ?? layered ?? (allowVanillaEntity && !reference?.blocked && options.enableModelConversion &&
          reference?.model !== 'pig' && reference?.model !== 'nautilus' && !reference?.companion ? convertVanillaEntityTexture(
          relativePath, content, toBedrock, readPeer,
          (entity, texture) => {
            const bindings = adultSheep ? sheetBindings : modelBindings;
            return !!bindings?.identifiers.has(entity) || !!bindings?.identifiers.has(entity + '_baby') ||
              !!bindings?.identifiers.has(entity + '_wool') || !!bindings?.identifiers.has('minecraft:' + entity) ||
              !!bindings?.textures.has(texture.replace(/\.(?:tga|png)$/i, '').toLowerCase());
          },
          targetJavaVersion.packFormat < 55,
          indexedSheep && adultSheep && !toBedrock
            ? /\.tga$/i.test(reportSource(path)) && !isValidPngHeader(layerOriginals.get(reportSource(path)) ?? content) ? 'tga' : 'png'
            : undefined,
        ) : undefined);
        if (special?.preserve) {
          vanillaTextureWarning = special.warning;
        } else if (special) {
          if (special.files.length === 0) {
            recordTrackedSkip(path, special.warning ?? 'Unsupported vanilla texture layout', 'UNSUPPORTED_TARGET', true);
            continue;
          }
          const shared = !toBedrock && layered && reference?.shared && reference.companion;
          if (shared && reference.alternate) {
            rememberSharedMask(shared, special.files[0].bytes, {
              filename: path, status: 'converted', outputPath: shared,
              ...(special.warning ? { warning: true, reason: special.warning } : {}),
            });
            continue;
          }
          const mask = shared && special.files.length === 2 ? special.files.pop() : undefined;
          const tgaReplacesPng = /\.tga$/i.test(path) && special.files.every(({ path: outputPath }) =>
            !targetFiles[outputPath] || /\.png$/i.test(targetFileWinners.get(outputPath) ?? ''));
          if (!tgaReplacesPng && special.files.some(({ path: outputPath }) => Boolean(targetFiles[outputPath]))) {
            report.skippedCount++;
            report.details.push({ filename: path, status: 'skipped', warning: true, reason: 'Preferred vanilla texture already present' });
            continue;
          }
          for (const { path: outputPath, bytes } of special.files) {
            const alreadyWritten = Boolean(targetFiles[outputPath]);
            if (alreadyWritten) demoteReplacedDetail(outputPath, path);
            targetFiles[outputPath] = [bytes, { level: getFileCompressionLevel(outputPath) }];
            targetFileWinners.set(outputPath, path);
            if (special.zombieSourceHeight !== undefined) originalZombieHeights.set(path, special.zombieSourceHeight);
            allTargetTextures.add(outputPath);
            if (!toBedrock && /\.png$/i.test(outputPath)) {
              const outDims = getPngDimensions(bytes);
              if (outDims) javaOutputPngDims.set(outputPath, outDims);
            }
            if (!alreadyWritten) report.convertedCount++;
            const detail: ConversionResult = {
              filename: path, status: 'converted', outputPath,
              ...(special.warning ? { warning: true, reason: special.warning } : {}),
            };
            if (shared) rememberSharedMask(shared, mask?.bytes, detail, reference.material === 'tack');
            // A Bedrock drowned atlas may also be claimed by a PBR texture set.
            if ((drowned || layered) && !toBedrock) recordTrackedConverted(detail);
            else report.details.push(detail);
            targetFileDetails.set(outputPath, detail);
          }
          for (const peer of special.merged ?? []) {
            if (peer === JAVA_DONKEY_SADDLE && pendingDonkeySaddle) {
              report.details.push({
                filename: pendingDonkeySaddle.path, status: 'converted', outputPath: special.files[0].path,
                reason: 'Merged with the matching texture',
              });
              pendingDonkeySaddle = undefined;
            } else if (peer === JAVA_DROWNED_OUTER && pendingDrownedOuter) {
              report.details.push({
                filename: pendingDrownedOuter.path, status: 'converted', outputPath: special.files[0].path,
                reason: 'Merged with the matching texture',
              });
              pendingDrownedOuter = undefined;
            } else {
              const output = special.files[0].path;
              if (reference?.material === 'tack') saddledBodies.add(output);
              const previous = mergedVanillaTextures.get(peer);
              if (!previous || output < previous) mergedVanillaTextures.set(peer, output);
            }
          }
          continue;
        }
      }
      // 1. Handle PBR / Shader Companion Files (Bedrock RTX/Deferred <-> Java LabPBR)
      const waterKey = bedrockWater && relativePath.toLowerCase().replace(/\.tga$/, '.png');
      const water = waterKey ? bedrockWater?.bindings.get(waterKey) : undefined;
      if (direction === 'bedrock-to-java') {
        const lowerRel = relativePath.toLowerCase();
        if (water && waterKey !== water.color) {
          recordTrackedSkip(path, water.color ? 'Inactive Bedrock water texture' : 'Missing or ambiguous water source', 'UNSUPPORTED_TARGET', true);
          continue;
        }
        if (bedrockWater?.missing && (lowerRel === 'blocks.json' || lowerRel === 'textures/terrain_texture.json')) {
          recordClassifiedSkip(path, 'Missing or ambiguous water source. No substitute chosen for that face', 'UNSUPPORTED_TARGET', true);
          continue;
        }
        const pbrClaim = claimedBedrockPbrFiles.get(lowerRel);
        if (pbrClaim && !pbrClaim.sharedColor && !water) {
          if (!options.enablePbrConversion) {
            if (pbrClaim.unsupportedReason) {
              recordTrackedSkip(path, pbrClaim.unsupportedReason, pbrClaim.unsupportedEvidence, pbrClaim.unsupportedWarning);
            } else {
              report.skippedCount++;
              report.details.push({ filename: path, status: 'skipped', reason: 'PBR/Shader map conversion is disabled (Beta)' });
            }
          }
          continue;
        }
        const colorClaim = claimedBedrockColorAliases.get(lowerRel);
        if (colorClaim) {
          if (colorClaim.unsupportedReason) {
            recordTrackedSkip(path, colorClaim.unsupportedReason, colorClaim.unsupportedEvidence, colorClaim.unsupportedWarning);
            continue;
          }
          if ((options.enablePbrConversion || colorClaim.face) && !water) {
            continue;
          }
        }
        const materialWarning = unsupportedMaterialMaps.get(lowerRel);
        if (!pbrClaim && !colorClaim && materialWarning) {
          if (materialWarning === WEATHER_WARNING || materialWarning === SCENE_MATERIAL_WARNING || materialWarning === layerAliasWarning) {
            holdOriginal(path, content, materialWarning);
          } else recordTrackedSkip(path, materialWarning, 'UNSUPPORTED_TARGET', true);
          continue;
        }
        const pbrInfo = classifyBedrockPbrPath(relativePath);
        const held = bedrockAtlas?.held.get(lowerRel) ?? bedrockAtlas?.held.get(pbrInfo?.baseBedrockTexturePath.toLowerCase() ?? atlasPath);
        const excluded = !pbrClaim && !colorClaim && pbrInfo && pbrInfo.type !== 'texture_set' &&
          excludeImplicit.get(pbrInfo.baseBedrockTexturePath.toLowerCase());
        const inactive = excluded === 'both' ? 'Map not referenced by the active texture_set'
          : excluded === (overlaySources?.has(path) ? 'selected' : 'base')
            ? 'Implicit map belongs to the layer whose competing color was not selected' : undefined;
        const legacyChannel = oldLayer && pbrInfo && layerImages?.materials.has(pbrInfo.baseBedrockTexturePath.toLowerCase());
        const preserve = held ?? (legacyChannel ? 'Texture sets require Bedrock 1.16.100 or later' : inactive);
        if (preserve && !water) {
          holdOriginal(path, content, preserve);
          continue;
        }
        if (!water && !atlasSlot && !pbrInfo && bedrockAtlas?.hidden.has(atlasPath)) {
          recordTrackedSkip(path, 'Bedrock atlas selects another color for this role', 'UNSUPPORTED_TARGET', true);
          continue;
        }
        if (pbrInfo) {
          if (referencePair && pbrInfo.type !== 'texture_set' && pbrInfo.baseBedrockTexturePath.toLowerCase() === PAINTING_ATLAS) {
            recordTrackedSkip(path, PAINTING_MAP_WARNING, 'UNSUPPORTED_TARGET', true);
            continue;
          }
          if (vanillaPair && options.enableModelConversion && isUnsupportedSaddlePath(pbrInfo.baseBedrockTexturePath, false)) {
            recordTrackedSkip(path, LEGACY_BEDROCK_SADDLE_WARNING, 'UNSUPPORTED_TARGET', true);
            continue;
          }
          if (!options.enablePbrConversion) {
            if (pbrInfo.type === 'texture_set' && pendingBedrockPbrGroups.get(pbrInfo.baseBedrockTexturePath.toLowerCase())?.colorUniform) continue;
            report.skippedCount++;
            report.details.push({ filename: path, status: 'skipped', reason: 'PBR/Shader map conversion is disabled (Beta)' });
            continue;
          }
          if (pbrInfo.type === 'texture_set') {
            continue;
          }

          const groupKey = pbrInfo.baseBedrockTexturePath.toLowerCase();
          const group: PendingBedrockPbrGroup = pendingBedrockPbrGroups.get(groupKey) || {
            baseBedrockTexturePath: pbrInfo.baseBedrockTexturePath
          };
          const isTga = lowerRel.endsWith('.tga');

          if (pbrInfo.type === 'mer' || pbrInfo.type === 'mers') {
            const isMers = pbrInfo.type === 'mers';
            const existing = group.merFile;
            const shouldReplace =
              !existing ||
              1 > existing.priority ||
              (existing.priority === 1 && ((isMers && !existing.hasSubsurface) || (isMers === existing.hasSubsurface && existing.isTga && !isTga)));
            if (shouldReplace) {
              if (existing) {
                recordTrackedSkip(existing.sourcePath, 'Superseded by primary PBR map');
              }
              group.merFile = { sourcePath: path, bytes: content, isTga, priority: 1, hasSubsurface: isMers };
              pendingBedrockPbrGroups.set(groupKey, group);
            } else {
              recordTrackedSkip(path, 'Superseded by primary PBR map');
            }
          } else if (pbrInfo.type === 'normal') {
            const existing = group.normalFile;
            const shouldReplace = !existing || 1 > existing.priority || (existing.priority === 1 && existing.isTga && !isTga);
            if (shouldReplace) {
              if (existing) {
                recordTrackedSkip(existing.sourcePath, 'Superseded by primary PBR map');
              }
              group.normalFile = { sourcePath: path, bytes: content, isTga, priority: 1 };
              pendingBedrockPbrGroups.set(groupKey, group);
            } else {
              recordTrackedSkip(path, 'Superseded by primary PBR map');
            }
          } else if (pbrInfo.type === 'heightmap') {
            const existing = group.heightmapFile;
            const shouldReplace = !existing || 1 > existing.priority || (existing.priority === 1 && existing.isTga && !isTga);
            if (shouldReplace) {
              if (existing) {
                recordTrackedSkip(existing.sourcePath, 'Superseded by primary PBR map');
              }
              group.heightmapFile = { sourcePath: path, bytes: content, isTga, priority: 1 };
              pendingBedrockPbrGroups.set(groupKey, group);
            } else {
              recordTrackedSkip(path, 'Superseded by primary PBR map');
            }
          }
          continue;
        }
      } else if (direction === 'java-to-bedrock') {
        const labPbrInfo = classifyJavaLabPbrPath(relativePath);
        if (labPbrInfo) {
          if (!options.enablePbrConversion) {
            report.skippedCount++;
            report.details.push({ filename: path, status: 'skipped', reason: 'PBR/Shader map conversion is disabled (Beta)' });
            continue;
          }
          const reference = referenceFor?.(labPbrInfo.baseJavaTexturePath, true);
          if (reference?.material === 'tack' && reference.companion === labPbrInfo.baseJavaTexturePath) {
            sharedInputs.set(relativePath, content);
            continue;
          }
          if (vanillaPair && options.enableModelConversion && !reference && isUnsupportedSaddlePath(labPbrInfo.baseJavaTexturePath, true)) {
            recordTrackedSkip(path, UNSUPPORTED_JAVA_SADDLE_WARNING, 'UNSUPPORTED_TARGET', true);
            continue;
          }
          if (remapDrowned && isAdultDrownedTexturePath(labPbrInfo.baseJavaTexturePath, true)) {
            recordClassifiedSkip(path, 'Adult drowned PBR/texture_set conversion is unsupported because Java and Bedrock drowned atlases differ', 'UNSUPPORTED_TARGET', true);
            continue;
          }
          if (reference?.blocked) {
            recordTrackedSkip(path, reference.blocked, 'UNSUPPORTED_TARGET', true);
            continue;
          }
          const baseBedrock = reference?.target ?? getTargetContext(labPbrInfo.baseJavaTexturePath, 'java-to-bedrock');
          if (baseBedrock && unavailableSprite(baseBedrock, targetBedrockVersion.id)) {
            recordTrackedSkip(path, displayVersionWarning, 'UNSUPPORTED_TARGET', true);
            continue;
          }
          if (!baseBedrock) {
            report.skippedCount++;
            report.details.push({ filename: path, status: 'skipped', reason: 'Base texture for LabPBR map is unmapped' });
            continue;
          }
          // A merged icon has one color (PNG or TGA), never a separate overlay texture set.
          if (javaLeatherIcons && isJavaLeatherIcon(labPbrInfo.baseJavaTexturePath) &&
              !targetFiles[baseBedrock] && !targetFiles[baseBedrock.replace(/\.png$/, '.tga')]) {
            recordTrackedSkip(path, 'No converted color texture for this PBR map', 'UNSUPPORTED_TARGET', true);
            continue;
          }
          let labContent = content;
          let mergedMap: string | undefined;
          const conduitSource = conduitPair && JAVA_CONDUIT.test(labPbrInfo.baseJavaTexturePath)
            ? packRoot + labPbrInfo.baseJavaTexturePath : undefined;
          const bedSource = isBedSheet(labPbrInfo.baseJavaTexturePath) ? packRoot + labPbrInfo.baseJavaTexturePath : undefined;
          // Direct mappings need a real color winner too, even without a UV rule.
          if (spriteRole || conduitSource || bedSource || reference || baseBedrock === 'textures/entity/shield.png' || displayTextureFormat(baseBedrock) ||
              /^textures\/blocks\/water_(still|flow)(?:_grey)?\.png$/.test(baseBedrock) ||
              (options.enableModelConversion && isVanillaEntityTexture(labPbrInfo.baseJavaTexturePath.toLowerCase()))) {
            const requiredSource = conduitSource ?? bedSource;
            const color = requiredSource && targetFileWinners.get(baseBedrock) !== requiredSource
              ? null : writtenColorLayout(baseBedrock, reference?.changeHeight);
            const original = conduitSource ? originalConduitSizes.get(conduitSource) : undefined;
            const dims = getPngDimensions(content);
            if (!color || !dims || dims.width !== (original?.width ?? color.width) || dims.height !== (original?.height ?? color.sourceHeight)) {
              recordTrackedSkip(path, color ? PBR_SIZE_WARNING : 'No converted color texture for this PBR map', 'UNSUPPORTED_TARGET', true);
              continue;
            }
            if (bedSource && alignedBeds.has(bedSource)) {
              const aligned = alignBedSheet(content, true, labPbrInfo.type);
              if (!aligned) {
                recordTrackedSkip(path, 'Could not align bed material with its color sheet', 'UNSUPPORTED_TARGET', true);
                continue;
              }
              labContent = aligned;
            } else if (conduitSource && original) {
              // Alpha is material data here. Use the color winner's layout, never its opacity as a mask.
              const img = decodePngToRgbaSync(content);
              const aligned = img && alignJavaConduit(img, conduitSource.endsWith('/base.png'), true);
              if (!aligned) {
                recordTrackedSkip(path, 'Failed to align Java conduit PBR map', 'FORMAT_OR_DECODE_FAILED', true);
                continue;
              }
              labContent = aligned;
            } else if (reference?.material === 'tack' && reference.companion && saddledBodies.has(baseBedrock)) {
              const peer = reference.companion.replace(/\.png$/, labPbrInfo.type === 'specular' ? '_s.png' : '_n.png');
              const bytes = sharedInputs.get(peer) ?? sourceFiles[packRoot + peer];
              const joined = bytes && mountMaterialMap(content, peer, bytes);
              if (joined) {
                labContent = joined;
                mergedMap = peer;
              }
            } else if (reference?.copyWing || reference?.shift || reference?.swapSaddle || reference?.changeHeight || reference?.model === 'dolphin') {
              const aligned = alignVanillaSheet(content, reference, labPbrInfo.type);
              if (!aligned) {
                if (reference.material === 'magma') recordTrackedSkip(path, MAGMA_PBR_WARNING, 'UNSUPPORTED_TARGET', true);
                else recordTrackedSkip(path, 'Failed to align Java model PBR map', 'FORMAT_OR_DECODE_FAILED', true);
                continue;
              }
              labContent = aligned;
            } else if (color.sourceHeight !== color.height) {
              const img = decodePngToRgbaSync(content);
              if (!img) {
                recordTrackedSkip(path, 'Failed to decode Java zombie or husk PBR map', 'FORMAT_OR_DECODE_FAILED', true);
                continue;
              }
              labContent = encodeRgbaToPngSync(color.width, color.height, img.rgba.subarray(0, color.width * color.height * 4));
            }
          }
          const baseNoExt = baseBedrock.replace(/\.(png|tga)$/i, '');
          const lastSlash = baseNoExt.lastIndexOf('/');
          const dir = lastSlash !== -1 ? baseNoExt.slice(0, lastSlash) : 'textures';
          const baseName = lastSlash !== -1 ? baseNoExt.slice(lastSlash + 1) : baseNoExt;
          const setMeta = bedrockPbrSets.get(baseNoExt) || {
            baseName,
            dir,
            hasMer: false,
            hasSubsurface: false,
            hasNormal: false,
            hasHeightmap: false
          };

          if (labPbrInfo.type === 'specular') {
            const allowSubsurface = compareBedrockVersion(targetBedrockVersion.minEngineVersion, [1, 21, 30]) >= 0;
            const merRes = await convertLabPbrSpecToBedrockMer(labContent, allowSubsurface);
            if (!merRes) {
              report.skippedCount++;
              report.details.push({ filename: path, status: 'skipped', reason: 'Failed to decode Java LabPBR specular map' });
              continue;
            }
            const merPath = `${baseNoExt}_mer.png`;
            if (isSafePath(merPath)) {
              const alreadyWritten = Boolean(targetFiles[merPath]);
              targetFiles[merPath] = [merRes.png, { level: getFileCompressionLevel(merPath) }];
              allTargetTextures.add(merPath);
              setMeta.hasMer = true;
              setMeta.hasSubsurface = setMeta.hasSubsurface || merRes.hasSubsurface;
              bedrockPbrSets.set(baseNoExt, setMeta);
              if (!alreadyWritten) report.convertedCount++;
              if (mergedMap) mergedVanillaTextures.set(mergedMap, merPath);
              report.details.push({ filename: path, status: 'converted', outputPath: merPath });
            }
            continue;
          } else {
            const normRes = await convertLabPbrNormalToBedrock(labContent);
            if (!normRes) {
              report.skippedCount++;
              report.details.push({ filename: path, status: 'skipped', reason: 'Failed to decode Java LabPBR normal map' });
              continue;
            }
            const outPbrPath = normRes.kind === 'heightmap' ? `${baseNoExt}_heightmap.png` : `${baseNoExt}_normal.png`;
            if (isSafePath(outPbrPath)) {
              const alreadyWritten = Boolean(targetFiles[outPbrPath]);
              targetFiles[outPbrPath] = [normRes.png, { level: getFileCompressionLevel(outPbrPath) }];
              allTargetTextures.add(outPbrPath);
              if (normRes.kind === 'heightmap') setMeta.hasHeightmap = true;
              else setMeta.hasNormal = true;
              bedrockPbrSets.set(baseNoExt, setMeta);
              if (!alreadyWritten) report.convertedCount++;
              if (mergedMap) mergedVanillaTextures.set(mergedMap, outPbrPath);
              report.details.push({ filename: path, status: 'converted', outputPath: outPbrPath });
            }
            continue;
          }
        }
      }

      // 2. Handle 3D Custom Models & Entity Geometry (Bedrock <-> Java)
      if (direction === 'bedrock-to-java' && isBedrockModelPath(relativePath)) {
        if (!options.enableModelConversion) {
          report.skippedCount++;
          report.details.push({ filename: path, status: 'skipped', reason: '3D Model conversion is disabled (Beta)' });
          continue;
        }
        pendingBedrockModels.push({ sourcePath: path, relativePath, rawText: strFromU8(content) });
        continue;
      } else if (direction === 'java-to-bedrock' && isJavaModelPath(relativePath)) {
        if (!options.enableModelConversion) {
          report.skippedCount++;
          report.details.push({ filename: path, status: 'skipped', reason: '3D Model conversion is disabled (Beta)' });
          continue;
        }
        pendingJavaModels.push({ sourcePath: path, relativePath, rawText: strFromU8(content) });
        continue;
      }
      // Custom Skyboxes (OptiFine/MCPatcher world0 <-> Bedrock overworld_cubemap)
      if (direction === 'java-to-bedrock' && isJavaOverworldSkyPath(relativePath)) {
        pendingJavaSkyFiles.set(relativePath, { sourcePath: path, bytes: content });
        continue;
      } else if (direction === 'bedrock-to-java') {
        const cubemapIdx = getBedrockCubemapIndex(relativePath);
        if (cubemapIdx !== null) {
          const isTga = relativePath.toLowerCase().endsWith('.tga');
          if (!pendingBedrockCubemap.has(cubemapIdx) || !isTga) {
            pendingBedrockCubemap.set(cubemapIdx, { sourcePath: path, bytes: content, isTga });
          }
          continue;
        }
      }

      // Container GUI Routing (Java <-> Bedrock & Java <-> Java)
      if (direction === 'java-to-bedrock' && isJavaContainerSheetPath(relativePath)) {
        if (!options.enableGuiConversion) {
          report.skippedCount++;
          report.details.push({ filename: path, status: 'skipped', reason: 'GUI conversion disabled' });
          continue;
        }
        pendingJavaContainers.set(relativePath, { sourcePath: path, bytes: content });
        continue;
      }

      if (direction === 'bedrock-to-java' && isBedrockContainerThemeOrPartPath(relativePath)) {
        const isTga = relativePath.toLowerCase().endsWith('.tga');
        const normUi = relativePath.toLowerCase().replace(/\.tga$/, '.png');
        let handled = false;
        if (options.enableGuiConversion) {
          pendingBedrockContainerUi.set(normUi, { sourcePath: path, bytes: content, isTga });
          handled = true;
        }
        if (targetJavaVersion.packFormat >= 18) {
          const jPaths = getBedrockContainerToModernJavaPaths(relativePath, targetJavaVersion.packFormat);
          if (jPaths.length > 0) {
            const wroteSprites = writeBedrockContainerSprites(path, isTga, content, jPaths, handled);
            if (wroteSprites) {
              const uiEntry = pendingBedrockContainerUi.get(normUi);
              if (uiEntry) uiEntry.emittedAsModernSprite = true;
            }
            if (!wroteSprites && !handled) {
              continue;
            }
            handled = true;
          }
        }
        if (handled) {
          continue;
        }
      }

      if (direction === 'java-to-java' && shouldSplitLegacyJavaGui) {
        const spec = getJavaSheetToModernSprites(relativePath, effectiveSourceJavaFormat, targetJavaVersion.packFormat);
        if (spec || isMappedContainerSheet(relativePath)) {
          const outSheet = migrateJavaGuiContainerPath(relativePath, targetJavaVersion.packFormat, targetJavaVersion.id);
          const color = getPngDimensions(content);
          const split = async (input: GuiImage, suffix: string) => {
            const dims = getPngDimensions(input.bytes);
            if (suffix && (!dims || dims.width !== color?.width || dims.height !== color.height)) {
              skipGui(input.sourcePath, 'GUI material size differs from the color sheet');
              return;
            }
            const sliced = spec
              ? { sprites: await processGuiSpriteSheet(input.bytes, spec.mappings), mcmetas: spec.mcmetas }
              : await sliceJavaContainerSheetForModernJava(relativePath, input.bytes, targetJavaVersion.packFormat, effectiveSourceJavaFormat);
            // The legacy input can also serve as an exact base for a later downgrade.
            // A directly supplied color owns its metadata and all material channels.
            const outputs: Record<string, Uint8Array> = { [guiMapPath(outSheet, suffix)]: input.bytes };
            for (const [name, bytes] of Object.entries(sliced?.sprites ?? {})) {
              if (!guiSpriteWinningSourceBases.has(name)) outputs[guiMapPath(name, suffix)] = bytes;
            }
            writeSlicedOutputs(input.sourcePath, outputs, suffix ? undefined : sliced?.mcmetas);
          };
          try {
            await split({ sourcePath: path, bytes: content }, '');
          } catch {
            if (spec) {
              skipGui(path, 'Invalid GUI sheet size or encoding. No sprites extracted');
            } else {
              writeSlicedOutputs(path, { [outSheet]: content });
              const detail = targetFileDetails.get(outSheet);
              if (detail?.filename === path) {
                detail.warning = true;
                detail.reason = 'Unverified container dimensions or encoding. Original sheet kept without sprite extraction';
              }
            }
            guiMaps?.forEach(file => skipGui(file.sourcePath, 'Invalid GUI color or material sheet'));
            continue;
          }
          for (const [suffix, map] of guiMaps ?? []) {
            try {
              await split(map, suffix);
            } catch {
              skipGui(map.sourcePath, 'Invalid GUI material sheet. No sprites extracted');
            }
          }
          continue;
        }
      } else if (shouldComposeLegacyJavaGui) {
        const input = { sourcePath: path, bytes: content, maps: guiMaps };
        if (isMappedContainerSheet(relativePath) || /^assets\/minecraft\/textures\/gui\/(?:icons|widgets|bars)\.png$/.test(relativePath)) {
          const out = migrateJavaGuiContainerPath(relativePath, targetJavaVersion.packFormat, targetJavaVersion.id);
          guiSheet(out).base = input;
          continue;
        }
        if (relativePath.startsWith('assets/minecraft/textures/gui/sprites/')) {
          const hit = getJavaContainerModernSpriteTarget(relativePath, targetJavaVersion.packFormat, targetJavaVersion.id);
          if (hit) {
            guiSheet(hit.sheetPath).parts.push({ ...input, box: hit.box });
            continue;
          }
          if (migrateJavaContainerSlotPath(relativePath, targetJavaVersion.packFormat) === relativePath) {
            const hud = getJavaModernSpriteSheetTarget(relativePath, targetJavaVersion.packFormat);
            if (hud) guiSheet(sheetPath(hud.sheet)).parts.push({ ...input, box: hud.box, isPrimary: hud.isPrimary });
            else skipGui(path, 'GUI sprite unsupported in target Java version (< 1.20.2)');
            continue;
          }
        }
      }

      // GUI Version & Edition Routing
      if (direction === 'java-to-bedrock' && relativePath === 'assets/minecraft/textures/gui/sprites/hud/hotbar.png') {
        try {
          const hotbarParts = await processGuiSpriteSheet(content, HOTBAR_SLICE_MAPPINGS, { baseWidth: 182, baseHeight: 22 });
          writeSlicedOutputs(path, hotbarParts, undefined, true);
        } catch (e) {
          console.warn('Failed to slice Java hotbar.png:', e);
          report.errorCount++;
          report.details.push({ filename: path, status: 'error', reason: 'GUI image processing failed' });
        }
        continue;
      }

      if (direction === 'bedrock-to-java') {
        const ui = relativePath.toLowerCase().replace(/\.tga$/, '.png');
        if (targetJavaVersion.packFormat >= 18 && Object.hasOwn(HOTBAR_SLICE_MAPPINGS, ui)) {
          pendingBedrockHotbarParts.set(ui, { sourcePath: path, bytes: content });
          continue;
        }
        if (options.enableGuiConversion && (ui === 'textures/gui/icons.png' || ui === 'textures/gui/gui.png')) {
          if (targetJavaVersion.packFormat >= 18) {
            pendingBedrockLegacyGuiSheets.push({ sourcePath: path, relativePath: ui, bytes: content });
          } else {
            guiSheet(sheetPath(ui === 'textures/gui/icons.png' ? 'icons' : 'widgets')).base = { sourcePath: path, bytes: content };
          }
          continue;
        }
        if (options.enableGuiConversion && targetJavaVersion.packFormat < 18) {
          const hit = getBedrockGuiSheetTarget(ui, targetJavaVersion.packFormat);
          if (hit) {
            guiSheet(sheetPath(hit.sheet)).parts.push({ sourcePath: path, bytes: content, box: hit.box, isPrimary: hit.isPrimary });
            continue;
          }
        }
      }

      if (direction === 'java-to-bedrock') {
        if (relativePath === 'assets/minecraft/textures/block/grass_block_side.png') {
          pendingJavaGrassSide = { sourcePath: path, bytes: content };
          continue;
        }
        if (relativePath === 'assets/minecraft/textures/block/grass_block_side_overlay.png') {
          pendingJavaGrassSideOverlay = { sourcePath: path, bytes: content };
          continue;
        }
        if (getBedrockLeafSpec(relativePath)) {
          const leafOutputs = synthesizeBedrockLeafTextures(relativePath, content);
          if (leafOutputs) {
            for (const [outPath, outBytes] of Object.entries(leafOutputs)) {
              if (!isSafePath(outPath)) continue;
              targetFiles[outPath] = [outBytes, { level: getFileCompressionLevel(outPath) }];
              allTargetTextures.add(outPath);
              report.convertedCount++;
              report.details.push({ filename: path, status: 'converted', outputPath: outPath });
            }
            convertedBlockTextures.add(relativePath);
          } else {
            recordClassifiedSkip(path, 'Invalid or corrupt leaf texture', 'FORMAT_OR_DECODE_FAILED');
          }
          continue;
        }
      }

      if (direction === 'bedrock-to-java' && isBedrockCarriedLeafPath(relativePath)) {
        report.skippedCount++;
        report.details.push({
          filename: path,
          status: 'skipped',
          reason: 'Bedrock inventory-only leaf texture (Java derives inventory icon from block texture)',
        });
        continue;
      }

      if (direction === 'java-to-bedrock') {
        const dial = classifyJavaDialPath(relativePath);
        if (dial) {
          if (dial.mode === 'frame') {
            let map = pendingJavaDialFrames.get(dial.kind);
            if (!map) {
              map = new Map();
              pendingJavaDialFrames.set(dial.kind, map);
            }
            map.set(dial.index, { sourcePath: path, bytes: content });
          } else {
            pendingJavaDialStrips.set(dial.kind, { sourcePath: path, bytes: content });
          }
          continue;
        }
      } else if (direction === 'bedrock-to-java') {
        const bDial = classifyBedrockDialPath(relativePath);
        if (bDial) {
          const isTga = relativePath.toLowerCase().endsWith('.tga');
          if (bDial.role === 'atlas') {
            const existing = pendingBedrockDialAtlases.get(bDial.kind);
            const shouldReplace =
              !existing ||
              bDial.priority > existing.priority ||
              (bDial.priority === existing.priority && existing.isTga && !isTga);
            if (shouldReplace) {
              if (existing) {
                report.skippedCount++;
                report.details.push({ filename: existing.sourcePath, status: 'skipped', reason: 'Superseded by higher-priority dial atlas' });
              }
              pendingBedrockDialAtlases.set(bDial.kind, { sourcePath: path, bytes: content, isTga, priority: bDial.priority });
            } else {
              report.skippedCount++;
              report.details.push({
                filename: path,
                status: 'skipped',
                reason: isTga && !existing.isTga ? 'PNG equivalent already present' : 'Superseded by higher-priority dial atlas',
              });
            }
          } else {
            pendingBedrockDialIcons.push({ kind: bDial.kind, sourcePath: path });
          }
          continue;
        }
      } else if (
        direction === 'java-to-java' &&
        ((sourcePackFormat === 1 && targetJavaVersion.packFormat >= 2) ||
          (sourcePackFormat >= 2 && targetJavaVersion.packFormat === 1))
      ) {
        const dial = classifyJavaDialPath(relativePath);
        if (dial) {
          if (sourcePackFormat === 1 && targetJavaVersion.packFormat >= 2 && dial.mode === 'strip') {
            pendingJavaDialStrips.set(dial.kind, { sourcePath: path, bytes: content });
            continue;
          }
          if (sourcePackFormat >= 2 && targetJavaVersion.packFormat === 1 && dial.mode === 'frame') {
            let map = pendingJavaDialFrames.get(dial.kind);
            if (!map) {
              map = new Map();
              pendingJavaDialFrames.set(dial.kind, map);
            }
            map.set(dial.index, { sourcePath: path, bytes: content });
            continue;
          }
        }
      }

      const isLowPriorityBlockFallback =
        direction === 'bedrock-to-java' &&
        (isBedrockOpaqueLeafPath(relativePath) || /^textures\/blocks?\/grass_side_carried\.(png|tga)$/i.test(relativePath));

      if (reference?.blocked) {
        recordTrackedSkip(path, reference.blocked, 'UNSUPPORTED_TARGET', true);
        continue;
      }
      if (reference && toBedrock && /\.tga$/i.test(relativePath)) {
        recordClassifiedSkip(path, 'Java model textures require PNG', 'UNSUPPORTED_TARGET', true);
        continue;
      }
      // Color paths sort before their .mcmeta, even when the ZIP order is reversed.
      if (toBedrock && reference?.changeHeight && (reference.material === 'muzzle' || reference.material === 'magma') &&
          sourceFiles[path + '.mcmeta'] && !isStaticMobMetadata(sourceFiles[path + '.mcmeta'])) {
        recordTrackedSkip(path, 'Cannot remap animated or unverified model UVs', 'UNSUPPORTED_TARGET', true);
        continue;
      }
      if (customLayer) vanillaTextureWarning = 'Custom Java equipment layer. Original texture kept without binding it to vanilla equipment';
      else if (reference?.custom) vanillaTextureWarning = 'Custom model detected; original texture layout and mapping preserved';
      else if (reference?.material === 'muzzle') vanillaTextureWarning = MUZZLE_WARNING;
      else if (reference?.model === 'dolphin') vanillaTextureWarning = toBedrock
        ? 'The shared Java dolphin fin is mirrored and extended by one texel at each tip'
        : 'Java shares one dolphin fin. Only the inner seven units of the left fin transfer';
      const javaReference = javaReferences?.changes.get(relativePath);
      if (javaReference?.skip) {
        recordClassifiedSkip(path, javaReference.skip, 'UNSUPPORTED_TARGET', true);
        continue;
      }
      if (javaReference?.mergedInto) {
        recordClassifiedSkip(path, 'Atlas sources merged into ' + javaReference.mergedInto, 'NON_RESOURCE');
        continue;
      }
      let targetPath: string | null = customLayer ? relativePath.slice('assets/minecraft/'.length)
        : sound?.target ?? mob?.target ?? reference?.target ?? water?.target ?? javaReference?.target ?? null;
      let isModernSpriteHandled = false;
      let isLowPriorityGuiFallback = false;
      const isJavaModernSpritePath =
        direction === 'java-to-bedrock' && relativePath.startsWith('assets/minecraft/textures/gui/sprites/');
      if (direction === 'java-to-bedrock') {
        const bGui = getModernJavaToBedrockGuiPath(relativePath, targetBedrockVersion.minEngineVersion);
        if (bGui) {
          targetPath = bGui;
          isModernSpriteHandled = true;
        } else {
          const bContainer = getModernJavaContainerToBedrockPath(relativePath, targetBedrockVersion.minEngineVersion);
          if (bContainer && bedrockGuiAvailable(bContainer.path, targetBedrockVersion.minEngineVersion)) {
            targetPath = bContainer.path;
            isModernSpriteHandled = true;
            isLowPriorityGuiFallback = bContainer.isFallback;
          }
        }
      } else if (direction === 'bedrock-to-java') {
        const jGui = targetJavaVersion.packFormat >= 18 ? getBedrockToModernJavaGuiPath(relativePath, targetJavaVersion.packFormat) : null;
        if (jGui) {
          targetPath = jGui;
          isModernSpriteHandled = true;
        } else {
          const jContainerPaths = getBedrockContainerToModernJavaPaths(relativePath, targetJavaVersion.packFormat);
          if (jContainerPaths.length > 0) {
            const isTga = relativePath.toLowerCase().endsWith('.tga');
            writeBedrockContainerSprites(path, isTga, content, jContainerPaths, false);
            continue;
          }
        }
      }

      if (isJavaModernSpritePath && !isModernSpriteHandled) {
        skipGui(path, 'Unmapped 1.20.2+ GUI sprite for this Bedrock target');
        continue;
      }

      if (
        direction === 'bedrock-to-java' &&
        !targetPath &&
        relativePath.toLowerCase().startsWith('textures/ui/') &&
        !isPanoramaPath(relativePath)
      ) {
        skipGui(path, 'Unmapped or unsupported Bedrock UI texture for target Java version');
        continue;
      }

      if (
        direction === 'java-to-bedrock' &&
        relativePath === 'assets/minecraft/textures/entity/zombie/frostbite_outer_layer.png'
      ) {
        const detail: ConversionResult = {
          filename: path,
          status: 'skipped',
          warning: true,
          reason: 'Frostbite outer layer requires a matching vanilla body and a supported version pair',
        };
        report.skippedCount++;
        report.details.push(detail);
        zeroConversionEvidence.set(detail, 'UNSUPPORTED_TARGET');
        continue;
      }

      if (!targetPath) {
        if (direction === 'java-to-java') {
          const relativeGuiBase = changingJavaVersion ? guiSpriteColor(relativePath) : relativePath.replace(/\.mcmeta$/, '');
          const migratedGuiBase = guiSpriteTarget(relativeGuiBase);
          if (migratedGuiBase === null) {
            const detail: ConversionResult = {
              filename: path,
              status: 'skipped',
              warning: true,
              reason: 'GUI sprite removed in target Java version (26.4+)',
            };
            report.skippedCount++;
            report.details.push(detail);
            zeroConversionEvidence.set(detail, 'UNSUPPORTED_TARGET');
            continue;
          }
          const migratedGuiSprite = relativeGuiBase === relativePath ? migratedGuiBase
            : migratedGuiBase.slice(0, -4) + relativePath.slice(relativeGuiBase.length - 4);
          const winningGuiSourceBase = guiSpriteWinningSourceBases.get(migratedGuiBase);
          if (winningGuiSourceBase && relativeGuiBase !== winningGuiSourceBase) {
            report.skippedCount++;
            report.details.push({
              filename: path,
              status: 'skipped',
              warning: true,
              reason: `Output path collision with ${winningGuiSourceBase} (kept winning sprite pair)`,
              outputPath: formatTargetJavaPath(migratedGuiSprite),
            });
            continue;
          }
          // Restore pre-flattening stems before the legacy folder and filename pass.
          const javaSourcePath = targetJavaVersion.packFormat <= 3
            ? javaTextureForFormat(migratedGuiSprite, targetJavaVersion.packFormat)
            : migratedGuiSprite;
          targetPath = migrateJavaContainerSlotPath(
            migrateJavaSkyPath(
              migrateJavaGuiContainerPath(
                migrateJavaPath(javaSourcePath, sourcePackFormat, targetJavaVersion.packFormat, targetJavaVersion.id),
                targetJavaVersion.packFormat,
                targetJavaVersion.id
              ),
              targetJavaVersion.packFormat
            ),
            targetJavaVersion.packFormat
          );

        } else {
          targetPath = getTargetContext(atlasSlot?.canonical ?? relativePath, direction);
        }
      }

      const isRootPackIcon =
        relativePath === 'pack_icon.png' ||
        relativePath === 'pack.png' ||
        /^pack_icon\.tga$/i.test(relativePath);
      if (isRootPackIcon) {
        targetPath = null;
      }

      if (toBedrock && targetPath && !reference && unavailableSprite(targetPath, targetBedrockVersion.id)) {
        recordTrackedSkip(path, displayVersionWarning, 'UNSUPPORTED_TARGET', true);
        continue;
      }
      if (!mob && !sound?.target && (direction === 'bedrock-to-java' || direction === 'java-to-java') && targetPath) {
        targetPath = formatTargetJavaPath(targetPath);
        if (toLegacyCube && unsupportedCommandState(targetPath) &&
            !javaReferences?.referenced.has(relativePath.replace(/(?:_[ns])?\.png(?:\.mcmeta)?$/, '.png'))) {
          holdOriginal(path, content, 'Java 1.8 has no conditional state, chain or repeating command block');
          continue;
        }
        if (direction === 'bedrock-to-java' && !reference && !vanillaTextureWarning && missingSprite(targetPath)) {
          recordTrackedSkip(path, displayVersionWarning, 'UNSUPPORTED_TARGET', true);
          continue;
        }
        if (javaReferences && !vanillaTextureWarning && missingSprite(targetPath)) {
          if (javaReferences.referenced.has(relativePath.replace(/(?:_[ns])?\.png(?:\.mcmeta)?$/, '.png'))) {
            vanillaTextureWarning = 'No standard target texture. Kept as a dependency of supplied reference data';
          } else if (!unavailableSprite(relativePath, sourceJavaVersion?.id)) {
            recordClassifiedSkip(path, 'No equivalent texture name in target Java version', 'UNSUPPORTED_TARGET', true);
            continue;
          }
        }
        if (direction === 'bedrock-to-java' && targetPath.toLowerCase().startsWith('assets/minecraft/sounds/')) {
          targetPath = targetPath.toLowerCase();
        }
      } else if (!sound?.target && direction === 'java-to-bedrock' && targetPath && /^sounds\/.+\.(ogg|fsb|wav|mp3)$/i.test(targetPath)) {
        targetPath = targetPath.toLowerCase();
      }

      if (
        direction === 'bedrock-to-java' &&
        /^textures\/items\/potion_bottle_(?!drinkable\.|empty\.|splash\.|lingering\.)[^/]+\.(?:png|tga)$/i.test(relativePath)
      ) {
        recordClassifiedSkip(
          path,
          'Per-effect Bedrock potion textures cannot be restored in Java (base bottle + tinted potion overlay); potion colors come from the Java tint',
          'UNSUPPORTED_TARGET',
          true,
        );
        continue;
      }

      const isLegacyZombieVillagerFallback =
        direction === 'bedrock-to-java' &&
        /^textures\/entity\/zombie_villager\/zombie_villager\.(?:png|tga)$/i.test(relativePath);
      let isLowPriorityFallback = isLowPriorityBlockFallback || isLowPriorityGuiFallback || isLegacyZombieVillagerFallback;
      if (isLowPriorityFallback && targetPath && targetFiles[targetPath]) {
        report.skippedCount++;
        report.details.push({ filename: path, status: 'skipped', reason: 'Primary texture already present' });
        continue;
      }

      if (direction === 'java-to-bedrock' && /^assets\/(minecraft|realms)\/lang\/deprecated\.json$/i.test(relativePath)) {
        report.skippedCount++;
        report.details.push({ filename: path, status: 'skipped', reason: 'Java-only deprecated translation metadata' });
        continue;
      }

      let needsProcessing = false;
      if (targetPath) {
        if (direction === 'bedrock-to-java' && /\.fsb$/i.test(relativePath)) {
          needsProcessing = true;
        } else if (direction === 'java-to-bedrock') {
          if (
            (/\.(json|lang)$/i.test(relativePath) && targetPath.startsWith('texts/')) ||
            relativePath === 'assets/minecraft/texts/splashes.txt' ||
            relativePath.endsWith('.png.mcmeta')
          ) {
            needsProcessing = true;
          }
        } else if (direction === 'bedrock-to-java') {
          if (/^texts\/[^/]+\.lang$/i.test(relativePath)) {
            needsProcessing = true;
          } else if (isFlipbook) {
            needsProcessing = true;
          } else if (relativePath === 'splashes.json' || relativePath === 'texts/splashes.json') {
            needsProcessing = true;
          }
        } else if (direction === 'java-to-java') {
          if (/^assets\/(minecraft|realms)\/lang\/(?!deprecated\.json$)([^/]+)\.(json|lang)$/i.test(relativePath)) {
            needsProcessing = true;
          }
        }
      }

      if (targetPath) {
        if (!options.enableGuiConversion && !isModernSpriteHandled && !isPanoramaPath(relativePath) && (direction === 'java-to-bedrock' || direction === 'bedrock-to-java')) {
          if ((relativePath.includes('/gui/') || targetPath.includes('/gui/') || targetPath.startsWith('textures/ui/')) &&
              !/^(?:assets\/minecraft\/)?sounds\/.+\.(ogg|fsb|wav|mp3)$/i.test(targetPath)) {
            recordClassifiedSkip(path, 'GUI conversion disabled', 'UNSUPPORTED_TARGET');
            continue;
          }
        }

        let finalBytes: Uint8Array = sound?.bytes ?? mob?.bytes ?? javaReference?.bytes ?? bedrockAtlas?.changed.get(atlasPath) ?? content;
        let note = sound?.warning ?? mob?.warning ?? javaReference?.warning ?? vanillaTextureWarning;
        if (toBedrock && !targetSlots && namedAtlasSprites.some(s => targetPath === 'textures/' + s.bedrock + '.png')) {
          note ??= 'Unverified Bedrock target atlas. Check the image path and texture key';
        }
        if (changingBedrockVersion && /^textures\/ui\//i.test(relativePath) &&
            !bedrockGuiAvailable(relativePath, targetBedrockVersion.minEngineVersion)) {
          note = 'Preserved the original GUI image. No verified binding in target Bedrock';
        }
        if (crossEdition && !note && !reference && !water && !displayTextureFormat(relativePath) &&
            unverifiedFallback(relativePath, targetPath)) {
          note = 'Preserved at a fallback path outside sampled vanilla textures. A custom binding may be required';
        }
        if (direction === 'bedrock-to-java' && targetPath === 'assets/minecraft/textures/gui/sprites/hud/hotbar_selection.png') {
          note = 'Bedrock selection retained without cropping. Check the 24x24 to 24x23 highlight in Java';
        }
        if (changingBedrockVersion && isBedSheet(relativePath)) {
          note ??= unverifiedBedrockBed(sourceBedrockId) ?? unverifiedBedrockBed(targetBedrockVersion.id);
        }
        if (changingJavaVersion && isBedSheet(relativePath) && (!usesBedSheet(sourceJavaVersion) || !usesBedSheet(targetJavaVersion)) ||
            fromJava && (toBedrock || changingJavaVersion && usesBedSheet(targetJavaVersion)) &&
            /^assets\/minecraft\/textures\/blocks?\/(?:bed_(?:head|feet|down)|[a-z_]+_bed_(?:head|foot))(?:_[a-z]+)?\.png$/.test(relativePath)) {
          note = 'Bed block faces and entity sheets require different layouts. Kept without assembling a new model';
        }
        let isWarning = Boolean(note);
        let extractedFromFsb = false;

        // Since Java 1.13 the block sprite is a break particle, not the placed shell.
        const conduitParticle = toBedrock && sourcePackFormat >= 4 &&
          /^assets\/minecraft\/textures\/(?:block\/conduit|entity\/conduit\/break_particle)\.png(?:\.mcmeta)?$/.test(relativePath);
        if (conduitParticle && relativePath.endsWith('.mcmeta')) {
          recordClassifiedSkip(path, 'Conduit particle animation cannot animate the placed block', 'UNSUPPORTED_TARGET', true);
          continue;
        }
        if (conduitParticle) {
          note = 'Conduit break particle kept separately, not used for the placed block';
          isWarning = true;
        } else if (toBedrock && sourcePackFormat >= 4 && JAVA_CONDUIT.test(relativePath)) {
          const img = decodePngToRgbaSync(content);
          if (!img) {
            recordClassifiedSkip(path, 'Invalid Java conduit PNG', 'FORMAT_OR_DECODE_FAILED', true);
            continue;
          }
          // IHDR bit depth is at offset 24. Preserve 16-bit samples and custom animation layouts.
          const aligned = conduitPair && content[24] !== 16 && !javaSourcePaths?.has(path + '.mcmeta') &&
            alignJavaConduit(img, relativePath.endsWith('/base.png'));
          if (aligned) {
            finalBytes = aligned;
            originalConduitSizes.set(path, { width: img.width, height: img.height });
            note = 'Conduit UV matched the reference texture layout. In-game rendering is unverified';
          } else {
            note = 'Conduit UV alignment is unverified. Original canvas preserved';
          }
          isWarning = true;
        }

        if (needsProcessing) {
          if (direction === 'java-to-bedrock') {
            if (/\.(json|lang)$/i.test(relativePath) && targetPath.startsWith('texts/')) {
              const rawCode = targetPath.split('/').pop()?.replace(/\.lang$/i, '') || '';
              const bedrockCode = formatLocaleCode(rawCode, 'll_CC');
              const normalizedTarget = `texts/${bedrockCode}.lang`;
              const srcIsJson = relativePath.toLowerCase().endsWith('.json');
              const isPrimaryLangFormat = srcIsJson === (sourcePackFormat >= 4);
              const parsed = srcIsJson
                ? parseJsonLangEntries(strFromU8(content))
                : parseLangEntries(strFromU8(content), false);
              if (!parsed) {
                recordClassifiedSkip(path, 'Invalid language JSON format', 'FORMAT_OR_DECODE_FAILED');
                continue;
              }
              const mapped = mapLangEntries(parsed, 'java-to-bedrock', { legacyJava: !srcIsJson });
              let langMap = mergedLangs.get(normalizedTarget);
              if (!langMap) {
                langMap = new Map<string, string>();
                mergedLangs.set(normalizedTarget, langMap);
                report.convertedCount++; // One output per locale, even when JSON and .lang are merged.
              }
              let primarySet = mergedLangPrimaryKeys.get(normalizedTarget);
              if (!primarySet) {
                primarySet = new Set<string>();
                mergedLangPrimaryKeys.set(normalizedTarget, primarySet);
              }
              for (const [k, v] of mapped) {
                if (isPrimaryLangFormat) {
                  langMap.set(k, v);
                  primarySet.add(k);
                } else if (!primarySet.has(k)) {
                  langMap.set(k, v);
                }
              }
              if (bedrockCode) supportedLanguages.add(bedrockCode);

              report.details.push({ filename: path, status: 'converted', outputPath: normalizedTarget });
              continue;
            } else if (relativePath === 'assets/minecraft/texts/splashes.txt') {
              const lines = strFromU8(content).split(/\r?\n/).filter(l => l.trim().length > 0);
              finalBytes = strToU8(JSON.stringify({ splashes: lines }, null, 2));
              targetPath = 'texts/splashes.json';
            }

            if (relativePath.endsWith('.png.mcmeta')) {
              const bedrockPngPath = targetPath.replace(/\.mcmeta$/, '');
              if (
                (!bedrockPngPath.startsWith('textures/blocks/') &&
                  !(bedrockPngPath.startsWith('textures/particle/') && targetSlots?.has(bedrockPngPath.slice(0, -4)))) ||
                relativePath.startsWith('assets/minecraft/textures/entity/') ||
                /_[sn]\.png\.mcmeta$/i.test(relativePath)
              ) {
                recordClassifiedSkip(path, 'Bedrock flipbook_textures.json only supports block textures', 'UNSUPPORTED_TARGET');
                continue;
              }
              const flipbook = parseJavaAnimation(strFromU8(content), bedrockPngPath);
              if (flipbook) {
                const slot = targetSlots?.get(flipbook.flipbook_texture);
                if (slot && Array.isArray(slot.textures)) {
                  slot.textures.forEach((stem, index) => {
                    if (stem === flipbook.flipbook_texture) pendingBedrockFlipbooks.push({
                      sourcePath: path, entry: { ...flipbook, atlas_tile: slot.key, atlas_index: index },
                    });
                  });
                } else pendingBedrockFlipbooks.push({ sourcePath: path, entry: slot ? { ...flipbook, atlas_tile: slot.key } : flipbook });
              } else {
                report.skippedCount++;
                report.details.push({ filename: path, status: 'skipped', reason: 'Invalid or empty animation metadata' });
              }
              continue;
            }
          } else if (direction === 'bedrock-to-java') {
            if (/\.fsb$/i.test(relativePath)) {
              const extracted = await extractEmbeddedOggFromFsb5(content);
              if (extracted) {
                finalBytes = extracted;
                extractedFromFsb = true;
                if (/\.fsb$/i.test(targetPath)) {
                  targetPath = targetPath.replace(/\.fsb$/i, '.ogg');
                }
              } else {
                report.skippedCount++;
                report.details.push({ filename: path, status: 'skipped', reason: 'Unsupported FSB5 audio (no embedded Ogg stream)' });
                continue;
              }
            } else if (/^texts\/[^/]+\.lang$/i.test(relativePath)) {
              const rawCode = relativePath.replace(/^texts\//i, '').replace(/\.lang$/i, '');
              if (targetJavaVersion.packFormat >= 4) {
                const entries = mapLangEntries(parseLangEntries(strFromU8(content), true), 'bedrock-to-java');
                finalBytes = strToU8(serializeJsonLangEntries(entries));
                targetPath = `assets/minecraft/lang/${formatLocaleCode(rawCode, 'll_cc')}.json`;
              } else {
                const entries = mapLangEntries(parseLangEntries(strFromU8(content), false), 'bedrock-to-java', {
                  allowModernFallback: false,
                });
                finalBytes = strToU8(serializeLangEntries(entries));
                const style = targetJavaVersion.packFormat <= 2 ? 'll_CC' : 'll_cc';
                targetPath = `assets/minecraft/lang/${formatLocaleCode(rawCode, style)}.lang`;
              }
            } else if (isFlipbook) {
              let mappedCount = 0;
              try {
                const flipbooks = bedrockWater?.bookPath === relativePath.toLowerCase()
                  ? bedrockWater.book : parseJsonc(strFromU8(content));
                if (!Array.isArray(flipbooks)) {
                  recordClassifiedSkip(path, 'Invalid flipbook_textures.json format', 'FORMAT_OR_DECODE_FAILED');
                  continue;
                }
                for (const entry of flipbooks) {
                  if (!entry || typeof entry.flipbook_texture !== 'string') continue;
                  let rawTex = entry.flipbook_texture.trim().replace(/\\/g, '/').replace(/^\.?\//, '').toLowerCase();
                  rawTex = rawTex.replace(/\.(png|tga)$/i, '') + '.png';
                  const bPath = rawTex.startsWith('textures/') ? rawTex : 'textures/' + rawTex;
                  const binding = bedrockWater?.bindings.get(bPath);
                  if (binding ? binding.animation !== entry : /^(still|flowing)_water(_grey)?$/.test(entry.atlas_tile)) continue;
                  const tile = bedrockAtlas?.bound.get(bPath);
                  const particle = !tile && bedrockBlockParticle(bPath);
                  if (particle && (entry.atlas_tile !== particle || (entry.atlas_index ?? 0) !== 0)) continue;
                  if (!binding && (tile ? entry.atlas_index !== undefined && entry.atlas_index !== tile.index
                    : bedrockAtlas?.hidden.has(bPath))) continue;
                  const faces = tile && !binding
                    ? [tile, ...(tile.peers ?? [])].filter(p => p.tile === entry.atlas_tile).map(p => p.canonical)
                    : [bPath];
                  for (const face of faces) {
                    const jPath = binding?.target ?? getTargetContext(face, 'bedrock-to-java');
                    if (!jPath) continue;
                    pendingJavaFlipbooks.push({ sourcePath: path, javaPngPath: formatTargetJavaPath(jPath), entry, warning: vanillaTextureWarning });
                    mappedCount++;
                  }
                }
              } catch {
                report.skippedCount++;
                report.details.push({ filename: path, status: 'skipped', reason: 'Invalid flipbook_textures.json format' });
                continue;
              }
              if (mappedCount === 0) {
                const conflict = bedrockWater?.missing ? 'Missing or ambiguous water source for animation' : vanillaTextureWarning;
                if (conflict) {
                  recordClassifiedSkip(path, conflict, 'UNSUPPORTED_TARGET', true);
                  continue;
                }
                report.skippedCount++;
                report.details.push({ filename: path, status: 'skipped', reason: 'No matching animated block textures in flipbook_textures.json' });
              }
              continue;
            } else if (relativePath === 'splashes.json' || relativePath === 'texts/splashes.json') {
              try {
                const parsed = parseJsonc(strFromU8(content)) as any;
                const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.splashes) ? parsed.splashes : [];
                finalBytes = strToU8(list.map((s: any) => String(s)).join('\n'));
                targetPath = 'assets/minecraft/texts/splashes.txt';
              } catch {
                report.skippedCount++;
                report.details.push({ filename: path, status: 'skipped', reason: 'Invalid splashes.json format' });
                continue;
              }
            }
          } else if (direction === 'java-to-java') {
            const lm = relativePath.match(/^assets\/(minecraft|realms)\/lang\/([^/]+)\.(json|lang)$/i);
            if (lm) {
              const [, ns, rawCode, rawExt] = lm;
              const srcIsJson = rawExt.toLowerCase() === 'json';
              const dstWantsJson = targetJavaVersion.packFormat >= 4;
              const dstStyle = targetJavaVersion.packFormat <= 2 ? 'll_CC' : 'll_cc';
              const outCode = formatLocaleCode(rawCode, dstStyle);
              const outExt = dstWantsJson ? 'json' : 'lang';
              targetPath = `assets/${ns.toLowerCase()}/lang/${outCode}.${outExt}`;
              if (srcIsJson !== dstWantsJson) {
                if (targetFiles[targetPath]) {
                  report.skippedCount++;
                  report.details.push({ filename: path, status: 'skipped', reason: 'Primary language file already present' });
                  continue;
                }
                isLowPriorityFallback = true;
                if (srcIsJson && !dstWantsJson) {
                  const parsed = parseJsonLangEntries(strFromU8(content));
                  if (!parsed) {
                    recordClassifiedSkip(path, 'Invalid language JSON format', 'FORMAT_OR_DECODE_FAILED');
                    continue;
                  }
                  finalBytes = strToU8(serializeLangEntries(mapJavaLangEntries(parsed, '1.13-to-1.12')));
                } else {
                  const parsed = parseLangEntries(strFromU8(content), true);
                  finalBytes = strToU8(serializeJsonLangEntries(mapJavaLangEntries(parsed, '1.12-to-1.13')));
                }
              }
            }
          }
        }

        if (options.enableGuiConversion && direction === 'java-to-bedrock') {
          const guiMappings =
            relativePath === 'assets/minecraft/textures/gui/icons.png'
              ? getLegacyIconsToBedrockMappings(sourcePackFormat, targetBedrockVersion.minEngineVersion)
              : relativePath === 'assets/minecraft/textures/gui/widgets.png'
                ? WIDGETS_MAPPINGS
                : null;
          if (guiMappings) {
            try {
              const uiFiles = await processGuiSpriteSheet(content, guiMappings);
              // A sprite/atlas binding owns its role even when it has to be
              // skipped (e.g. an animation). Never reintroduce stale pixels.
              for (const name of Object.keys(uiFiles)) {
                const role = Object.hasOwn(HOTBAR_SLICE_MAPPINGS, name)
                  ? 'assets/minecraft/textures/gui/sprites/hud/hotbar.png'
                  : getBedrockToModernJavaGuiPath(name, 18);
                if (role && javaGui?.claimed.has(role)) delete uiFiles[name];
              }
              if (relativePath === 'assets/minecraft/textures/gui/icons.png') {
                uiFiles['textures/gui/icons.png'] = content;
              } else if (compareBedrockVersion(targetBedrockVersion.minEngineVersion, [1, 16, 0]) < 0) {
                uiFiles['textures/gui/gui.png'] = content;
              }
              writeSlicedOutputs(path, uiFiles);
            } catch (e) {
              console.warn("Failed to process GUI spritesheet:", e);
              report.errorCount++;
              report.details.push({ filename: path, status: 'error', reason: 'GUI image processing failed' });
            }
            continue;
          }
        } else if (
          explicitUiTgas && /^textures\/gui\/(?:icons|gui)\.(?:png|tga)$/.test(relativePath) &&
          (!relativePath.endsWith('.tga') || !filePaths.includes(path.slice(0, -4) + '.png'))
        ) {
          const bMappings = relativePath.startsWith('textures/gui/icons.')
              ? getLegacyIconsToBedrockMappings(6, targetBedrockVersion.minEngineVersion)
              : WIDGETS_MAPPINGS;
          try {
            const uiFiles = await processGuiSpriteSheet(content, bMappings);
            for (const name of explicitUiTgas) delete uiFiles[name];
            writeSlicedOutputs(path, uiFiles);
          } catch (e) {
            console.warn('Failed to upgrade Bedrock GUI spritesheet:', e);
            isWarning = true;
            note = 'GUI spritesheet upgrade failed, kept original';
          }
        }

        if (options.enableAudioReencode && /\.(ogg|wav|mp3)$/i.test(targetPath)) {
          if (/\.(wav|mp3)$/i.test(targetPath)) {
            const oggTarget = targetPath.replace(/\.(wav|mp3)$/i, '.ogg');
            if (targetFiles[oggTarget]) {
              report.skippedCount++;
              report.details.push({ filename: path, status: 'skipped', reason: 'OGG equivalent already present' });
              continue;
            }
          }
          onProgress?.(processedCount, report.totalFiles);
          lastProgressTime = performance.now();
          const audioRes = await reencodeAudio(finalBytes, { forceReencode: extractedFromFsb });
          if (audioRes.status === 'reencoded') {
            finalBytes = audioRes.data;
            if (/\.(wav|mp3)$/i.test(targetPath)) {
              targetPath = targetPath.replace(/\.(wav|mp3)$/i, '.ogg');
            }
          } else if (audioRes.status === 'failed') {
            note = 'Audio re-encode failed, using original';
            isWarning = true;
          } else if (direction === 'bedrock-to-java' && /\.(wav|mp3)$/i.test(targetPath)) {
            note = 'Unrecognized audio format, kept original';
            isWarning = true;
          }
        } else if (direction === 'bedrock-to-java' && /\.(wav|mp3)$/i.test(targetPath)) {
          note = 'Java Edition requires .ogg audio (enable Audio Re-encode beta)';
          isWarning = true;
        }

        if (direction === 'bedrock-to-java' && relativePath.toLowerCase().endsWith('.tga')) {
          const pngTarget = targetPath.replace(/\.tga$/i, '.png');
          if (allTargetTextures.has(pngTarget) && !lowPriorityFallbackTargets.has(pngTarget)) {
            report.skippedCount++;
            report.details.push({ filename: path, status: 'skipped', reason: 'PNG equivalent already present' });
            continue;
          }
          if (/^textures\/blocks?\/grass_side\.tga$/i.test(relativePath)) {
            targetPath = pngTarget;
          } else {
            try {
              const pngBytes = convertTgaToPng(finalBytes);
              if (pngBytes) {
                finalBytes = pngBytes;
                targetPath = pngTarget;
              } else {
                recordClassifiedSkip(path, 'TGA decode failed', 'FORMAT_OR_DECODE_FAILED');
                continue;
              }
            } catch (e) {
              console.warn("TGA to PNG conversion failed:", e);
              report.skippedCount++;
              report.details.push({ filename: path, status: 'skipped', reason: 'TGA conversion failed' });
              continue;
            }
          }
        }

        if (crossEdition && isBedSheet(relativePath)) {
          const warning = bedWarning ?? (beds?.inactive(relativePath) ? 'Non-standard bed color name. Layout preserved'
            : javaSourcePaths?.has(path + '.mcmeta') ? 'Bed sheet with custom metadata preserved' : undefined);
          const bed = !warning && alignBedSheet(finalBytes, toBedrock);
          if (bed) {
            finalBytes = bed;
            alignedBeds.add(path);
          } else {
            note = warning ?? 'Bed sheet preserved. Expected a 64x64 multiple without visible Bedrock-only rails';
            isWarning = true;
          }
        }

        if (reference && !reference.custom) {
          const aligned = alignVanillaSheet(finalBytes, reference);
          if (!aligned) {
            const reason = reference.material === 'magma' ? 'Invalid magma cube dimensions, material alpha or conflicting shared face colors'
              : reference.material === 'muzzle' ? 'Expected a 64x64 cow skin with an opaque muzzle front and no other lower artwork'
              : reference.changeHeight ? 'Invalid pig sheet size or painted pixels outside the target pig UVs'
              : reference.material === 'glow' || reference.material === 'charge'
              ? 'Unsupported ' + reference.model + ' dimensions or material alpha'
              : reference.model === 'blaze'
              ? 'Unsupported Blaze sheet. Expected a 64x32 multiple with transparent and uniformly painted pixels' +
                (toBedrock ? ' (alpha 255)' : ' (alpha 90 or 255)')
              : `Invalid vanilla texture; expected an integer multiple of ${reference.width}x${reference.height}`;
            recordClassifiedSkip(path, reason, 'UNSUPPORTED_TARGET', true);
            continue;
          }
          finalBytes = aligned;
        }

        if (direction === 'bedrock-to-java' && /^textures\/blocks?\/grass_side\.(png|tga)$/i.test(relativePath)) {
          const split = splitBedrockGrassSideForJava(finalBytes);
          if (split) {
            finalBytes = split.sidePng;
            if (split.overlayPng) {
              const overlayTarget = formatTargetJavaPath('assets/minecraft/textures/block/grass_block_side_overlay.png');
              const normOverlay = normalizeJavaBlockAtlasPng(overlayTarget, split.overlayPng);
              if (normOverlay && isSafePath(overlayTarget) && isValidJavaAssetPath(overlayTarget) && !targetFiles[overlayTarget]) {
                targetFiles[overlayTarget] = [normOverlay, { level: getFileCompressionLevel(overlayTarget) }];
                allTargetTextures.add(overlayTarget);
                const oDims = getPngDimensions(normOverlay);
                if (oDims) javaOutputPngDims.set(overlayTarget, oDims);
                report.convertedCount++;
                report.details.push({ filename: path, status: 'converted', outputPath: overlayTarget });
              }
            }
          }
        }

        if (
          (direction === 'java-to-bedrock' && isModernSpriteHandled) ||
          (direction === 'java-to-java' && targetJavaVersion.packFormat >= 46 && targetPath !== relativePath)
        ) {
          finalBytes = cropInset1pxIfLegacySlotSprite(guiSpriteColor(relativePath), finalBytes);
        } else if (
          direction === 'java-to-java' &&
          targetJavaVersion.packFormat >= 18 &&
          targetJavaVersion.packFormat < 46 &&
          targetPath !== relativePath
        ) {
          finalBytes = padInset1pxIfLegacySlotSprite(guiSpriteColor(targetPath), finalBytes);
        }

        if (direction === 'bedrock-to-java' && targetPath.endsWith('.png')) {
          const rawValidPng = convertTgaToPng(finalBytes);
          const sourceDims = rawValidPng && getPngDimensions(rawValidPng);
          if (water && (!sourceDims || sourceDims.height % sourceDims.width !== 0)) {
            recordClassifiedSkip(path, 'Invalid water image or incomplete water frame', 'FORMAT_OR_DECODE_FAILED', true);
            continue;
          }
          const validPng = rawValidPng && sourceDims
            ? prepareJavaAtlasImage(targetPath, rawValidPng)
            : null;
          if (!validPng) {
            report.skippedCount++;
            report.details.push({ filename: path, status: 'skipped', reason: 'Invalid or legacy non-mipmappable block texture' });
            continue;
          }
          finalBytes = validPng;
          if (water) {
            const greyTile = /^(still|flowing)_water_grey$/.test(water.tile);
            if (targetJavaVersion.packFormat <= 3) {
              const tinted = legacyWater(finalBytes, greyTile ? ocean : undefined, water.tile === 'flowing_water_grey');
              if (!tinted) {
                recordClassifiedSkip(path, 'Cannot decode water texture for legacy Java', 'FORMAT_OR_DECODE_FAILED', true);
                continue;
              }
              finalBytes = tinted.bytes;
              note = tinted.reason;
            } else if (!greyTile) {
              note = 'Water colors and alpha preserved. Java biome tint may change their appearance';
            }
            if (water.warning) note = [note, water.warning].filter(Boolean).join('. ');
            isWarning = Boolean(note);
          }
          const dims = getPngDimensions(validPng);
          if (!water && sourceDims && /^assets\/minecraft\/textures\/blocks?\//.test(targetPath) &&
              (sourceDims.width % 16 || sourceDims.height % 16)) {
            note ??= dims && dims.width === sourceDims.width && dims.height === sourceDims.height
              ? 'Non-standard block resolution preserved. Check mipmaps and frame layout in Java'
              : 'Java block compatibility adjustment applied to the source dimensions';
            isWarning = true;
          }
          if (dims) javaOutputPngDims.set(targetPath, dims);
        } else if ((/^assets\/minecraft\/textures\/blocks?\/water_(still|flow)\.png$/.test(relativePath) ||
          (direction === 'java-to-java' && targetJavaVersion.id === '1.12.2' && relativePath === 'assets/minecraft/textures/block/water_overlay.png')) &&
            ((toBedrock && sourcePackFormat <= 3) || (direction === 'java-to-java' && (sourcePackFormat <= 3) !== (targetJavaVersion.packFormat <= 3)))) {
          const tinted = javaOcean && relativePath.startsWith('assets/minecraft/textures/block/')
            ? legacyWater(finalBytes, javaOcean, relativePath.endsWith('/water_flow.png')) : undefined;
          if (tinted) finalBytes = tinted.bytes;
          note = tinted?.reason ?? 'Water tint changed in Java 1.13. Original water colors and alpha preserved, target biome appearance unverified';
          isWarning = true;
        }

        // Same edition metadata update
        if (direction === 'java-to-java' && relativePath === 'pack.mcmeta') {
          const json = packInput.je;
          if (!json || !packInput.range) {
            finalBytes = strToU8(generateMcmetaContent(packDescription, targetJavaVersion.packFormat));
            isWarning = true;
            note = 'Invalid pack.mcmeta. Generated metadata for the selected target';
          } else if (sourceJavaVersion?.id !== targetJavaVersion.id || !packInput.range.matches(targetJavaVersion.packFormat)) {
            json.pack.pack_format = targetJavaVersion.packFormat;
            if (overlaySources) delete json.overlays;
            delete json.pack.supported_formats;
            if (targetJavaVersion.packFormat >= 69) {
              json.pack.min_format = targetJavaVersion.packFormat;
              json.pack.max_format = targetJavaVersion.packFormat === 97 ? [97, 1] : targetJavaVersion.packFormat;
            } else {
              delete json.pack.min_format;
              delete json.pack.max_format;
            }
            finalBytes = strToU8(JSON.stringify(json, null, 2));
          }
        } else if (direction === 'bedrock-to-bedrock' && relativePath === 'manifest.json') {
          const json = packInput.be;
          if (!json?.header || (!packInput.bedrockDeclared && detectedSourceBedrockMinEngine?.join('.') !== targetBedrockVersion.id)) {
            finalBytes = strToU8(generateManifestContent(packName, packDescription, headerUuid, moduleUuid, targetBedrockVersion.minEngineVersion));
            isWarning = true;
            note = 'Invalid manifest.json. Generated a resource manifest for the selected target';
          } else if (sourceBedrockId !== targetBedrockVersion.id &&
                     detectedSourceBedrockMinEngine?.join('.') !== targetBedrockVersion.id) {
            json.header.min_engine_version = typeof json.header.min_engine_version === 'string'
              ? targetBedrockVersion.id : targetBedrockVersion.minEngineVersion;
            finalBytes = strToU8(JSON.stringify(json, null, 2));
          }
        } else if (direction === 'java-to-java' && /^assets\/minecraft\/(optifine|mcpatcher)\/sky\/.+\.properties$/i.test(relativePath)) {
          finalBytes = strToU8(migrateJavaSkyProperties(strFromU8(finalBytes), targetJavaVersion.packFormat));
        }

        if (direction === 'java-to-bedrock') {
          if (!conduitParticle && relativePath.startsWith('assets/minecraft/textures/block/')) {
            convertedBlockTextures.add(relativePath);
          } else if (relativePath.startsWith('assets/minecraft/textures/item/')) {
            convertedItemTextures.add(relativePath);
          }
        }

        if (!isSafePath(targetPath) || ((direction === 'bedrock-to-java' || direction === 'java-to-java') && !isValidJavaAssetPath(targetPath))) {
          report.skippedCount++;
          report.details.push({ filename: path, status: 'skipped', reason: 'Invalid or unsafe target path' });
          continue;
        }

        if (targetPath.endsWith('.png') || targetPath.endsWith('.tga')) {
          allTargetTextures.add(targetPath);
        }

        if (
          (direction === 'java-to-java' && relativePath === 'pack.mcmeta') ||
          (direction === 'bedrock-to-bedrock' && relativePath === 'manifest.json')
        ) {
          pendingSameEditionMetadata = {
            path,
            outputPath: targetPath,
            bytes: finalBytes,
            warning: isWarning,
            reason: note,
          };
          continue;
        }

        const isTgaSource = relativePath.toLowerCase().endsWith('.tga');
        const alreadyWritten = Boolean(targetFiles[targetPath]);
        const targetIsFallback = lowPriorityFallbackTargets.has(targetPath);
        const targetIsTga = tgaWrittenTargets.has(targetPath);
        const collisionAction = decideCollisionAction(
          alreadyWritten,
          isLowPriorityFallback,
          targetIsFallback,
          direction === 'bedrock-to-java',
          isTgaSource,
          targetIsTga
        );
        const replacedFallback = collisionAction === 2 && targetIsFallback;

        if (collisionAction === 1) {
          const winnerPath = targetFileWinners.get(targetPath) ?? targetPath;
          report.skippedCount++;
          report.details.push({
            filename: path,
            status: 'skipped',
            warning: true,
            reason: `Output path collision with ${reportSource(winnerPath)} (kept)`,
            outputPath: targetPath,
          });
          continue;
        }

        if (collisionAction === 2) {
          demoteReplacedDetail(targetPath, path);
        }

        if (isLowPriorityFallback) {
          lowPriorityFallbackTargets.add(targetPath);
        } else if (replacedFallback) {
          lowPriorityFallbackTargets.delete(targetPath);
        }
        if (direction === 'bedrock-to-java' && isTgaSource) {
          tgaWrittenTargets.add(targetPath);
        } else {
          tgaWrittenTargets.delete(targetPath);
        }

        targetFiles[targetPath] = [finalBytes, { level: getFileCompressionLevel(targetPath) }];
        targetFileWinners.set(targetPath, path);
        if (!alreadyWritten) {
          report.convertedCount++;
        }
        const detail: ConversionResult = {
          filename: path,
          status: 'converted',
          outputPath: targetPath,
          ...(isWarning ? { warning: true } : {}),
          ...(note ? { reason: note } : {})
        };
        if (water || claimedBedrockPbrFiles.get(relativePath.toLowerCase())?.sharedColor) recordTrackedConverted(detail);
        else report.details.push(detail);
        targetFileDetails.set(targetPath, detail);
        if (direction === 'bedrock-to-java' && /\/(?:grass_block_snow|grass_side_snowed)\.png$/.test(targetPath)) {
          snowSource = content;
        }
        if (mob?.archive) heldOriginals.push([content, detail, relativePath.replace(/^assets\/minecraft\/textures\/entity\//, '')]);
        const extra = sound?.extraDefinition ?? javaReference?.extraDefinition;
        if (extra && !targetFiles[extra.path]) {
          targetFiles[extra.path] = [extra.bytes, { level: getFileCompressionLevel(extra.path) }];
          report.convertedCount++;
          report.details.push({ filename: path, status: 'converted', outputPath: extra.path });
        }
      } else {
        // Special metadata and icon handling (deferred to Finalization so metadata/icon-only packs don't bypass zero-converted guard)
        const isResourceSubpath = /^(?:assets|textures|sounds|models|texts|lang|subpacks)\//i.test(relativePath);
        const isNestedIcon =
          !isResourceSubpath && (relativePath.endsWith('/pack_icon.png') || relativePath.endsWith('/pack.png'));
        if (direction === 'java-to-bedrock' && relativePath === 'pack.mcmeta') {
          sourcePackMcmetaPath = path;
        } else if (direction === 'bedrock-to-java' && relativePath === 'manifest.json') {
          sourceManifestPath = path;
        } else if (
          relativePath === 'pack_icon.png' ||
          relativePath === 'pack.png' ||
          /^pack_icon\.tga$/i.test(relativePath) ||
          isNestedIcon
        ) {
          const iconName =
            direction === 'java-to-bedrock' || direction === 'bedrock-to-bedrock' ? 'pack_icon.png' : 'pack.png';
          const isRoot =
            relativePath === 'pack_icon.png' ||
            relativePath === 'pack.png' ||
            /^pack_icon\.tga$/i.test(relativePath);
          if (pendingPackIcon) {
            if (isRoot && !pendingPackIcon.isRoot) {
              report.skippedCount++;
              report.details.push({ filename: pendingPackIcon.path, status: 'skipped', reason: 'Pack icon already present' });
              pendingPackIcon = { path, iconName, content, isRoot };
            } else {
              report.skippedCount++;
              report.details.push({ filename: path, status: 'skipped', reason: 'Pack icon already present' });
            }
          } else {
            pendingPackIcon = { path, iconName, content, isRoot };
          }
        } else if (fontAsset) {
          recordClassifiedSkip(path, 'No compatible cross-edition font mapping (Beta)', 'UNSUPPORTED_TARGET', true);
        } else {
          let reason = 'Unsupported or unmapped file';
          if (relativePath.includes('blockstates/') || relativePath.includes('models/')) {
            reason = 'Custom models/blockstates are currently not supported';
          } else if (relativePath.includes('mcpatcher/') || relativePath.includes('optifine/')) {
            reason = 'OptiFine/MCPatcher assets are not supported by vanilla Bedrock';
          } else if (relativePath.includes('font/') && relativePath.endsWith('.bin')) {
            reason = 'Custom font glyph data is incompatible';
          }

          if (direction === 'java-to-bedrock' && relativePath.startsWith('data/')) {
            recordClassifiedSkip(path, reason, 'NON_RESOURCE');
          } else if (direction === 'java-to-bedrock' &&
            /^assets\/[a-z0-9_.-]+\/textures\/[a-z0-9/._-]+\.png$/.test(relativePath)) {
            // All target path rules have already been tried for this Java texture.
            recordClassifiedSkip(path, reason, 'UNSUPPORTED_TARGET');
          } else {
            report.skippedCount++;
            report.details.push({ filename: path, status: 'skipped', reason });
          }
        }
      }
    } catch (err) {
      report.errorCount++;
      report.details.push({
        filename: path,
        status: 'error',
        reason: err instanceof Error ? err.message : 'Unknown error'
      });
    }
  }

  if (javaPaintings.size) {
    let atlas: ReturnType<typeof packPaintings>;
    try {
      atlas = packPaintings(javaPaintings);
    } catch {
      atlas = null;
    }
    const sources = [...javaPaintings.values()];
    if (typeof atlas === 'string' || atlas === null) {
      for (const { sourcePath } of sources) {
        recordClassifiedSkip(sourcePath, atlas ?? 'Failed to process painting atlas',
          atlas === null ? 'FORMAT_OR_DECODE_FAILED' : 'UNSUPPORTED_TARGET', true);
      }
    } else {
      writeSlicedOutputs(sources[0].sourcePath, { [PAINTING_ATLAS]: atlas }, undefined, true);
      for (const { sourcePath } of sources.slice(1)) {
        report.details.push({ filename: sourcePath, status: 'converted', outputPath: PAINTING_ATLAS, reason: 'Merged into painting atlas' });
      }
    }
    javaPaintings.clear();
  }

  for (const [peer] of sharedInputs) {
    const filename = packRoot + peer;
    const outputPath = mergedVanillaTextures.get(peer);
    if (outputPath) report.details.push({ filename, status: 'converted', outputPath, reason: 'Merged with matching body textures' });
    else recordTrackedSkip(filename, /_[sn]\.png$/i.test(peer)
      ? 'The saddle PBR map needs a matching body map and the same resolution'
      : 'No compatible body for this shared material mask', 'UNSUPPORTED_TARGET', true);
  }
  for (const [peer, { source, bytes, conflict, owners }] of sharedOutputs) {
    const collides = conflict || !!targetFiles[peer];
    if (bytes && !collides) writeSlicedOutputs(source, { [peer]: bytes });
    if (owners[0].outputPath === peer) {
      // The Bedrock alternate is a separate input. Count it once even
      // when several coats supply the same single Java output.
      for (const detail of owners) {
        if (collides) recordTrackedSkip(detail.filename, 'Conflicting shared material masks', 'UNSUPPORTED_TARGET', true);
        else if (detail.filename !== source) recordTrackedConverted(detail);
        else Object.assign(targetFileDetails.get(peer)!, detail);
      }
    } else if (collides) {
      for (const detail of owners) {
        detail.warning = true;
        detail.reason = 'Conflicting shared material masks. Only the body colors were retained';
      }
    }
  }

  if (pendingDonkeySaddle) {
    recordClassifiedSkip(pendingDonkeySaddle.path, 'Donkey saddle could not be merged with the matching body texture', 'UNSUPPORTED_TARGET', true);
  }
  if (pendingDrownedOuter) {
    recordClassifiedSkip(pendingDrownedOuter.path, 'Drowned outer layer could not be merged with the matching body texture', 'UNSUPPORTED_TARGET', true);
  }

  // Split the actual supplied sheet first. Direct sprites have priority,
  // but a partial hotbar still needs the original strip for missing slots.
  const selection = 'textures/ui/selected_hotbar_slot.png';
  const highlight = targetFileDetails.get(selection);
  if (direction === 'java-to-bedrock' && highlight) {
    const selected = targetFiles[selection];
    if (Array.isArray(selected) && selected[0] instanceof Uint8Array) {
      const padded = await bedrockSelection(selected[0], highlight.filename.endsWith('/gui/widgets.png'));
      if (padded) selected[0] = padded;
      highlight.warning = true;
      highlight.reason = padded
        ? 'Java selection placed at native scale with a transparent bottom row for the 24x24 Bedrock control'
        : 'Custom selection dimensions preserved. Verify the 24x24 Bedrock control';
    }
  }

  const hotbar = 'assets/minecraft/textures/gui/sprites/hud/hotbar.png';
  let hotbarBase: GuiImage | undefined;
  for (const sheet of pendingBedrockLegacyGuiSheets) {
    // The sampled Bedrock icons.png is identical before and after the
    // freezing update. Only dedicated UI images identify the new states.
    const spec = getJavaSheetToModernSprites(sheet.relativePath, 6, targetJavaVersion.packFormat);
    if (!spec) continue;
    try {
      const sliced = await processGuiSpriteSheet(sheet.bytes, spec.mappings, { skipTransparent: true });
      if (pendingBedrockHotbarParts.size && sliced[hotbar]) {
        hotbarBase = { sourcePath: sheet.sourcePath, bytes: sliced[hotbar] };
        delete sliced[hotbar];
      }
      if (!Object.keys(sliced).length && sheet.sourcePath !== hotbarBase?.sourcePath) {
        skipGui(sheet.sourcePath, 'No visible mapped GUI regions in the Bedrock sheet');
      }
      writeSlicedOutputs(sheet.sourcePath, sliced, spec.mcmetas);
    } catch {
      skipGui(sheet.sourcePath, 'Invalid Bedrock GUI sheet size or encoding');
    }
  }
  if (pendingBedrockHotbarParts.size) {
    const joined = await joinHotbar(pendingBedrockHotbarParts, hotbarBase, skipGui);
    if (joined) writeSlicedOutputs(joined.sourcePath, { [hotbar]: joined.bytes });
  }
  for (const [out, { base, parts }] of pendingGuiSheets) {
    if (!isSafePath(out) || !isValidJavaAssetPath(out)) continue;
    const width = /\/villager2?\.png$/.test(out) ? 512 : 256;
    if (base && !parts.length && isJavaContainerSheetPath(out)) {
      writeSlicedOutputs(base.sourcePath, { [out]: base.bytes });
      for (const [suffix, map] of base.maps ?? []) {
        writeSlicedOutputs(map.sourcePath, { [guiMapPath(out, suffix)]: map.bytes });
      }
      continue;
    }
    const layers = await patchGuiSheet(base, parts, width, 256, skipGui);
    for (const [suffix, image] of layers) {
      writeSlicedOutputs(image.sourcePath, { [guiMapPath(out, suffix)]: image.bytes });
    }
  }
  pendingGuiSheets.clear();
  pendingBedrockHotbarParts.clear();
  pendingBedrockLegacyGuiSheets.length = 0;

  // Container GUI Composition Phase
  if (direction === 'java-to-bedrock' && pendingJavaContainers.size > 0) {
    try {
      const extracted = await extractBedrockContainerAssetsFromJava(pendingJavaContainers, targetBedrockVersion.minEngineVersion, sourcePackFormat);
      const sourcesWithOutputs = new Set<string>();
      for (const item of extracted) {
        sourcesWithOutputs.add(item.sourcePath);
        if (targetFiles[item.outPath] || !isSafePath(item.outPath)) continue;
        targetFiles[item.outPath] = [item.bytes, { level: getFileCompressionLevel(item.outPath) }];
        allTargetTextures.add(item.outPath);
        report.convertedCount++;
        report.details.push({ filename: item.sourcePath, status: 'converted', outputPath: item.outPath });
      }
      const hasSharedTheme = Boolean(targetFiles['textures/ui/dialog_background_opaque.png']);
      for (const [relPath, entry] of pendingJavaContainers.entries()) {
        if (!sourcesWithOutputs.has(entry.sourcePath)) {
          report.skippedCount++;
          const isValidPng = Boolean(getPngDimensions(entry.bytes));
          report.details.push({
            filename: entry.sourcePath,
            status: 'skipped',
            reason: !isValidPng
              ? 'Invalid or corrupt container GUI image'
              : hasSharedTheme && isSharedBedrockThemeContainer(relPath)
                ? 'Covered by shared Bedrock container theme (dialog_background_opaque / cell_image)'
                : 'No Bedrock container UI mapping for this sheet',
          });
        }
      }
    } catch (e) {
      console.warn('Failed to extract Bedrock container assets:', e);
      for (const entry of pendingJavaContainers.values()) {
        report.errorCount++;
        report.details.push({ filename: entry.sourcePath, status: 'error', reason: 'Container GUI processing failed' });
      }
    }
  } else if (direction === 'bedrock-to-java' && options.enableGuiConversion && pendingBedrockContainerUi.size > 0) {
    try {
      const partBytes = new Map<string, Uint8Array>();
      for (const [normPath, entry] of pendingBedrockContainerUi.entries()) {
        partBytes.set(normPath, entry.bytes);
      }
      const { out, used } = await synthesizeJavaContainersFromBedrock(partBytes, targetJavaVersion.packFormat, targetJavaVersion.id);
      for (const [outPath, outBytes] of Object.entries(out)) {
        if (!isSafePath(outPath) || !isValidJavaAssetPath(outPath) || targetFiles[outPath]) continue;
        const theme = pendingBedrockContainerUi.get('textures/ui/dialog_background_opaque.png')!;
        targetFiles[outPath] = [outBytes, { level: getFileCompressionLevel(outPath) }];
        allTargetTextures.add(outPath);
        report.convertedCount++;
        report.details.push({
          filename: theme.sourcePath, status: 'converted', outputPath: outPath, warning: true,
          reason: 'Approximate GUI theme from supplied panel and cells. Bedrock screen layout and bindings are not transferred',
        });
      }
      for (const [name, entry] of pendingBedrockContainerUi) {
        if (entry.emittedAsModernSprite || used.has(name)) continue;
        skipGui(entry.sourcePath, used.size
          ? 'Incomplete or unsupported container state. Missing required sprites or incompatible sizes'
          : 'Missing or incompatible panel/cell theme. Requires supplied images at a supported scale (1–4x)');
      }
    } catch (e) {
      console.warn('Failed to synthesize Java containers from Bedrock:', e);
      for (const entry of pendingBedrockContainerUi.values()) {
        if (entry.emittedAsModernSprite) continue;
        report.errorCount++;
        report.details.push({ filename: entry.sourcePath, status: 'error', reason: 'Container GUI processing failed' });
      }
    }
  }

  // Custom Sky Composition Phase
  if (direction === 'java-to-bedrock' && pendingJavaSkyFiles.size > 0) {
    let lowerSourceMap: Map<string, Uint8Array> | null = null;
    const readPackFile = (relPath: string): Uint8Array | null => {
      if (!isSafePath(relPath)) return null;
      const direct = sourceFiles[`${packRoot}${relPath}`];
      if (direct) return direct;
      if (!lowerSourceMap) {
        lowerSourceMap = new Map<string, Uint8Array>();
        for (const [k, v] of Object.entries(sourceFiles)) {
          if (k.startsWith(packRoot)) {
            lowerSourceMap.set(k.slice(packRoot.length).toLowerCase(), v);
          }
        }
      }
      return lowerSourceMap.get(relPath.toLowerCase()) ?? null;
    };

    try {
      const skyResult = await convertJavaSkyToBedrockCubemap(pendingJavaSkyFiles, readPackFile);
      if (skyResult) {
        for (const [outPath, outBytes] of Object.entries(skyResult.files)) {
          if (!isSafePath(outPath)) continue;
          targetFiles[outPath] = [outBytes, { level: getFileCompressionLevel(outPath) }];
          allTargetTextures.add(outPath);
          report.convertedCount++;
          report.details.push({ filename: skyResult.selectedSourcePath, status: 'converted', outputPath: outPath });
        }
        for (const [rel, entry] of pendingJavaSkyFiles.entries()) {
          if (rel === skyResult.selectedRelPath) continue;
          report.skippedCount++;
          let reason = 'Bedrock supports a single overworld cubemap (secondary sky layer skipped)';
          if (/(?:^|\/)(sun|moon_phases)\.properties$/i.test(rel)) {
            reason = 'OptiFine celestial properties are not supported by vanilla Bedrock';
          } else if (rel === skyResult.selectedPropertiesRelPath) {
            reason = 'Sky properties applied to Bedrock overworld cubemap';
          }
          report.details.push({ filename: entry.sourcePath, status: 'skipped', reason });
        }
      } else {
        for (const entry of pendingJavaSkyFiles.values()) {
          report.skippedCount++;
          report.details.push({
            filename: entry.sourcePath,
            status: 'skipped',
            reason: 'No compatible 3x2 OptiFine/MCPatcher skybox found',
          });
        }
      }
    } catch (e) {
      console.warn('Failed to convert Java custom sky:', e);
      for (const entry of pendingJavaSkyFiles.values()) {
        report.errorCount++;
        report.details.push({ filename: entry.sourcePath, status: 'error', reason: 'Sky image processing failed' });
      }
    }
  } else if (direction === 'bedrock-to-java' && pendingBedrockCubemap.size > 0) {
    const faceMap = new Map<number, Uint8Array>();
    for (const [idx, entry] of pendingBedrockCubemap.entries()) {
      faceMap.set(idx, entry.bytes);
    }
    try {
      const javaSky = await composeBedrockCubemapToOptiFineSky(faceMap, targetJavaVersion.packFormat);
      if (
        javaSky &&
        isSafePath(javaSky.pngPath) &&
        isValidJavaAssetPath(javaSky.pngPath) &&
        isSafePath(javaSky.propertiesPath) &&
        isValidJavaAssetPath(javaSky.propertiesPath)
      ) {
        targetFiles[javaSky.pngPath] = [javaSky.pngBytes, { level: getFileCompressionLevel(javaSky.pngPath) }];
        allTargetTextures.add(javaSky.pngPath);
        targetFiles[javaSky.propertiesPath] = [
          strToU8(javaSky.propertiesContent),
          { level: getFileCompressionLevel(javaSky.propertiesPath) },
        ];
        report.convertedCount += 2;
        report.details.push({
          filename: 'textures/environment/overworld_cubemap/cubemap_*.png',
          status: 'converted',
          outputPath: javaSky.pngPath,
        });
        report.details.push({
          filename: 'textures/environment/overworld_cubemap/cubemap_*.png',
          status: 'converted',
          outputPath: javaSky.propertiesPath,
        });
      } else {
        report.errorCount++;
        report.details.push({
          filename: 'textures/environment/overworld_cubemap/cubemap_*.png',
          status: 'error',
          reason: 'Failed to decode Bedrock overworld cubemap',
        });
      }
    } catch (e) {
      console.warn('Failed to compose Bedrock cubemap:', e);
      report.errorCount++;
      report.details.push({
        filename: 'textures/environment/overworld_cubemap/cubemap_*.png',
        status: 'error',
        reason: 'Sky image processing failed',
      });
    }
  }

  // Release decompressed input map entries now that all sourceFiles readers have finished
  for (const key of Object.keys(sourceFiles)) {
    delete sourceFiles[key];
  }
  pendingJavaContainers.clear();
  pendingBedrockContainerUi.clear();
  pendingJavaSkyFiles.clear();
  pendingBedrockCubemap.clear();

  // Grass block side composition phase (Java grass_block_side + _overlay -> Bedrock grass_side.tga)
  if (direction === 'java-to-bedrock' && (pendingJavaGrassSide || pendingJavaGrassSideOverlay)) {
    const sourceLabel = pendingJavaGrassSide?.sourcePath ?? pendingJavaGrassSideOverlay!.sourcePath;
    try {
      const grassTga = compositeJavaGrassSideToBedrockTga(
        pendingJavaGrassSide?.bytes ?? null,
        pendingJavaGrassSideOverlay?.bytes ?? null
      );
      if (grassTga) {
        const outPath = 'textures/blocks/grass_side.tga';
        targetFiles[outPath] = [grassTga, { level: getFileCompressionLevel(outPath) }];
        allTargetTextures.add(outPath);
        report.convertedCount++;
        report.details.push({ filename: sourceLabel, status: 'converted', outputPath: outPath });
      } else {
        report.skippedCount++;
        report.details.push({ filename: sourceLabel, status: 'skipped', reason: 'Invalid or corrupt grass_block_side texture' });
      }
      if (pendingJavaGrassSide && getPngDimensions(pendingJavaGrassSide.bytes)) {
        const carriedPath = 'textures/blocks/grass_side_carried.png';
        targetFiles[carriedPath] = [pendingJavaGrassSide.bytes, { level: getFileCompressionLevel(carriedPath) }];
        allTargetTextures.add(carriedPath);
        report.convertedCount++;
        report.details.push({ filename: pendingJavaGrassSide.sourcePath, status: 'converted', outputPath: carriedPath });
      }
    } catch (e) {
      console.warn('Failed to composite grass_block_side:', e);
      report.errorCount++;
      report.details.push({ filename: sourceLabel, status: 'error', reason: 'Grass texture compositing failed' });
    }
  }

  // Dial Item Composition / Slicing Phase (compass, recovery_compass, clock)
  if (direction === 'java-to-bedrock') {
    for (const spec of Object.values(DIAL_ITEM_SPECS)) {
      const framesMap = pendingJavaDialFrames.get(spec.kind);
      const strip = pendingJavaDialStrips.get(spec.kind);
      if ((!framesMap || framesMap.size === 0) && !strip) continue;

      const sourceLabels: string[] = [];
      if (framesMap) {
        for (const f of framesMap.values()) sourceLabels.push(f.sourcePath);
      }
      if (strip) sourceLabels.push(strip.sourcePath);
      const primarySource = sourceLabels[0];

      if (spec.bedrockMinEngine && compareBedrockVersion(targetBedrockVersion.minEngineVersion, spec.bedrockMinEngine) < 0) {
        for (const src of sourceLabels) {
          report.skippedCount++;
          report.details.push({ filename: src, status: 'skipped', reason: 'Unsupported in target Bedrock version' });
        }
        continue;
      }

      let result: { atlasPng: Uint8Array; iconPng: Uint8Array } | null = null;
      try {
        if (framesMap && framesMap.size > 0) {
          const rawFrames = new Map<number, Uint8Array>();
          for (const [idx, f] of framesMap.entries()) rawFrames.set(idx, f.bytes);
          result = stitchDialAtlas(rawFrames, spec);
        } else if (strip) {
          const sliced = sliceDialAtlas(strip.bytes, spec);
          if (sliced) {
            result = { atlasPng: sliced.stripPng, iconPng: sliced.iconPng };
          }
        }
      } catch (e) {
        console.warn(`Failed to process dial ${spec.kind}:`, e);
        for (const src of sourceLabels) {
          report.errorCount++;
          report.details.push({ filename: src, status: 'error', reason: 'Dial texture processing failed' });
        }
        continue;
      }

      if (result) {
        for (const atlasPath of spec.bedrockAtlasPaths) {
          if (isSafePath(atlasPath) && !targetFiles[atlasPath]) {
            targetFiles[atlasPath] = [result.atlasPng, { level: getFileCompressionLevel(atlasPath) }];
            allTargetTextures.add(atlasPath);
            report.convertedCount++;
            report.details.push({ filename: primarySource, status: 'converted', outputPath: atlasPath });
          }
        }
        for (const icon of spec.bedrockIcons) {
          if (isSafePath(icon.path) && !targetFiles[icon.path]) {
            targetFiles[icon.path] = [result.iconPng, { level: getFileCompressionLevel(icon.path) }];
            allTargetTextures.add(icon.path);
            extraItemTextureEntries[icon.itemTextureKey] = icon.path.replace(/\.png$/i, '');
            report.convertedCount++;
            report.details.push({ filename: primarySource, status: 'converted', outputPath: icon.path });
          }
        }
      } else {
        for (const src of sourceLabels) {
          report.skippedCount++;
          report.details.push({ filename: src, status: 'skipped', reason: 'Failed to decode dial texture' });
        }
      }
    }
  } else if (direction === 'bedrock-to-java') {
    for (const iconEntry of pendingBedrockDialIcons) {
      report.skippedCount++;
      report.details.push({ filename: iconEntry.sourcePath, status: 'skipped', reason: 'Bedrock static dial icon (Java uses *_atlas frames)' });
    }
    for (const [kind, entry] of pendingBedrockDialAtlases.entries()) {
      const spec = DIAL_ITEM_SPECS[kind];
      if (targetJavaVersion.packFormat < spec.javaMinPackFormat) {
        report.skippedCount++;
        report.details.push({ filename: entry.sourcePath, status: 'skipped', reason: 'Unsupported in target Java version' });
        continue;
      }
      let sliced: ReturnType<typeof sliceDialAtlas> = null;
      try {
        sliced = sliceDialAtlas(entry.bytes, spec);
      } catch (e) {
        console.warn(`Failed to slice Bedrock dial ${kind}:`, e);
        report.errorCount++;
        report.details.push({ filename: entry.sourcePath, status: 'error', reason: 'Dial texture processing failed' });
        continue;
      }
      if (!sliced) {
        report.skippedCount++;
        report.details.push({ filename: entry.sourcePath, status: 'skipped', reason: 'Invalid or corrupt dial atlas texture' });
        continue;
      }
      if (targetJavaVersion.packFormat === 1) {
        const outPath = `assets/minecraft/textures/items/${spec.javaBase}.png`;
        if (isSafePath(outPath) && !targetFiles[outPath]) {
          targetFiles[outPath] = [sliced.stripPng, { level: getFileCompressionLevel(outPath) }];
          allTargetTextures.add(outPath);
          report.convertedCount++;
          report.details.push({ filename: entry.sourcePath, status: 'converted', outputPath: outPath });
        }
      } else {
        const dir = targetJavaVersion.packFormat <= 3 ? 'assets/minecraft/textures/items' : 'assets/minecraft/textures/item';
        for (let i = 0; i < sliced.frames.length; i++) {
          const outPath = `${dir}/${spec.javaBase}_${String(i).padStart(2, '0')}.png`;
          if (isSafePath(outPath) && isValidJavaAssetPath(outPath) && !targetFiles[outPath]) {
            targetFiles[outPath] = [sliced.frames[i], { level: getFileCompressionLevel(outPath) }];
            allTargetTextures.add(outPath);
            report.convertedCount++;
            report.details.push({ filename: entry.sourcePath, status: 'converted', outputPath: outPath });
          }
        }
      }
    }
  } else if (direction === 'java-to-java') {
    if (sourcePackFormat === 1 && targetJavaVersion.packFormat >= 2) {
      const dir = targetJavaVersion.packFormat <= 3 ? 'assets/minecraft/textures/items' : 'assets/minecraft/textures/item';
      for (const [kind, strip] of pendingJavaDialStrips.entries()) {
        const spec = DIAL_ITEM_SPECS[kind];
        let sliced: ReturnType<typeof sliceDialAtlas> = null;
        try {
          sliced = sliceDialAtlas(strip.bytes, spec);
        } catch (e) {
          console.warn(`Failed to slice Java dial strip ${spec.kind}:`, e);
          report.errorCount++;
          report.details.push({ filename: strip.sourcePath, status: 'error', reason: 'Dial texture processing failed' });
          continue;
        }
        if (!sliced) {
          report.skippedCount++;
          report.details.push({ filename: strip.sourcePath, status: 'skipped', reason: 'Invalid or corrupt dial strip texture' });
          continue;
        }
        for (let i = 0; i < sliced.frames.length; i++) {
          const outPath = `${dir}/${spec.javaBase}_${String(i).padStart(2, '0')}.png`;
          if (isSafePath(outPath) && isValidJavaAssetPath(outPath) && !targetFiles[outPath]) {
            targetFiles[outPath] = [sliced.frames[i], { level: getFileCompressionLevel(outPath) }];
            allTargetTextures.add(outPath);
            report.convertedCount++;
            report.details.push({ filename: strip.sourcePath, status: 'converted', outputPath: outPath });
          }
        }
      }
    } else if (sourcePackFormat >= 2 && targetJavaVersion.packFormat === 1) {
      for (const [kind, framesMap] of pendingJavaDialFrames.entries()) {
        const spec = DIAL_ITEM_SPECS[kind];
        if (spec.javaMinPackFormat > 1) {
          for (const f of framesMap.values()) {
            report.skippedCount++;
            report.details.push({ filename: f.sourcePath, status: 'skipped', reason: 'Unsupported in target Java version' });
          }
          continue;
        }
        const rawFrames = new Map<number, Uint8Array>();
        let firstSource = '';
        for (const [idx, f] of framesMap.entries()) {
          if (!firstSource) firstSource = f.sourcePath;
          rawFrames.set(idx, f.bytes);
        }
        let stitched: ReturnType<typeof stitchDialAtlas> = null;
        try {
          stitched = stitchDialAtlas(rawFrames, spec);
        } catch (e) {
          console.warn(`Failed to stitch Java dial frames ${kind}:`, e);
          for (const f of framesMap.values()) {
            report.errorCount++;
            report.details.push({ filename: f.sourcePath, status: 'error', reason: 'Dial texture processing failed' });
          }
          continue;
        }
        if (stitched) {
          const outPath = `assets/minecraft/textures/items/${spec.javaBase}.png`;
          targetFiles[outPath] = [stitched.atlasPng, { level: getFileCompressionLevel(outPath) }];
          allTargetTextures.add(outPath);
          report.convertedCount++;
          report.details.push({ filename: firstSource, status: 'converted', outputPath: outPath });
        } else {
          for (const f of framesMap.values()) {
            report.skippedCount++;
            report.details.push({ filename: f.sourcePath, status: 'skipped', reason: 'Failed to decode dial texture' });
          }
        }
      }
    }
  }

  // Bedrock -> Java PBR Composition Phase (texture_set.json + MER/MERS/Normal/Heightmap -> LabPBR _s/_n)
  if (direction === 'bedrock-to-java' && pendingBedrockPbrGroups.size > 0) {
    const convertedMerCache = new Map<string, Uint8Array | null>();
    // A dirt alias may itself be resolved here. Generate constant snow
    // after it, regardless of capitalization or archive order.
    const snow = pendingBedrockPbrGroups.get(SNOW_SIDE);
    if (snow?.colorUniform) {
      pendingBedrockPbrGroups.delete(SNOW_SIDE);
      pendingBedrockPbrGroups.set(SNOW_SIDE, snow);
    }
    for (const group of pendingBedrockPbrGroups.values()) {
      const primaryGroupSrc =
        group.textureSetSourcePath ||
        group.colorAliasFile?.sourcePath ||
        group.merFile?.sourcePath ||
        group.normalFile?.sourcePath ||
        group.heightmapFile?.sourcePath ||
        group.baseBedrockTexturePath;
      try {
        // Explicit texture sets were queued before the per-file version check.
        const material = group.baseBedrockTexturePath.toLowerCase();
        const atlasSlot = bedrockAtlas?.bound.get(material);
        const atlasWarning = bedrockAtlas?.warnings.get(material);
        const role = atlasSlot?.canonical ?? group.baseBedrockTexturePath;
        const display = displayTextureFormat(role);
        const sourceSprite = /^textures\/(?:items|blocks)\//.test(role) && getTargetContext(role, 'bedrock-to-java');
        const colorMismatch = group.conflictingColor || group.colorUniform;
        const unsupported = atlasSlot?.face && group.conflictingColor ? 'Atlas face color differs from the direct image. No material maps attached'
          : isBedSheet(material) && colorMismatch
          ? 'Bed material needs a matching color image. Uniform or conflicting color reference'
          : bedrockBlockParticle(role) && colorMismatch ? 'Block particle material needs a matching color image'
          : !atlasSlot && bedrockAtlas?.hidden.has(material) ? 'Bedrock atlas selects a different material'
          : unboundBlockParticle(role) ? 'Block particle material belongs to an unbound image'
          : sourceSprite && missingSprite(formatTargetJavaPath(sourceSprite)) ? displayVersionWarning
          : display && !displaySupported(display) ? displayVersionWarning
          : vanillaPair && options.enableModelConversion && isUnsupportedSaddlePath(group.baseBedrockTexturePath, false)
            ? LEGACY_BEDROCK_SADDLE_WARNING : undefined;
        if (unsupported) {
          if (group.textureSetSourcePath) {
            recordTrackedSkip(group.textureSetSourcePath, unsupported, 'UNSUPPORTED_TARGET', true);
          }
          for (const src of [
            group.colorAliasOwned ? group.colorAliasFile?.sourcePath : undefined,
            group.merFile?.sourcePath,
            group.normalFile?.sourcePath,
            group.heightmapFile?.sourcePath,
            ...(group.extraUnsupportedFiles ?? []),
          ]) {
            if (src) {
              deferTrackedSkip(src, unsupported, 'UNSUPPORTED_TARGET', true);
            }
          }
          continue;
        }
        if (remapDrowned && isAdultDrownedTexturePath(group.baseBedrockTexturePath, false)) {
          for (const src of [group.textureSetSourcePath, group.colorAliasOwned ? group.colorAliasFile?.sourcePath : undefined, group.merFile?.sourcePath, group.normalFile?.sourcePath, group.heightmapFile?.sourcePath]) {
            if (src) {
              recordTrackedSkip(src, 'Adult drowned PBR/texture_set conversion is unsupported because Bedrock and Java drowned atlases differ', 'UNSUPPORTED_TARGET', true);
            }
          }
          continue;
        }
        const reference = referenceFor?.(group.baseBedrockTexturePath, true);
        const water = bedrockWater?.bindings.get(group.baseBedrockTexturePath.toLowerCase());
        const baseJava = reference?.target ?? water?.target ?? getTargetContext(role, 'bedrock-to-java');
        if (!baseJava) {
          if (group.textureSetSourcePath) {
            recordTrackedSkip(group.textureSetSourcePath, 'Base texture for PBR map is unmapped');
          }
          for (const src of [group.colorAliasOwned ? group.colorAliasFile?.sourcePath : undefined, group.merFile?.sourcePath, group.normalFile?.sourcePath, group.heightmapFile?.sourcePath]) {
            if (src) {
              deferTrackedSkip(src, 'Base texture for PBR map is unmapped');
            }
          }
          continue;
        }

        const formattedBase = formatTargetJavaPath(baseJava);
        const zombie = sharedAdultSheets && options.enableModelConversion === true && BE_ZOMBIE.test(group.baseBedrockTexturePath);
        const villager = BE_ZOMBIE_VILLAGER.test(group.baseBedrockTexturePath);
        const flatCow = mobPair?.babies && mobPair.java.packFormat < 55 && !reference?.custom &&
          (reference?.model === 'cow' || reference?.model === 'mooshroom');
        const entity = options.enableModelConversion && isVanillaEntityTexture(group.baseBedrockTexturePath.toLowerCase());
        const bed = isBedSheet(role);
        const layerMaterial = group.boundUniform || layerImages?.materials.has(material);
        const checkMaterial = !!atlasSlot || layerMaterial;
        const checkLayout = bed || checkMaterial || !!water || !!reference || !!display || entity || zombie || villager || group.baseBedrockTexturePath.toLowerCase() === 'textures/entity/shield.png';
        let producedAny = false;

        // An explicit color alias must pass the same sheet checks as a direct
        // texture. A uniform color supplies no layout or sampling density.
        const modelAlias = reference?.model && !reference.blocked && !reference.companion && group.colorAliasFile &&
          !referenceFor?.(group.colorAliasFile.relPath)?.blocked;
        if (!water && !zombie && (!reference || modelAlias) && !targetFiles[formattedBase] && isSafePath(formattedBase) && isValidJavaAssetPath(formattedBase)) {
          if (group.colorAliasFile) {
            const rawColor = convertTgaToPng(group.colorAliasFile.bytes);
            const png = rawColor && getPngDimensions(rawColor) ? prepareJavaAtlasImage(formattedBase, rawColor) : null;
            const aliasBed = bed && png && !bedWarning && alignBedSheet(png, false);
            const colorPng = aliasBed || (png && reference ? alignVanillaSheet(png, reference) : png);
            if (colorPng) {
              targetFiles[formattedBase] = [colorPng, { level: getFileCompressionLevel(formattedBase) }];
              allTargetTextures.add(formattedBase);
              const dims = getPngDimensions(colorPng);
              if (dims) javaOutputPngDims.set(formattedBase, dims);
              report.convertedCount++;
              const detail: ConversionResult = { filename: group.colorAliasFile.sourcePath, status: 'converted', outputPath: formattedBase,
                ...(atlasWarning && { warning: true, reason: atlasWarning }),
                ...(bed && !aliasBed && { warning: true, reason: bedWarning ?? 'Bed color alias preserved without UV alignment' }),
                ...(reference?.material === 'muzzle' && { warning: true, reason: MUZZLE_WARNING }) };
              recordTrackedConverted(detail);
              if (/\/(?:grass_block_snow|grass_side_snowed)\.png$/.test(formattedBase)) {
                targetFileDetails.set(formattedBase, detail);
                snowSource = group.colorAliasFile.bytes;
              }
              if (aliasBed) alignedBeds.add(group.colorAliasFile.sourcePath);
              producedAny = true;
            } else if (group.colorAliasOwned) {
              if (modelAlias) deferTrackedSkip(group.colorAliasFile.sourcePath, 'Unsupported model color alias layout or alpha', 'UNSUPPORTED_TARGET', true);
              else deferTrackedSkip(group.colorAliasFile.sourcePath, 'Failed to decode Bedrock PBR color texture');
            }
          } else if (group.colorUniform && !entity && !display && !bed) {
            const channel = layerMaterial && (group.normalFile ?? group.merFile ?? group.heightmapFile);
            let dims = channel && (getPngDimensions(channel.bytes) ?? (channel.isTga && decodeTgaToRgba(channel.bytes)));
            // A constant has no texel grid of its own. Preserve the winning
            // dirt frame beneath translucent snow, including its fine detail.
            if (!channel && material === SNOW_SIDE && group.colorUniform[3] < 250) {
              const soil = javaOutputPngDims.get(formatTargetJavaPath('assets/minecraft/textures/block/dirt.png'));
              if (soil) dims = { width: soil.width, height: soil.height % soil.width === 0 ? soil.width : soil.height };
            }
            const { width, height } = dims || { width: 16, height: 16 };
            const colorPng = synthesizeUniformColorPng(width, height, group.colorUniform);
            if (colorPng) {
              targetFiles[formattedBase] = [colorPng, { level: getFileCompressionLevel(formattedBase) }];
              allTargetTextures.add(formattedBase);
              javaOutputPngDims.set(formattedBase, { width, height });
              report.convertedCount++;
              const detail: ConversionResult = { filename: group.textureSetSourcePath || formattedBase, status: 'converted', outputPath: formattedBase,
                ...(atlasWarning && { warning: true, reason: atlasWarning }) };
              recordTrackedConverted(detail);
              if (group.textureSetSourcePath && /\/(?:grass_block_snow|grass_side_snowed)\.png$/.test(formattedBase)) {
                // The uniform is generated. Only the supplying texture_set
                // is an original file that can be backed up on approximation.
                targetFileDetails.set(formattedBase, detail);
                snowSource = layerOriginals.get(reportSource(group.textureSetSourcePath));
              }
              producedAny = true;
            }
          }
        } else if (!zombie && group.colorAliasOwned && group.colorAliasFile) {
          deferTrackedSkip(group.colorAliasFile.sourcePath, 'Target base texture already present');
        }

        if (!options.enablePbrConversion) continue;
        const color = checkLayout ? writtenColorLayout(formattedBase, reference?.changeHeight) : null;
        // sourceFiles may already have been released. Only the actual winner, including
        // its active subpack, can identify the material.
        const winner = checkMaterial || villager || flatCow || water ? targetFileWinners.get(formattedBase)?.slice(packRoot.length)
          .replace(/\.tga$/i, '.png').toLowerCase() : undefined;
        const otherModel = (villager || flatCow) && !producedAny && winner !== group.baseBedrockTexturePath.toLowerCase();
        const otherWater = water && (winner !== water.color || group.baseBedrockTexturePath.toLowerCase() !== water.material || water.noMaps);
        const otherAtlas = checkMaterial && !producedAny && winner !== material;
        if (checkLayout && (!color || otherModel || otherWater || otherAtlas || reference?.blocked)) {
          const reason = reference?.blocked ? reference.blocked
            : otherAtlas ? 'Bedrock atlas maps belong to a different color texture'
            : otherWater ? 'Water PBR belongs to a different or missing color texture'
            : !color ? 'No converted color texture for this PBR map'
            : flatCow ? 'Cow PBR belongs to a different color texture' : 'Zombie villager PBR belongs to a different color texture';
          for (const src of [group.textureSetSourcePath, group.colorAliasOwned ? group.colorAliasFile?.sourcePath : undefined,
            group.merFile?.sourcePath, group.normalFile?.sourcePath, group.heightmapFile?.sourcePath]) {
            if (src) deferTrackedSkip(src, reason, 'UNSUPPORTED_TARGET', true);
          }
          continue;
        }
        if (color) {
          // Validate each input before a heightmap can be resampled onto a normal map.
          for (const key of ['normalFile', 'heightmapFile', 'merFile'] as const) {
            const input = group[key];
            if (!input) continue;
            const dims = getPngDimensions(input.bytes) ?? (input.isTga && decodeTgaToRgba(input.bytes));
            if (!dims || dims.width !== color.width || dims.height !== color.sourceHeight) {
              deferTrackedSkip(input.sourcePath, PBR_SIZE_WARNING, 'UNSUPPORTED_TARGET', true);
              delete group[key];
            }
          }
        }
        const alignEntityPbr = (png: Uint8Array | null, type: 'normal' | 'specular'): Uint8Array | null => {
          if (bed && png && alignedBeds.has(targetFileWinners.get(formattedBase) ?? group.colorAliasFile?.sourcePath ?? '')) {
            return alignBedSheet(png, false, type);
          }
          if (png && (reference?.shift || reference?.swapSaddle || reference?.changeHeight || reference?.model === 'dolphin')) {
            return alignVanillaSheet(png, reference, type);
          }
          if (!png || !color || color.sourceHeight === color.height) return png;
          const img = decodePngToRgbaSync(png);
          if (!img) return null;
          const padded = new Uint8Array(img.width * color.height * 4);
          const fill = type === 'normal' ? [128, 128, 255, 255] : [0, 0, 0, 0];
          for (let i = img.rgba.length; i < padded.length; i += 4) padded.set(fill, i);
          padded.set(img.rgba);
          return encodeRgbaToPngSync(img.width, color.height, padded);
        };
        // Entity PBR maps must match the converted diffuse (composition/split bases such as sheep or donkey change size); otherwise skip with a warning.
        const dimsMismatch = (png: Uint8Array): boolean => {
          const target = javaOutputPngDims.get(formattedBase);
          const dims = getPngDimensions(png);
          return /^assets\/minecraft\/textures\/entity\//i.test(formattedBase) && !!target && !!dims &&
            (dims.width !== target.width || dims.height !== target.height);
        };
        const DIMS_REASON = 'PBR map size does not match the converted Java texture; skipped to keep maps consistent';
        const specPath = formattedBase.replace(/\.png$/i, '_s.png');
        if (group.merFile) {
          const cacheKey = `${group.merFile.sourcePath}:${group.merFile.hasSubsurface ? 1 : 0}`;
          let rawSpecPng = convertedMerCache.get(cacheKey);
          if (rawSpecPng === undefined) {
            rawSpecPng = await convertBedrockMerToLabPbrSpec(group.merFile.bytes, group.merFile.hasSubsurface);
            convertedMerCache.set(cacheKey, rawSpecPng);
          }
          const specPng = rawSpecPng ? alignEntityPbr(prepareJavaAtlasImage(specPath, rawSpecPng), 'specular') : null;
          if (rawSpecPng && !specPng && reference?.material === 'magma') {
            deferTrackedSkip(group.merFile.sourcePath, MAGMA_PBR_WARNING, 'UNSUPPORTED_TARGET', true);
          } else if (specPng && dimsMismatch(specPng)) {
            deferTrackedSkip(group.merFile.sourcePath, DIMS_REASON, 'UNSUPPORTED_TARGET', true);
          } else if (specPng && isSafePath(specPath) && isValidJavaAssetPath(specPath)) {
            const alreadyWritten = Boolean(targetFiles[specPath]);
            targetFiles[specPath] = [specPng, { level: getFileCompressionLevel(specPath) }];
            allTargetTextures.add(specPath);
            const dims = getPngDimensions(specPng);
            if (dims) javaOutputPngDims.set(specPath, dims);
            if (!alreadyWritten) report.convertedCount++;
            if (reference?.material === 'tack') targetFileWinners.set(specPath, group.merFile.sourcePath);
            recordTrackedConverted({ filename: group.merFile.sourcePath, status: 'converted', outputPath: specPath });
            producedAny = true;
          } else {
            deferTrackedSkip(group.merFile.sourcePath, 'Failed to decode Bedrock MER map');
          }
        } else if (group.merUniform) {
          const targetDims = javaOutputPngDims.get(formattedBase) ?? { width: 16, height: 16 };
          const rawSpecPng = synthesizeUniformLabPbrSpec(targetDims.width, color?.sourceHeight ?? targetDims.height, group.merUniform.values, group.merUniform.hasSubsurface);
          const specPng = rawSpecPng ? alignEntityPbr(prepareJavaAtlasImage(specPath, rawSpecPng), 'specular') : null;
          if (specPng && isSafePath(specPath) && isValidJavaAssetPath(specPath)) {
            const alreadyWritten = Boolean(targetFiles[specPath]);
            targetFiles[specPath] = [specPng, { level: getFileCompressionLevel(specPath) }];
            allTargetTextures.add(specPath);
            const dims = getPngDimensions(specPng);
            if (dims) javaOutputPngDims.set(specPath, dims);
            if (!alreadyWritten) report.convertedCount++;
            if (reference?.material === 'tack' && group.textureSetSourcePath) targetFileWinners.set(specPath, group.textureSetSourcePath);
            recordTrackedConverted({ filename: group.textureSetSourcePath || specPath, status: 'converted', outputPath: specPath });
            producedAny = true;
          }
        }

        const normPath = formattedBase.replace(/\.png$/i, '_n.png');
        if (group.normalFile || group.heightmapFile) {
          let rawNormBytes = group.normalFile
            ? await convertBedrockNormalToLabPbr(group.normalFile.bytes, group.heightmapFile?.bytes)
            : await convertBedrockHeightmapToLabPbr(group.heightmapFile!.bytes);
          let usedFallbackHeight = false;
          if (!rawNormBytes && group.normalFile && group.heightmapFile) {
            rawNormBytes = await convertBedrockHeightmapToLabPbr(group.heightmapFile.bytes);
            if (rawNormBytes) {
              usedFallbackHeight = true;
              deferTrackedSkip(group.normalFile.sourcePath, 'Failed to decode Bedrock normal map');
            }
          }
          const normBytes = rawNormBytes ? alignEntityPbr(prepareJavaAtlasImage(normPath, rawNormBytes), 'normal') : null;
          const primaryNormSrc = usedFallbackHeight ? group.heightmapFile!.sourcePath : (group.normalFile?.sourcePath || group.heightmapFile!.sourcePath);
          const mapMismatch = rawNormBytes && !normBytes && reference?.material === 'magma'
            ? MAGMA_PBR_WARNING : normBytes && dimsMismatch(normBytes) ? DIMS_REASON : undefined;
          if (mapMismatch) {
            deferTrackedSkip(primaryNormSrc, mapMismatch, 'UNSUPPORTED_TARGET', true);
            if (group.normalFile && group.heightmapFile && !usedFallbackHeight) deferTrackedSkip(group.heightmapFile.sourcePath, mapMismatch, 'UNSUPPORTED_TARGET', true);
          } else if (normBytes && isSafePath(normPath) && isValidJavaAssetPath(normPath)) {
            const alreadyWritten = Boolean(targetFiles[normPath]);
            targetFiles[normPath] = [normBytes, { level: getFileCompressionLevel(normPath) }];
            allTargetTextures.add(normPath);
            const dims = getPngDimensions(normBytes);
            if (dims) javaOutputPngDims.set(normPath, dims);
            if (!alreadyWritten) report.convertedCount++;
            if (reference?.material === 'tack') targetFileWinners.set(normPath, primaryNormSrc);
            recordTrackedConverted({ filename: primaryNormSrc, status: 'converted', outputPath: normPath });
            if (group.normalFile && group.heightmapFile && !usedFallbackHeight) {
              recordTrackedConverted({ filename: group.heightmapFile.sourcePath, status: 'converted', outputPath: normPath });
            }
            producedAny = true;
          } else {
            if (group.normalFile && !usedFallbackHeight) {
              deferTrackedSkip(group.normalFile.sourcePath, 'Failed to decode Bedrock normal/height map');
            }
            if (group.heightmapFile) {
              deferTrackedSkip(group.heightmapFile.sourcePath, 'Failed to decode Bedrock normal/height map');
            }
          }
        }

        const uniformSource = group.colorUniform && group.textureSetSourcePath;
        if (group.textureSetSourcePath && !(uniformSource && trackedConvertedSources.has(uniformSource))) {
          if (group.parsedTs && producedAny) {
            recordTrackedConverted({
              filename: group.textureSetSourcePath,
              status: 'converted',
              reason: layerImages?.materials.has(material) && group.colorAliasFile &&
                  !targetFiles[specPath] && !targetFiles[formattedBase.replace(/\.png$/i, '_n.png')]
                ? 'Texture set supplied the color only. No material maps were applied'
                : 'PBR texture_set metadata applied to _s/_n maps',
            });
          } else {
            recordTrackedSkip(group.textureSetSourcePath, 'Unmapped PBR texture_set reference');
          }
        }
      } catch (e) {
        console.warn(`Failed to process PBR group ${primaryGroupSrc}:`, e);
        report.errorCount++;
        report.details.push({ filename: primaryGroupSrc, status: 'error', reason: 'PBR texture processing failed' });
      }
    }
    // PBR groups run after the color winners are final. A Java saddle can
    // represent more than one Bedrock coat only when every map agrees.
    for (const [peer, { source, bytes, owners, conflict }] of sharedOutputs) {
      if (!peer.endsWith('_saddle/saddle.png') || !bytes || conflict || targetFileWinners.get(peer) !== source) continue;
      for (const suffix of ['_n.png', '_s.png']) {
        const map = peer.replace(/\.png$/, suffix);
        if (targetFiles[map]) continue;
        let common: Uint8Array | undefined;
        let missing = false;
        for (const owner of owners) {
          const bodyFile = targetFiles[owner.outputPath!.replace(/\.png$/, suffix)];
          if (!Array.isArray(bodyFile) || !(bodyFile[0] instanceof Uint8Array)) {
            missing = true;
            continue;
          }
          const candidate = mountMaterialMap(bodyFile[0], map);
          if (!candidate || (common && (candidate.length !== common.length || !candidate.every((v, i) => v === common![i])))) {
            missing = true;
            break;
          }
          common = candidate;
        }
        if (!common) continue;
        if (!missing) {
          const body = owners.find(d => d.filename === source)?.outputPath;
          const winner = body && targetFileWinners.get(body.replace(/\.png$/, suffix));
          if (winner) writeSlicedOutputs(winner, { [map]: common });
        } else for (const owner of owners) {
          owner.warning = true;
          owner.reason = 'Missing or conflicting shared saddle PBR maps. Only the body maps were retained';
        }
      }
    }
    for (const skip of pendingTrackedSkips.values()) {
      recordTrackedSkip(skip.filename, skip.reason, skip.evidence, skip.warning);
    }
    pendingTrackedSkips.clear();
  }

  // Dirt can come from a late texture_set alias or uniform. Composite only
  // after the actual Java color winner is known, including on pre-1.13 paths.
  if (direction === 'bedrock-to-java') {
    const snowPath = formatTargetJavaPath('assets/minecraft/textures/block/grass_block_snow.png');
    const snow = targetFiles[snowPath];
    if (Array.isArray(snow) && snow[0] instanceof Uint8Array) {
      const dirt = targetFiles[formatTargetJavaPath('assets/minecraft/textures/block/dirt.png')];
      const pixels = Array.isArray(dirt) && dirt[0] instanceof Uint8Array ? dirt[0] : null;
      const detail = targetFileDetails.get(snowPath);
      const warnSnow = (reason: string) => {
        if (!detail || !snowSource) return;
        detail.warning = true;
        detail.reason = (detail.reason ? detail.reason + '. ' : '') + reason;
        heldOriginals.push([snowSource, detail]);
      };
      let fallback = false;
      try {
        const result = await compositeSnowyGrassSide(snow[0], pixels, () => { fallback = true; });
        if (result) snow[0] = result;
        if (!result) warnSnow('Unable to read snowy grass. Kept the image without composition');
        else if (fallback) warnSnow('No usable dirt output for snowy grass. Approximate fallback only.');
      } catch {
        warnSnow('Unable to composite snowy grass. Kept the image without composition');
      }
    }
  }

  // Expand an explicitly shared face material only after the primary
  // output has a winner. Each tile retains its own animation binding.
  if (direction === 'bedrock-to-java' && bedrockAtlas) {
    for (const face of bedrockAtlas.bound.values()) {
      if (!face.peers) continue;
      const primary = getTargetContext(face.canonical, direction);
      if (!primary) continue;
      const src = formatTargetJavaPath(primary);
      if (!targetFiles[src]) continue;
      for (const peer of face.peers) {
        const other = getTargetContext(peer.canonical, direction);
        if (!other) continue;
        const dest = formatTargetJavaPath(other);
        if (targetFiles[dest]) continue;
        for (const suffix of ['.png', '_n.png', '_s.png']) {
          const from = src.replace(/\.png$/, suffix), to = dest.replace(/\.png$/, suffix);
          const data = targetFiles[from];
          if (!Array.isArray(data) || !(data[0] instanceof Uint8Array)) continue;
          const owner = targetFileWinners.get(from) ?? report.details.find(d => d.outputPath === from && d.status === 'converted')?.filename;
          if (!owner || targetFiles[to]) continue;
          writeSlicedOutputs(owner, { [to]: data[0] });
          const dims = javaOutputPngDims.get(from);
          if (dims && targetFiles[to]) javaOutputPngDims.set(to, dims);
        }
      }
    }
  }

  // 3D Custom Model & Entity Geometry Conversion Phase (Deferred for cross-file parent/.jpm/:parent inheritance)
  const writeModel = (filename: string, outputPath: string, content: string, warning?: string) => {
    if (targetFiles[outputPath]) demoteReplacedDetail(outputPath, filename);
    else report.convertedCount++;
    targetFiles[outputPath] = [strToU8(content), { level: getFileCompressionLevel(outputPath) }];
    const detail: ConversionResult = {
      filename, status: 'converted', outputPath,
      ...(warning ? { warning: true, reason: warning } : {}),
    };
    report.details.push(detail);
    targetFileDetails.set(outputPath, detail);
  };
  if (direction === 'bedrock-to-java' && options.enableModelConversion && pendingBedrockModels.length > 0) {
    const externalGeometries = new Map<string, ExtractedBedrockGeometry>();
    const parsedByEntry = pendingBedrockModels.map((entry) => {
      const geos = extractBedrockGeometriesFromJson(entry.rawText);
      for (const g of geos) {
        externalGeometries.set(g.baseIdentifier.toLowerCase(), g);
        externalGeometries.set(g.identifier.toLowerCase(), g);
      }
      return { entry, geos };
    });

    const writtenModelRanks = new Map<string, number>();
    for (const { entry, geos } of parsedByEntry) {
      // Keep vanilla parents available to custom children, but never install
      // a second Bedrock UV layout over a remapped Java skin.
      if (bundled?.has(entry.relativePath)) {
        recordClassifiedSkip(entry.sourcePath, 'Bundled vanilla geometry uses the built-in Java model', 'UNSUPPORTED_TARGET');
        continue;
      }
      try {
        const outputs = bedrockToJavaModels(entry.rawText, entry.relativePath, {
          targetPackFormat: targetJavaVersion.packFormat,
          externalGeometries,
          preParsedGeometries: geos,
        });
        if (outputs.length === 0) {
          report.skippedCount++;
          report.details.push({ filename: entry.sourcePath, status: 'skipped', reason: 'Unsupported or empty Bedrock geometry' });
          continue;
        }
        let hasValidTarget = false;
        for (const out of outputs) {
          if (!isSafePath(out.outputPath) || !isValidJavaAssetPath(out.outputPath)) continue;
          hasValidTarget = true;
          const rank = out.versionRank ?? 0;
          const prevRank = writtenModelRanks.get(out.outputPath);
          if (prevRank !== undefined && rank < prevRank) {
            report.skippedCount++;
            report.details.push({
              filename: entry.sourcePath, status: 'skipped', warning: true,
              reason: `Output path collision with ${reportSource(targetFileDetails.get(out.outputPath)?.filename ?? out.outputPath)} (kept)`,
            });
            continue;
          }
          writtenModelRanks.set(out.outputPath, rank);
          writeModel(entry.sourcePath, out.outputPath, out.content, out.warning);
        }
        if (!hasValidTarget) {
          report.skippedCount++;
          report.details.push({ filename: entry.sourcePath, status: 'skipped', reason: 'Invalid or unsafe target model path' });
        }
      } catch (e) {
        console.warn(`Failed to convert Bedrock model ${entry.sourcePath}:`, e);
        report.errorCount++;
        report.details.push({ filename: entry.sourcePath, status: 'error', reason: '3D model conversion failed' });
      }
    }
  } else if (direction === 'java-to-bedrock' && options.enableModelConversion && pendingJavaModels.length > 0) {
    const javaModelIndex = new Map<string, string>();
    const javaJpmIndex = new Map<string, { sourcePath: string; rawText: string }>();
    const partsByOutput = new Map<string, string[]>();

    for (const entry of pendingJavaModels) {
      const lowerRel = entry.relativePath.toLowerCase();
      if (isJavaCemPartPath(entry.relativePath)) {
        const cemRel = lowerRel.replace(/^assets\/minecraft\/(?:optifine|mcpatcher)\/cem\//, '');
        javaJpmIndex.set(cemRel, { sourcePath: entry.sourcePath, rawText: entry.rawText });
      } else if (lowerRel.startsWith('assets/minecraft/models/') && lowerRel.endsWith('.json')) {
        const modelRef = lowerRel.slice('assets/minecraft/models/'.length, -'.json'.length);
        javaModelIndex.set(modelRef, entry.rawText);
      }
    }

    const resolveParent = (parentRef: string): string | null => {
      const clean = parentRef.trim().replace(/^minecraft:/i, '').replace(/\.json$/i, '').toLowerCase();
      return javaModelIndex.get(clean) ?? null;
    };

    for (const entry of pendingJavaModels) {
      if (isJavaCemPartPath(entry.relativePath)) continue;

      const lowerRel = entry.relativePath.toLowerCase();
      let modelId = '';
      let outGeoPath = '';

      if (lowerRel.startsWith('assets/minecraft/models/block/')) {
        const sub = lowerRel.slice('assets/minecraft/models/block/'.length, -'.json'.length);
        const safeSub = sub.replace(/[^a-z0-9_./-]/g, '_');
        modelId = `block_${safeSub}`;
        outGeoPath = `models/entity/block_${safeSub}.geo.json`;
      } else if (lowerRel.startsWith('assets/minecraft/models/item/')) {
        const sub = lowerRel.slice('assets/minecraft/models/item/'.length, -'.json'.length);
        const safeSub = sub.replace(/[^a-z0-9_./-]/g, '_');
        modelId = `item_${safeSub}`;
        outGeoPath = `models/entity/item_${safeSub}.geo.json`;
      } else if (lowerRel.startsWith('assets/minecraft/models/')) {
        const sub = lowerRel.slice('assets/minecraft/models/'.length, -'.json'.length);
        const safeSub = sub.replace(/[^a-z0-9_./-]/g, '_');
        modelId = safeSub;
        outGeoPath = `models/entity/${safeSub}.geo.json`;
      } else {
        const sub = lowerRel.replace(/^assets\/minecraft\/(?:optifine|mcpatcher)\/cem\//, '').replace(/\.jem$/i, '');
        const safeSub = sub.replace(/[^a-z0-9_./-]/g, '_');
        modelId = safeSub;
        outGeoPath = `models/entity/${safeSub}.geo.json`;
      }

      const jemDir = lowerRel.replace(/^assets\/minecraft\/(?:optifine|mcpatcher)\/cem\//, '').split('/').slice(0, -1).join('/');
      const entryConsumedJpms: string[] = [];
      const resolveJpm = (jpmRef: string): string | null => {
        const cleanRef = jpmRef.trim().replace(/\\/g, '/').replace(/^\.\//, '').toLowerCase();
        const candidate = jemDir ? `${jemDir}/${cleanRef}` : cleanRef;
        const hitKey = javaJpmIndex.has(candidate) ? candidate : javaJpmIndex.has(cleanRef) ? cleanRef : null;
        if (!hitKey) return null;
        entryConsumedJpms.push(hitKey);
        return javaJpmIndex.get(hitKey)!.rawText;
      };

      try {
        const res = javaToBedrockGeometryDetailed(entry.rawText, modelId, {
          targetBedrockMinEngine: targetBedrockVersion.minEngineVersion,
          resolveParent,
          resolveJpm,
        });

        if (res && isSafePath(outGeoPath)) {
          writeModel(entry.sourcePath, outGeoPath, res.content, res.warning);
          partsByOutput.set(outGeoPath, entryConsumedJpms);
        } else {
          report.skippedCount++;
          report.details.push({ filename: entry.sourcePath, status: 'skipped', reason: 'Model has no custom elements/cubes to convert' });
        }
      } catch (e) {
        console.warn(`Failed to convert Java model ${entry.sourcePath}:`, e);
        report.errorCount++;
        report.details.push({ filename: entry.sourcePath, status: 'error', reason: '3D model conversion failed' });
      }
    }

    const consumedJpms = new Map<string, string>();
    for (const [output, parts] of partsByOutput) {
      for (const part of parts) consumedJpms.set(part, output);
    }
    for (const [jpmKey, jpmEntry] of javaJpmIndex.entries()) {
      const consumerOut = consumedJpms.get(jpmKey);
      if (consumerOut) {
        report.details.push({ filename: jpmEntry.sourcePath, status: 'converted', outputPath: consumerOut });
      } else {
        report.skippedCount++;
        report.details.push({ filename: jpmEntry.sourcePath, status: 'skipped', reason: 'Unreferenced OptiFine CEM part (.jpm)' });
      }
    }
  }

  pendingJavaGrassSide = null;
  pendingJavaGrassSideOverlay = null;
  pendingJavaDialFrames.clear();
  pendingJavaDialStrips.clear();
  pendingBedrockDialAtlases.clear();
  pendingBedrockDialIcons.length = 0;
  pendingBedrockPbrGroups.clear();
  pendingBedrockModels.length = 0;
  pendingJavaModels.length = 0;
  snowSource = undefined;

  if (command18) {
    const model = makeLegacyCommandModel(p => !!targetFiles[p]);
    if (model) {
      targetFiles[model.path] = [model.bytes, { level: getFileCompressionLevel(model.path) }];
      report.convertedCount++;
      report.details.push({ filename: targetFileWinners.get(model.source) ?? model.source,
        outputPath: model.path, status: 'converted', warning: true, reason: model.warning });
    }
  }

  // Finalization Phase
  // Only synthesize and append metadata if there was at least one legitimately converted pack file
  if (report.convertedCount > 0) {
    const targetEdition = direction.endsWith('java') ? 'java' : 'bedrock';
    let foundResourcePath = false;
    const activeLayers = new Set(overlayEntries.filter(o => o.range?.matches(targetJavaVersion.packFormat)).map(o => o.directory));
    const hasResource = [...mergedLangs.values()].some(lang => lang.size > 0) || Object.keys(targetFiles).some(path => {
      const file = targetFiles[path];
      if (!Array.isArray(file) || !(file[0] instanceof Uint8Array)) return false;
      const slash = path.indexOf('/');
      let name = path;
      const directory = path.slice(0, slash);
      if (targetEdition === 'java' && activeLayers.has(directory) && path.startsWith('/assets/', slash)) {
        name = path.slice(slash + 1);
      }
      if (resourceEdition(name, true) !== targetEdition) return false;
      foundResourcePath = true;
      return hasResourceContent(name, file[0]);
    });
    if (!hasResource) {
      if (foundResourcePath) throw new PackReadError('INVALID_PACK', 'output_content');
      // A same-edition copy can contain only credits or inactive overlays.
      for (const detail of report.details) {
        if (detail.status !== 'converted') continue;
        detail.status = 'skipped';
        detail.reason = 'No active resource for the selected target';
        delete detail.outputPath;
        zeroConversionEvidence.set(detail, 'NON_RESOURCE');
        report.skippedCount++;
      }
      for (const path of Object.keys(targetFiles)) delete targetFiles[path];
      report.convertedCount = 0;
    }
  }
  if (report.convertedCount > 0) {
    if (changingBedrockVersion && bedrockAtlas) {
      const { newItems, newTerrain, newBlocks } = bedrockAtlas;
      if (Object.keys(newItems).length) {
        targetFiles['textures/item_texture.json'] = [strToU8(generateItemTexture(new Set(), newItems)), { level: 1 }];
        report.convertedCount++;
      }
      if (Object.keys(newTerrain).length) {
        const json = generateTerrainTexture(new Set(), false, undefined, newTerrain);
        targetFiles['textures/terrain_texture.json'] = [strToU8(json), { level: 1 }];
        report.convertedCount++;
      }
      if (newBlocks) {
        targetFiles['blocks.json'] = [newBlocks, { level: 1 }];
        report.convertedCount++;
      }
    }
    if (direction === 'java-to-bedrock') {
      const conduitBody = sourcePackFormat >= 4 && targetFileWinners.get('textures/blocks/conduit_base.png') ===
        packRoot + 'assets/minecraft/textures/entity/conduit/base.png';
      const terrainTextureJson = convertedBlockTextures.size > 0 || conduitBody
        ? generateTerrainTexture(convertedBlockTextures, conduitBody, targetSlots) : null;
      if (terrainTextureJson) {
        targetFiles['textures/terrain_texture.json'] = [strToU8(terrainTextureJson), { level: 1 }];
        report.convertedCount++;
      }

      const itemTextureJson = (convertedItemTextures.size > 0 || Object.keys(extraItemTextureEntries).length > 0)
        ? generateItemTexture(convertedItemTextures, extraItemTextureEntries, targetSlots)
        : null;
      if (itemTextureJson) {
        targetFiles['textures/item_texture.json'] = [strToU8(itemTextureJson), { level: 1 }];
        report.convertedCount++;
      }

      // Validating flipbook textures: Bedrock crashes if atlas_tile is not in terrain_texture
      if (pendingBedrockFlipbooks.length > 0) {
        const validAtlasTiles = new Set<string>();
        if (terrainTextureJson) {
          try {
            const parsed = JSON.parse(terrainTextureJson);
            Object.keys(parsed.texture_data || {}).forEach(k => validAtlasTiles.add(k));
          } catch { }
        }

        const safeFlipbooks: FlipbookEntry[] = [];
        const seenFlipbookKeys = new Set<string>();
        for (const { sourcePath, entry } of pendingBedrockFlipbooks) {
          if (!validAtlasTiles.has(entry.atlas_tile)) {
            report.skippedCount++;
            report.details.push({ filename: sourcePath, status: 'skipped', reason: 'Matching block texture not found in terrain atlas' });
            continue;
          }
          const expanded = expandBedrockFlipbookEntry(entry);
          let addedAny = false;
          for (const item of expanded) {
            const dedupeKey = `${item.atlas_tile}:${item.atlas_index ?? 0}`;
            if (seenFlipbookKeys.has(dedupeKey)) continue;
            seenFlipbookKeys.add(dedupeKey);
            safeFlipbooks.push(item);
            addedAny = true;
          }
          if (addedAny) {
            // Count the combined file below, retaining a detail for each contributing animation.
            report.details.push({ filename: sourcePath, status: 'converted', outputPath: 'textures/flipbook_textures.json' });
          } else {
            report.skippedCount++;
            report.details.push({ filename: sourcePath, status: 'skipped', reason: 'Duplicate flipbook animation entry' });
          }
        }

        if (safeFlipbooks.length > 0) {
          targetFiles['textures/flipbook_textures.json'] = [strToU8(JSON.stringify(safeFlipbooks, null, 2)), { level: 1 }];
          report.convertedCount++;
        }
      }

      if (supportedLanguages.size > 0) {
        targetFiles['texts/languages.json'] = [strToU8(JSON.stringify(Array.from(supportedLanguages), null, 2)), { level: 1 }];
        report.convertedCount++;
      }
      for (const [tPath, entries] of mergedLangs.entries()) {
        if (isSafePath(tPath)) {
          targetFiles[tPath] = [strToU8(serializeLangEntries(entries)), { level: 1 }];
        }
      }
      mergedLangs.clear();
      mergedLangPrimaryKeys.clear();

      if (options.enablePbrConversion && bedrockPbrSets.size > 0) {
        for (const [baseNoExt, meta] of bedrockPbrSets.entries()) {
          const tsPath = `${baseNoExt}.texture_set.json`;
          if (isSafePath(tsPath)) {
            const tsContent = generateBedrockTextureSetJson(meta.baseName, {
              hasMer: meta.hasMer,
              hasSubsurface: meta.hasSubsurface,
              hasNormal: meta.hasNormal,
              hasHeightmap: meta.hasHeightmap
            });
            targetFiles[tsPath] = [strToU8(tsContent), { level: getFileCompressionLevel(tsPath) }];
            report.convertedCount++;
          }
        }
      }

      const pbrCapabilities =
        options.enablePbrConversion &&
          bedrockPbrSets.size > 0 &&
          compareBedrockVersion(targetBedrockVersion.minEngineVersion, [1, 16, 200]) >= 0
          ? ['raytraced']
          : undefined;

      // Ensure manifest.json exists (and include PBR capabilities when applicable)
      if (!targetFiles['manifest.json']) {
        const manifestStr = generateManifestContent(
          packName,
          packDescription,
          headerUuid,
          moduleUuid,
          targetBedrockVersion.minEngineVersion,
          pbrCapabilities
        );
        targetFiles['manifest.json'] = [strToU8(manifestStr), { level: getFileCompressionLevel('manifest.json') }];
        report.convertedCount++;
        report.details.push({
          filename: sourcePackMcmetaPath || 'pack.mcmeta',
          status: 'converted',
          outputPath: 'manifest.json',
          ...(!sourcePackMcmetaPath ? { reason: 'Generated fallback manifest' } : {}),
        });
      }
      if (direction === 'java-to-bedrock') {
        const overlayEntry = targetFiles['textures/items/potion_overlay.png'];
        const kinds: Array<[string, string]> = [
          ['potion_bottle_drinkable', 'potion_bottle_'],
          ['potion_bottle_splash', 'potion_bottle_splash_'],
          ['potion_bottle_lingering', 'potion_bottle_lingering_'],
        ];
        for (const [baseName, effectPrefix] of kinds) {
          const bottleEntry = targetFiles[`textures/items/${baseName}.png`];
          if (!bottleEntry) continue;
          if (!overlayEntry) {
            report.details.push({ filename: `textures/items/${baseName}.png`, status: 'converted', warning: true, reason: 'No potion_overlay in pack; per-effect Bedrock potion textures were not generated and potion liquid may be invisible' });
            continue;
          }
          const water = composePotionBottle(bottleEntry[0] as Uint8Array, overlayEntry[0] as Uint8Array, POTION_WATER_COLOR);
          if (water.bytes) targetFiles[`textures/items/${baseName}.png`] = [water.bytes, { level: getFileCompressionLevel(baseName) }];
          if (water.warning) {
            report.details.push({ filename: `textures/items/${baseName}.png`, status: 'converted', warning: true, reason: water.warning });
            continue;
          }
          const minEngine = targetBedrockVersion.minEngineVersion;
          const effects = BEDROCK_POTION_EFFECTS.filter(([effect]) => {
            if (['windCharged', 'weaving', 'oozing', 'infested'].includes(effect)) return compareBedrockVersion(minEngine, [1, 21, 0]) >= 0;
            if (effect === 'slowFall' || effect === 'turtleMaster') return compareBedrockVersion(minEngine, [1, 13, 0]) >= 0;
            return true;
          });
          for (const [effect, color] of effects) {
            const outPath = `textures/items/${effectPrefix}${effect}.png`;
            if (targetFiles[outPath]) continue;
            const composed = composePotionBottle(bottleEntry[0] as Uint8Array, overlayEntry[0] as Uint8Array, color);
            if (composed.bytes) {
              targetFiles[outPath] = [composed.bytes, { level: getFileCompressionLevel(outPath) }];
              extraItemTextureEntries[`${effectPrefix}${effect}`] = outPath.replace(/\.png$/i, '');
              allTargetTextures.add(outPath);
              report.convertedCount++;
              report.details.push({ filename: `textures/items/${baseName}.png`, status: 'converted', outputPath: outPath, reason: 'Generated per-effect Bedrock potion texture from Java overlay (vanilla effect color)' });
            }
          }
        }
        const arrowBase = targetFiles['textures/items/tipped_arrow_base.png'];
        const arrowHead = targetFiles['textures/items/tipped_arrow_head.png'];
        if (arrowBase && arrowHead) {
          const minEngine = targetBedrockVersion.minEngineVersion;
          const effects = BEDROCK_POTION_EFFECTS.filter(([effect]) => {
            if (['windCharged', 'weaving', 'oozing', 'infested'].includes(effect)) return compareBedrockVersion(minEngine, [1, 21, 0]) >= 0;
            if (effect === 'slowFall' || effect === 'turtleMaster') return compareBedrockVersion(minEngine, [1, 13, 0]) >= 0;
            return true;
          });
          for (const [effect, color] of effects) {
            const arrowNames: Record<string, string> = { moveSpeed: 'swift', moveSlowdown: 'slow', damageBoost: 'strength', heal: 'healing', jump: 'leaping', regeneration: 'regen', fireResistance: 'fireres', waterBreathing: 'waterbreathing', nightVision: 'nightvision', turtleMaster: 'turtlemaster', slowFall: 'slowfalling' };
            const outPath = `textures/items/tipped_arrow_${arrowNames[effect] ?? effect}.png`;
            if (targetFiles[outPath]) continue;
            const composed = composePotionBottle(arrowBase[0] as Uint8Array, arrowHead[0] as Uint8Array, color);
            if (composed.bytes) {
              targetFiles[outPath] = [composed.bytes, { level: getFileCompressionLevel(outPath) }];
              allTargetTextures.add(outPath);
              report.convertedCount++;
              report.details.push({ filename: 'textures/items/tipped_arrow_base.png', status: 'converted', outputPath: outPath, reason: 'Generated per-effect Bedrock tipped arrow texture from Java base+head (vanilla effect color)' });
            }
          }
        }
      }

      for (const filePath of Object.keys(targetFiles)) {
        if (/^textures\/.*\.(png|tga)$/i.test(filePath)) allTargetTextures.add(filePath);
      }
      if (allTargetTextures.size > 0) {
        targetFiles['textures/textures_list.json'] = [strToU8(JSON.stringify(Array.from(allTargetTextures).sort(), null, 2)), { level: 1 }];
        report.convertedCount++;
      }
    } else if (direction === 'bedrock-to-java' || direction === 'java-to-java') {
      if (direction === 'bedrock-to-java') {
        const allFlipbookSources = new Set<string>();
        const emittedFlipbookSources = new Set<string>();
        for (const { sourcePath, javaPngPath, entry, warning } of pendingJavaFlipbooks) {
          allFlipbookSources.add(sourcePath);
          const dims = javaOutputPngDims.get(javaPngPath);
          if (!dims) continue;
          const isConduitWind = /^assets\/minecraft\/textures\/entity\/conduit\/wind(?:_vertical)?\.png$/.test(javaPngPath);
          const frameH = isConduitWind ? Math.floor(dims.width / 2) : dims.width;
          if (frameH <= 0 || dims.height <= frameH || dims.height % frameH !== 0) continue;
          const mcmetaPath = `${javaPngPath}.mcmeta`;
          if (writtenJavaMcmetas.has(mcmetaPath) || !isSafePath(mcmetaPath) || !isValidJavaAssetPath(mcmetaPath)) continue;
          const frameCount = dims.height / frameH;
          const sanitizedEntry: FlipbookEntry = {
            ...entry,
            frames: Array.isArray(entry.frames)
              ? entry.frames.filter(f => typeof f === 'number' && Number.isInteger(f) && f >= 0 && f < frameCount)
              : undefined
          };
          const mcmetaContent = generateJavaAnimation(sanitizedEntry, isConduitWind ? frameH : undefined);
          targetFiles[mcmetaPath] = [strToU8(mcmetaContent), { level: getFileCompressionLevel(mcmetaPath) }];
          writtenJavaMcmetas.set(mcmetaPath, mcmetaContent);
          emittedFlipbookSources.add(sourcePath);
          report.convertedCount++;
          report.details.push({ filename: sourcePath, status: 'converted', outputPath: mcmetaPath,
            ...(warning && { warning: true, reason: warning }) });
        }
        for (const sourcePath of allFlipbookSources) {
          if (!emittedFlipbookSources.has(sourcePath)) {
            report.skippedCount++;
            report.details.push({
              filename: sourcePath,
              status: 'skipped',
              reason: 'No matching animated block textures in flipbook_textures.json',
            });
          }
        }

        const explicitTimingOnly = new Set<string>();
        for (const canonical of bedrockAtlas?.explicitTimingOnly ?? []) {
          const sprite = getTargetContext(canonical, direction);
          if (sprite) explicitTimingOnly.add(formatTargetJavaPath(sprite));
        }
        for (const [pngPath, dims] of javaOutputPngDims.entries()) {
          if (!/^assets\/minecraft\/textures\/(blocks?|items?|entity\/conduit)\//.test(pngPath)) continue;
          const isConduitWind = /^assets\/minecraft\/textures\/entity\/conduit\/wind(?:_vertical)?\.png$/.test(pngPath);
          if (isConduitWind) {
            const frameH = Math.floor(dims.width / 2);
            if (frameH <= 0 || dims.height <= frameH || dims.height % frameH !== 0) continue;
            const mcmetaPath = `${pngPath}.mcmeta`;
            if (writtenJavaMcmetas.has(mcmetaPath) || !isSafePath(mcmetaPath) || !isValidJavaAssetPath(mcmetaPath)) continue;
            const mcmetaContent = JSON.stringify({ animation: { frametime: 3, height: frameH } }, null, 2);
            targetFiles[mcmetaPath] = [strToU8(mcmetaContent), { level: getFileCompressionLevel(mcmetaPath) }];
            writtenJavaMcmetas.set(mcmetaPath, mcmetaContent);
            report.convertedCount++;
            report.details.push({ filename: pngPath, status: 'converted', outputPath: mcmetaPath });
            continue;
          }
          if (dims.height <= dims.width || dims.height % dims.width !== 0) continue;
          const mcmetaPath = `${pngPath}.mcmeta`;
          if (writtenJavaMcmetas.has(mcmetaPath) || !isSafePath(mcmetaPath) || !isValidJavaAssetPath(mcmetaPath)) continue;
          const base = pngPath.replace(/_[sn]\.png$/i, '.png');
          let fallbackMcmeta = writtenJavaMcmetas.get(base + '.mcmeta');
          if (!fallbackMcmeta && explicitTimingOnly.has(base)) continue;
          if (fallbackMcmeta) {
            try {
              const parsed = JSON.parse(fallbackMcmeta);
              if (Array.isArray(parsed?.animation?.frames)) {
                const frameCount = dims.height / dims.width;
                const filtered = parsed.animation.frames.filter(
                  (f: unknown) => typeof f === 'number' && Number.isInteger(f) && f >= 0 && f < frameCount
                );
                if (filtered.length > 0) {
                  parsed.animation.frames = filtered;
                } else {
                  delete parsed.animation.frames;
                }
                fallbackMcmeta = JSON.stringify(parsed, null, 2);
              }
            } catch { }
          }
          const vanilla = fallbackMcmeta ? null : getVanillaJavaAnimationMcmeta(pngPath, dims.height / dims.width);
          const finalMcmeta = fallbackMcmeta || vanilla?.mcmeta || JSON.stringify({ animation: {} }, null, 2);
          targetFiles[mcmetaPath] = [strToU8(finalMcmeta), { level: getFileCompressionLevel(mcmetaPath) }];
          writtenJavaMcmetas.set(mcmetaPath, finalMcmeta);
          report.convertedCount++;
          report.details.push({
            filename: pngPath,
            status: 'converted',
            outputPath: mcmetaPath,
            ...(vanilla?.warning ? { warning: true, reason: vanilla.warning } : {}),
          });
        }
      }

      if (direction === 'bedrock-to-java') {
        const legacyNames = targetJavaVersion.packFormat <= 3;
        const potionNames = legacyNames
          ? ['potion_overlay', 'potion_bottle_drinkable', 'potion_bottle_splash', 'potion_bottle_lingering']
          : ['potion_overlay', 'potion', 'splash_potion', 'lingering_potion'];
        const itemDir = potionNames.some((n) => targetFiles[`assets/minecraft/textures/item/${n}.png`])
          ? 'assets/minecraft/textures/item'
          : 'assets/minecraft/textures/items';
        const overlayEntry = targetFiles[`${itemDir}/potion_overlay.png`];
        for (const name of potionNames.slice(1)) {
          const bottlePath = `${itemDir}/${name}.png`;
          const bottleEntry = targetFiles[bottlePath];
          if (!bottleEntry) continue;
          if (!overlayEntry) {
            report.details.push({
              filename: bottlePath,
              status: 'converted',
              warning: true,
              reason: 'No potion_overlay in pack; baked liquid in the bottle may remain and cover the Java tint',
            });
            continue;
          }
          const stripped = stripPotionLiquid(bottleEntry[0] as Uint8Array, overlayEntry[0] as Uint8Array);
          if (stripped.bytes) {
            targetFiles[bottlePath] = [stripped.bytes, { level: getFileCompressionLevel(bottlePath) }];
          }
          if (stripped.warning) {
            report.details.push({ filename: bottlePath, status: 'converted', warning: true, reason: stripped.warning });
          }
        }
      }

      if (targetJavaVersion.packFormat >= 75) {
        for (const name of ['effect_background.png', 'effect_background_ambient.png']) {
          const spritePath = `assets/minecraft/textures/gui/sprites/container/inventory/${name}`;
          const mcmetaPath = `${spritePath}.mcmeta`;
          if (targetFiles[spritePath] && !targetFiles[mcmetaPath]) {
            const size = writtenColorLayout(spritePath);
            const metadata = effectBackgroundMetadata(size && size.width === size.height ? 32 : 120);
            targetFiles[mcmetaPath] = [strToU8(metadata), { level: getFileCompressionLevel(mcmetaPath) }];
            report.convertedCount++;
            report.details.push({ filename: spritePath, status: 'converted', outputPath: mcmetaPath });
          }
        }
      }

      if (pendingSameEditionMetadata && !targetFiles[pendingSameEditionMetadata.outputPath]) {
        targetFiles[pendingSameEditionMetadata.outputPath] = [
          pendingSameEditionMetadata.bytes,
          { level: getFileCompressionLevel(pendingSameEditionMetadata.outputPath) },
        ];
        report.convertedCount++;
        report.details.push({
          filename: pendingSameEditionMetadata.path,
          status: 'converted',
          outputPath: pendingSameEditionMetadata.outputPath,
          ...(pendingSameEditionMetadata.warning ? { warning: true } : {}),
          ...(pendingSameEditionMetadata.reason ? { reason: pendingSameEditionMetadata.reason } : {}),
        });
      }

      if (!targetFiles['pack.mcmeta']) {
        const mcmetaStr = generateMcmetaContent(packDescription, targetJavaVersion.packFormat);
        targetFiles['pack.mcmeta'] = [strToU8(mcmetaStr), { level: getFileCompressionLevel('pack.mcmeta') }];
        report.convertedCount++;
        report.details.push({ filename: sourceManifestPath || 'manifest.json', status: 'converted', outputPath: 'pack.mcmeta' });
      }
    }

    if (direction === 'bedrock-to-bedrock' && pendingSameEditionMetadata && !targetFiles[pendingSameEditionMetadata.outputPath]) {
      targetFiles[pendingSameEditionMetadata.outputPath] = [
        pendingSameEditionMetadata.bytes,
        { level: getFileCompressionLevel(pendingSameEditionMetadata.outputPath) },
      ];
      report.convertedCount++;
      report.details.push({
        filename: pendingSameEditionMetadata.path,
        status: 'converted',
        outputPath: pendingSameEditionMetadata.outputPath,
        ...(pendingSameEditionMetadata.warning ? { warning: true } : {}),
        ...(pendingSameEditionMetadata.reason ? { reason: pendingSameEditionMetadata.reason } : {}),
      });
    }

    if (direction === 'bedrock-to-bedrock' && !targetFiles['manifest.json']) {
      const manifest = generateManifestContent(
        packName, packDescription, headerUuid, moduleUuid, targetBedrockVersion.minEngineVersion
      );
      targetFiles['manifest.json'] = [strToU8(manifest), { level: getFileCompressionLevel('manifest.json') }];
      report.convertedCount++;
      report.details.push({
        filename: 'manifest.json', status: 'converted', outputPath: 'manifest.json',
        warning: true, reason: 'Missing Bedrock manifest, generated a resource pack manifest',
      });
    }

    if (pendingPackIcon && !targetFiles[pendingPackIcon.iconName]) {
      const { png, reason } = await convertPackIcon(pendingPackIcon.content);
      if (png) {
        targetFiles[pendingPackIcon.iconName] = [png, { level: getFileCompressionLevel(pendingPackIcon.iconName) }];
        report.convertedCount++;
        report.details.push({
          filename: pendingPackIcon.path, status: 'converted', outputPath: pendingPackIcon.iconName,
          ...(reason && { warning: true, reason }),
        });
      } else {
        holdInvalidImage(pendingPackIcon.path, pendingPackIcon.content, reason);
      }
    }
  } else {
    if (pendingSameEditionMetadata) {
      recordClassifiedSkip(pendingSameEditionMetadata.path, 'No convertible resource pack assets found', 'NON_RESOURCE');
    }
    if (pendingPackIcon) {
      recordClassifiedSkip(pendingPackIcon.path, 'No convertible resource pack assets found', 'NON_RESOURCE');
    }
    if (sourcePackMcmetaPath) {
      recordClassifiedSkip(sourcePackMcmetaPath, 'No convertible resource pack assets found', 'NON_RESOURCE');
    }
    if (sourceManifestPath) {
      recordClassifiedSkip(sourceManifestPath, 'No convertible resource pack assets found', 'NON_RESOURCE');
    }
    if (pendingBedrockFlipbooks.length > 0) {
      for (const { sourcePath } of pendingBedrockFlipbooks) {
        report.skippedCount++;
        report.details.push({ filename: sourcePath, status: 'skipped', reason: 'Matching block texture not found in terrain atlas' });
      }
    }
  }

  const missingGuiSample = (id?: string) => id === '1.17.0' || id === '1.26.71';
  if ((direction === 'bedrock-to-java' || changingBedrockVersion) && (bedrockSource?.unlisted || missingGuiSample(sourceBedrockId)) ||
      (direction === 'java-to-bedrock' || changingBedrockVersion) && missingGuiSample(targetBedrockVersion.id)) {
    for (const detail of report.details) {
      if (detail.status !== 'converted' || detail.warning ||
          !/(?:^|\/)textures\/(?:ui|gui)\//.test(detail.outputPath ?? '')) continue;
      detail.warning = true;
      detail.reason = 'GUI image only. Bedrock bindings are unverified without an exact sample of this version';
    }
  }

  if (report.convertedCount === 0) {
    // A file skipped without an explicit outcome, or an unclassified report detail,
    // makes the cause uncertain even if another file has a known outcome.
    const unclassifiedFiles = new Set(filePaths);
    const causes = new Set<ZeroConversionReason>();
    const candidates: ConversionResult[] = [];
    for (const detail of report.details) {
      const evidence = zeroConversionEvidence.get(detail);
      if (evidence === undefined) {
        causes.add('MIXED_OR_UNKNOWN');
      } else {
        unclassifiedFiles.delete(detail.filename);
        if (evidence !== 'NON_RESOURCE') {
          causes.add(evidence);
          candidates.push(detail);
        }
      }
    }
    if (unclassifiedFiles.size > 0 || causes.size > 1) {
      report.zeroConversionReason = 'MIXED_OR_UNKNOWN';
    } else {
      report.zeroConversionReason = causes.values().next().value ?? 'NO_CONVERTIBLE_ASSETS';
    }
    // A data file can share the exact skip message of an unmapped texture.
    // Count and explain only the entries classified as candidates above.
    report.convertibleCandidateCount = candidates.length;
    report.zeroConversionObservation = observeZeroConversion(candidates, options);
    report.detectedPackFormat = detectedSourcePackFormat;
  }

  if (javaSprites?.warnings.size) {
    for (const detail of report.details) {
      const warning = javaSprites.warnings.get(detail.filename.slice(packRoot.length));
      if (warning) {
        detail.warning = true;
        detail.reason = warning;
      }
    }
  }
  if (overlaySources?.size || command?.originals.size || layerColors.size) {
    for (let i = layerSkips; i < report.details.length; i++) {
      const detail = report.details[i];
      const cube = command?.originals.get(detail.filename);
      if (cube && detail.status === 'converted' && cube.endsWith('/command_block.png')) {
        detail.warning = true;
        detail.reason ??= 'Java 1.8 shared one command block image. The new facing can rotate it and has no distinct arrow or conditional pattern';
      }
      detail.filename = reportSource(detail.filename);
    }
  }

  // Keep failed material channels (including incompatible UV/size) only
  // after resolving all owners. One alias may have another valid use.
  if (layerOriginals.size) {
    for (const [, detail] of heldOriginals) layerOriginals.delete(detail.filename);
    for (const detail of report.details) if (detail.status === 'converted') layerOriginals.delete(detail.filename);
    for (const detail of report.details) {
      const bytes = layerOriginals.get(detail.filename);
      if (bytes && detail.status === 'skipped' && detail.warning) {
        heldOriginals.push([bytes, detail]);
        layerOriginals.delete(detail.filename);
      }
    }
  }

  // A generated face can reuse the name of an orphan input. Report the
  // physical file only after the generated paths have been resolved.
  for (const [path, bytes, reason] of [...(command?.held ?? []), ...replacedColors]) {
    const input = overlaySources?.get(path) ?? path;
    const detail = recordClassifiedSkip(input, reason, 'UNSUPPORTED_TARGET', true);
    heldOriginals.push([bytes, detail]);
  }

  // Never let an incompatible original override the renderer or count as
  // a conversion. Only add the backup to an otherwise usable output.
  if (report.convertedCount && heldOriginals.length) {
    const used = new Set(Object.keys(targetFiles).map(key => key.split('/', 1)[0].toLowerCase()));
    let folder = 'packbridge-originals';
    for (let i = 2; used.has(folder); i++) folder = 'packbridge-originals-' + i;
    // Use the same physical layer as the final report. Only the separate
    // legacy mob archive uses a shortened name.
    for (const [bytes, detail, name] of heldOriginals) {
      const path = folder + '/' + (name ?? detail.filename.slice(packRoot.length));
      targetFiles[path] = [bytes, { level: getFileCompressionLevel(path) }];
      if (detail.status === 'skipped') detail.outputPath = path;
      detail.reason += ' Original stored outside assets at ' + path;
    }
  }

  // Ensure all directories exist for fflate (Bedrock zip parser requires explicit directory entries)
  const directories = new Set<string>();
  // Keep explicitly empty Bedrock variants selectable when the pack is re-opened.
  if (direction === 'bedrock-to-bedrock' && report.convertedCount) {
    for (const path of [...directoryKeys].sort()) {
      if (path.startsWith(packRoot) && /^subpacks\/[^/]+\//i.test(path.slice(packRoot.length))) {
        directories.add(path.slice(packRoot.length));
      }
    }
  }
  for (const file of Object.keys(targetFiles)) {
    const parts = file.split('/');
    for (let i = 1; i < parts.length; i++) {
      directories.add(parts.slice(0, i).join('/') + '/');
    }
  }
  for (const dir of directories) {
    if (!targetFiles[dir]) {
      targetFiles[dir] = [new Uint8Array(0), { level: 0 }];
    }
  }

  const outputBuffer = zipSync(targetFiles);
  return { buffer: outputBuffer, report };
}


