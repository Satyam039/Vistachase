import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: ["class", '[data-theme="dark"]'],
  content: [
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/lib/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        canvas: "var(--bg-canvas)",
        surface: "var(--bg-surface)",
        "surface-muted": "var(--bg-muted)",
        ink: "var(--text-primary)",
        "ink-muted": "var(--text-secondary)",
        evergreen: "var(--accent-primary)",
        "evergreen-ink": "var(--accent-primary-ink)",
        terracotta: "var(--accent-warm)",
        border: "var(--border-subtle)",
      },
      fontFamily: {
        serif: ["var(--font-instrument-serif)", "Georgia", "serif"],
        sans: ["var(--font-inter)", "system-ui", "sans-serif"],
      },
      maxWidth: {
        editorial: "72ch",
      },
    },
  },
  plugins: [],
};

export default config;
