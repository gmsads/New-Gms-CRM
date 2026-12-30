/** @type {import('tailwindcss').Config} */

// GMS design system. The app hard-codes Tailwind color names in ~170 files, so the
// palette is applied by remapping those scales onto these families:
//   ink     - the logo's indigo-to-azure blues: every action, link and selection
//   paper   - cool neutrals for text, lines and surfaces
//   go      - success / money received
//   gold    - warning / money pending
//   stop    - error / destructive / money still to be paid
//   settle  - settlements: money given up. The one real purple (Tailwind's own purple is mapped to ink)
// Measured from the logo: indigo (#393185) through royal blue (#2559A7) to azure (#1479C2).
const ink = {
  50: '#EFF4FB', 100: '#DDE8F6', 200: '#BCD2EE', 300: '#8DB4E2', 400: '#4F8ED2',
  500: '#1F77C0', 600: '#2559A7', 700: '#304294', 800: '#393185', 900: '#2A2470', 950: '#19164A',
};
const paper = {
  50: '#F7F8FB', 100: '#EFF1F6', 200: '#E2E5EE', 300: '#CBD0DD', 400: '#858CA3',
  500: '#616880', 600: '#4B5168', 700: '#373D52', 800: '#252A3C', 900: '#171B2B', 950: '#0D1020',
};
const go = {
  50: '#EEF8F3', 100: '#D6F0E2', 200: '#AEE0C6', 300: '#7DCBA4', 400: '#46AF7E',
  500: '#23935F', 600: '#18794D', 700: '#146140', 800: '#124D35', 900: '#0F3F2C', 950: '#07241A',
};
const gold = {
  50: '#FEF8EC', 100: '#FCEDCB', 200: '#F8D993', 300: '#F3BF57', 400: '#EDA52E',
  500: '#D98A12', 600: '#B86C0C', 700: '#92520E', 800: '#764212', 900: '#623712', 950: '#391C05',
};
const stop = {
  50: '#FDF2F2', 100: '#FCE3E3', 200: '#F9CACA', 300: '#F3A3A3', 400: '#EA7070',
  500: '#DC4545', 600: '#C42F2F', 700: '#A32626', 800: '#872424', 900: '#712323', 950: '#3D0E0E',
};
const settle = {
  50: '#F8F3FD', 100: '#EFE3FB', 200: '#DFC8F6', 300: '#C79FED', 400: '#A96BDE',
  500: '#8E43CB', 600: '#7A2FB5', 700: '#652596', 800: '#53207A', 900: '#431C62', 950: '#290D40',
};

export default {
  content: [
    "./index.html",
    "./src/**/*.{js,jsx}"
  ],
  theme: {
    // Coloured glows under buttons (shadow-blue-500/30) are dropped: shadows stay neutral.
    boxShadowColor: { inherit: 'inherit', current: 'currentColor', transparent: 'transparent' },
    extend: {
      boxShadow: {
        sm: '0 1px 2px rgba(23, 27, 43, 0.05)',
        DEFAULT: '0 1px 3px rgba(23, 27, 43, 0.07), 0 1px 2px rgba(23, 27, 43, 0.04)',
        md: '0 4px 12px -4px rgba(23, 27, 43, 0.10)',
        lg: '0 10px 24px -10px rgba(32, 35, 90, 0.16)',
        xl: '0 18px 36px -14px rgba(32, 35, 90, 0.20)',
        '2xl': '0 28px 56px -20px rgba(32, 35, 90, 0.28)',
      },
      fontWeight: { bold: '650', extrabold: '700', black: '700' },
      letterSpacing: { tighter: '-0.025em', tight: '-0.012em', wide: '0.005em', wider: '0.01em', widest: '0.02em' },
      colors: {
        ink, paper, go, gold, stop, settle,
        slate: paper, gray: paper,
        blue: ink, indigo: ink, violet: ink, purple: ink, sky: ink, cyan: ink, teal: ink,
        emerald: go, green: go,
        amber: gold, yellow: gold, orange: gold,
        red: stop, rose: stop, pink: stop,
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
        xl: "0.75rem",
        '2xl': "0.875rem",
        '3xl': "1.125rem",
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        display: ['"Bricolage Grotesque"', 'Inter', 'system-ui', 'sans-serif'],
      },
      screens: {
        'sm': '640px',   // Small Tablet
        'md': '768px',   // Tablet
        'lg': '1024px',  // Laptop
        'xl': '1280px',  // Desktop
        '2xl': '1536px', // Large Desktop
      },
      spacing: {
        'xs': '0.25rem',  // 4px
        'sm': '0.5rem',   // 8px
        'md': '1rem',     // 16px
        'lg': '1.5rem',   // 24px
        'xl': '2rem',     // 32px
        '2xl': '3rem',    // 48px
        'touch': '3rem',  // Minimum 48px touch target
        'safe-bottom': 'env(safe-area-inset-bottom)',
        'safe-top': 'env(safe-area-inset-top)',
      },
      minHeight: {
        'touch': '48px', // Apple/Google standard touch target
      },
      minWidth: {
        'touch': '48px',
      },
      zIndex: {
        'dropdown': '40',
        'sticky': '40',
        'modal': '50',
        'popover': '50',
        'toast': '100',
      },
      animation: {
        'drawer-enter': 'drawer-in 0.2s cubic-bezier(0.16, 1, 0.3, 1)',
        'modal-enter': 'modal-in 0.2s cubic-bezier(0.16, 1, 0.3, 1)',
        'fade-in': 'fade-in 0.15s ease-out',
      },
      keyframes: {
        'drawer-in': {
          '0%': { transform: 'translateX(-100%)' },
          '100%': { transform: 'translateX(0)' },
        },
        'modal-in': {
          '0%': { opacity: 0, transform: 'scale(0.95)' },
          '100%': { opacity: 1, transform: 'scale(1)' },
        },
        'fade-in': {
          '0%': { opacity: 0 },
          '100%': { opacity: 1 },
        }
      }
    },
  },
  plugins: [],
}