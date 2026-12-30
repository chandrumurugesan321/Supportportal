/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    // One font for the whole app (also used for mono/serif so nothing falls back to another typeface)
    fontFamily: {
      sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
      serif: ['Inter', 'system-ui', 'sans-serif'],
      mono: ['Inter', 'system-ui', 'sans-serif'],
    },
    // One type scale for the whole app: the fonts of the Total Tickets card (user). Several names give the same size on purpose,
    // so a page cannot get a size of its own.
    fontSize: {
      xs: ['11px', { lineHeight: '16px' }], // all text: tables, labels, filters, buttons
      sm: ['11px', { lineHeight: '18px' }], // the same, for text of several lines
      base: ['14px', { lineHeight: '20px' }], // titles of cards and sections
      lg: ['14px', { lineHeight: '20px' }],
      xl: ['18px', { lineHeight: '26px' }], // page title
      '2xl': ['22px', { lineHeight: '28px' }], // large counts
      '3xl': ['22px', { lineHeight: '28px' }],
      '4xl': ['22px', { lineHeight: '28px' }],
    },
    fontWeight: {
      light: '500',
      normal: '500',
      medium: '500', // all text
      semibold: '600', // names, buttons, labels of filters
      bold: '700', // counts, titles, table heads
      extrabold: '700',
      black: '700',
    },
    extend: {
      colors: {
        brand: {
          navy: '#0F1E3D',
          blue: '#1D63ED',
          'blue-hover': '#1552C9',
          canvas: '#F4F7FC',
          border: '#E5ECF6',
        },
        aging: {
          '0-10': '#2563EB',
          '11-30': '#F59E0B',
          '31-50': '#F97316',
          '50+': '#EF4444',
        }
      },
      borderRadius: {
        '2xl': '1rem',
      }
    },
  },
  plugins: [],
}
