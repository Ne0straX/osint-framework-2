// Where the chosen theme is kept: browser storage, or, when storage is blocked (private modes, strict
// settings), memory for the rest of the visit. Memory lasts across page changes because the router keeps
// scripts running; a full reload forgets it, as nothing can be stored.

export type Theme = 'light' | 'dark';
export const THEME_KEY = 'nx-theme';

interface Store { getItem(key: string): string | null; setItem(key: string, value: string): void }

const asTheme = (v: string | null): Theme | null => (v === 'light' || v === 'dark' ? v : null);

export function createThemeStore(storage: () => Store) {
  let remembered: Theme | null = null; // only set while storage refuses to keep the choice
  return {
    get(): Theme | null {
      if (remembered) return remembered;
      try { return asTheme(storage().getItem(THEME_KEY)); } catch { return null; }
    },
    set(theme: Theme): void {
      try { storage().setItem(THEME_KEY, theme); remembered = null; } catch { remembered = theme; }
    },
  };
}
