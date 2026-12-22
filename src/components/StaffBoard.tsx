import { useCallback, useEffect, useRef, useState } from 'react';
import { Link2Off, LogOut, RefreshCw } from 'lucide-react';
import type { Restaurant, StaffRole, TableOrder, WaiterCall } from '../types';
import { act, api, ApiFailure, errorText } from '../utils/api';
import { useArrivals } from '../utils/arrivals';
import { toast } from '../utils/toast';
import { BrandLogo } from './BrandLogo';
import { ConfirmDialog } from './ConfirmDialog';
import { ServiceBoard } from './ServiceBoard';
import { Skeleton } from './Skeleton';

const STAFF_KEY = 'qarvia_staff_v1';

interface StaffState {
  role: StaffRole;
  restaurant: Restaurant;
  orders: TableOrder[];
  waiterCalls: WaiterCall[];
}

/** The key arrives after the # so it never reaches a server log. */
function takeToken(): string | null {
  try {
    const fromLink = window.location.hash.slice(1);
    if (/^qst_[A-Za-z0-9_-]{20,}$/.test(fromLink)) {
      localStorage.setItem(STAFF_KEY, fromLink);
      window.history.replaceState({}, '', '/staff');
      return fromLink;
    }
    return localStorage.getItem(STAFF_KEY);
  } catch {
    return null;
  }
}

/** What a cook or waiter opens on their own phone. No password, no settings. */
export function StaffBoard() {
  const [token, setToken] = useState(takeToken);
  const [state, setState] = useState<StaffState | null>(null);
  const [problem, setProblem] = useState<'link' | 'offline' | null>(token ? null : 'link');
  const [leaving, setLeaving] = useState(false);
  const writes = useRef(0);

  const load = useCallback(async () => {
    if (!token) return;
    const before = writes.current;
    try {
      const data = await api<{ role: StaffRole; restaurants?: Restaurant[] } & Omit<StaffState, 'restaurant'>>(
        '/api/state',
        { token }
      );
      const restaurant = data.restaurants?.[0];
      if (!restaurant) {
        setProblem('link');
        return;
      }
      setProblem(null);
      if (before === writes.current) {
        setState({ role: data.role, restaurant, orders: data.orders, waiterCalls: data.waiterCalls });
      }
    } catch (err) {
      if (err instanceof ApiFailure && err.status === 401) {
        setState(null);
        setProblem('link');
      } else {
        setProblem('offline');
      }
    }
  }, [token]);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load();
    }, 5000);
    return () => window.clearInterval(timer);
  }, [load]);

  const change = async (next: (prev: StaffState) => StaffState, action: string, payload: unknown) => {
    writes.current += 1;
    setState((prev) => prev && next(prev));
    try {
      await act(action, payload, token);
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      writes.current += 1;
      void load();
    }
  };

  if (problem === 'link') {
    return (
      <Message
        title="This staff link no longer works"
        text="Ask the restaurant owner to send you a new link from their Staff page."
      />
    );
  }
  if (!state) {
    if (problem === 'offline') {
      return (
        <Message
          title="The board didn’t load"
          text="Check your connection and try again."
          action={
            <button
              type="button"
              onClick={() => void load()}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-ember px-5 text-sm font-bold text-ink"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" /> Try again
            </button>
          }
        />
      );
    }
    return (
      <div className="mx-auto max-w-6xl space-y-4 p-5" role="status" aria-label="Loading the board">
        <Skeleton className="h-12 w-56" />
        <div className="grid gap-4 lg:grid-cols-3">
          <Skeleton className="h-56" />
          <Skeleton className="h-56" />
          <Skeleton className="h-56" />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-paper">
      <header className="bg-ink text-white">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3">
          <BrandLogo className="h-9 w-9" />
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-lg font-bold">{state.restaurant.name}</h1>
            <p className="text-sm text-white/75">{state.role === 'kitchen' ? 'Kitchen' : 'Waiter'} board</p>
          </div>
          <button
            type="button"
            onClick={() => setLeaving(true)}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/25 px-3.5 text-sm font-semibold hover:bg-white/10"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" /> Leave
          </button>
        </div>
      </header>
      {problem === 'offline' && (
        <p role="alert" className="bg-red-800 px-4 py-2 text-center text-sm font-semibold text-white">
          No connection. New orders will not show until it is back.
        </p>
      )}
      {state.restaurant.status === 'suspended' && (
        <p role="alert" className="bg-red-800 px-4 py-2 text-center text-sm font-semibold text-white">
          This restaurant is paused, so orders cannot be changed.
        </p>
      )}
      <main className="mx-auto max-w-6xl px-4 py-6">
        <Board
          state={state}
          onOrder={(orderId, status) =>
            void change(
              (prev) => ({ ...prev, orders: prev.orders.map((o) => (o.id === orderId ? { ...o, status } : o)) }),
              'update_order_status',
              { orderId, status }
            )
          }
          onCall={(callId, status) =>
            void change(
              (prev) => ({
                ...prev,
                waiterCalls: prev.waiterCalls.map((c) => (c.id === callId ? { ...c, status } : c)),
              }),
              'update_call_status',
              { callId, status }
            )
          }
        />
      </main>
      <ConfirmDialog
        open={leaving}
        title="Leave this board?"
        description="You will need the link from the owner to open it again on this phone."
        confirmLabel="Leave the board"
        onCancel={() => setLeaving(false)}
        onConfirm={() => {
          localStorage.removeItem(STAFF_KEY);
          setToken(null);
          setState(null);
          setProblem('link');
          setLeaving(false);
        }}
      />
    </div>
  );
}

/** Mounted only once data is here, so old orders are not announced as new. */
function Board({
  state,
  onOrder,
  onCall,
}: {
  state: StaffState;
  onOrder: (id: string, status: TableOrder['status']) => void;
  onCall: (id: string, status: WaiterCall['status']) => void;
}) {
  const { sound, toggleSound } = useArrivals(state.orders, state.role === 'kitchen' ? NO_CALLS : state.waiterCalls);
  return (
    <ServiceBoard
      restaurant={state.restaurant}
      orders={state.orders}
      calls={state.waiterCalls}
      role={state.role}
      sound={sound}
      onToggleSound={toggleSound}
      onOrderStatus={onOrder}
      onCallStatus={onCall}
    />
  );
}

const NO_CALLS: WaiterCall[] = [];

function Message({ title, text, action }: { title: string; text: string; action?: React.ReactNode }) {
  return (
    <div className="grid min-h-screen place-items-center bg-paper px-5 text-center">
      <div className="max-w-sm space-y-3">
        <span className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-ink text-ember">
          <Link2Off className="h-7 w-7" aria-hidden="true" />
        </span>
        <h1 className="text-2xl font-bold">{title}</h1>
        <p className="text-slate">{text}</p>
        {action}
      </div>
    </div>
  );
}
