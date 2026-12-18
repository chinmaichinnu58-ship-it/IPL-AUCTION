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
        surface: '#0c0d10',
        surfaceAlt: '#0e1015',
        modal: '#0c0c0c',
        ink: '#ffffff',
        inkSecondary: '#cbd5e1',
        inkMuted: '#6b7280',
        hairline: 'rgba(255, 255, 255, 0.10)',
      },
      fontFamily: {
        pixel: ['"Pixelify Sans"', '"Silkscreen"', 'monospace'],
        pixelLabel: ['"Silkscreen"', '"Pixelify Sans"', 'monospace'],
        sans: ['"Geist"', '"Inter"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        glass: '0 20px 50px rgba(0, 0, 0, 0.85), inset 0 1px 0 rgba(255, 255, 255, 0.06)',
        glassHover: '0 24px 60px rgba(0, 0, 0, 0.92), inset 0 1px 0 rgba(255, 255, 255, 0.12)',
      },
    },
  },
  plugins: [],
};
