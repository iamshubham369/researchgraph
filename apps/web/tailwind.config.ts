import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ivory: "var(--ivory)",
        sage: {
          pale: "var(--sage-pale)",
          support: "var(--sage-support)",
          tint: "var(--sage-tint)",
        },
        forest: {
          muted: "var(--forest-muted)",
          deep: "var(--forest-deep)",
        },
        clay: "var(--clay)",
        ochre: "var(--ochre)",
        landing: {
          clay: "var(--landing-clay)",
          ochre: "var(--landing-ochre)",
        },
      },
      fontFamily: {
        serif: ["var(--font-serif)", "Georgia", "serif"],
        sans: ["var(--font-sans)", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "monospace"],
      },
      borderRadius: {
        card: "10px",
        panel: "12px",
      },
      boxShadow: {
        float: "0 8px 24px -6px rgba(41, 55, 46, 0.12), 0 2px 6px -1px rgba(41, 55, 46, 0.06)",
        hero: "0 1px 2px rgba(41, 55, 46, 0.06), 0 8px 24px rgba(41, 55, 46, 0.06)",
      },
    },
  },
  plugins: [],
};

export default config;

