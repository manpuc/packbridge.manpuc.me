import { useState } from 'react';
import { motion } from 'framer-motion';
import { SPRING_SNAPPY } from '@/lib/motion';
import { ChevronDown } from '@/components/ui/Icons';
import type { ConversionDirection } from '@/lib/pack/types';
import type { Translation } from '@/lib/i18n';
import { JAVA_VERSIONS, BEDROCK_VERSIONS, DEFAULT_BEDROCK_VERSION_ID } from '@/lib/pack/versions';
import { FluidSegmentedControl } from '@/components/ui/FluidSegmentedControl';
import { TonalSelect } from '@/components/ui/TonalSelect';

const IosSwitch = ({
  checked,
  onChange,
  ariaLabelledBy,
}: {
  checked: boolean;
  onChange: (c: boolean) => void;
  ariaLabelledBy?: string;
}) => {
  const [isPressed, setIsPressed] = useState(false);

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby={ariaLabelledBy}
      onPointerDown={() => setIsPressed(true)}
      onPointerUp={() => setIsPressed(false)}
      onPointerLeave={() => setIsPressed(false)}
      onPointerCancel={() => setIsPressed(false)}
      onClick={(e) => {
        e.stopPropagation();
        onChange(!checked);
      }}
      style={{
        boxSizing: 'border-box',
        width: '44px',
        height: '24px',
        borderRadius: '12px',
        backgroundColor: checked ? 'var(--color-primary)' : 'var(--color-border)',
        border: 'none',
        padding: '2px',
        display: 'block',
        position: 'relative',
        cursor: 'pointer',
        transition: 'background-color var(--duration-fast) var(--ease-smooth-out)',
        flexShrink: 0,
        transform: 'none',
        WebkitTapHighlightColor: 'transparent'
      }}
    >
      <motion.div
        initial={false}
        animate={{
          x: checked ? 20 : 0,
          scaleX: isPressed ? 1.2 : 1,
          scaleY: isPressed ? 0.88 : 1,
        }}
        transition={SPRING_SNAPPY}
        style={{
          width: '20px',
          height: '20px',
          backgroundColor: '#ffffff',
          borderRadius: '50%',
          boxShadow: '0 1px 3px rgba(0,0,0,0.25)',
          transformOrigin: checked ? 'right center' : 'left center'
        }}
      />
    </button>
  );
};

interface TargetControlsProps {
  children?: React.ReactNode;
  direction: ConversionDirection;
  setDirection: (d: ConversionDirection) => void;
  selectedJavaVersion: string;
  setSelectedJavaVersion: (v: string) => void;
  selectedBedrockVersion: string;
  setSelectedBedrockVersion: (v: string) => void;
  sourceVersion?: string;
  sourceDefault?: string;
  sourceChoices: { id: string; name: string }[];
  sourceHint?: string;
  setSourceVersion: (v: string) => void;
  isEditionDetected: boolean;
  t: Translation;
}

