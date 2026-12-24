/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        obsidian: {
          950: '#081012',
          900: '#0D1B1E',
          800: '#14262A',
          700: '#1F383D',
          600: '#2D4E54',
        },
        alabaster: {
          50: '#FAF9F6',
          100: '#F6F4EF',
          200: '#EBE7DE',
          300: '#DDD7CA',
        },
        jade: {
          50: '#ECFDF5',
          100: '#D1FAE5',
          400: '#34D399',
          500: '#10B981',
          600: '#059669',
          700: '#0F766E',
          800: '#115E59',
        },
        amberburn: {
          50: '#FFFBEB',
          100: '#FEF3C7',
          400: '#FBBF24',
          500: '#F59E0B',
          600: '#D97706',
          700: '#B45309',
        },
        crimson: {
          50: '#FFF1F2',
          500: '#F43F5E',
          600: '#E11D48',
          700: '#BE123C',
        },
      },
      fontFamily: {
        display: ['"Plus Jakarta Sans"', 'system-ui', 'sans-serif'],
        sans: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },
      boxShadow: {
        editorial: '0 10px 30px -12px rgba(13, 27, 30, 0.12)',
        glowJade: '0 0 24px -4px rgba(16, 185, 129, 0.35)',
        glowAmber: '0 0 24px -4px rgba(245, 158, 11, 0.30)',
      },
    },
  },
  plugins: [],
};
