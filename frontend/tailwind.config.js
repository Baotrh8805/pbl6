import plugin from "tailwindcss/plugin";

/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        primary: {
          DEFAULT: "#0f1e3d",
          container: "#1d325e",
          fixed: "#d9e2ff",
          "fixed-dim": "#b7c6ee",
        },
        secondary: {
          DEFAULT: "#059669",
          container: "#d1fae5",
          fixed: "#a7f3d0",
        },
        brand: {
          DEFAULT: "#e85d4a",
          hover: "#d14937",
          soft: "#fff1ee",
          border: "#fecaca",
        },
        ai: {
          DEFAULT: "#4f46e5",
          soft: "#eef2ff",
          border: "#c7d2fe",
        },
        tertiary: {
          DEFAULT: "#370009",
          container: "#5d0016",
          fixed: "#ffdada",
          "fixed-dim": "#ffb3b6",
        },
        surface: {
          DEFAULT: "#f7f9fc",
          "container-lowest": "#ffffff",
          "container-low": "#eff4ff",
          container: "#e5eeff",
          "container-high": "#dce9ff",
          "container-highest": "#d3e4fe",
          tint: "#4f5e81",
        },
        "on-primary": "#ffffff",
        "on-primary-fixed": "#0a1a3a",
        "on-primary-fixed-variant": "#384668",
        "on-secondary": "#ffffff",
        "on-secondary-container": "#00714e",
        "on-secondary-fixed": "#002114",
        "on-secondary-fixed-variant": "#005137",
        "on-tertiary": "#ffffff",
        "on-tertiary-container": "#ff546a",
        "on-tertiary-fixed": "#40000c",
        "on-tertiary-fixed-variant": "#920028",
        "on-surface": "#0b1c30",
        "on-surface-variant": "#45464e",
        "inverse-surface": "#213145",
        outline: {
          DEFAULT: "#75777f",
          variant: "#c5c6cf",
        },
        warning: {
          DEFAULT: "#b45309",
          container: "#fef3c7",
        },
        "on-warning-container": "#78350f",
        "on-warning": "#ffffff",
        error: {
          DEFAULT: "#ba1a1a",
          container: "#ffdad6",
        },
        "on-error": "#ffffff",
        "on-error-container": "#93000a",
        background: "#f7f9fc",
        "on-background": "#0b1c30",
      },
      fontFamily: {
        headline: ["'Plus Jakarta Sans'", "sans-serif"],
        body: ["'Inter'", "sans-serif"],
        kanji: ["'Noto Sans'", "sans-serif"],
        mono: ["'JetBrains Mono'", "monospace"],
        "headline-lg": ["'Plus Jakarta Sans'", "sans-serif"],
        "headline-md": ["'Plus Jakarta Sans'", "sans-serif"],
        "headline-sm": ["'Plus Jakarta Sans'", "sans-serif"],
        "label-md": ["'Plus Jakarta Sans'", "sans-serif"],
        "label-sm": ["'JetBrains Mono'", "monospace"],
        "body-md": ["'Inter'", "sans-serif"],
        "body-sm": ["'Inter'", "sans-serif"],
        "title-md": ["'Plus Jakarta Sans'", "sans-serif"],
        japanese: ["'Noto Sans JP'", "'Hiragino Sans'", "'Yu Gothic'", "'Noto Sans'", "sans-serif"],
      },
      fontSize: {
        "display-sm": ["36px", { lineHeight: "44px", fontWeight: "700" }],
        "title-md": ["16px", { lineHeight: "24px", fontWeight: "600" }],
        "headline-lg": ["32px", { lineHeight: "40px", fontWeight: "700" }],
        "headline-md": ["24px", { lineHeight: "32px", fontWeight: "600" }],
        "headline-sm": ["18px", { lineHeight: "26px", fontWeight: "600" }],
        "label-md": ["13px", { lineHeight: "18px", fontWeight: "600" }],
        "label-sm": ["11px", { lineHeight: "14px", fontWeight: "500" }],
        "body-lg": ["18px", { lineHeight: "30px", fontWeight: "400" }],
        "body-md": ["15px", { lineHeight: "24px", fontWeight: "400" }],
        "body-sm": ["13px", { lineHeight: "20px", fontWeight: "400" }],
      },
      // Các cỡ nhỏ có sẵn ở Tailwind v4 nhưng không có ở 3.4 (code đang dùng)
      boxShadow: {
        xs: "0 1px 2px 0 rgb(0 0 0 / 0.05)",
        "2xs": "0 1px rgb(0 0 0 / 0.05)",
        "admin-header": "0 1px 8px rgba(4, 21, 52, 0.05)",
        "sticky-col": "-6px 0 8px -6px rgba(4, 21, 52, 0.14)",
      },
      backdropBlur: {
        xs: "2px",
      },
      keyframes: {
        fadeIn: { from: { opacity: "0" }, to: { opacity: "1" } },
        enter: { from: { opacity: "0", transform: "scale(0.95)" }, to: { opacity: "1", transform: "scale(1)" } },
        reveal: { from: { opacity: "0", transform: "translateY(4px)" }, to: { opacity: "1", transform: "translateY(0)" } },
        cardFlip: {
          "0%": { transform: "rotateY(90deg)", opacity: "0" },
          "100%": { transform: "rotateY(0deg)", opacity: "1" },
        },
      },
      // animate-in: hiệu ứng mở menu/toast (thay cho plugin tailwindcss-animate, không thêm dependency)
      animation: {
        fadeIn: "fadeIn 150ms ease-out",
        in: "enter 150ms ease-out",
        // Trang học: đáp án hiện ra khi lật thẻ
        reveal: "reveal 150ms ease-out",
        cardFlip: "cardFlip 200ms ease-out",
      },
      spacing: {
        "space-xs": "0.25rem",
        "space-sm": "0.5rem",
        "space-md": "1rem",
        "space-lg": "1.5rem",
        "space-xl": "2.5rem",
        gutter: "1.5rem",
        "gutter-mobile": "1rem",
        margin: "2rem",
      },
    },
  },
  plugins: [
    plugin(({ addUtilities }) => {
      addUtilities({
        ".scrollbar-none": {
          "scrollbar-width": "none",
          "&::-webkit-scrollbar": { display: "none" },
        },
      });
    }),
  ],
}


