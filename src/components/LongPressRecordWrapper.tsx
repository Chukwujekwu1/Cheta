import React, {useEffect, useRef} from 'react';

interface LongPressRecordWrapperProps {
  onLongPress: () => void;
  className?: string;
  children: React.ReactNode;
}

export const LongPressRecordWrapper: React.FC<LongPressRecordWrapperProps> = ({
  onLongPress,
  className = '',
  children,
}) => {
  const timerRef = useRef<number | null>(null);
  const originRef = useRef<{x: number; y: number} | null>(null);

  const cancel = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    originRef.current = null;
  };

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const begin = (clientX: number, clientY: number, target: EventTarget | null) => {
    const el = target as HTMLElement | null;
    if (el?.closest('button, input, select, textarea, a')) return;

    cancel();
    originRef.current = {x: clientX, y: clientY};
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      originRef.current = null;
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        try {
          navigator.vibrate(15);
        } catch {
          // Ignore vibration errors
        }
      }
      onLongPress();
    }, 480);
  };

  const move = (clientX: number, clientY: number) => {
    const origin = originRef.current;
    if (!origin) return;
    if (
      Math.abs(clientX - origin.x) > 8 ||
      Math.abs(clientY - origin.y) > 8
    ) {
      cancel();
    }
  };

  return (
    <div
      onTouchStart={(e) => {
        const t = e.touches[0];
        begin(t.clientX, t.clientY, e.target);
      }}
      onTouchMove={(e) => {
        const t = e.touches[0];
        move(t.clientX, t.clientY);
      }}
      onTouchEnd={cancel}
      onTouchCancel={cancel}
      onMouseDown={(e) => {
        if (e.button !== 0) return;
        begin(e.clientX, e.clientY, e.target);
      }}
      onMouseMove={(e) => {
        if (!originRef.current) return;
        move(e.clientX, e.clientY);
      }}
      onMouseUp={cancel}
      onMouseLeave={cancel}
      onContextMenu={(e) => e.preventDefault()}
      className={`select-none ${className}`}
    >
      {children}
    </div>
  );
};
