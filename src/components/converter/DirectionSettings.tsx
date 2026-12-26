import { useState } from 'react';
import { motion } from 'framer-motion';
import { ChevronDown } from 'lucide-react';
import type { ConversionDirection } from '@/lib/pack/types';
import type { Translation } from '@/lib/i18n';
import { JAVA_VERSIONS, BEDROCK_VERSIONS } from '@/lib/pack/versions';
import { FluidSegmentedControl } from '@/components/ui/FluidSegmentedControl';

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
        backgroundColor: checked ? 'var(--color-success)' : 'var(--color-border)',
        border: 'none',
        padding: '2px',
        display: 'block',
        position: 'relative',
        cursor: 'pointer',
        transition: 'background-color 0.25s var(--spring-smooth)',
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
        transition={{
          type: 'spring',
          stiffness: 420,
          damping: 30,
        }}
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

interface DirectionSettingsProps {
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
  canChooseEdition: boolean;
  setSourceVersion: (v: string) => void;
  isAutoDetected?: boolean;
  hasFile?: boolean;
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

export function DirectionSettings({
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
  canChooseEdition,
  setSourceVersion,
  isAutoDetected,
  hasFile,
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
  t
}: DirectionSettingsProps) {
  const [isBetaExpanded, setIsBetaExpanded] = useState(false);
  const crossEdition = direction === 'java-to-bedrock' || direction === 'bedrock-to-java';
  const optInBetaCount = [
    enableGuiConversion,
    enableAudioReencode,
    enablePbrConversion,
    enableModelConversion,
    crossEdition && enableFontConversion,
  ].filter(Boolean).length;

  const uiDirection: 'java-to-bedrock' | 'bedrock-to-java' | 'version-update' =
    direction === 'java-to-bedrock' ? 'java-to-bedrock' :
      direction === 'bedrock-to-java' ? 'bedrock-to-java' : 'version-update';

  // We determine the internal source edition based on the direction passed from Converter
  const sourceEdition = direction.startsWith('java') ? 'java' : 'bedrock';
  const isVersionUpdate = uiDirection === 'version-update';
  const includeDefault = !sourceChoices.some(v => v.id === sourceDefault);
  const canChooseSource = sourceChoices.length > 1 || (includeDefault && sourceChoices.length > 0);
  const targetEdition = isVersionUpdate ? sourceEdition : (sourceEdition === 'java' ? 'bedrock' : 'java');
  const showEditionLabel = !isVersionUpdate || hasFile;

  const handleUiDirectionChange = (newDir: 'java-to-bedrock' | 'bedrock-to-java' | 'version-update') => {
    if (newDir === 'java-to-bedrock') {
      setDirection('java-to-bedrock');
    } else if (newDir === 'bedrock-to-java') {
      setDirection('bedrock-to-java');
    } else {
      // Defaults to java-to-java before auto-detect, Converter logic will auto-correct to bedrock-to-bedrock if Bedrock uploaded
      setDirection(sourceEdition === 'bedrock' ? 'bedrock-to-bedrock' : 'java-to-java');
    }
  };

  return (
    <motion.div
      layout
      className="card"
    >
      <FluidSegmentedControl
        value={uiDirection}
        onChange={handleUiDirectionChange}
        ariaLabel={`${t.sourceEdition} / ${t.targetEdition}`}
        style={{ marginBottom: '16px' }}
        options={[
          { value: 'java-to-bedrock', label: t.directionJavaToBedrock },
          { value: 'bedrock-to-java', label: t.directionBedrockToJava },
          { value: 'version-update', label: t.directionVersionUpdate || 'Version Update' },
        ]}
      />

      <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', paddingBottom: '4px' }}>
        {isVersionUpdate && canChooseEdition && (
          <div className="select-wrapper">
            <select id="source-edition-select" className="select-input" aria-label={t.sourceEdition}
              value={sourceEdition} onChange={e => setDirection(e.target.value === 'java' ? 'java-to-java' : 'bedrock-to-bedrock')}>
              <option value="java">Java</option>
              <option value="bedrock">Bedrock</option>
            </select>
          </div>
        )}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {hasFile ? (
            <label
              htmlFor="source-version-select"
              style={{ fontSize: '13px', fontWeight: 600, color: 'var(--color-text-muted)', display: 'flex', justifyContent: 'space-between' }}
            >
              <span>{t.sourceVersion}{showEditionLabel ? ` (${sourceEdition === 'java' ? 'Java' : 'Bedrock'})` : ''}</span>
              {isAutoDetected && <span style={{ color: 'var(--color-primary)' }}>{t.autoDetected}</span>}
            </label>
          ) : (
            <div
              id="source-version-label"
              style={{ fontSize: '13px', fontWeight: 600, color: 'var(--color-text-muted)', display: 'flex', justifyContent: 'space-between' }}
            >
              <span>{t.sourceVersion}{showEditionLabel ? ` (${sourceEdition === 'java' ? 'Java' : 'Bedrock'})` : ''}</span>
              {isAutoDetected && <span style={{ color: 'var(--color-primary)' }}>{t.autoDetected}</span>}
            </div>
          )}
          <div className={`select-wrapper ${!isAutoDetected && !canChooseSource ? 'disabled' : ''}`}>
            {hasFile ? (
              <select
                id="source-version-select"
                className="select-input"
                value={sourceVersion ?? ''}
                disabled={!canChooseSource}
                onChange={e => setSourceVersion(e.target.value)}
              >
                {includeDefault && <option value={sourceDefault ?? ''}>{sourceDefault ?? t.sourceUnknown}</option>}
                {sourceChoices.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
              </select>
            ) : (
              <div
                className="select-input"
                aria-labelledby="source-version-label"
                style={{ display: 'flex', alignItems: 'center', color: 'var(--color-text-muted)' }}
              >
                {t.uploadToAutoDetect}
              </div>
            )}
          </div>
          {hasFile && sourceHint && <small style={{ color: 'var(--color-text-muted)' }}>{sourceHint}</small>}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <label
            htmlFor="target-version-select"
            style={{ fontSize: '13px', fontWeight: 600, color: 'var(--color-text-muted)' }}
          >
            {t.targetVersion}{showEditionLabel ? ` (${targetEdition === 'java' ? 'Java' : 'Bedrock'})` : ''}
          </label>
          <div className="select-wrapper">
            <select
              id="target-version-select"
              className="select-input"
              value={targetEdition === 'java' ? selectedJavaVersion : selectedBedrockVersion}
              onChange={(e) => targetEdition === 'java' ? setSelectedJavaVersion(e.target.value) : setSelectedBedrockVersion(e.target.value)}
            >
              {targetEdition === 'java'
                ? JAVA_VERSIONS.map(v => <option key={v.id} value={v.id}>{v.name}</option>)
                : BEDROCK_VERSIONS.map(v => <option key={v.id} value={v.id}>{v.name}</option>)
              }
            </select>
          </div>
        </div>
      </div>

      <div style={{ marginTop: '16px', paddingTop: '16px', borderTop: '1px solid var(--color-border)' }}>
        <button
          type="button"
          className="beta-toggle-btn"
          onClick={() => setIsBetaExpanded(!isBetaExpanded)}
          aria-expanded={isBetaExpanded}
        >
          <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{
              display: 'inline-block',
              fontSize: '11px',
              fontWeight: 700,
              padding: '2px 8px',
              borderRadius: '4px',
              backgroundColor: 'var(--color-border)',
              color: 'var(--color-text-muted)',
              letterSpacing: '0.02em'
            }}>BETA</span>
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
    </motion.div>
  );
}
