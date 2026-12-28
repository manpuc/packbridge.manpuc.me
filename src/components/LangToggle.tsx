import { useState, useEffect, useRef } from 'react';
import { Check } from '@/components/ui/Icons';
import { motion, AnimatePresence, MotionConfig } from 'framer-motion';
import { SUPPORTED_LANGUAGES, LANG_NAMES, type Language } from '@/lib/i18n';

const GLYPHS: Partial<Record<Language, string>> = {
  ja: 'あ',
  en: 'EN',
  ko: '한',
  zh: '中',
  tl: 'TL',
  es: 'ES',
  fr: 'FR',
  de: 'DE',
};

const getGlyph = (lang: Language) => GLYPHS[lang] ?? lang.toUpperCase();

function GlyphSvg({ glyph, cls }: { glyph: string; cls?: string }) {
  return (
    <svg viewBox="0 0 24 24" width={26} height={26} aria-hidden="true">
      <g className={cls ? `pb-g ${cls}` : 'pb-g'}>
        <text
          x="12"
          y="12.5"
          dominantBaseline="central"
          textAnchor="middle"
          fontSize={glyph.length > 1 ? 13.5 : 17}
          fontWeight="700"
          fill="currentColor"
        >
          {glyph}
        </text>
      </g>
    </svg>
  );
}

const SWAP_KEY = 'pb_lang_swap';

interface LangToggleProps {
  initialLang?: Language;
}

