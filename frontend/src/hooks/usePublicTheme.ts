import { useEffect, useState } from 'react';

export type PublicColorScheme = 'light' | 'dark';

const STORAGE_KEY = 'tp_public_color_scheme';
const CHANGE_EVENT = 'tp_public_color_scheme_change';

function readStoredScheme(): PublicColorScheme | null {
  if (typeof window === 'undefined') return null;
  try {
    const val = localStorage.getItem(STORAGE_KEY);
    return val === 'dark' || val === 'light' ? val : null;
  } catch {
    return null;
  }
}

/**
 * Halka açık sayfalar (Landing, İşletme Sayfası, Servis Sorgulama, Randevu)
 * arasında paylaşılan Aydınlık / Koyu görünüm tercihi.
 * Ziyaretçi manuel seçim yapmadıysa işletmenin varsayılan şemasını (fallback) kullanır.
 */
export function usePublicTheme(fallback: PublicColorScheme = 'light') {
  const [stored, setStored] = useState<PublicColorScheme | null>(() => readStoredScheme());

  useEffect(() => {
    const onCustom = (e: Event) => {
      const next = (e as CustomEvent<PublicColorScheme>).detail;
      if (next === 'light' || next === 'dark') {
        setStored(next);
      }
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) {
        setStored(readStoredScheme());
      }
    };

    window.addEventListener(CHANGE_EVENT, onCustom);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(CHANGE_EVENT, onCustom);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const scheme: PublicColorScheme = stored ?? fallback;
  const isDark = scheme === 'dark';

  const setScheme = (next: PublicColorScheme) => {
    setStored(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
      window.dispatchEvent(new CustomEvent<PublicColorScheme>(CHANGE_EVENT, { detail: next }));
    } catch {}
  };

  const toggleScheme = () => {
    setScheme(isDark ? 'light' : 'dark');
  };

  return { scheme, isDark, setScheme, toggleScheme };
}
