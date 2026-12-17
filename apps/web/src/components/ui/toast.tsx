'use client';

import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';

interface ToastItem {
  id: number;
  message: string;
  action?: { label: string; run: () => void };
}

interface ToastApi {
  notify: (message: string, action?: ToastItem['action']) => void;
}

const Ctx = createContext<ToastApi>({ notify: () => undefined });
export const useToast = () => useContext(Ctx);

/** Aviso temporário no rodapé, com ação opcional (ex.: Desfazer). Fica 7 s e é anunciado a leitores de tela. */
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toast, setToast] = useState<ToastItem | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const notify = useCallback((message: string, action?: ToastItem['action']) => {
    const id = Date.now();
    setToast({ id, message, action });
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast((t) => (t?.id === id ? null : t)), 7000);
  }, []);
  const api = useMemo(() => ({ notify }), [notify]);

  return (
    <Ctx.Provider value={api}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-5 z-[60] flex justify-center px-4">
        {toast && (
          <div key={toast.id} className="toast-in pointer-events-auto flex items-center gap-4 rounded-xl bg-slate-900 px-4 py-3 text-sm text-white shadow-xl">
            <span>{toast.message}</span>
            {toast.action && (
              <button
                type="button"
                className="cursor-pointer font-semibold text-teal-300 hover:text-teal-200"
                onClick={() => {
                  toast.action?.run();
                  setToast(null);
                }}
              >
                {toast.action.label}
              </button>
            )}
          </div>
        )}
      </div>
    </Ctx.Provider>
  );
}
