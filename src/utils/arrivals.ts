import { useEffect, useRef, useState } from 'react';
import type { TableOrder, WaiterCall } from '../types';
import { toast } from './toast';

const SOUND_KEY = 'qarvia_sound';
let audio: AudioContext | null = null;

function chime() {
  try {
    audio ??= new AudioContext();
    const context = audio;
    void context.resume();
    [660, 880].forEach((frequency, i) => {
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

/** Tells the team about each new order and waiter call, once. */
export function useArrivals(orders: TableOrder[], calls: WaiterCall[]) {
  const [sound, setSound] = useState(() => {
    try {
      return localStorage.getItem(SOUND_KEY) !== 'off';
    } catch {
      return true;
    }
  });
  const seen = useRef<Set<string> | null>(null);

  useEffect(() => {
    const known = seen.current;
    const current = [...orders, ...calls];
    seen.current = new Set([...(known ?? []), ...current.map((item) => item.id)]);
    // What was already there when the page opened is not news.
    if (!known) return;
    const newOrders = orders.filter((o) => !known.has(o.id) && o.status === 'pending');
    const newCalls = calls.filter((c) => !known.has(c.id) && c.status === 'open');
    newOrders.forEach((order) => toast.info(`New order from ${order.tableLabel}`));
    newCalls.forEach((call) => toast.info(`${call.tableLabel}: ${call.reason}`));
    if (sound && newOrders.length + newCalls.length > 0) chime();
  }, [orders, calls, sound]);

  const toggleSound = () => {
    const next = !sound;
    setSound(next);
    if (next) chime();
    try {
      localStorage.setItem(SOUND_KEY, next ? 'on' : 'off');
    } catch {
      // Only for this visit then.
    }
  };
  return { sound, toggleSound };
}
