/**
 * Mantine theme.
 *
 * Mirrors `styles/tokens.css` rather than replacing it: CSS owns the palette
 * and the type scale, this hands Mantine the parts it needs to stop looking
 * like stock Mantine.
 *
 * The one hard rule encoded here is the touch target. Mantine's default `sm`
 * control is 36px tall, which fails on a tablet in a kitchen; `md` is the
 * floor for anything tappable.
 */

import { createTheme, type MantineColorsTuple } from "@mantine/core";

// Hot metal. Index 6 is the default shade Mantine reaches for.
const ember: MantineColorsTuple = [
  "#fdf0ec",
  "#f8ddd5",
  "#f0b8a7",
  "#e89176",
  "#e1714d",
  "#dd5e34",
  "#b5441f",
  "#97351a",
  "#7c2d19",
  "#652617",
];

// Cold iron, warmed very slightly so it does not read as pure blue-grey.
const iron: MantineColorsTuple = [
  "#f7f6f5",
  "#ebe9e7",
  "#d6d2cf",
  "#bfb9b4",
  "#aca49e",
  "#a09790",
  "#9a908a",
  "#867c76",
  "#786e68",
  "#6a5f59",
];

export const theme = createTheme({
  primaryColor: "ember",
  primaryShade: { light: 6, dark: 5 },
  colors: { ember, iron },

  fontFamily: "var(--font-sans)",
  fontFamilyMonospace: "var(--font-numeric)",

  headings: {
    fontWeight: "650",
    sizes: {
      h1: { fontSize: "var(--text-display)", lineHeight: "1.05" },
      h2: { fontSize: "var(--text-title)", lineHeight: "1.15" },
      h3: { fontSize: "var(--text-lead)", lineHeight: "1.3" },
    },
  },

  defaultRadius: "sm",
  radius: { sm: "3px", md: "6px", lg: "10px" },

  spacing: {
    xs: "var(--space-2)",
    sm: "var(--space-3)",
    md: "var(--space-4)",
    lg: "var(--space-6)",
    xl: "var(--space-8)",
  },

  components: {
    // 44px floor on everything tappable.
    Button: { defaultProps: { size: "md" } },
    ActionIcon: { defaultProps: { size: "lg", variant: "subtle" } },
    TextInput: { defaultProps: { size: "md" } },
    Select: { defaultProps: { size: "md" } },
    NumberInput: { defaultProps: { size: "md" } },
    Pagination: { defaultProps: { size: "md" } },
    Table: { defaultProps: { verticalSpacing: "sm", horizontalSpacing: "md" } },
  },
});
