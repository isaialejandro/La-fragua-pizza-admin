/**
 * Mantine theme.
 *
 * Mirrors `styles/tokens.css` rather than replacing it: CSS owns the palette
 * and the type scale, this hands Mantine the parts it needs so its components
 * inherit the system instead of looking like stock Mantine.
 *
 * The colour tuples are generated around the two given hues -- the mineral
 * teal that is the action colour, and the basalt/travertine neutral. Index 6
 * is the shade Mantine reaches for in light mode and index 5 in dark, so
 * those two entries are the given values exactly; the rest are steps around
 * them for hovers and washes.
 *
 * The one hard rule encoded here is the touch target. Mantine's default `sm`
 * control is 36px tall, which fails WCAG 2.2 target size on a tablet in a
 * kitchen; `md` is the floor for anything tappable.
 */

import { createTheme, type MantineColorsTuple } from "@mantine/core";

// Mediterranean mineral. Index 6 is #2F6F73 (light action), 5 is #40979C (dark).
const mineral: MantineColorsTuple = [
  "#e9f2f2",
  "#dde9e9",
  "#b9d3d4",
  "#8fb9bb",
  "#6aa3a6",
  "#40979c",
  "#2f6f73",
  "#255b5e",
  "#1d4749",
  "#143234",
];

// Basalt and travertine: the surfaces and the ink, as one ramp.
const basalt: MantineColorsTuple = [
  "#f5f7f6",
  "#e8ecea",
  "#dde3e1",
  "#c4ccca",
  "#a3adac",
  "#7f8d8d",
  "#687472",
  "#4e5857",
  "#343c3b",
  "#1e2424",
];

export const theme = createTheme({
  primaryColor: "mineral",
  // 6 in light and 5 in dark are the two measured action values.
  primaryShade: { light: 6, dark: 5 },
  colors: { mineral, basalt },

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
    PasswordInput: { defaultProps: { size: "md" } },
    Select: { defaultProps: { size: "md" } },
    NumberInput: { defaultProps: { size: "md" } },
    Pagination: { defaultProps: { size: "md" } },
    Table: { defaultProps: { verticalSpacing: "sm", horizontalSpacing: "md" } },
  },
});
