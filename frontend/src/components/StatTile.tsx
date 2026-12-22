/**
 * One figure, large, with what it is and which way it moved.
 *
 * The row of these across the top of a dashboard is the one thing a manager
 * actually reads, so the figure is set in the display face at `--text-figure`
 * and everything else gets out of its way. The rule across the top is the
 * editorial device that replaces a boxed card: it groups the row without
 * drawing four borders around every item.
 *
 * The trend is never colour alone: it carries an arrow glyph and a signed
 * number, because a red tile and a green tile are the same tile to about one
 * man in twelve.
 */

import { Box, Group, Stack, Text } from "@mantine/core";

import { useT } from "@/i18n/context";
import { Icon, type IconName } from "./icons/Icon";

export interface StatTileProps {
  label: string;
  /** Already formatted: this component does no arithmetic. */
  value: string;
  icon: IconName;
  /** Percentage change against the previous period. Omit when unknown. */
  deltaPercent?: number;
  /** What the delta is measured against, e.g. "vs. ayer". */
  deltaCaption?: string;
  /** For a figure where going up is bad, such as waste or voided tickets. */
  upIsBad?: boolean;
}

export function StatTile({
  label,
  value,
  icon,
  deltaPercent,
  deltaCaption,
  upIsBad = false,
}: StatTileProps) {
  const t = useT();
  const up = (deltaPercent ?? 0) >= 0;
  const good = up !== upIsBad;

  return (
    <Box
      style={{
        height: "100%",
        padding: "var(--space-4) var(--space-4) var(--space-6)",
        background: "var(--surface-raised)",
        /* The weight is on the top edge only -- a hairline box around every
           tile is what makes a dashboard look like a form. */
        borderTop: "2px solid var(--action)",
        borderRight: "1px solid var(--border)",
        borderBottom: "1px solid var(--border)",
        borderLeft: "1px solid var(--border)",
        boxShadow: "var(--shadow-raised)",
      }}
    >
      <Stack gap="var(--space-3)">
        <Group justify="space-between" wrap="nowrap" align="center">
          <span className="eyebrow">{label}</span>
          <Box c="var(--text-muted)" style={{ display: "flex", flexShrink: 0 }}>
            <Icon name={icon} size="1rem" />
          </Box>
        </Group>

        <Text className="figure" fz="var(--text-figure)" span>
          {value}
        </Text>

        {deltaPercent === undefined ? null : (
          <Group gap="var(--space-2)" wrap="nowrap" align="baseline">
            <Text
              size="sm"
              fw={600}
              c={good ? "var(--state-ok-text)" : "var(--state-err-text)"}
              component="span"
              style={{ display: "inline-flex", alignItems: "center", gap: "0.25rem" }}
            >
              <Icon name={up ? "trendUp" : "trendDown"} size="0.95em" />
              {`${up ? "+" : "\u2212"}${Math.abs(deltaPercent).toFixed(1)}%`}
            </Text>
            <Text size="xs" c="dimmed">
              {deltaCaption ?? t("stat.vsPrevious")}
            </Text>
          </Group>
        )}
      </Stack>
    </Box>
  );
}
