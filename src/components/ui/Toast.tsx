import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { cn } from '../../lib/cn';

type Tone = 'info' | 'error';
type ToastItem = { id: number; message: string; tone: Tone };

type ToastValue = {
  toast: (message: string, tone?: Tone) => void;
};

const ToastContext = createContext<ToastValue | null>(null);

let nextId = 0;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  const toast = useCallback((message: string, tone: Tone = 'info') => {
    const id = ++nextId;
    setItems((current) => [...current.slice(-2), { id, message, tone }]);
    window.setTimeout(() => {
      setItems((current) => current.filter((item) => item.id !== id));
    }, 4200);
  }, []);

  const value = useMemo(() => ({ toast }), [toast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        className="pointer-events-none fixed inset-x-0 bottom-0 z-50 flex flex-col items-center gap-2 px-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))]"
        aria-live="polite"
        aria-atomic="false"
      >
        {items.map((item) => (
          <p
            key={item.id}
            role={item.tone === 'error' ? 'alert' : 'status'}
            className={cn(
              'animate-in-soft max-w-sm rounded-xl px-4 py-2.5 text-sm shadow-lg',
              item.tone === 'error'
                ? 'bg-danger-soft text-danger'
                : 'bg-ink text-bg',
            )}
          >
            {item.message}
          </p>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useToast(): ToastValue {
  const value = useContext(ToastContext);
  if (!value) throw new Error('useToast must be used inside ToastProvider');
  return value;
}
