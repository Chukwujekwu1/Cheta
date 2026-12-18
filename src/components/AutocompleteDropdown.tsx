import React, {useEffect, useLayoutEffect, useState} from 'react';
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
}

interface DropdownRect {
  top?: number;
  bottom?: number;
  left: number;
  width: number;
  maxHeight: number;
}

export const AutocompleteDropdown: React.FC<AutocompleteDropdownProps> = ({
  anchorEl,
  isOpen,
  options,
  highlightedIndex,
  listboxId,
  onSelect,
  onHighlight,
}) => {
  const [rect, setRect] = useState<DropdownRect | null>(null);

  const updatePosition = () => {
    if (!anchorEl || !isOpen || options.length === 0) {
      setRect(null);
      return;
    }

    const r = anchorEl.getBoundingClientRect();
    const vv = window.visualViewport;
    const viewportWidth = vv?.width ?? window.innerWidth;
    const viewportHeight = vv?.height ?? window.innerHeight;
    const viewportTop = vv?.offsetTop ?? 0;

    const width = Math.min(Math.max(r.width, 230), viewportWidth - 16);
    const left = Math.max(8, Math.min(r.left, viewportWidth - width - 8));

    const spaceBelow = viewportTop + viewportHeight - r.bottom - 8;
    const spaceAbove = r.top - viewportTop - 8;

    if (spaceBelow < 150 && spaceAbove > spaceBelow) {
      setRect({
        bottom: window.innerHeight - r.top + 4,
        left,
        width,
        maxHeight: Math.min(220, Math.max(110, spaceAbove)),
      });
    } else {
      setRect({
        top: r.bottom + 4,
        left,
        width,
        maxHeight: Math.min(220, Math.max(110, spaceBelow)),
      });
    }
  };

  useLayoutEffect(() => {
    updatePosition();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anchorEl, isOpen, options.length]);

  useEffect(() => {
    if (!isOpen || !anchorEl || options.length === 0) return;

    const handleReposition = () => updatePosition();
    window.addEventListener('scroll', handleReposition, true);
    window.addEventListener('resize', handleReposition);
    const vv = window.visualViewport;
    vv?.addEventListener('resize', handleReposition);
    vv?.addEventListener('scroll', handleReposition);

    return () => {
      window.removeEventListener('scroll', handleReposition, true);
      window.removeEventListener('resize', handleReposition);
      vv?.removeEventListener('resize', handleReposition);
      vv?.removeEventListener('scroll', handleReposition);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, anchorEl, options.length]);

  if (!isOpen || options.length === 0 || !rect) return null;

  return createPortal(
    <div
      id={listboxId}
      role="listbox"
      style={{
        position: 'fixed',
        top: rect.top,
        bottom: rect.bottom,
        left: rect.left,
        width: rect.width,
        maxHeight: rect.maxHeight,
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
            onMouseDown={(e) => {
              // Prevent input blur before selection completes on desktop & mobile
              e.preventDefault();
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
