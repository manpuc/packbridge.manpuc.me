export interface TermItem {
	title: string;
	content: string;
}

export interface Translation {
	title: string;
	heading: string;
	description: string;
	metaDescription: string;
	h1Title: string;

	// SEO Content
	introTitle: string;
	introDescription: string;
	introFeaturesTitle: string;
	introFeature1: string;
	introFeature2: string;
	introFeature3: string;
	introFeature4: string;

	directionJavaToBedrock: string;
	directionBedrockToJava: string;
	directionVersionUpdate: string;
	sourceEdition: string;
	targetEdition: string;
	editionJava: string;
	editionBedrock: string;

	dropzoneTitle: string;
	dropzoneTitleMobile: string;
	dropzoneSubtitle: string;
	btnSelectFile: string;
	dropzoneProcessing: string;
	dropzonePrivacyBadge?: string;
	sourceVersion: string;
	targetVersion: string;
	subpack: string;
	subpackPrompt: string;
	subpackAll: string;
	subpackRequired: string;
	subpackUnavailable: string;
	extractBaseOnly: string;
	baseOnlyDescription: string;
	subpackMissing: string;
	subpackInvalid: string;
	subpackAmbiguous: string;
	subpackUndeclared: string;
	subpackUnselected: string;
	subpackBaseExcluded: string;
	subpackOverridden: string;
	conversionCountNote: string;
	versionLatest: string;
	versionRecommended: string;
	btnCancel: string;
	btnReconvert: string;
	autoDetected: string;
	uploadToAutoDetect: string;

	btnConvert: string;
	btnDownload: string;
	inAppBrowserNotice: string;
	inAppBrowserAction: string;
	inAppBrowserOpenExternal: string;
	btnReset: string;

	reportTitle: string;
	statusConverted: string;
	statusSkipped: string;
	statusError: string;
	statusWarning: string;
	reportSearchPlaceholder: string;
	reportFilterAll: string;
	reportNoMatches: string;
	reportPrev: string;
	reportNext: string;

	summaryTitle: string;
	countTotal: string;
	countConverted: string;
	countSkipped: string;
	countErrors: string;

	btnExportTxt: string;

	unsupportedTitle: string;
	unsupportedReason: string;

	errorNoFile: string;
	errorInvalidFile: string;
	errorConversion: string;
	errorWorkerLoad: string;
	errorFileExpired?: string;
	errorZeroConverted: string;
	errorZeroNoAssets: string;
	errorZeroTarget: string;
	errorZeroUnmapped: string;
	errorZeroFormat: string;
	errorZeroPng: string;
	errorZeroDisabled: string;
	errorInvalidArchive: string;
	errorInvalidPack: string;
	errorArchiveLimit: string;
	errorMultiplePacks: string;
	errorJavaStructure: string;
	errorBedrockStructure: string;
	errorUnsupportedVersion: string;
	warnInvalidMetadata: string;
	warnMissingMetadata: string;
	warnMixedPack: string;
	warnJavaStructure: string;
	warnBedrockStructure: string;
	warnOldFolders: string;
	warnNewFolders: string;
	warnSourceIgnored: string;
	warnUnlistedBedrock: string;
	warnJavaMcpack: string;
	sourceChoices: string;
	sourceUnknown: string;
	engineMinimum: string;

	footer: string;
	terms: string;
	disclaimerPerfect: string;

	error404Title: string;
	error404Description: string;

	// Terms of Use specific
	termsLastUpdatedLabel: string;
	termsLastUpdated: string;
	termsSections: TermItem[];
	backToHome: string;
	viewSourceCode: string;
	openSourceText: string;

	// Beta Features
	betaFeatures: string;
	betaActiveCount?: string;
	enableGuiConversion: string;
	enableAudioReencode?: string;
	enablePbrConversion?: string;
	enableModelConversion?: string;
	enableFontConversion: string;
	betaWarningFontConversion: string;
	betaWarningAudioReencode?: string;
	betaWarningGuiConversion?: string;
	betaWarningPbrConversion?: string;
	betaWarningModelConversion?: string;
}
