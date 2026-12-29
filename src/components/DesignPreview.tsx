import { useEffect, useState } from 'react';
import { MotionConfig } from 'framer-motion';
import { getTranslation, LANG_NAMES, SUPPORTED_LANGUAGES, type Language } from '@/lib/i18n';
import { changelog } from '@/lib/i18n/changelog';
import { APP_VERSION } from '@/lib/i18n/report';
import { DEFAULT_BEDROCK_VERSION_ID, DEFAULT_JAVA_VERSION_ID, JAVA_VERSIONS, BEDROCK_VERSIONS } from '@/lib/pack/versions';
import type { ConversionDirection } from '@/lib/pack/types';
import { PackFallbackIcon } from '@/components/converter/DropZone';
import { TargetControls, BetaFeaturesSection } from '@/components/converter/DirectionSettings';
import {
  LargePackConfirmDialog,
  LargePackMobileCardNotice,
  LargePackPcNotice,
  PackSafetyRejection,
  type PackLimitReason,
  type PackLoadAssessment,
  type PackLoadStatus,
} from '@/components/converter/LargePackUI';
import { FluidSegmentedControl } from '@/components/ui/FluidSegmentedControl';
import { TonalSelect } from '@/components/ui/TonalSelect';
import { X } from '@/components/ui/Icons';

type DeviceMode = 'mobile' | 'pc';
type MobileVariant = 'card' | 'dialog';
type PcVariant = 'inline' | 'none';
type ThemeMode = 'light' | 'dark';

// Sample inputs strictly for UI design review (thresholds are NOT decided here).
const SAMPLE_PACKS: Record<PackLoadStatus, { name: string; sizeLabel: string; sizeBytes: number; expandedBytes: number; fileCount: number }> = {
  normal: {
    name: 'Faithful-32x-Java-1.21.zip',
    sizeLabel: '14.80 MB',
    sizeBytes: Math.round(14.8 * 1024 * 1024),
    expandedBytes: Math.round(31 * 1024 * 1024),
    fileCount: 1_840,
  },
  large: {
    name: 'MegaHD-Textures-128x.zip',
    sizeLabel: '84.20 MB',
    sizeBytes: Math.round(84.2 * 1024 * 1024),
    expandedBytes: Math.round(260 * 1024 * 1024),
    fileCount: 12_400,
  },
  rejected: {
    name: 'UltraCollection-AllInOne.zip',
    sizeLabel: '148.00 MB',
    sizeBytes: Math.round(148 * 1024 * 1024),
    expandedBytes: Math.round(1420 * 1024 * 1024),
    fileCount: 38_200,
  },
};

