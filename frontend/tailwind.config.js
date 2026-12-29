/** @type {import('tailwindcss').Config} */
import defaultColors from 'tailwindcss/colors';
import plugin from 'tailwindcss/plugin';

const token = (name) => `rgb(var(--${name}) / <alpha-value>)`;

// Semantic tokens. Values live in src/styles/tokens.css and flip with [data-theme].
const semantic = {
  canvas: token('canvas'),
  'surface-1': token('surface-1'),
  'surface-2': token('surface-2'),
  'surface-3': token('surface-3'),
  'border-subtle': token('border-subtle'),
  'border-strong': token('border-strong'),
  fg: token('fg'),
  'fg-secondary': token('fg-secondary'),
  'fg-muted': token('fg-muted'),
  'fg-disabled': token('fg-disabled'),
  accent: { DEFAULT: token('accent'), hover: token('accent-hover'), fg: token('accent-fg'), subtle: token('accent-subtle') },
  'on-accent': token('on-accent'),
  yes: { DEFAULT: token('yes'), hover: token('yes-hover'), subtle: token('yes-subtle') },
  'on-yes': token('on-yes'),
  no: { DEFAULT: token('no'), hover: token('no-hover'), subtle: token('no-subtle') },
  'on-no': token('on-no'),
  warning: { DEFAULT: token('warning'), subtle: token('warning-subtle') },
  info: { DEFAULT: token('info'), subtle: token('info-subtle') },
  series: { 1: token('series-1'), 2: token('series-2'), 3: token('series-3'), 4: token('series-4') },
  strip: token('strip'),
  'on-strip': token('on-strip'),
  msg: token('msg'),
  'on-msg': token('on-msg'),
  label: token('label'),
};

// Legacy names still referenced across the app, pointed at the new tokens.
const legacy = {
  'primary-background': token('canvas'),
  'custom-gray-verylight': token('fg-secondary'),
  'custom-gray-light': token('surface-3'),
  'custom-gray-dark': token('surface-2'),
  beige: token('warning'),
  'green-btn': { DEFAULT: token('yes'), hover: token('yes-hover'), 'border-default': token('yes'), 'border-hover': token('yes-hover') },
  'red-btn': { DEFAULT: token('no'), hover: token('no-hover'), 'border-default': token('no'), 'border-hover': token('no-hover') },
  'gold-btn': { DEFAULT: token('warning'), hover: token('warning'), active: token('warning') },
  'neutral-btn': { DEFAULT: token('surface-3'), hover: token('surface-3'), active: token('surface-3') },
  'primary-pink': token('accent'),
  'info-blue': token('info'),
  'warning-orange': token('warning'),
};

// Same legacy names used as text colors need readable foreground roles instead of surfaces.
const legacyText = {
  'custom-gray-light': token('fg-secondary'),
  'custom-gray-dark': token('fg-muted'),
  'neutral-btn': token('fg-secondary'),
};

const SHADES =['50', '100', '200', '300', '400', '500', '600', '700', '800', '900', '950'];
const NEUTRALS = ['gray', 'slate', 'zinc', 'neutral', 'stone'];
const HUES = ['red', 'orange', 'amber', 'yellow', 'lime', 'green', 'emerald', 'teal', 'cyan', 'sky', 'blue', 'indigo', 'violet', 'purple', 'fuchsia', 'pink', 'rose'];

// Neutral ramps share one theme-aware ramp (--n-*), so bg-gray-800 is always a surface step.
const neutralRamp = Object.fromEntries(SHADES.map((s) => [s, token(`n-${s}`)]));

// Hues get per-utility variables so light theme can darken text and lighten tinted backgrounds.
const hueRamp = (kind) =>
  Object.fromEntries(HUES.map((h) => [h, Object.fromEntries(SHADES.map((s) => [s, token(`${kind}-${h}-${s}`)]))]));

const withNeutrals = (hues) => ({
  ...Object.fromEntries(NEUTRALS.map((n) => [n, neutralRamp])),
  ...hues,
});

const base = {
  transparent: 'transparent',
  current: 'currentColor',
  inherit: 'inherit',
  white: '#ffffff',
  black: '#000000',
  ...semantic,
  ...legacy,
};

const LIGHT_TEXT = { 50: 900, 100: 900, 200: 800, 300: 700, 400: 700, 500: 700, 600: 700, 700: 800, 800: 800, 900: 900, 950: 950 };
const LIGHT_BG = { 50: 50, 100: 100, 200: 200, 300: 300, 400: 400, 500: 600, 600: 600, 700: 700, 800: 100, 900: 50, 950: 50 };
const LIGHT_BORDER = { 50: 200, 100: 200, 200: 300, 300: 400, 400: 500, 500: 500, 600: 500, 700: 300, 800: 200, 900: 200, 950: 200 };