export default function LangToggle({ initialLang = 'ja' }: LangToggleProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [currentLang, setCurrentLang] = useState<Language>(initialLang);
  const [swap, setSwap] = useState<{ from: Language; dir: 'up' | 'down' } | null>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Current pathname from browser
    const path = window.location.pathname;
    const pathLang = path.split('/')[1] as Language;
    const detectedLang = SUPPORTED_LANGUAGES.includes(pathLang) ? pathLang : 'ja';
    setCurrentLang(detectedLang);

    // Play post-navigation swap animation if triggered by language switch
    try {
      const raw = sessionStorage.getItem(SWAP_KEY);
      if (raw) {
        sessionStorage.removeItem(SWAP_KEY);
        const parsed = JSON.parse(raw) as { from?: Language; dir?: 'up' | 'down' };
        if (
          parsed.from &&
          parsed.from !== detectedLang &&
          SUPPORTED_LANGUAGES.includes(parsed.from) &&
          (parsed.dir === 'up' || parsed.dir === 'down') &&
          !window.matchMedia('(prefers-reduced-motion: reduce)').matches
        ) {
          setSwap({ from: parsed.from, dir: parsed.dir });
        }
      }
    } catch { /* ignore */ }

    // Close dropdown on click outside or Escape
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const selectLang = (lang: Language) => {
    setIsOpen(false);
    if (lang === currentLang) return;

    // Supported language prefixes
    const langPrefixes = SUPPORTED_LANGUAGES.join('|');
    const langRegex = new RegExp(`^/(${langPrefixes})(/|$)`);

    // Extract path without language prefix
    const currentPathname = window.location.pathname;
    const basePath = currentPathname.replace(langRegex, '/').replace(/\/+$/, '') || '';

    // Construct new path: all languages use /{lang}/...
    const newPath = `/${lang}${basePath}`;

    // Save choice, dismiss suggestion prompt, record swap for next page, and redirect
    const dir = SUPPORTED_LANGUAGES.indexOf(lang) > SUPPORTED_LANGUAGES.indexOf(currentLang) ? 'up' : 'down';
    try {
      localStorage.setItem('lang', lang);
      localStorage.setItem('lang_suggestion_dismissed', 'true');
      sessionStorage.setItem(SWAP_KEY, JSON.stringify({ from: currentLang, dir }));
    } catch { /* ignore */ }

    window.location.href = window.location.origin + newPath;
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="lang-selector-container" ref={dropdownRef} style={{ position: 'relative' }}>
        <button
          type="button"
          onClick={() => setIsOpen(!isOpen)}
          className={`icon-btn ${isOpen ? 'active' : ''}`}
          aria-label="Select Language"
          aria-expanded={isOpen}
          aria-haspopup="menu"
        >
          <span
            className="pb-glyph"
            aria-hidden="true"
            onAnimationEnd={(e) => {
              if (e.animationName.startsWith('pb-in-')) setSwap(null);
            }}
          >
            {swap ? (
              <>
                <GlyphSvg key={`out-${swap.from}-${currentLang}`} glyph={getGlyph(swap.from)} cls={`pb-out-${swap.dir}`} />
                <GlyphSvg key={`in-${swap.from}-${currentLang}`} glyph={getGlyph(currentLang)} cls={`pb-in-${swap.dir}`} />
              </>
            ) : (
              <GlyphSvg glyph={getGlyph(currentLang)} />
            )}
          </span>
        </button>

        <AnimatePresence>
          {isOpen && (
            <div className="lang-dropdown-anchor">
              <motion.div
                key="lang-dropdown"
                className="lang-dropdown"
                data-origin="bottom-center"
                initial={{ opacity: 0, scale: 0.96, y: 4 }}
                animate={{
                  opacity: 1,
                  scale: 1,
                  y: 0,
                  transition: { duration: 0.2, ease: [0.22, 1, 0.36, 1] },
                }}
                exit={{
                  opacity: 0,
                  scale: 0.98,
                  y: 2,
                  transition: { duration: 0.14, ease: [0.22, 1, 0.36, 1] },
                }}
              >
              <div className="dropdown-header">Select Language</div>
              <div className="dropdown-list" role="menu" aria-label="Select Language">
                {SUPPORTED_LANGUAGES.map((l) => (
                  <button
                    key={l}
                    type="button"
                    role="menuitem"
                    onClick={() => selectLang(l)}
                    className={`dropdown-item ${currentLang === l ? 'selected' : ''}`}
                    aria-current={currentLang === l ? 'true' : undefined}
                  >
                    <span>{LANG_NAMES[l]}</span>
                    {currentLang === l && <Check size={14} className="check-icon" aria-hidden="true" />}
                  </button>
                ))}
              </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

      <style dangerouslySetInnerHTML={{
        __html: `
        .lang-dropdown-anchor {
          position: absolute;
          bottom: calc(100% + 8px);
          left: 50%;
          transform: translateX(-50%);
          z-index: 1001;
        }
        .lang-dropdown {
          background: rgba(255, 255, 255, 0.82);
          backdrop-filter: blur(24px) saturate(180%);
          -webkit-backdrop-filter: blur(24px) saturate(180%);
          border: none;
          padding: 8px;
          border-radius: calc(var(--radius-sm) + 8px); /* Concentric: 8px inner item + 8px padding = 16px */
          min-width: 176px;
          box-shadow: var(--shadow-md);
          transform-origin: bottom center;
        }
        [data-theme="dark"] .lang-dropdown {
          background: rgba(24, 24, 26, 0.82);
        }
        .dropdown-header {
          padding: 4px 12px 4px;
          font-size: 11px;
          text-transform: uppercase;
          letter-spacing: 0.06em;
          color: var(--color-text-muted);
          font-weight: 600;
        }
        .dropdown-list {
          display: flex;
          flex-direction: column;
          gap: 4px;
        }
        .dropdown-item {
          display: flex;
          align-items: center;
          justify-content: space-between;
          width: 100%;
          padding: 8px 12px;
          border-radius: var(--radius-sm);
          border: none;
          background: transparent;
          color: var(--color-text);
          font-size: 14px;
          cursor: pointer;
          transition: background-color var(--duration-quick) ease, color var(--duration-quick) ease;
          text-align: left;
          transform: none !important;
        }
        .dropdown-item:hover {
          background: var(--color-border);
          opacity: 1;
        }
        .dropdown-item.selected {
          color: var(--color-accent-blue);
          font-weight: 600;
        }
        .pb-glyph {
          display: inline-grid;
          width: 26px;
          height: 26px;
          place-items: center;
          overflow: hidden;
        }
        .pb-glyph svg {
          grid-area: 1 / 1;
          display: block;
        }
        .pb-glyph .pb-g {
          transform-box: view-box;
          transform-origin: 12px 12px;
        }
        .pb-glyph .pb-out-up {
          animation: pb-out-up 180ms ease-in forwards;
        }
        .pb-glyph .pb-in-up {
          animation: pb-in-up 260ms var(--spring-bounce) 180ms both;
        }
        .pb-glyph .pb-out-down {
          animation: pb-out-down 180ms ease-in forwards;
        }
        .pb-glyph .pb-in-down {
          animation: pb-in-down 260ms var(--spring-bounce) 180ms both;
        }
        @keyframes pb-out-up {
          0% { transform: translateY(0); opacity: 1; }
          100% { transform: translateY(-11px); opacity: 0; }
        }
        @keyframes pb-in-up {
          0% { transform: translateY(11px); opacity: 0; }
          100% { transform: translateY(0); opacity: 1; }
        }
        @keyframes pb-out-down {
          0% { transform: translateY(0); opacity: 1; }
          100% { transform: translateY(11px); opacity: 0; }
        }
        @keyframes pb-in-down {
          0% { transform: translateY(-11px); opacity: 0; }
          100% { transform: translateY(0); opacity: 1; }
        }
        @media (prefers-reduced-motion: reduce) {
          .pb-glyph .pb-g {
            animation: none !important;
          }
          .pb-glyph .pb-g[class*="pb-out-"] {
            opacity: 0;
          }
        }
      `}} />
      </div>
    </MotionConfig>
  );
}
