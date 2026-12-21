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
        mat: "var(--bg-mat)",
        rule: "var(--border-rule)",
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
    },
  },
  plugins: [],
};