const rgb = (hex) => {
  const h = hex.replace('#', '');
  return `${parseInt(h.slice(0, 2), 16)} ${parseInt(h.slice(2, 4), 16)} ${parseInt(h.slice(4, 6), 16)}`;
};

const paletteVariables = plugin(({ addBase }) => {
  const dark = {};
  const light = {};
  for (const h of HUES) {
    for (const s of SHADES) {
      const value = rgb(defaultColors[h][s]);
      for (const kind of ['t', 'b', 'd']) dark[`--${kind}-${h}-${s}`] = value;
      light[`--t-${h}-${s}`] = rgb(defaultColors[h][LIGHT_TEXT[s]]);
      light[`--b-${h}-${s}`] = rgb(defaultColors[h][LIGHT_BG[s]]);
      light[`--d-${h}-${s}`] = rgb(defaultColors[h][LIGHT_BORDER[s]]);
    }
  }
  addBase({ ':root': dark, '[data-theme="light"]': light });
});

export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  // Layout classes used by the seeded CMS home page, which lives in the database rather than in src.
  safelist: [
    'flex', 'flex-col', 'sm:flex-row', 'items-center', 'justify-center', 'h-full', 'text-center', 'sm:text-left',
    'w-24', 'h-24', 'sm:w-32', 'sm:h-32', 'mb-4', 'sm:mb-0', 'sm:mr-6', 'mb-8', 'mb-2', 'mb-3', 'mb-0', 'pl-4',
    'space-y-8', 'inline-block', 'list-disc', 'list-inside',
  ],
  darkMode: ['selector', '[data-theme="dark"]'],
  theme: {
    colors: { ...base, ...withNeutrals(hueRamp('d')) },
    textColor: { ...base, ...legacyText, ...withNeutrals(hueRamp('t')) },
    placeholderColor: { ...base, ...legacyText, ...withNeutrals(hueRamp('t')) },
    backgroundColor: { ...base, ...withNeutrals(hueRamp('b')) },
    extend: {
      fontFamily: {
        // Bitmap fonts from the Ultimate Oldschool PC Font Pack (src/assets/fonts), gothic from the system.
        sans: ['"PC VGA"', '"IBM Plex Mono"', 'ui-monospace', 'monospace'],
        mono: ['"PC VGA"', '"IBM Plex Mono"', 'ui-monospace', 'monospace'],
        wide: ['"PC VGA Wide"', '"PC VGA"', 'ui-monospace', 'monospace'],
        num: ['"PC BIOS"', '"PC VGA"', 'ui-monospace', 'monospace'],
        gothic: ['Trattatello', '"Apple Chancery"', '"Snell Roundhand"', 'cursive'],
      },
      fontSize: {
        // The 8x16 bitmap faces read best at 16px and up, so the small steps sit higher than usual.
        micro: ['0.8125rem', { lineHeight: '1.125rem' }],
        caption: ['0.875rem', { lineHeight: '1.25rem' }],
        'body-sm': ['0.9375rem', { lineHeight: '1.375rem' }],
        body: ['1rem', { lineHeight: '1.5rem' }],
        'title-sm': ['1.125rem', { lineHeight: '1.5rem' }],
        'num-lg': ['1.375rem', { lineHeight: '1.5rem' }],
        h2: ['1.5rem', { lineHeight: '1.875rem' }],
        h1: ['clamp(1.75rem, 1.5rem + 0.9vw, 2.125rem)', { lineHeight: '1.2' }],
        'num-hero': ['clamp(2.5rem, 1.8rem + 2.4vw, 3.5rem)', { lineHeight: '1' }],
      },
      borderRadius: {
        // Square terminal panels; only avatars, dots and the oval keys stay round.
        DEFAULT: '0',
        xs: '0',
        sm: '0',
        md: '0',
        lg: '0',
        xl: '0',
        '2xl': '0',
        '3xl': '0',
        badge: '0',
        full: '0',
      },
      boxShadow: {
        overlay: 'var(--shadow-overlay)',
      },
      zIndex: {
        sticky: 20,
        nav: 30,
        popover: 40,
        scrim: 50,
        dialog: 60,
        toast: 70,
      },
      transitionTimingFunction: {
        standard: 'cubic-bezier(0.2, 0, 0, 1)',
        exit: 'cubic-bezier(0.4, 0, 1, 1)',
      },
      transitionDuration: {
        fast: '120ms',
        base: '200ms',
        slow: '280ms',
      },
      maxWidth: {
        content: '82.5rem',
        prose: '68ch',
      },
    },
  },
  plugins: [paletteVariables],
};
