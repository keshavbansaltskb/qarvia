import { useEffect, useRef, useState } from 'react';
import { Bell, Volume2, VolumeX } from 'lucide-react';
import type { Notice } from '../../types';
import { formatRelativeTime } from '../../utils/qr';

/** News from Qarvia about this restaurant: plan, pause, domain, replies. */
export function NoticeBell({
  notices,
  sound,
  onToggleSound,
  onRead,
  dark = false,
}: {
  notices: Notice[];
  sound: boolean;
  onToggleSound: () => void;
  onRead: () => void;
  dark?: boolean;
}) {
  const [open, setOpen] = useState(false);
  /** What was new when the list opened stays marked until it closes. */
  const [fresh, setFresh] = useState<number[]>([]);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const unread = notices.filter((n) => !n.read);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={box} className="relative">
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-label={unread.length ? `Notifications, ${unread.length} new` : 'Notifications'}
        onClick={() => {
          if (!open) {
            setFresh(unread.map((n) => n.id));
            if (unread.length) onRead();
          }
          setOpen(!open);
        }}
        className={
          dark ? 'relative grid h-11 w-11 place-items-center rounded-xl hover:bg-white/10' : 'm-ghost relative'
        }
      >
        <Bell className="h-5 w-5" aria-hidden="true" />
        {unread.length > 0 && (
          <span
            key={unread.length}
            className="notice-pop absolute -right-1 -top-1 min-w-5 rounded-full bg-ember px-1 text-center text-xs font-bold leading-5 text-ink"
          >
            {unread.length > 9 ? '9+' : unread.length}
          </span>
        )}
      </button>
      {open && (
        <section
          aria-label="Notifications"
          className="overlay-in fixed inset-x-3 top-[4.5rem] z-40 flex max-h-[75vh] flex-col overflow-hidden rounded-2xl border border-line bg-white text-ink shadow-2xl md:absolute md:inset-x-auto md:right-0 md:top-full md:mt-2 md:w-96"
        >
          <div className="flex items-center justify-between gap-3 border-b border-line py-2 pl-5 pr-3">
            <h2 className="text-lg font-bold">Notifications</h2>
            <button
              type="button"
              role="switch"
              aria-checked={sound}
              onClick={onToggleSound}
              className="flex min-h-11 items-center gap-2 rounded-xl px-2 text-sm font-semibold hover:bg-glow"
            >
              {sound ? <Volume2 className="h-4 w-4" aria-hidden="true" /> : <VolumeX className="h-4 w-4" aria-hidden="true" />}
              {sound ? 'Sound on' : 'Muted'}
            </button>
          </div>
          {notices.length === 0 ? (
            <p className="px-5 py-10 text-center text-slate">
              Nothing yet. We tell you here when something about your plan or account changes.
            </p>
          ) : (
            <ul className="divide-y divide-line overflow-y-auto">
              {notices.map((notice) => (
                <li key={notice.id} className={`px-5 py-4 ${fresh.includes(notice.id) || !notice.read ? 'bg-glow' : ''}`}>
                  <div className="flex items-baseline justify-between gap-3">
                    <h3 className="font-bold">{notice.title}</h3>
                    <time dateTime={notice.createdAt} className="shrink-0 text-xs text-slate">
                      {formatRelativeTime(notice.createdAt)}
                    </time>
                  </div>
                  <p className="mt-1 whitespace-pre-wrap break-words text-sm text-slate">{notice.text}</p>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