export default function DesignPreview() {
  const [packState, setPackState] = useState<PackLoadStatus>('large');
  const [device, setDevice] = useState<DeviceMode>('mobile');
  const [mobileVariant, setMobileVariant] = useState<MobileVariant>('card');
  const [pcVariant, setPcVariant] = useState<PcVariant>('inline');
  const [reason, setReason] = useState<PackLimitReason>('file_count');
  const [lang, setLang] = useState<Language>('ja');
  const [theme, setTheme] = useState<ThemeMode>('light');
  const [showToast, setShowToast] = useState(false);
  const [toastVersion, setToastVersion] = useState<string>(APP_VERSION);
  const [showOverlap, setShowOverlap] = useState(false);
  const [hideControls, setHideControls] = useState(false);

  // Per-pack UI state: never auto-ON, always resets when switching sample packs.
  const [largeModeEnabled, setLargeModeEnabled] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Sample converter settings (disconnected from actual conversion worker)
  const [direction, setDirection] = useState<ConversionDirection>('java-to-bedrock');
  const [javaTarget, setJavaTarget] = useState(DEFAULT_JAVA_VERSION_ID);
  const [bedrockTarget, setBedrockTarget] = useState(DEFAULT_BEDROCK_VERSION_ID);
  const [enableGui, setEnableGui] = useState(false);
  const [enableAudio, setEnableAudio] = useState(false);
  const [enablePbr, setEnablePbr] = useState(false);
  const [enableModel, setEnableModel] = useState(true);
  const [enableFont, setEnableFont] = useState(false);

  // Apply URL query parameters for reproducible review links and screenshots.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const pState = params.get('state');
    if (pState === 'normal' || pState === 'large' || pState === 'rejected') setPackState(pState);
    const pDevice = params.get('device');
    if (pDevice === 'mobile' || pDevice === 'pc') {
      setDevice(pDevice);
    } else if (window.innerWidth > 600) {
      setDevice('pc');
    }
    const pVariant = params.get('variant');
    if (pVariant === 'card' || pVariant === 'dialog') setMobileVariant(pVariant);
    if (pVariant === 'inline' || pVariant === 'none') setPcVariant(pVariant);
    const pReason = params.get('reason');
    if (pReason === 'file_count' || pReason === 'expanded_size' || pReason === 'compression_ratio' || pReason === 'mixed') {
      setReason(pReason);
    }
    const pLang = params.get('lang') as Language | null;
    if (pLang && (SUPPORTED_LANGUAGES as readonly string[]).includes(pLang)) setLang(pLang);
    const pTheme = params.get('theme');
    if (pTheme === 'light' || pTheme === 'dark') {
      setTheme(pTheme);
      document.documentElement.setAttribute('data-theme', pTheme);
    } else {
      const current = document.documentElement.getAttribute('data-theme');
      if (current === 'dark' || current === 'light') setTheme(current);
    }
    const pToast = params.get('toast');
    if (pToast === '0' || pToast === 'false') setShowToast(false);
    if (pToast === '1' || pToast === 'true') setShowToast(true);
    const pVersion = params.get('version');
    if (pVersion) setToastVersion(pVersion);
    if (params.get('overlap') === '1') setShowOverlap(true);
    if (params.get('dialog') === '1') setDialogOpen(true);
    if (params.get('largeMode') === '1') setLargeModeEnabled(true);
    if (params.get('clean') === '1') setHideControls(true);
  }, []);

  const handleThemeChange = (next: ThemeMode) => {
    setTheme(next);
    document.documentElement.setAttribute('data-theme', next);
  };

  // Reset per-pack choice whenever sample pack changes.
  const handlePackStateChange = (next: PackLoadStatus) => {
    setPackState(next);
    setLargeModeEnabled(false);
    setDialogOpen(false);
    setFeedback(null);
  };

  const t = getTranslation(lang);
  const copy = changelog[lang];
  const sample = SAMPLE_PACKS[packState];

  const assessment: PackLoadAssessment = {
    status: packState,
    reason: packState === 'large' && reason === 'compression_ratio' ? 'file_count' : reason,
    metrics: packState === 'normal'
      ? undefined
      : {
          archiveSizeBytes: sample.sizeBytes,
          expandedSizeBytes: sample.expandedBytes,
          fileCount: sample.fileCount,
        },
  };

  const targetJava = direction.endsWith('java');
  const targetName = targetJava
    ? JAVA_VERSIONS.find((v) => v.id === javaTarget)?.name
    : BEDROCK_VERSIONS.find((v) => v.id === bedrockTarget)?.name;

  const isMobileCardConfirm = device === 'mobile' && packState === 'large' && mobileVariant === 'card';
  const isMobileDialogConfirm = device === 'mobile' && packState === 'large' && mobileVariant === 'dialog';

  const handleStartClick = () => {
    if (isMobileDialogConfirm) {
      setDialogOpen(true);
      return;
    }
    setFeedback(
      largeModeEnabled
        ? 'プロトタイプ確認：大容量モード（BETA）ON で変換開始が押されました（ロジック未接続）'
        : 'プロトタイプ確認：通常モードで変換開始が押されました（ロジック未接続）'
    );
  };

  const handleContinueLargeMode = () => {
    setDialogOpen(false);
    setFeedback('プロトタイプ確認：大容量モード（BETA）で続行が押されました（ロジック未接続）');
  };

  const handleCancelLargePack = () => {
    setDialogOpen(false);
    setLargeModeEnabled(false);
    setFeedback('プロトタイプ確認：キャンセルされました（設定はこのパック限りでリセット）');
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="converter-root" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
        {!hideControls && (
          <section className="pb-preview-controls" aria-label="プロトタイプ切り替えパネル">
            <div className="pb-preview-controls-header">
              <span className="pb-preview-controls-title">UIデザイン確認用プロトタイプ</span>
              <span className="pb-preview-controls-note">仮データ表示・変換ロジック未接続</span>
            </div>

            <div className="pb-preview-grid">
              <div className="pb-preview-field is-full">
                <span className="converter-field-label">パック判定状態</span>
                <FluidSegmentedControl
                  value={packState}
                  onChange={handlePackStateChange}
                  ariaLabel="パック判定状態"
                  options={[
                    { value: 'normal', label: '通常パック' },
                    { value: 'large', label: '大容量パック' },
                    { value: 'rejected', label: '安全上限で拒否' },
                  ]}
                />
              </div>

              <div className="pb-preview-field">
                <span className="converter-field-label">表示環境</span>
                <FluidSegmentedControl
                  value={device}
                  onChange={(next) => {
                    setDevice(next);
                    setDialogOpen(false);
                    setFeedback(null);
                  }}
                  ariaLabel="表示環境"
                  options={[
                    { value: 'mobile', label: 'スマホ' },
                    { value: 'pc', label: 'PC' },
                  ]}
                />
              </div>

              <div className="pb-preview-field">
                <span className="converter-field-label">テーマ</span>
                <FluidSegmentedControl
                  value={theme}
                  onChange={handleThemeChange}
                  ariaLabel="テーマ"
                  options={[
                    { value: 'light', label: 'ライト' },
                    { value: 'dark', label: 'ダーク' },
                  ]}
                />
              </div>

              {packState === 'large' && device === 'mobile' && (
                <div className="pb-preview-field is-full">
                  <span className="converter-field-label">スマホ確認UIの比較</span>
                  <FluidSegmentedControl
                    value={mobileVariant}
                    onChange={(next) => {
                      setMobileVariant(next);
                      setDialogOpen(false);
                      setFeedback(null);
                    }}
                    ariaLabel="スマホ確認UIの比較"
                    options={[
                      { value: 'card', label: '案A：インライン表示' },
                      { value: 'dialog', label: '案B：ダイアログ' },
                    ]}
                  />
                </div>
              )}

              {packState === 'large' && device === 'pc' && (
                <div className="pb-preview-field is-full">
                  <span className="converter-field-label">PC側案内の比較</span>
                  <FluidSegmentedControl
                    value={pcVariant}
                    onChange={(next) => {
                      setPcVariant(next);
                      setLargeModeEnabled(false);
                      setFeedback(null);
                    }}
                    ariaLabel="PC側案内の比較"
                    options={[
                      { value: 'inline', label: '案A：控えめな案内＋手動選択' },
                      { value: 'none', label: '案B：通知なし' },
                    ]}
                  />
                </div>
              )}

              {packState !== 'normal' && (
                <div className="pb-preview-field is-full">
                  <label htmlFor="preview-reason-select" className="converter-field-label">
                    仮の判定理由（閾値は仮）
                  </label>
                  <TonalSelect
                    id="preview-reason-select"
                    value={packState === 'large' && reason === 'compression_ratio' ? 'file_count' : reason}
                    onValueChange={(v) => setReason(v as PackLimitReason)}
                  >
                    <option value="file_count">ファイル数が多い / 上限超過</option>
                    <option value="expanded_size">展開後容量が大きい / 上限超過</option>
                    {packState === 'rejected' && (
                      <option value="compression_ratio">圧縮率が上限超過</option>
                    )}
                    <option value="mixed">複合理由</option>
                  </TonalSelect>
                </div>
              )}

              <div className="pb-preview-field">
                <label htmlFor="preview-lang-select" className="converter-field-label">言語（8言語）</label>
                <TonalSelect
                  id="preview-lang-select"
                  value={lang}
                  onValueChange={(v) => setLang(v as Language)}
                >
                  {SUPPORTED_LANGUAGES.map((code) => (
                    <option key={code} value={code}>
                      {LANG_NAMES[code]} ({code})
                    </option>
                  ))}
                </TonalSelect>
              </div>

              <div className="pb-preview-field">
                <span className="converter-field-label">更新通知トースト</span>
                <FluidSegmentedControl
                  value={showToast ? 'on' : 'off'}
                  onChange={(v) => setShowToast(v === 'on')}
                  ariaLabel="更新通知トースト"
                  options={[
                    { value: 'on', label: `表示 (v${toastVersion})` },
                    { value: 'off', label: '非表示' },
                  ]}
                />
              </div>

              {showToast && (
                <>
                  <div className="pb-preview-field">
                    <span className="converter-field-label">通知バージョン（動的確認）</span>
                    <FluidSegmentedControl
                      value={toastVersion}
                      onChange={setToastVersion}
                      ariaLabel="通知バージョン"
                      options={[
                        { value: APP_VERSION, label: `v${APP_VERSION}` },
                        { value: '1.8.0', label: 'v1.8.0' },
                      ]}
                    />
                  </div>
                  <div className="pb-preview-field">
                    <span className="converter-field-label">他通知との重なり確認</span>
                    <FluidSegmentedControl
                      value={showOverlap ? 'yes' : 'no'}
                      onChange={(v) => setShowOverlap(v === 'yes')}
                      ariaLabel="他通知との重なり確認"
                      options={[
                        { value: 'no', label: '単体表示' },
                        { value: 'yes', label: '他通知あり' },
                      ]}
                    />
                  </div>
                </>
              )}
            </div>
          </section>
        )}

        {/* Realistic Converter Workbench Stage */}
        <div className={`pb-preview-stage${device === 'mobile' ? ' pb-sim-mobile' : ''}`}>
          <div className="card converter-card">
            <div className="converter-card-inner is-loaded">
              <div className="converter-pack-header" role="presentation">
                <div className="dropzone-slot-wrap converter-pack-icon-wrap">
                  <div className="converter-pack-icon-fallback">
                    <PackFallbackIcon />
                  </div>
                </div>
                <div className="converter-pack-meta">
                  <p className="converter-pack-name">{sample.name}</p>
                  <p className="converter-pack-sub">
                    {packState === 'rejected'
                      ? sample.sizeLabel
                      : `${sample.sizeLabel} · ${t.autoDetected}`}
                  </p>
                </div>
              </div>

              {packState === 'rejected' ? (
                <PackSafetyRejection
                  assessment={assessment}
                  lang={lang}
                  onPickAnotherFile={() => handlePackStateChange('normal')}
                  onReset={() => handlePackStateChange('normal')}
                />
              ) : (
                <div className="converter-loaded-body">
                  <div className="converter-story">
                    <span>Java 1.21.4</span>
                    <span className="converter-story-arrow" aria-hidden="true">→</span>
                    <span className="converter-story-target">
                      {targetJava ? 'Java' : 'Bedrock'} {targetName}
                    </span>
                  </div>

                  <TargetControls
                    direction={direction}
                    setDirection={setDirection}
                    selectedJavaVersion={javaTarget}
                    setSelectedJavaVersion={setJavaTarget}
                    selectedBedrockVersion={bedrockTarget}
                    setSelectedBedrockVersion={setBedrockTarget}
                    sourceVersion="1.21.4"
                    sourceDefault="1.21.4"
                    sourceChoices={[{ id: '1.21.4', name: '1.21.4' }]}
                    setSourceVersion={() => {}}
                    isEditionDetected
                    t={t}
                  />

                  <BetaFeaturesSection
                    direction={direction}
                    enableGuiConversion={enableGui}
                    setEnableGuiConversion={setEnableGui}
                    enableAudioReencode={enableAudio}
                    setEnableAudioReencode={setEnableAudio}
                    enablePbrConversion={enablePbr}
                    setEnablePbrConversion={setEnablePbr}
                    enableModelConversion={enableModel}
                    setEnableModelConversion={setEnableModel}
                    enableFontConversion={enableFont}
                    setEnableFontConversion={setEnableFont}
                    t={t}
                  />

                  {device === 'pc' && (
                    <LargePackPcNotice
                      assessment={assessment}
                      lang={lang}
                      largeModeEnabled={largeModeEnabled}
                      onLargeModeChange={setLargeModeEnabled}
                      variant={pcVariant}
                    />
                  )}

                  {isMobileCardConfirm ? (
                    <LargePackMobileCardNotice
                      assessment={assessment}
                      lang={lang}
                      onContinueLargeMode={handleContinueLargeMode}
                      onCancel={handleCancelLargePack}
                    />
                  ) : (
                    <div className="converter-actions">
                      <button
                        type="button"
                        className="converter-reset-square converter-cancel-pill"
                        onClick={handleCancelLargePack}
                      >
                        {t.btnCancel}
                      </button>
                      <button
                        type="button"
                        className="primary converter-start-btn"
                        onClick={handleStartClick}
                      >
                        <span className="cta-label-inner">{t.btnConvert}</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {feedback && (
          <p role="status" className="pb-preview-feedback">
            {feedback}
          </p>
        )}

        <LargePackConfirmDialog
          open={dialogOpen}
          assessment={assessment}
          lang={lang}
          onContinueLargeMode={handleContinueLargeMode}
          onCancel={handleCancelLargePack}
        />

        {showOverlap && (
          <aside className="pb-preview-overlap-mock" aria-label="他通知の模擬表示">
            言語切替バナー / アプリ内ブラウザ通知（重なり確認用）
          </aside>
        )}

        {showToast && (
          <div
            className={`pb-preview-update-slot${showOverlap ? ' has-overlap' : ''}`}
            role="status"
            aria-atomic="true"
          >
            <div className="pb-preview-update-toast">
              <div className="pb-preview-update-body">
                <strong className="pb-preview-update-title">{copy.updated}</strong>
                <div className="pb-preview-update-links">
                  <span>v{toastVersion}</span>
                  <span className="pb-preview-update-sep" aria-hidden="true">·</span>
                  <a
                    href={`/${lang}/changelog`}
                    className="pb-preview-update-link"
                    data-astro-reload
                  >
                    {copy.view}
                  </a>
                </div>
              </div>
              <button
                type="button"
                className="pb-preview-update-close"
                aria-label={copy.close}
                onClick={() => setShowToast(false)}
              >
                <X size={18} />
              </button>
            </div>
          </div>
        )}
      </div>
    </MotionConfig>
  );
}
