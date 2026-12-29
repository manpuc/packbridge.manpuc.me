import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown } from '@/components/ui/Icons';

interface TonalSelectProps {
  id: string;
  value: string;
  onValueChange: (value: string) => void;
  children: React.ReactNode;
  selectRef?: React.RefObject<HTMLSelectElement | null>;
  wrapperClassName?: string;
  selectClassName?: string;
  compact?: boolean;
  disabled?: boolean;
  required?: boolean;
  'aria-label'?: string;
  'aria-invalid'?: boolean;
  'aria-describedby'?: string;
}

export function TonalSelect({
  id,
  value,
  onValueChange,
  children,
  selectRef,
  wrapperClassName = '',
  selectClassName = '',
  compact = false,
  disabled = false,
  required,
  'aria-label': ariaLabel,
  'aria-invalid': ariaInvalid,
  'aria-describedby': ariaDescribedBy,
}: TonalSelectProps) {
  const internalRef = useRef<HTMLSelectElement | null>(null);
  const resolvedRef = selectRef ?? internalRef;
  const wrapRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const pillRef = useRef<HTMLSpanElement>(null);
  const [enhanced, setEnhanced] = useState(false);

  // Use base-select structure only on desktop Chromium so mobile/Safari/Firefox stay native.
  useEffect(() => {
    if (typeof window === 'undefined' || typeof CSS === 'undefined') return;
    const ok =
      CSS.supports('appearance', 'base-select') &&
      window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    if (ok) setEnhanced(true);
  }, []);

  const movePillTo = (opt: HTMLOptionElement | null | undefined, instant = false) => {
    const pill = pillRef.current;
    const inner = innerRef.current;
    if (!pill || !inner) return;
    if (!opt || opt.disabled) {
      pill.style.opacity = '0';
      return;
    }
    const optRect = opt.getBoundingClientRect();
    const innerRect = inner.getBoundingClientRect();
    if (optRect.height === 0) {
      pill.style.opacity = '0';
      return;
    }
    const top = optRect.top - innerRect.top;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (instant || reduced) {
      pill.classList.add('is-instant');
      pill.style.transform = `translateY(${top}px)`;
      pill.style.height = `${optRect.height}px`;
      pill.style.opacity = '1';
      void pill.offsetWidth;
      requestAnimationFrame(() => pill.classList.remove('is-instant'));
    } else {
      pill.style.transform = `translateY(${top}px)`;
      pill.style.height = `${optRect.height}px`;
      pill.style.opacity = '1';
    }
  };

  useEffect(() => {
    if (!enhanced) return;
    const sel = resolvedRef.current;
    if (!sel) return;
    let isOpen = false;
    try { isOpen = sel.matches(':open'); } catch {}
    if (isOpen) {
      movePillTo(sel.options[sel.selectedIndex], false);
    }
  }, [enhanced, value, resolvedRef]);

  // Keep compact select trigger and popup locked to the widest option so width never jumps on switch.
  useEffect(() => {
    const sel = resolvedRef.current;
    if (!sel) return;
    if (!compact) {
      sel.style.minWidth = '';
      return;
    }
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const family = getComputedStyle(sel).fontFamily;
    ctx.font = `600 14px ${family}`;
    let maxText = 0;
    for (const opt of Array.from(sel.options)) {
      const w = ctx.measureText(opt.textContent ?? '').width;
      if (w > maxText) maxText = w;
    }
    sel.style.minWidth = `${Math.ceil(maxText + 68)}px`;
  }, [compact, enhanced, children, resolvedRef]);

  useEffect(() => {
    const sel = resolvedRef.current;
    const wrap = wrapRef.current;
    if (!sel || !wrap || disabled) return;

    const inner = innerRef.current;
    const sc = scrollRef.current;
    let deltaAcc = 0;
    let lastNotchAt = 0;
    let rollTimer = 0;
    let activeStage: HTMLDivElement | null = null;

    const isFine = () => window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    const isReduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const checkOpen = () => {
      try { return sel.matches(':open'); } catch { return false; }
    };

    const updateScrollFades = () => {
      if (!sc) return;
      const canScroll = sc.scrollHeight > sc.clientHeight + 2;
      sc.dataset.scrollable = canScroll ? 'true' : 'false';
      sc.dataset.fadeTop = canScroll && sc.scrollTop > 2 ? 'true' : 'false';
      sc.dataset.fadeBottom =
        canScroll && sc.scrollTop + sc.clientHeight < sc.scrollHeight - 2 ? 'true' : 'false';
    };

    const handleScrollPointerMove = (e: PointerEvent) => {
      if (!sc) return;
      const r = sc.getBoundingClientRect();
      const onBar = sc.scrollHeight > sc.clientHeight + 2 && e.clientX >= r.right - 16;
      sc.classList.toggle('is-sb-hover', onBar);
    };

    const handleScrollPointerLeave = () => {
      sc?.classList.remove('is-sb-hover');
    };

    const syncPillOnOpen = () => {
      if (!enhanced) return;
      if (sc) {
        const rect = sel.getBoundingClientRect();
        const availBelow = Math.floor(window.innerHeight - rect.bottom - 24);
        const availAbove = Math.floor(rect.top - 24);
        const openUp = availBelow < 160 && availAbove > availBelow;
        sel.dataset.pickerSide = openUp ? 'top' : 'bottom';
        const avail = openUp ? availAbove : availBelow;
        sc.style.maxHeight = `${Math.max(48, Math.min(480, avail))}px`;
      }
      requestAnimationFrame(() => {
        movePillTo(sel.options[sel.selectedIndex], true);
        updateScrollFades();
      });
    };

    const handleBlur = () => {
      deltaAcc = 0;
      sc?.classList.remove('is-sb-hover');
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (!enhanced) return;
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        movePillTo(sel.options[sel.selectedIndex], false);
      }
    };

    const handlePointerOver = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      const opt = target?.closest('option') as HTMLOptionElement | null;
      if (opt && !opt.disabled) movePillTo(opt, false);
    };

    const handlePointerLeave = () => {
      movePillTo(sel.options[sel.selectedIndex], false);
    };

    const handleWheel = (e: WheelEvent) => {
      if (!isFine()) return;
      const isOpen = checkOpen();
      if (isOpen && sc) {
        const r = sc.getBoundingClientRect();
        const inList =
          sc.contains(e.target as Node) ||
          (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom);
        if (inList) return;
      }
      if (document.activeElement !== sel && !isOpen) return;

      e.preventDefault();
      let step = 0;
      const abs = Math.abs(e.deltaY);
      if (abs >= 60) {
        const now = performance.now();
        if (now - lastNotchAt < 35) return;
        lastNotchAt = now;
        step = e.deltaY > 0 ? 1 : -1;
      } else {
        deltaAcc += e.deltaY;
        if (Math.abs(deltaAcc) < 24) return;
        step = deltaAcc > 0 ? 1 : -1;
        deltaAcc -= step * 24;
      }

      const cur = sel.selectedIndex;
      let next = cur + step;
      while (next >= 0 && next < sel.options.length && sel.options[next].disabled) {
        next += step;
      }
      if (next < 0 || next >= sel.options.length || next === cur) return;

      const prevLabel = sel.options[cur]?.textContent ?? '';
      const nextOpt = sel.options[next];
      const nextLabel = nextOpt?.textContent ?? '';

      onValueChange(nextOpt.value);

      if (isOpen) {
        if (enhanced) movePillTo(nextOpt, false);
        nextOpt?.scrollIntoView({ block: 'nearest' });
        updateScrollFades();
        return;
      }

      if (isReduced()) return;

      if (activeStage) activeStage.remove();
      window.clearTimeout(rollTimer);
      sel.classList.add('is-rolling');

      const stage = document.createElement('div');
      stage.className = `wheel-roll-stage${compact ? ' is-compact' : ''}`;
      stage.setAttribute('aria-hidden', 'true');

      const outEl = document.createElement('span');
      outEl.className = `wheel-roll-item ${step > 0 ? 'roll-out-up' : 'roll-out-down'}`;
      outEl.textContent = prevLabel;

      const inEl = document.createElement('span');
      inEl.className = `wheel-roll-item ${step > 0 ? 'roll-in-up' : 'roll-in-down'}`;
      inEl.textContent = nextLabel;

      stage.append(outEl, inEl);
      wrap.appendChild(stage);
      activeStage = stage;

      rollTimer = window.setTimeout(() => {
        stage.remove();
        if (activeStage === stage) activeStage = null;
        sel.classList.remove('is-rolling');
      }, 160);
    };

    sel.addEventListener('blur', handleBlur);
    sel.addEventListener('click', syncPillOnOpen);
    sel.addEventListener('toggle', syncPillOnOpen);
    sel.addEventListener('keyup', handleKeyUp);
    sel.addEventListener('wheel', handleWheel, { passive: false });
    if (sc) {
      sc.addEventListener('scroll', updateScrollFades, { passive: true });
      sc.addEventListener('pointermove', handleScrollPointerMove);
      sc.addEventListener('pointerleave', handleScrollPointerLeave);
    }
    if (inner) {
      inner.addEventListener('pointerover', handlePointerOver);
      inner.addEventListener('pointerleave', handlePointerLeave);
    }

    return () => {
      sel.removeEventListener('blur', handleBlur);
      sel.removeEventListener('click', syncPillOnOpen);
      sel.removeEventListener('toggle', syncPillOnOpen);
      sel.removeEventListener('keyup', handleKeyUp);
      sel.removeEventListener('wheel', handleWheel);
      if (sc) {
        sc.removeEventListener('scroll', updateScrollFades);
        sc.removeEventListener('pointermove', handleScrollPointerMove);
        sc.removeEventListener('pointerleave', handleScrollPointerLeave);
        sc.classList.remove('is-sb-hover');
      }
      if (inner) {
        inner.removeEventListener('pointerover', handlePointerOver);
        inner.removeEventListener('pointerleave', handlePointerLeave);
      }
      window.clearTimeout(rollTimer);
      if (activeStage) activeStage.remove();
      sel.classList.remove('is-rolling');
    };
  }, [enhanced, disabled, compact, onValueChange, resolvedRef]);

  return (
    <div
      ref={wrapRef}
      className={`select-wrapper${compact ? ' is-compact' : ''}${wrapperClassName ? ` ${wrapperClassName}` : ''}`}
    >
      <select
        id={id}
        ref={resolvedRef}
        className={`select-input select-tonal${compact ? ' select-compact' : ''}${selectClassName ? ` ${selectClassName}` : ''}`}
        value={value}
        disabled={disabled}
        required={required}
        aria-label={ariaLabel}
        aria-invalid={ariaInvalid}
        aria-describedby={ariaDescribedBy}
        onChange={(e) => onValueChange(e.target.value)}
      >
        {enhanced ? (
          <div ref={scrollRef} className="opt-list-scroll">
            <div ref={innerRef} className="opt-list-inner">
              <span ref={pillRef} className="list-focus-pill" aria-hidden="true" />
              {children}
            </div>
          </div>
        ) : (
          children
        )}
      </select>
      <span className="select-chevron" aria-hidden="true">
        <ChevronDown size={compact ? 16 : 17} />
      </span>
    </div>
  );
}
