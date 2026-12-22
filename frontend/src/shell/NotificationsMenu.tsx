/**
 * The bell.
 *
 * There is no notification backend yet, so this shows example alerts of the
 * kinds the shop will actually raise -- stock below its minimum, a ticket
 * waiting too long -- behind the same preview badge the screens use. It is
 * here because the header's shape is part of what we are building, and a
 * header with a hole where the bell goes is a header nobody can judge.
 *
 * It does not pretend: the panel says these are examples, and nothing in it
 * can be dismissed or acted on.
 */

import { Badge, Group, Menu, Stack, Text } from "@mantine/core";

import { Icon } from "@/components/icons/Icon";
import { useI18n } from "@/i18n/context";
import type { MessageKey } from "@/i18n/messages";

interface Alert {
  messageKey: MessageKey;
  icon: "alert" | "clock" | "package";
  tone: "warn" | "err" | "neutral";
}

const EXAMPLES: readonly Alert[] = [
  { messageKey: "alerts.lowStock", icon: "alert", tone: "warn" },
  { messageKey: "alerts.ticketWaiting", icon: "clock", tone: "err" },
  { messageKey: "alerts.priceChanged", icon: "package", tone: "neutral" },
];

const TONE: Record<Alert["tone"], string> = {
  warn: "var(--state-warn)",
  err: "var(--state-err)",
  neutral: "var(--border-interactive)",
};

export function NotificationsMenu() {
  const { t } = useI18n();

  return (
    <Menu position="bottom-end" withArrow width={320} shadow="md">
      <Menu.Target>
        <button
          type="button"
          aria-label={t("alerts.open")}
          style={{
            position: "relative",
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            minWidth: "var(--touch-min)",
            minHeight: "var(--touch-min)",
            background: "none",
            border: "none",
            color: "var(--text-muted)",
            cursor: "pointer",
          }}
        >
          <Icon name="bell" size="1.25rem" />
          <span
            aria-hidden="true"
            style={{
              position: "absolute",
              top: "0.55rem",
              right: "0.6rem",
              width: "0.5rem",
              height: "0.5rem",
              borderRadius: "50%",
              background: "var(--state-warn)",
              border: "2px solid var(--surface)",
            }}
          />
        </button>
      </Menu.Target>

      <Menu.Dropdown>
        <Menu.Label>
          <Group justify="space-between" wrap="nowrap">
            <Text size="xs" tt="uppercase" style={{ letterSpacing: "var(--tracking-wide)" }}>
              {t("alerts.title")}
            </Text>
            <Badge size="xs" variant="light" color="honey" radius="sm">
              {t("preview.short")}
            </Badge>
          </Group>
        </Menu.Label>

        {EXAMPLES.map((alert) => (
          <Menu.Item key={alert.messageKey} component="div" style={{ cursor: "default" }}>
            <Group gap="var(--space-3)" wrap="nowrap" align="flex-start">
              <span style={{ color: TONE[alert.tone], marginTop: "0.15rem" }}>
                <Icon name={alert.icon} size="1rem" />
              </span>
              <Text size="sm" style={{ whiteSpace: "normal" }}>
                {t(alert.messageKey)}
              </Text>
            </Group>
          </Menu.Item>
        ))}

        <Menu.Divider />
        <Menu.Label>
          <Stack gap={2}>
            <Text size="xs" c="dimmed" style={{ whiteSpace: "normal" }}>
              {t("alerts.previewNote")}
            </Text>
          </Stack>
        </Menu.Label>
      </Menu.Dropdown>
    </Menu>
  );
}
