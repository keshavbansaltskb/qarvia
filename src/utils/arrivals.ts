import { useEffect, useRef, useState } from 'react';
import type { Notice, TableOrder, WaiterCall } from '../types';
import { toast } from './toast';

const SOUND_KEY = 'qarvia_sound';
const ORDER_TUNE = [660, 880];
const NOTICE_TUNE = [523, 659, 784];
const NO_NOTICES: Notice[] = [];
let audio: AudioContext | null = null;
/** A sound the browser held back, because nobody had touched the page yet. */
let waiting: number[] | null = null;

function chime(tune = ORDER_TUNE) {
  try {
    audio ??= new AudioContext();
    const context = audio;
    if (context.state !== 'running') {
      waiting = tune;
      void context.resume().then(playWaiting);
      return;
    }
    tune.forEach((frequency, i) => {
      const start = context.currentTime + i * 0.16;
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.25, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.3);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start(start);
      oscillator.stop(start + 0.32);
    });
  } catch {
    // No audio device. The message on screen is enough.
  }
}

const noticeKey = (notice: Notice) => `notice-${notice.id}`;

function playWaiting() {
  if (!waiting || audio?.state !== 'running') return;
  const tune = waiting;
  waiting = null;
  chime(tune);
}

/** Browsers allow sound only after a tap or a key. The first one switches it on. */
function unlock() {
  try {
    audio ??= new AudioContext();
    void audio.resume().then(playWaiting);
  } catch {
    // No audio device.
  }
}

/** Tells the team about each new order, waiter call and notice, once. */
export function useArrivals(orders: TableOrder[], calls: WaiterCall[], notices: Notice[] = NO_NOTICES) {
  const [sound, setSound] = useState(() => {
    try {
      return localStorage.getItem(SOUND_KEY) !== 'off';
    } catch {
      return true;
    }
  });
  const seen = useRef<Set<string> | null>(null);

  useEffect(() => {
    const events = ['pointerdown', 'keydown'] as const;
    const once = () => {
      events.forEach((name) => document.removeEventListener(name, once, true));
      unlock();
    };
    events.forEach((name) => document.addEventListener(name, once, true));
    return () => events.forEach((name) => document.removeEventListener(name, once, true));
  }, []);

  useEffect(() => {
    const known = seen.current;
    const current = [...orders, ...calls];
    seen.current = new Set([...(known ?? []), ...current.map((item) => item.id), ...notices.map(noticeKey)]);
    // What was already there when the page opened is not news.
    if (!known) return;
    const newOrders = orders.filter((o) => !known.has(o.id) && o.status === 'pending');
    const newCalls = calls.filter((c) => !known.has(c.id) && c.status === 'open');
    newOrders.forEach((order) => toast.info(`New order from ${order.tableLabel}`));
    newCalls.forEach((call) => toast.info(`${call.tableLabel}: ${call.reason}`));
    const news = notices.filter((n) => !n.read && !known.has(noticeKey(n)));
    news.forEach((notice) => toast.info(notice.title));
    if (!sound) return;
    if (newOrders.length + newCalls.length > 0) chime();
    else if (news.length > 0) chime(NOTICE_TUNE);
  }, [orders, calls, notices, sound]);

  const toggleSound = () => {
    const next = !sound;
    setSound(next);
    if (next) chime();
    else waiting = null;
    try {
      localStorage.setItem(SOUND_KEY, next ? 'on' : 'off');
    } catch {
      // Only for this visit then.
    }
  };
  return { sound, toggleSound };
}