export function TargetControls({
  children,
  direction,
  setDirection,
  selectedJavaVersion,
  setSelectedJavaVersion,
  selectedBedrockVersion,
  setSelectedBedrockVersion,
  sourceVersion,
  sourceDefault,
  sourceChoices,
  sourceHint,
  setSourceVersion,
  isEditionDetected,
  t,
}: TargetControlsProps) {
  const sourceEdition = direction.startsWith('java') ? 'java' : 'bedrock';
  const isVersionUpdate = direction === 'java-to-java' || direction === 'bedrock-to-bedrock';
  const targetEdition = isVersionUpdate ? sourceEdition : (sourceEdition === 'java' ? 'bedrock' : 'java');
  const includeDefault = !sourceChoices.some(v => v.id === sourceDefault);
  const canChooseSource = sourceChoices.length > 1 || (includeDefault && sourceChoices.length > 0);

  const handleModeChange = (mode: 'cross' | 'version-update') => {
    if (mode === 'cross') {
      setDirection(sourceEdition === 'bedrock' ? 'bedrock-to-java' : 'java-to-bedrock');
    } else {
      setDirection(sourceEdition === 'bedrock' ? 'bedrock-to-bedrock' : 'java-to-java');
    }
  };

  const handleSourceEditionChange = (nextEdition: 'java' | 'bedrock') => {
    if (isVersionUpdate) {
      setDirection(nextEdition === 'bedrock' ? 'bedrock-to-bedrock' : 'java-to-java');
    } else {
      setDirection(nextEdition === 'bedrock' ? 'bedrock-to-java' : 'java-to-bedrock');
    }
  };

  return (
    <div className="converter-target-section">
      {!isEditionDetected && (
        <div className="converter-inline-row">
          <span className="converter-field-label">{t.sourceEdition}</span>
          <FluidSegmentedControl
            value={sourceEdition}
            onChange={handleSourceEditionChange}
            ariaLabel={t.sourceEdition}
            className="converter-mini-seg"
            options={[
              { value: 'java', label: 'Java' },
              { value: 'bedrock', label: 'Bedrock' },
            ]}
          />
        </div>
      )}

      {canChooseSource && (
        <div className="converter-inline-row">
          <label htmlFor="source-version-select" className="converter-field-label">
            {t.sourceVersion} ({sourceEdition === 'java' ? 'Java' : 'Bedrock'})
          </label>
          <TonalSelect
            id="source-version-select"
            compact
            value={sourceVersion ?? ''}
            onValueChange={setSourceVersion}
          >
            {includeDefault && <option value={sourceDefault ?? ''}>{sourceDefault ?? t.sourceUnknown}</option>}
            {sourceChoices.map((v) => (
              <option key={v.id} value={v.id}>{v.name}</option>
            ))}
          </TonalSelect>
        </div>
      )}

      {sourceHint && <small className="converter-field-label">{sourceHint}</small>}

      <FluidSegmentedControl
        value={isVersionUpdate ? 'version-update' : 'cross'}
        onChange={handleModeChange}
        ariaLabel={`${t.sourceEdition} / ${t.targetEdition}`}
        options={[
          {
            value: 'cross',
            label: sourceEdition === 'java' ? t.directionJavaToBedrock : t.directionBedrockToJava,
          },
          {
            value: 'version-update',
            label: t.directionVersionUpdate || 'Version Update',
          },
        ]}
      />

      <div className="converter-field">
        <label htmlFor="target-version-select" className="converter-field-label">
          {t.targetVersion} ({targetEdition === 'java' ? 'Java' : 'Bedrock'})
        </label>
        <TonalSelect
          id="target-version-select"
          value={targetEdition === 'java' ? selectedJavaVersion : selectedBedrockVersion}
          onValueChange={(v) =>
            targetEdition === 'java'
              ? setSelectedJavaVersion(v)
              : setSelectedBedrockVersion(v)
          }
        >
          {targetEdition === 'java'
            ? JAVA_VERSIONS.map((v, i) => (
                <option key={v.id} value={v.id}>
                  {i === 0 ? `${v.name} (${t.versionLatest})` : v.name}
                </option>
              ))
            : BEDROCK_VERSIONS.map((v, i) => (
                <option key={v.id} value={v.id}>
                  {i === 0
                    ? `${v.name} (${t.versionLatest})`
                    : v.id === DEFAULT_BEDROCK_VERSION_ID
                      ? `${v.name} (${t.versionRecommended})`
                      : v.name}
                </option>
              ))
          }
        </TonalSelect>
      </div>
      {children}
    </div>
  );
}

interface BetaFeaturesSectionProps {
  baseOnly?: { checked: boolean; onChange: (v: boolean) => void };
  direction: ConversionDirection;
  enableGuiConversion: boolean;
  setEnableGuiConversion: (v: boolean) => void;
  enableAudioReencode: boolean;
  setEnableAudioReencode: (v: boolean) => void;
  enablePbrConversion: boolean;
  setEnablePbrConversion: (v: boolean) => void;
  enableModelConversion: boolean;
  setEnableModelConversion: (v: boolean) => void;
  enableFontConversion: boolean;
  setEnableFontConversion: (v: boolean) => void;
  t: Translation;
}

