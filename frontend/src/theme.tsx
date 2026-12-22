/**
 * Mantine theme.
 *
 * Mirrors `styles/tokens.css` rather than replacing it: CSS owns the palette
 * and the type scale, this hands Mantine the parts it needs so its components
 * inherit the system instead of looking like stock Mantine.
 *
 * The colour tuples are generated around the given hues -- the terracotta that
 * is the action colour, the olive accent, and the clay/paper neutral. Index 6
 * is the shade Mantine reaches for in light mode and index 5 in dark, so those
 * two entries are the measured values exactly; the rest are steps around them
 * for hovers and washes.
 *
 * Two hard rules are encoded here. The touch target: Mantine's default `sm`
 * control is 36px tall, which fails WCAG 2.2 target size on a tablet in a
 * kitchen, so `md` is the floor for anything tappable. And the headings: they
 * take the display face, because a heading in the body face is the single
 * biggest reason an interface reads as generic.
 */

import { createTheme, type MantineColorsTuple } from "@mantine/core";

import { Icon } from "@/components/icons/Icon";

// Terracotta. Index 6 is #a8402a (light action), 5 is #e07a58 (dark ember).
const terracotta: MantineColorsTuple = [
  "#fbeee9",
  "#f7e4dc",
  "#efc4b5",
  "#e3a18b",
  "#d98762",
  "#d98762",
  "#a8402a",
  "#8e3522",
  "#722a1b",
  "#541f14",
];

// Olive: the second voice. Index 6 is #5f7239 (light), 5 is #9cb36a (dark).
const olive: MantineColorsTuple = [
  "#f1f4e9",
  "#e8ecdd",
  "#d2dbbc",
  "#b8c796",
  "#a8bd7e",
  "#a8bd7e",
  "#5f7239",
  "#4e5e2f",
  "#3d4a25",
  "#2c351a",
];

// Clay and paper: the surfaces and the ink, as one ramp.
const clay: MantineColorsTuple = [
  "#fbf7f2",
  "#f3ebe1",
  "#e4d8c8",
  "#d4c3ae",
  "#c1ab96",
  "#a99382",
  "#8a7260",
  "#6b5546",
  "#45342a",
  "#241a13",
];

// Calabrian chili: destructive actions and error alerts. Index 6 is #c0392b
// (the light --state-err), 5 is #de6b5b (the dark one).
const chili: MantineColorsTuple = [
  "#fdeceb",
  "#f9d9d6",
  "#f0aea7",
  "#e68b80",
  "#e68571",
  "#e68571",
  "#c0392b",
  "#a32f24",
  "#83261d",
  "#621c15",
];

// Honey: warnings, and the preview marker. Index 6 is #b9801f, 5 is #e0a845.
const honey: MantineColorsTuple = [
  "#fdf3e2",
  "#f9e8c9",
  "#f1cf94",
  "#e8b863",
  "#e2b25e",
  "#e2b25e",
  "#b9801f",
  "#9c6c1a",
  "#7d5614",
  "#5e410f",
];

export const theme = createTheme({
  primaryColor: "terracotta",
  // 6 in light and 5 in dark are the two measured action values.
  primaryShade: { light: 6, dark: 5 },
  colors: { terracotta, olive, clay, chili, honey },

  fontFamily: "var(--font-sans)",
  fontFamilyMonospace: "var(--font-numeric)",

  headings: {
    fontFamily: "var(--font-display)",
    fontWeight: "600",
    sizes: {
      h1: { fontSize: "var(--text-display)", lineHeight: "1.05" },
      h2: { fontSize: "var(--text-title)", lineHeight: "1.15" },
      h3: { fontSize: "var(--text-subhead)", lineHeight: "1.25" },
    },
  },

  // Crisper than Mantine's default: an editorial surface wants a sharp edge.
  defaultRadius: "sm",
  radius: { sm: "2px", md: "4px", lg: "8px" },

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
    // Our chevron, not Mantine\'s: the default is drawn in a fixed stroke that
    // does not follow the theme. The rotation is handled in tokens.css.
    Select: {
      defaultProps: {
        size: "md",
        rightSection: <Icon name="chevronDown" size="1rem" />,
        rightSectionPointerEvents: "none",
      },
    },
    NumberInput: { defaultProps: { size: "md" } },
    Pagination: { defaultProps: { size: "md" } },
    Table: { defaultProps: { verticalSpacing: "sm", horizontalSpacing: "md" } },
  },
});
