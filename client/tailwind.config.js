import path from 'node:path';
import { fileURLToPath } from 'node:url';

const clientRoot = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('tailwindcss').Config} */
export default {
  content: [path.join(clientRoot, 'index.html'), path.join(clientRoot, 'src/**/*.{js,jsx,ts,tsx}')],
  theme: {
    extend: {
      colors: { midnight: '#070b16', electric: '#67e8f9', auctionGold: '#f7b955' },
      fontFamily: { display: ['Orbitron', 'sans-serif'], body: ['Rajdhani', 'sans-serif'] }
    }
  },
  plugins: []
};
