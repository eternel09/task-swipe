import type { Config } from "tailwindcss";

// Design tokens, direction "Corporate light". Every colour used by the UI is declared here
// and mirrored as CSS variables in src/index.css. No colour outside these tokens.
const token = (name: string) => `rgb(var(--${name}-rgb) / <alpha-value>)`;

export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    colors: {
      transparent: "transparent",
      current: "currentColor",
      white: "#FFFFFF",
      bg: token("bg"),
      surface: token("surface"),
      "surface-2": token("surface-2"),
      line: token("line"),
      ink: token("ink"),
      "ink-2": token("ink-2"),
      "ink-3": token("ink-3"),
      brand: token("brand"),
      "brand-soft": token("brand-soft"),
      gold: token("gold"),
      crit: token("crit"),
      high: token("high"),
      info: token("info"),
      // Darker text variants of the semantic colours, for AA contrast on small text.
      "gold-ink": token("gold-ink"),
      "high-ink": token("high-ink"),
      "info-ink": token("info-ink"),
      stage: token("stage"),
    },
    fontFamily: {
      sans: ["Jost", '"Century Gothic"', '"Avenir Next"', "system-ui", "sans-serif"],
    },
    extend: {
      borderRadius: { card: "18px", tile: "11px", pill: "20px", ctl: "11px" },
      boxShadow: { card: "0 1px 2px rgb(16 24 40 / 0.05)", drawer: "-20px 0 60px rgb(var(--stage-rgb) / 0.18)" },
      maxWidth: { page: "1500px" },
      transitionTimingFunction: { hub: "cubic-bezier(.2,.7,.2,1)" },
    },
  },
  plugins: [],
} satisfies Config;
