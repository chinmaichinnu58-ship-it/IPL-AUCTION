import path from 'node:path';
import { fileURLToPath } from 'node:url';

const clientRoot = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('tailwindcss').Config} */
export default {
  content: [path.join(clientRoot, 'index.html'), path.join(clientRoot, 'src/**/*.{js,jsx,ts,tsx}')],
  theme: {
    extend: {
      colors: {
        void: '#000000',
        surface: '#0C0D10',
        surfaceAlt: '#111318',
        surfaceInner: '#16181E',
        modal: '#0C0C0C',
        ink: '#FFFFFF',
        inkSecondary: '#CBD5E1',
        inkMuted: '#8992A3',
        hairline: 'rgba(255, 255, 255, 0.10)',
        accentSuccess: '#22C55E',
        accentWarn: '#F59E0B',
      },
      fontFamily: {
        display: ['"Inter"', '"Geist"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        pixel: ['"Inter"', '"Geist"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        pixelLabel: ['"Inter"', '"Geist"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        sans: ['"Inter"', '"Geist"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['"Geist Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      boxShadow: {
        glass: '0 18px 44px rgba(0, 0, 0, 0.85), inset 0 1px 0 rgba(255, 255, 255, 0.06)',
        glassHover: '0 24px 56px rgba(0, 0, 0, 0.92), inset 0 1px 0 rgba(255, 255, 255, 0.12)',
      },
    },
  },
  plugins: [],
};
