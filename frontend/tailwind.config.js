/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["Inter", "ui-sans-serif", "system-ui", "-apple-system", "sans-serif"],
        mono: ["JetBrains Mono", "ui-monospace", "SFMono-Regular", "monospace"]
      },
      colors: {
        cockpit: {
          950: "#061314",
          900: "#0b1e1f",
          800: "#102a2b",
          700: "#1b3d3e",
          600: "#285758"
        },
        brand: {
          400: "#2dd4bf",
          500: "#14b8a6",
          600: "#0d9488",
          700: "#0f766e"
        }
      },
      boxShadow: {
        glow: "0 0 26px -6px rgba(20, 184, 166, 0.45)",
        "glow-emerald": "0 0 24px -6px rgba(45, 212, 191, 0.4)",
        "glow-rose": "0 0 28px -6px rgba(244, 63, 94, 0.45)",
        card: "0 24px 60px -15px rgba(0, 0, 0, 0.55)"
      }
    }
  },
  plugins: []
};
