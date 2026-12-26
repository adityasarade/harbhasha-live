/**
 * A visitor's own Sarvam key. It lives in this browser only: for this tab, or on this device if they ask for that.
 * It goes out as a header with each request and the server forgets it afterwards.
 */
const NAME = "harbhasha-sarvam-key";
const listeners = new Set<() => void>();
let key: string | null | undefined;

const read = (store: () => Storage) => {
  try {
    return store().getItem(NAME);
  } catch {
    return null; // Storage can be switched off. The key then lasts until the page closes.
  }
};
const write = (store: () => Storage, value: string | null) => {
  try {
    if (value === null) store().removeItem(NAME);
    else store().setItem(NAME, value);
  } catch {}
};
const session = () => sessionStorage;
const local = () => localStorage;

export function getKey(): string | null {
  if (typeof window === "undefined") return null;
  return (key ??= read(session) ?? read(local));
}

export function setKey(value: string | null, remember = false) {
  key = value;
  write(session, value);
  write(local, remember ? value : null);
  listeners.forEach((fn) => fn());
}

export const subscribeKey = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};
