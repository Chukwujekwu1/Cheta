import React, {useRef, useState} from 'react';
import {CheckCircle2} from 'lucide-react';

interface SwipeableAcknowledgeBarProps {
  canAcknowledge: boolean;
  actionLabel: string;
  amountLabel: string;
  surfaceClassName: string;
  wrapperClassName?: string;
  compact?: boolean;
  onAcknowledge: () => void;
  children: React.ReactNode;
}

export const SwipeableAcknowledgeBar: React.FC<SwipeableAcknowledgeBarProps> = ({
  canAcknowledge,
  actionLabel,
  amountLabel,
  surfaceClassName,
  wrapperClassName = 'border-b border-slate-200 dark:border-slate-700',
  compact = false,
  onAcknowledge,
  children,
}) => {
  const [offsetX, setOffsetX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const latestOffsetRef = useRef(0);

  const startRef = useRef<{
    x: number;
    y: number;
    baseOffset: number;
    mode: 'pending' | 'horizontal' | 'vertical';
  } | null>(null);

  const ACTION_WIDTH = compact ? 136 : 148;
  const AUTO_TRIGGER_THRESHOLD = compact ? 105 : 120;

  const setSwipeOffset = (next: number) => {
    latestOffsetRef.current = next;
    setOffsetX(next);
  };

  const beginDrag = (clientX: number, clientY: number) => {
    if (!canAcknowledge) return;
    startRef.current = {
      x: clientX,
      y: clientY,
      baseOffset: latestOffsetRef.current,
      mode: 'pending',
    };
  };

  const moveDrag = (clientX: number, clientY: number): boolean => {
    const start = startRef.current;
    if (!start || !canAcknowledge) return false;

    const dx = clientX - start.x;
    const dy = clientY - start.y;

    if (start.mode === 'pending') {
      if (Math.abs(dy) > 8 && Math.abs(dy) >= Math.abs(dx)) {
        start.mode = 'vertical';
        return false;
      }
      if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy) * 1.15) {
        start.mode = 'horizontal';
        setIsDragging(true);
      } else {
        return false;
      }
    }

    if (start.mode !== 'horizontal') return false;

    const raw = start.baseOffset + dx;
    const clamped = Math.max(-(ACTION_WIDTH + 24), Math.min(0, raw));
    setSwipeOffset(clamped);
    return true;
  };

  const endDrag = () => {
    const start = startRef.current;
    startRef.current = null;
    if (!start) return;

    if (start.mode === 'horizontal') {
      setIsDragging(false);
      const currentOffset = latestOffsetRef.current;
      if (currentOffset <= -AUTO_TRIGGER_THRESHOLD) {
        setSwipeOffset(0);
        onAcknowledge();
      } else if (currentOffset <= -50) {
        setSwipeOffset(-ACTION_WIDTH);
      } else {
        setSwipeOffset(0);
      }
    }
  };

  return (
    <div className={`relative overflow-hidden bg-emerald-700 dark:bg-emerald-800 ${wrapperClassName}`}>
      {canAcknowledge && (
        <div
          style={{width: `${ACTION_WIDTH}px`}}
          className="absolute inset-y-0 right-0 flex items-center justify-center px-2"
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setSwipeOffset(0);
              onAcknowledge();
            }}
            className="flex h-full w-full flex-col items-center justify-center gap-0.5 rounded-xl text-center text-white transition active:scale-95"
          >
            <CheckCircle2 className={compact ? 'h-4 w-4' : 'h-5 w-5'} />
            <span className="text-[11px] font-bold leading-tight">{actionLabel}</span>
            <span className="font-mono text-[10px] font-semibold text-emerald-100 tabular-nums">
              {amountLabel}
            </span>
          </button>
        </div>
      )}

      <div
        onTouchStart={(e) => {
          const t = e.touches[0];
          beginDrag(t.clientX, t.clientY);
        }}
        onTouchMove={(e) => {
          const t = e.touches[0];
          moveDrag(t.clientX, t.clientY);
        }}
        onTouchEnd={endDrag}
        onTouchCancel={endDrag}
        onMouseDown={(e) => {
          if ((e.target as HTMLElement).closest('button')) return;
          beginDrag(e.clientX, e.clientY);
        }}
        onMouseMove={(e) => {
          if (!startRef.current) return;
          moveDrag(e.clientX, e.clientY);
        }}
        onMouseUp={endDrag}
        onMouseLeave={endDrag}
        style={{
          transform: `translateX(${offsetX}px)`,
          transition: isDragging ? 'none' : 'transform 200ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
        className={`relative z-10 select-none ${surfaceClassName}`}
      >
        {children}
      </div>
    </div>
  );
};
