import type { Config } from "tailwindcss";

const TNR = ["\"Times New Roman\"", "Times", "Georgia", "serif"];

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ivory: "var(--ivory)",
        cream: "var(--cream)",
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
        serif: TNR,
        sans: TNR,
        mono: TNR,
      },
      borderRadius: {
        card: "12px",
        panel: "16px",
      },
      boxShadow: {
        card: "0 1px 3px rgba(41, 55, 46, 0.06), 0 4px 12px rgba(41, 55, 46, 0.04)",
        float: "0 10px 28px -6px rgba(41, 55, 46, 0.12), 0 4px 10px -2px rgba(41, 55, 46, 0.06)",
        hero: "0 1px 2px rgba(41, 55, 46, 0.06), 0 8px 24px rgba(41, 55, 46, 0.06)",
      },
    },
  },
  plugins: [],
};

export default config;
