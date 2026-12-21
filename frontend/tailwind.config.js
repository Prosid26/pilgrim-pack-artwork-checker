/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: "class",
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        canvas: "var(--bg-canvas)",
        surface: "var(--bg-surface)",
        elevated: "var(--bg-surface-elevated)",
        mat: "var(--bg-mat)",
        paper: "var(--paper-frame)",
        rule: "var(--border-rule)",
        gold: {
          DEFAULT: "var(--gold)",
          soft: "var(--gold-soft)",
          glow: "var(--gold-glow)",
        },
        ink: {
          DEFAULT: "var(--ink-primary)",
          secondary: "var(--ink-secondary)",
          muted: "var(--ink-muted)",
          faint: "var(--ink-faint)",
        },
        action: {
          DEFAULT: "var(--action)",
          hover: "var(--action-hover)",
          fg: "var(--action-fg)",
        },
        vermilion: {
          DEFAULT: "var(--vermilion)",
          soft: "var(--vermilion-soft)",
        },
        ochre: {
          DEFAULT: "var(--ochre)",
          soft: "var(--ochre-soft)",
        },
        botanical: {
          DEFAULT: "var(--botanical)",
          soft: "var(--botanical-soft)",
        },
        pressblue: {
          DEFAULT: "var(--pressblue)",
          soft: "var(--pressblue-soft)",
        },
      },
      fontFamily: {
        serif: ["var(--font-serif)", "Georgia", "ui-serif", "serif"],
        sans: ["var(--font-sans)", "ui-sans-serif", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "SFMono-Regular", "monospace"],
      },
      boxShadow: {
        atelier: "var(--card-shadow)",
        paper: "var(--paper-shadow)",
      },
    },
  },
  plugins: [],
};
