export type ToastTone = 'success' | 'error' | 'info';

export interface Toast {
  id: number;
  tone: ToastTone;
  message: string;
  action?: ToastAction;
}

export interface ToastAction {
  label: string;
  run: () => void;
}

type Listener = (toasts: Toast[]) => void;

let toasts: Toast[] = [];
let nextId = 1;
const listeners = new Set<Listener>();

function publish(next: Toast[]) {
  toasts = next;
  listeners.forEach((listener) => listener(toasts));
}

export function subscribeToasts(listener: Listener): () => void {
  listeners.add(listener);
  listener(toasts);
  return () => {
    listeners.delete(listener);
  };
}

export function dismissToast(id: number) {
  publish(toasts.filter((toast) => toast.id !== id));
}

function show(tone: ToastTone, message: string, action?: ToastAction) {
  const id = nextId;
  nextId += 1;
  // The same message twice in a row restarts instead of stacking up.
  publish([...toasts.filter((t) => t.message !== message).slice(-2), { id, tone, message, action }]);
  window.setTimeout(() => dismissToast(id), tone === 'error' || action ? 7000 : 4000);
}

export const toast = {
  success: (message: string, action?: ToastAction) => show('success', message, action),
  error: (message: string) => show('error', message),
  info: (message: string, action?: ToastAction) => show('info', message, action),
};
