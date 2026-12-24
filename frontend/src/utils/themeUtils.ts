import { TenantTheme } from '../types';

function parseHexRgb(hex: string): [number, number, number] | null {
  let cleanHex = (hex || '').replace('#', '').trim();
  if (cleanHex.length === 3) {
    cleanHex = cleanHex
      .split('')
      .map((c) => c + c)
      .join('');
  }
  if (!/^[0-9a-fA-F]{6}$/.test(cleanHex)) return null;
  const num = parseInt(cleanHex, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function rgbToHex(r: number, g: number, b: number): string {
  const cr = Math.min(255, Math.max(0, Math.round(r)));
  const cg = Math.min(255, Math.max(0, Math.round(g)));
  const cb = Math.min(255, Math.max(0, Math.round(b)));
  return `#${((1 << 24) + (cr << 16) + (cg << 8) + cb).toString(16).slice(1)}`;
}

export function mixHex(baseHex: string, tintHex: string, tintRatio: number): string {
  const base = parseHexRgb(baseHex);
  const tint = parseHexRgb(tintHex);
  if (!base) return tintHex;
  if (!tint) return baseHex;
  const t = Math.min(1, Math.max(0, tintRatio));
  return rgbToHex(
    base[0] * (1 - t) + tint[0] * t,
    base[1] * (1 - t) + tint[1] * t,
    base[2] * (1 - t) + tint[2] * t
  );
}

/**
 * Çok koyu bir arka plan renginden (örn. #180f30, #0c281d) açık temada
 * çamurlaşmadan temiz pastel ton üretebilmek için rengin tonunu (Hue) koruyup
 * parlaklığını dengeli bir orta tona taşır. Nötr siyah/grilerde null döner.
 */
function liftDarkHexToVividTint(hex: string): string | null {
  const rgb = parseHexRgb(hex);
  if (!rgb) return null;
  const r = rgb[0] / 255;
  const g = rgb[1] / 255;
  const b = rgb[2] / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  const l = (max + min) / 2;

  if (d < 0.04) return null; // Nötr siyah / gri

  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min || 1);
  if (s < 0.08) return null;

  let h = 0;
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
  else if (max === g) h = ((b - r) / d + 2) / 6;
  else h = ((r - g) / d + 4) / 6;

  // HSL -> RGB (Canlı orta ton: S >= 0.62, L = 0.50)
  const targetS = Math.min(0.82, Math.max(s, 0.62));
  const targetL = 0.5;

  const hue2rgb = (p: number, q: number, t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };

  const q =
    targetL < 0.5
      ? targetL * (1 + targetS)
      : targetL + targetS - targetL * targetS;
  const p = 2 * targetL - q;

  return rgbToHex(
    hue2rgb(p, q, h + 1 / 3) * 255,
    hue2rgb(p, q, h) * 255,
    hue2rgb(p, q, h - 1 / 3) * 255
  );
}

export function hexToRgba(hex: string, alpha = 1): string {
  const rgb = parseHexRgb(hex);
  if (!rgb) return `rgba(59, 130, 246, ${alpha})`;
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})`;
}

export function adjustBrightness(hex: string, percent: number): string {
  const rgb = parseHexRgb(hex);
  if (!rgb) return hex;
  const delta = Math.round((255 * percent) / 100);
  return rgbToHex(rgb[0] + delta, rgb[1] + delta, rgb[2] + delta);
}

/**
 * Modern curated accent color presets for admin panel customization
 */
export const ADMIN_PRESET_COLORS = [
  { name: 'Orijinal Safir', hex: '#3b82f6', desc: 'Klasik TeknikPro Mavisi' },
  { name: 'Zümrüt Yeşil', hex: '#10b981', desc: 'Canlı & Kurumsal Servis Yeşili' },
  { name: 'Ametist Mor', hex: '#8b5cf6', desc: 'Modern & Şık Mor Vurgu' },
  { name: 'Amber & Altın', hex: '#f59e0b', desc: 'Sıcak & Dinamik Kehribar' },
  { name: 'Ateş Turuncusu', hex: '#f97316', desc: 'Enerjik & Canlı Donanım Teması' },
  { name: 'Okyanus Camgöbeği', hex: '#06b6d4', desc: 'Ferah & Berrak Turkuaz' },
  { name: 'Derin İndigo', hex: '#6366f1', desc: 'Asil & Karizmatik Lacivert Tonu' },
  { name: 'Yakut Kırmızı', hex: '#f43f5e', desc: 'Çarpıcı & Güçlü Pembe-Kırmızı' },
];

export interface AdminSurfacePalette {
  primary: string;
  secondary: string;
  card: string;
  cardHover: string;
  tertiary: string;
  input: string;
  borderPrimary: string;
  borderSecondary: string;
  borderHover?: string;
}

export interface AdminBgPreset extends AdminSurfacePalette {
  id: string;
  name: string;
  desc: string;
  dotColor: string;
  lightTint: string | null; // Açık mod için baz ton (nötr ise null)
}

/**
 * Curated background color presets (Dark + Light harmony metadata)
 */
export const ADMIN_BG_PRESETS: AdminBgPreset[] = [
  {
    id: 'navy',
    name: 'Gece Mavisi (Lacivert)',
    desc: 'Orijinal klasik lacivert / açık buz mavisi atmosfer',
    dotColor: '#1e293b',
    lightTint: '#3b82f6',
    primary: '#0a0e14',
    secondary: '#111827',
    card: '#141921',
    cardHover: '#1a2030',
    tertiary: '#1a1f2e',
    input: '#0f1319',
    borderPrimary: '#1e2736',
    borderSecondary: '#2a3444',
  },
  {
    id: 'black',
    name: 'Saf Siyah & Nötr',
    desc: 'Koyuda OLED siyah, açıkta saf nötr alabaster',
    dotColor: '#09090b',
    lightTint: null,
    primary: '#000000',
    secondary: '#0b0b0e',
    card: '#131317',
    cardHover: '#1a1a20',
    tertiary: '#212129',
    input: '#0d0d11',
    borderPrimary: '#22222a',
    borderSecondary: '#33333f',
  },
  {
    id: 'graphite',
    name: 'Platin Grafit & Füme',
    desc: 'Nötr kurumsal füme / platin gri atmosfer',
    dotColor: '#1a1e24',
    lightTint: '#64748b',
    primary: '#0e1116',
    secondary: '#151921',
    card: '#1c212b',
    cardHover: '#242a37',
    tertiary: '#2b3240',
    input: '#12161d',
    borderPrimary: '#283140',
    borderSecondary: '#3b465b',
  },
  {
    id: 'purple',
    name: 'Obsidyen Mor & Lavanta',
    desc: 'Koyuda derin mor, açıkta yumuşak lavanta tonu',
    dotColor: '#190d2e',
    lightTint: '#8b5cf6',
    primary: '#090514',
    secondary: '#120b24',
    card: '#180f30',
    cardHover: '#211542',
    tertiary: '#2a1a52',
    input: '#0e081c',
    borderPrimary: '#2c1954',
    borderSecondary: '#3e2474',
  },
  {
    id: 'emerald',
    name: 'Derin Zümrüt & Mint',
    desc: 'Koyuda orman yeşili, açıkta ferah zümrüt-mint tonu',
    dotColor: '#092419',
    lightTint: '#10b981',
    primary: '#030f0a',
    secondary: '#071c14',
    card: '#0c281d',
    cardHover: '#113728',
    tertiary: '#184734',
    input: '#05160f',
    borderPrimary: '#14402e',
    borderSecondary: '#1f5941',
  },
  {
    id: 'espresso',
    name: 'Sıcak Espresso & Krem',
    desc: 'Koyuda espresso kahve, açıkta sıcak kum/krem tonu',
    dotColor: '#261b15',
    lightTint: '#d97706',
    primary: '#0e0a08',
    secondary: '#18120e',
    card: '#221914',
    cardHover: '#2d221b',
    tertiary: '#382a21',
    input: '#120c09',
    borderPrimary: '#37271f',
    borderSecondary: '#4d372c',
  },
  {
    id: 'crimson',
    name: 'Yakut & Gül Kuvars',
    desc: 'Koyuda derin bordo, açıkta zarif gül kuvars tonu',
    dotColor: '#290912',
    lightTint: '#f43f5e',
    primary: '#100508',
    secondary: '#1a090e',
    card: '#240d14',
    cardHover: '#30121b',
    tertiary: '#3c1622',
    input: '#13060a',
    borderPrimary: '#3a131f',
    borderSecondary: '#501a2b',
  },
];

export function generateBgFromHex(hex: string): AdminBgPreset {
  return {
    id: 'custom',
    name: 'Özel Arka Plan',
    desc: hex,
    dotColor: hex,
    lightTint: liftDarkHexToVividTint(hex),
    primary: hex,
    secondary: adjustBrightness(hex, 8),
    card: adjustBrightness(hex, 14),
    cardHover: adjustBrightness(hex, 20),
    tertiary: adjustBrightness(hex, 25),
    input: adjustBrightness(hex, 5),
    borderPrimary: adjustBrightness(hex, 24),
    borderSecondary: adjustBrightness(hex, 34),
  };
}

/**
 * Verilen vurgu/atmosfer rengine göre göz yormayan, ferah ve markayla bütünleşik
 * açık tema yüzey paleti üretir.
 */
export function buildLightSurfacePalette(tintHex: string | null): AdminSurfacePalette {
  if (!tintHex) {
    // Nötr saf alabaster açık tema (Siyah/OLED karşılığı)
    return {
      primary: '#f3f3f5',
      secondary: '#fbfbfc',
      card: '#ffffff',
      cardHover: '#f6f6f8',
      tertiary: '#ededf0',
      input: '#ffffff',
      borderPrimary: '#e3e3e8',
      borderSecondary: '#cfd0d7',
      borderHover: '#a1a1aa',
    };
  }

  return {
    primary: mixHex('#ffffff', tintHex, 0.095),
    secondary: mixHex('#ffffff', tintHex, 0.048),
    card: mixHex('#ffffff', tintHex, 0.016),
    cardHover: mixHex('#ffffff', tintHex, 0.06),
    tertiary: mixHex('#ffffff', tintHex, 0.075),
    input: mixHex('#ffffff', tintHex, 0.028),
    borderPrimary: mixHex('#e6eaf0', tintHex, 0.25),
    borderSecondary: mixHex('#d4dae3', tintHex, 0.34),
    borderHover: mixHex('#b5becb', tintHex, 0.48),
  };
}

/**
 * Ayarlar sayfasındaki önizleme kutucukları için bir preset'in açık tema karşılığını verir.
 */
export function getPresetLightPreview(
  presetId: string,
  accentHex?: string,
  customBgHex?: string
): AdminSurfacePalette {
  if (presetId === 'custom' && customBgHex) {
    const lifted = liftDarkHexToVividTint(customBgHex);
    const effective = lifted
      ? accentHex
        ? mixHex(lifted, accentHex, 0.3)
        : lifted
      : accentHex || null;
    return buildLightSurfacePalette(effective);
  }

  const found = ADMIN_BG_PRESETS.find((p) => p.id === presetId);
  if (!found) return buildLightSurfacePalette(accentHex || '#3b82f6');

  if (presetId === 'navy' && accentHex) {
    return buildLightSurfacePalette(accentHex);
  }

  if (found.lightTint === null) {
    return buildLightSurfacePalette(accentHex ? mixHex('#a1a1aa', accentHex, 0.35) : null);
  }

  const blended = accentHex ? mixHex(found.lightTint, accentHex, 0.35) : found.lightTint;
  return buildLightSurfacePalette(blended);
}

const CUSTOM_SURFACE_PROPS = [
  '--bg-primary',
  '--bg-secondary',
  '--bg-card',
  '--bg-card-hover',
  '--bg-tertiary',
  '--bg-input',
  '--bg-hover',
  '--bg-active',
  '--border-primary',
  '--border-secondary',
  '--border-hover',
  '--shadow-card',
  '--scrollbar-track',
  '--scrollbar-thumb',
];

function clearSurfaceProps(root: HTMLElement) {
  CUSTOM_SURFACE_PROPS.forEach((p) => root.style.removeProperty(p));
}

/**
 * Apply admin theme color & background dynamically to document element
 * Supports both Dark Mode and tenant-harmonized Light Mode.
 */
export function applyAdminTheme(theme?: TenantTheme | null, isDarkMode = true): void {
  const root = document.documentElement;

  if (!theme) {
    root.style.removeProperty('--accent-primary');
    root.style.removeProperty('--accent-primary-hover');
    root.style.removeProperty('--accent-primary-light');
    root.style.removeProperty('--accent-primary-text');
    root.style.removeProperty('--border-focus');
    clearSurfaceProps(root);
    return;
  }

  // 1. İşletmenin etkin vurgu rengini çözümle
  // adminThemeMode henüz hiç seçilmemişse işletmenin kendi primaryColor'ını baz al,
  // kullanıcı açıkça 'default' seçtiyse klasik TeknikPro mavisini kullan.
  const mode = theme.adminThemeMode;
  let activeAccent = '#3b82f6';
  let hasBrandAccent = false;

  if (mode === 'website_colors') {
    activeAccent = theme.primaryColor || '#0071e3';
    hasBrandAccent = true;
  } else if (mode === 'custom') {
    activeAccent = theme.adminPrimaryColor || theme.primaryColor || '#3b82f6';
    hasBrandAccent = true;
  } else if (!mode && theme.primaryColor && theme.primaryColor.toLowerCase() !== '#0071e3') {
    activeAccent = theme.primaryColor;
    hasBrandAccent = true;
  }

  if (mode === 'default' && !hasBrandAccent) {
    root.style.removeProperty('--accent-primary');
    root.style.removeProperty('--accent-primary-hover');
    root.style.removeProperty('--accent-primary-light');
    root.style.removeProperty('--accent-primary-text');
    root.style.removeProperty('--border-focus');
  } else {
    const hoverColor = isDarkMode
      ? adjustBrightness(activeAccent, -12)
      : adjustBrightness(activeAccent, -16);
    const lightColor = hexToRgba(activeAccent, isDarkMode ? 0.15 : 0.12);
    const textColor = isDarkMode
      ? adjustBrightness(activeAccent, 35)
      : adjustBrightness(activeAccent, -28);

    root.style.setProperty('--accent-primary', activeAccent);
    root.style.setProperty('--accent-primary-hover', hoverColor);
    root.style.setProperty('--accent-primary-light', lightColor);
    root.style.setProperty('--accent-primary-text', textColor);
    root.style.setProperty('--border-focus', activeAccent);
  }

  // 2. Arka Plan & Yüzey Atmosferi (Hem Koyu Tema Hem Açık Tema)
  const bgPresetId = theme.adminBgPreset || 'navy';

  if (isDarkMode) {
    clearSurfaceProps(root);

    let bgConfig: AdminBgPreset | undefined;
    if (bgPresetId === 'custom' && theme.adminBgColor) {
      bgConfig = generateBgFromHex(theme.adminBgColor);
    } else {
      bgConfig = ADMIN_BG_PRESETS.find((p) => p.id === bgPresetId);
    }

    if (bgConfig && bgPresetId !== 'navy') {
      root.style.setProperty('--bg-primary', bgConfig.primary);
      root.style.setProperty('--bg-secondary', bgConfig.secondary);
      root.style.setProperty('--bg-card', bgConfig.card);
      root.style.setProperty('--bg-card-hover', bgConfig.cardHover);
      root.style.setProperty('--bg-tertiary', bgConfig.tertiary);
      root.style.setProperty('--bg-input', bgConfig.input);
      root.style.setProperty('--border-primary', bgConfig.borderPrimary);
      root.style.setProperty('--border-secondary', bgConfig.borderSecondary);
    }
  } else {
    // AÇIK TEMA: İşletmenin seçtiği vurgu rengi ve arka plan atmosferiyle uyumlu açık palet
    const hasCustomBgPreset = bgPresetId !== 'navy';

    if (!hasBrandAccent && !hasCustomBgPreset) {
      // Tamamen standart mavi + varsayılan lacivert ise standart açık temayı koru
      clearSurfaceProps(root);
      return;
    }

    const accentForBlend = hasBrandAccent ? activeAccent : undefined;
    const lightPalette = getPresetLightPreview(bgPresetId, accentForBlend, theme.adminBgColor);
    const tintRef =
      accentForBlend ||
      (bgPresetId === 'custom' && theme.adminBgColor
        ? liftDarkHexToVividTint(theme.adminBgColor)
        : ADMIN_BG_PRESETS.find((p) => p.id === bgPresetId)?.lightTint) ||
      '#3b82f6';

    root.style.setProperty('--bg-primary', lightPalette.primary);
    root.style.setProperty('--bg-secondary', lightPalette.secondary);
    root.style.setProperty('--bg-card', lightPalette.card);
    root.style.setProperty('--bg-card-hover', lightPalette.cardHover);
    root.style.setProperty('--bg-tertiary', lightPalette.tertiary);
    root.style.setProperty('--bg-input', lightPalette.input);
    root.style.setProperty('--bg-hover', hexToRgba(tintRef, 0.065));
    root.style.setProperty('--bg-active', hexToRgba(tintRef, 0.12));
    root.style.setProperty('--border-primary', lightPalette.borderPrimary);
    root.style.setProperty('--border-secondary', lightPalette.borderSecondary);
    if (lightPalette.borderHover) {
      root.style.setProperty('--border-hover', lightPalette.borderHover);
    }
    root.style.setProperty(
      '--shadow-card',
      `0 2px 10px ${hexToRgba(tintRef, 0.075)}, 0 0 0 1px ${lightPalette.borderPrimary}`
    );
    root.style.setProperty('--scrollbar-track', mixHex('#f1f5f9', tintRef, 0.12));
    root.style.setProperty('--scrollbar-thumb', mixHex('#cbd5e1', tintRef, 0.3));
  }
}