export function BetaFeaturesSection({
  baseOnly,
  direction,
  enableGuiConversion,
  setEnableGuiConversion,
  enableAudioReencode,
  setEnableAudioReencode,
  enablePbrConversion,
  setEnablePbrConversion,
  enableModelConversion,
  setEnableModelConversion,
  enableFontConversion,
  setEnableFontConversion,
  t,
}: BetaFeaturesSectionProps) {
  const [isBetaExpanded, setIsBetaExpanded] = useState(false);
  const crossEdition = direction === 'java-to-bedrock' || direction === 'bedrock-to-java';
  const optInBetaCount = [
    enableGuiConversion,
    enableAudioReencode,
    enablePbrConversion,
    enableModelConversion,
    crossEdition && enableFontConversion,
    baseOnly?.checked,
  ].filter(Boolean).length;

  return (
    <div className="converter-beta-section">
      <button
        type="button"
        className="beta-toggle-btn"
        onClick={() => setIsBetaExpanded(!isBetaExpanded)}
        aria-expanded={isBetaExpanded}
      >
        <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span style={{ color: 'var(--color-text)', fontWeight: 600 }}>{t.betaFeatures || 'Beta Features'}</span>
        </span>
        <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          {!isBetaExpanded && optInBetaCount > 0 && (
            <span style={{
              fontSize: '12px',
              fontWeight: 500,
              color: 'var(--color-text-muted)',
              fontVariantNumeric: 'tabular-nums'
            }}>
              {(t.betaActiveCount || '{count} active').replace('{count}', String(optInBetaCount))}
            </span>
          )}
          <div
            className="t-acc-chevron"
            data-open={isBetaExpanded ? "true" : "false"}
            aria-hidden="true"
          >
            <ChevronDown size={17} />
          </div>
        </span>
      </button>

      <div className="t-acc-panel" data-open={isBetaExpanded ? "true" : "false"}>
        <div className="t-acc-panel-inner">
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', paddingTop: '8px' }}>
            {baseOnly && (
              <BetaOptionItem
                id="base-only"
                label={t.extractBaseOnly}
                checked={baseOnly.checked}
                onChange={baseOnly.onChange}
                warningText={t.baseOnlyDescription}
              />
            )}
            <BetaOptionItem
              id="gui"
              label={t.enableGuiConversion || 'Enable GUI Conversion'}
              checked={enableGuiConversion}
              onChange={setEnableGuiConversion}
              warningText={t.betaWarningGuiConversion}
            />
            <BetaOptionItem
              id="audio-reencode"
              label={t.enableAudioReencode || 'Re-encode Audio (FFmpeg, ~10MB)'}
              checked={enableAudioReencode}
              onChange={setEnableAudioReencode}
              warningText={t.betaWarningAudioReencode}
            />
            <BetaOptionItem
              id="pbr"
              label={t.enablePbrConversion || 'PBR / Shader Map Conversion (RTX ⇄ LabPBR)'}
              checked={enablePbrConversion}
              onChange={setEnablePbrConversion}
              warningText={t.betaWarningPbrConversion}
            />
            <BetaOptionItem
              id="model"
              label={t.enableModelConversion || '3D Custom Model Conversion (Geo ⇄ JSON/CEM)'}
              checked={enableModelConversion}
              onChange={setEnableModelConversion}
              warningText={t.betaWarningModelConversion}
            />
            {crossEdition && (
              <BetaOptionItem
                id="font"
                label={t.enableFontConversion}
                checked={enableFontConversion}
                onChange={setEnableFontConversion}
                warningText={t.betaWarningFontConversion}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

interface BetaOptionItemProps {
  id: string;
  label: string;
  checked: boolean;
  onChange: (val: boolean) => void;
  warningText?: string;
}

function BetaOptionItem({
  id,
  label,
  checked,
  onChange,
  warningText,
}: BetaOptionItemProps) {
  const labelId = `beta-option-${id}`;
  return (
    <div className="beta-option-group">
      <div className="beta-option-row" onClick={() => onChange(!checked)}>
        <span id={labelId} style={{ color: 'var(--color-text)' }}>{label}</span>
        <IosSwitch checked={checked} onChange={onChange} ariaLabelledBy={labelId} />
      </div>
      {warningText && (
        <div
          className="t-acc-panel"
          data-open={checked ? "true" : "false"}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="t-acc-panel-inner">
            <p className="beta-option-desc">{warningText}</p>
          </div>
        </div>
      )}
    </div>
  );
}
