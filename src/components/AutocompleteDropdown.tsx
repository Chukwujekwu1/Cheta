import React, {useCallback, useEffect, useLayoutEffect, useState} from 'react';
import {createPortal} from 'react-dom';

export interface AutocompleteOption {
  key: string;
  label: string;
  sublabel?: string;
  rightText?: string;
}

interface AutocompleteDropdownProps {
  anchorEl: HTMLInputElement | null;
  isOpen: boolean;
  options: AutocompleteOption[];
  highlightedIndex: number;
  listboxId: string;
  onSelect: (option: AutocompleteOption) => void;
  onHighlight: (index: number) => void;
  onInteractStart?: () => void;
}

interface DropdownRect {
  top: number;
  left: number;
  width: number;
  maxHeight: number;
  placeAbove: boolean;
}

export const AutocompleteDropdown: React.FC<AutocompleteDropdownProps> = ({
  anchorEl,
  isOpen,
  options,
  highlightedIndex,
  listboxId,
  onSelect,
  onHighlight,
  onInteractStart,
}) => {
  const [rect, setRect] = useState<DropdownRect | null>(null);

  const updatePosition = useCallback(() => {
    if (!anchorEl || !isOpen || options.length === 0) {
      setRect(null);
      return;
    }

    const r = anchorEl.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) {
      setRect(null);
      return;
    }

    const vv = window.visualViewport;
    const viewportWidth = vv?.width ?? window.innerWidth;
    const viewportHeight = vv?.height ?? window.innerHeight;
    const viewportTop = vv?.offsetTop ?? 0;
    const viewportLeft = vv?.offsetLeft ?? 0;

    const width = Math.min(Math.max(r.width, 230), viewportWidth - 16);
    const left = Math.max(
      viewportLeft + 8,
      Math.min(r.left, viewportLeft + viewportWidth - width - 8),
    );

    const spaceBelow = viewportTop + viewportHeight - r.bottom - 8;

    let minTopBound = viewportTop + 8;
    let parent = anchorEl.parentElement;
    while (parent && parent !== document.body) {
      const style = window.getComputedStyle(parent);
      if (
        style.overflowY === 'auto' ||
        style.overflowY === 'scroll' ||
        style.overflowY === 'overlay'
      ) {
        minTopBound = Math.max(
          minTopBound,
          parent.getBoundingClientRect().top + 4,
        );
        break;
      }
      parent = parent.parentElement;
    }

    const spaceAbove = r.top - minTopBound - 4;

    // Prefer opening below the input whenever at least ~2 options fit (~84px).
    // Only flip above if space below is severely tight AND space above is clearly larger.
    if (spaceBelow < 84 && spaceAbove > spaceBelow + 24) {
      setRect({
        top: r.top - 4,
        left,
        width,
        maxHeight: Math.min(220, Math.max(76, spaceAbove)),
        placeAbove: true,
      });
    } else {
      setRect({
        top: r.bottom + 4,
        left,
        width,
        maxHeight: Math.min(220, Math.max(76, spaceBelow)),
        placeAbove: false,
      });
    }
  }, [anchorEl, isOpen, options.length]);

  useLayoutEffect(() => {
    updatePosition();
  }, [updatePosition, options]);

  useEffect(() => {
    if (!isOpen || !anchorEl || options.length === 0) return;

    const handleReposition = () => updatePosition();
    const rafId = window.requestAnimationFrame(handleReposition);
    const settleTimer1 = window.setTimeout(handleReposition, 240);
    const settleTimer2 = window.setTimeout(handleReposition, 460);

    window.addEventListener('scroll', handleReposition, true);
    window.addEventListener('resize', handleReposition);
    const vv = window.visualViewport;
    vv?.addEventListener('resize', handleReposition);
    vv?.addEventListener('scroll', handleReposition);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(settleTimer1);
      window.clearTimeout(settleTimer2);
      window.removeEventListener('scroll', handleReposition, true);
      window.removeEventListener('resize', handleReposition);
      vv?.removeEventListener('resize', handleReposition);
      vv?.removeEventListener('scroll', handleReposition);
    };
  }, [isOpen, anchorEl, options.length, updatePosition]);

  if (!isOpen || options.length === 0 || !rect) return null;

  return createPortal(
    <div
      id={listboxId}
      role="listbox"
      onPointerDown={() => onInteractStart?.()}
      onTouchStart={() => onInteractStart?.()}
      onMouseDown={(e) => {
        // Keep focus on the input when interacting with scrollbar/background
        e.preventDefault();
        onInteractStart?.();
      }}
      style={{
        position: 'fixed',
        top: rect.top,
        left: rect.left,
        width: rect.width,
        maxHeight: rect.maxHeight,
        transform: rect.placeAbove ? 'translateY(-100%)' : undefined,
      }}
      className="z-[70] overflow-y-auto overscroll-contain rounded-xl border border-slate-200 bg-white p-1 shadow-xl dark:border-slate-700 dark:bg-slate-800"
    >
      {options.map((option, idx) => {
        const active = idx === highlightedIndex;
        return (
          <button
            key={option.key}
            type="button"
            role="option"
            aria-selected={active}
            onPointerDown={(e) => {
              onInteractStart?.();
              if (e.pointerType !== 'touch') {
                e.preventDefault();
              }
            }}
            onTouchStart={() => {
              onInteractStart?.();
            }}
            onMouseDown={(e) => {
              e.preventDefault();
              onInteractStart?.();
            }}
            onMouseEnter={() => onHighlight(idx)}
            onClick={() => onSelect(option)}
            className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left transition ${
              active
                ? 'bg-emerald-50 text-emerald-950 dark:bg-emerald-950/70 dark:text-emerald-100'
                : 'text-slate-800 hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-700/70'
            }`}
          >
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold sm:text-sm">
                {option.label}
              </p>
              {option.sublabel && (
                <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                  {option.sublabel}
                </p>
              )}
            </div>
            {option.rightText && (
              <span className="shrink-0 font-mono text-[11px] font-semibold text-emerald-700 tabular-nums dark:text-emerald-400">
                {option.rightText}
              </span>
            )}
          </button>
        );
      })}
    </div>,
    document.body,
  );
};
