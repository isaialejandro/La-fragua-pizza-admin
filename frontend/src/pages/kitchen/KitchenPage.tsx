/**
 * The kitchen display: three columns, oldest ticket first.
 *
 * Read across a hot room from two metres away, so: big ticket numbers, a
 * visible age on every card, and late tickets outlined rather than merely
 * tinted. Nothing on this screen is small.
 *
 * Late is a threshold, not a colour: a card past it says "late" in words as
 * well, because a red card and an orange card are the same card through steam.
 *
 * **Preview.** Placeholder tickets; the stage buttons do not move anything.
 */

import { Badge, Button, Card, Group, Stack, Text } from "@mantine/core";

import { PageHeader } from "@/components/PageHeader";
import { Icon } from "@/components/icons/Icon";
import { useI18n } from "@/i18n/context";
import type { MessageKey } from "@/i18n/messages";
import { KITCHEN, type KitchenTicket } from "@/mock/shop";

/** A pizzeria's ticket is late past fifteen minutes on the rail. */
const LATE_MINUTES = 15;

const STAGES: readonly { key: KitchenTicket["stage"]; label: MessageKey }[] = [
  { key: "queued", label: "kitchen.queued" },
  { key: "firing", label: "kitchen.firing" },
  { key: "ready", label: "kitchen.ready" },
];

function Ticket({ ticket }: { ticket: KitchenTicket }) {
  const { t } = useI18n();
  const late = ticket.age >= LATE_MINUTES;

  return (
    <Card
      padding="var(--space-3)"
      radius="md"
      style={{
        background: "var(--surface-raised)",
        border: late ? "2px solid var(--state-err)" : "1px solid var(--border)",
        boxShadow: "var(--shadow-raised)",
      }}
    >
      <Stack gap="var(--space-3)">
        <Group justify="space-between" wrap="nowrap">
          <Text fw={650} fz="var(--text-lead)" className="numeric">
            {ticket.id}
          </Text>
          <Group gap="var(--space-2)" wrap="nowrap">
            {late ? (
              <Badge color="chili" variant="filled" radius="sm">
                {t("kitchen.late")}
              </Badge>
            ) : null}
            <Text
              size="sm"
              fw={600}
              c={late ? "var(--state-err-text)" : "dimmed"}
              component="span"
              style={{ display: "inline-flex", alignItems: "center", gap: "0.25rem" }}
            >
              <Icon name="clock" size="0.95em" />
              {t("order.minutes", { n: String(ticket.age) })}
            </Text>
          </Group>
        </Group>

        <Text size="sm" c="dimmed">
          {ticket.table === null
            ? t(`order.channel.${ticket.channel}` as MessageKey)
            : t("order.table", { number: String(ticket.table) })}
        </Text>

        <Stack gap="var(--space-2)">
          {ticket.lines.map((line) => (
            <Group key={line.name} gap="var(--space-3)" wrap="nowrap" align="flex-start">
              <Text fw={650} className="numeric" style={{ minWidth: "1.5rem" }}>
                {line.quantity}
              </Text>
              <Stack gap={0}>
                <Text size="sm" fw={600}>
                  {line.name}
                </Text>
                {line.note ? (
                  <Text size="xs" c="var(--state-warn-text)">
                    {line.note}
                  </Text>
                ) : null}
              </Stack>
            </Group>
          ))}
        </Stack>

        <Button variant="default" size="sm" fullWidth disabled>
          {ticket.stage === "ready" ? t("kitchen.handOver") : t("kitchen.advance")}
        </Button>
      </Stack>
    </Card>
  );
}

export function KitchenPage() {
  const { t } = useI18n();

  return (
    <Stack gap="var(--space-6)">
      <PageHeader
        title={t("nav.kitchen")}
        eyebrow={t("nav.section.operate")}
        caption={t("kitchen.caption")}
        preview
      />

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(17rem, 1fr))",
          gap: "var(--space-4)",
          alignItems: "start",
        }}
      >
        {STAGES.map((stage) => {
          // Oldest first: the rail is a queue, not a list.
          const tickets = KITCHEN.filter((ticket) => ticket.stage === stage.key).sort(
            (a, b) => b.age - a.age,
          );

          return (
            <section key={stage.key} aria-labelledby={`stage-${stage.key}`}>
              <Stack gap="var(--space-3)">
                <Group justify="space-between" px="var(--space-1)">
                  <Text id={`stage-${stage.key}`} component="h2" fw={650} fz="var(--text-lead)">
                    {t(stage.label)}
                  </Text>
                  <Badge variant="light" radius="sm">
                    {tickets.length}
                  </Badge>
                </Group>

                {tickets.length === 0 ? (
                  <Text size="sm" c="dimmed" px="var(--space-1)">
                    {t("kitchen.emptyStage")}
                  </Text>
                ) : (
                  tickets.map((ticket) => <Ticket key={ticket.id} ticket={ticket} />)
                )}
              </Stack>
            </section>
          );
        })}
      </div>
    </Stack>
  );
}
