/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        primary: "#0A1A4A",
        "primary-foreground": "#ffffff",
        // neutral surfaces you can use for cards/backgrounds
        surface: "#f5f5f5",
        "surface-muted": "#e5e7eb",
      },
      fontFamily: {
        sans: ["Inter", "system-ui", "sans-serif"],
      },
      borderRadius: {
        xl: "12px",
        pill: "9999px",
      },
    },
  },
  plugins: [],
};

