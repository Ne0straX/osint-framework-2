// Theme switch. Stored choice: 'light' | 'dark'; nothing stored follows the device.
// public/theme-init.js applies the choice before paint on a full load; reapplyTheme() does it after a
// view-transition swap, because the swapped-in <html> carries no data-theme.

import { createThemeStore, THEME_KEY as KEY } from '../lib/themeStore';

// One store for the page's life: when storage is blocked it remembers the choice across page changes.
const store = createThemeStore(() => localStorage);
const stored = () => store.get();

export function currentTheme(): 'light' | 'dark' {
  const t = stored();
  if (t) return t;
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function reapplyTheme(doc: Document = document): void {
  const t = stored();
  if (t) doc.documentElement.setAttribute('data-theme', t);
  else doc.documentElement.removeAttribute('data-theme');
}

const changed = () => document.dispatchEvent(new CustomEvent('nx-theme-change'));

export function initThemeToggle(btn: HTMLButtonElement): () => void {
  const scheme = matchMedia('(prefers-color-scheme: dark)');
  const label = () => {
    const next = currentTheme() === 'dark' ? 'light' : 'dark';
    btn.setAttribute('aria-label', `Switch to ${next} theme`);
    btn.title = `Switch to ${next} theme`;
  };
  const onClick = () => {
    const next = currentTheme() === 'dark' ? 'light' : 'dark';
    store.set(next);
    document.documentElement.setAttribute('data-theme', next);
    label();
    changed();
  };
  // The device scheme changed, or the choice was made in another tab.
  const onScheme = () => { label(); changed(); };
  const onStorage = (e: StorageEvent) => {
    if (e.key !== KEY && e.key !== null) return;
    reapplyTheme(); label(); changed();
  };
  btn.hidden = false;
  label();
  btn.addEventListener('click', onClick);
  scheme.addEventListener('change', onScheme);
  window.addEventListener('storage', onStorage);
  return () => {
    btn.removeEventListener('click', onClick);
    scheme.removeEventListener('change', onScheme);
    window.removeEventListener('storage', onStorage);
  };
}
