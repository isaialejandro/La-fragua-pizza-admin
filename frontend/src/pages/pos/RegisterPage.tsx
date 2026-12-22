/**
 * The register: pick products on the left, build a ticket on the right.
 *
 * This is the screen the shop lives in, so it is laid out for one-handed use
 * on a propped tablet -- the product grid is large tap targets, the ticket is
 * fixed to the right where a thumb reaches, and the charge button is the
 * largest control on the screen.
 *
 * The arithmetic is not done here. `cart.ts` owns it, in integer cents, and
 * this component only renders what it returns (see `lib/money.ts` for why).
 *
 * **Preview.** There is no orders backend yet, so charging a ticket clears it
 * and says plainly that nothing was saved. It never pretends to have taken a
 * payment.
 */

import {
  Alert,
  Badge,
  Button,
  Card,
  Divider,
  Grid,
  Group,
  Modal,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
  UnstyledButton,
} from "@mantine/core";
import { useState } from "react";

import { PageHeader } from "@/components/PageHeader";
import { Icon, type IconName } from "@/components/icons/Icon";
import { useI18n, useT } from "@/i18n/context";
import type { MessageKey } from "@/i18n/messages";
import { formatMoney } from "@/lib/format";
import { changeDue, fromCents, toCents } from "@/lib/money";
import { MENU, TAX_PERCENT, type MenuCategory, type MenuItem } from "@/mock/shop";
import { addItem, lineSubtotal, removeItem, setQuantity, totals, type CartLine } from "./cart";

const CATEGORY_LABEL: Record<MenuCategory, MessageKey> = {
  pizza: "pos.category.pizza",
  pasta: "pos.category.pasta",
  starter: "pos.category.starter",
  drink: "pos.category.drink",
  dessert: "pos.category.dessert",
};

const CATEGORIES = Object.keys(CATEGORY_LABEL) as MenuCategory[];

const PAYMENT_METHODS: readonly { key: MessageKey; icon: IconName }[] = [
  { key: "pos.pay.cash", icon: "cash" },
  { key: "pos.pay.card", icon: "card" },
];

/** One product. A button, because tapping it does something. */
function ProductButton({ item, onPick }: { item: MenuItem; onPick: (item: MenuItem) => void }) {
  const t = useT();

  return (
    <UnstyledButton
      onClick={() => onPick(item)}
      disabled={!item.available}
      aria-label={`${item.name}, ${formatMoney(item.price)}`}
      className="press"
      style={{
        padding: "var(--space-3)",
        minHeight: "6.5rem",
        cursor: item.available ? "pointer" : "not-allowed",
        textAlign: "left",
      }}
    >
      <Stack gap="var(--space-2)" h="100%" justify="space-between">
        <Group justify="space-between" wrap="nowrap" align="flex-start">
          <Text
            fw={650}
            fz="var(--text-small)"
            style={{
              width: "2rem",
              height: "2rem",
              display: "grid",
              placeItems: "center",
              borderRadius: "var(--radius-sm)",
              background: "var(--action-wash)",
              color: "var(--action)",
            }}
          >
            {item.tag}
          </Text>
          {item.available ? null : (
            <Badge size="xs" variant="light" color="clay" radius="sm">
              {t("pos.soldOut")}
            </Badge>
          )}
        </Group>

        <Stack gap={2}>
          <Text size="sm" fw={600} lh={1.25}>
            {item.name}
          </Text>
          <Text className="numeric" fz="var(--text-body)" fw={600} c="var(--text)">
            {formatMoney(item.price)}
          </Text>
        </Stack>
      </Stack>
    </UnstyledButton>
  );
}

export function RegisterPage() {
  const { t } = useI18n();
  const [category, setCategory] = useState<MenuCategory>("pizza");
  const [lines, setLines] = useState<readonly CartLine[]>([]);
  const [paying, setPaying] = useState(false);
  const [tendered, setTendered] = useState("");
  const [charged, setCharged] = useState<string | null>(null);

  const foot = totals(lines, TAX_PERCENT);
  const visible = MENU.filter((item) => item.category === category);

  // Blank means "exact amount": do not call that a shortfall.
  const tenderedCents = /^\d+(\.\d{1,2})?$/.test(tendered.trim()) ? toCents(tendered.trim()) : null;
  const change = tenderedCents === null ? null : changeDue(tenderedCents, toCents(foot.total));

  function finish(method: string) {
    setCharged(method);
    setLines([]);
    setTendered("");
    setPaying(false);
  }

  return (
    <Stack gap="var(--space-6)">
      <PageHeader
        title={t("nav.register")}
        eyebrow={t("nav.section.operate")}
        caption={t("pos.caption")}
        preview
      />

      {charged ? (
        <Alert
          color="honey"
          variant="light"
          withCloseButton
          onClose={() => setCharged(null)}
          title={t("pos.notSavedTitle")}
        >
          {t("pos.notSavedBody", { method: charged })}
        </Alert>
      ) : null}

      <Grid gap="var(--space-6)" align="stretch">
        <Grid.Col span={{ base: 12, lg: 8 }}>
          <Stack gap="var(--space-4)">
            {/* Buttons, not a tablist: each filters the grid below instead of
                swapping a panel, so nothing is hidden behind a tab. */}
            <Group gap="var(--space-2)" role="group" aria-label={t("pos.categories")}>
              {CATEGORIES.map((key) => {
                const active = key === category;
                return (
                  <Button
                    key={key}
                    size="sm"
                    variant={active ? "filled" : "default"}
                    aria-pressed={active}
                    onClick={() => setCategory(key)}
                  >
                    {t(CATEGORY_LABEL[key])}
                  </Button>
                );
              })}
            </Group>

            <SimpleGrid cols={{ base: 2, sm: 3, xl: 4 }} spacing="var(--space-3)">
              {visible.map((item) => (
                <ProductButton
                  key={item.id}
                  item={item}
                  onPick={(picked) => setLines((current) => addItem(current, picked))}
                />
              ))}
            </SimpleGrid>
          </Stack>
        </Grid.Col>

        <Grid.Col span={{ base: 12, lg: 4 }}>
          <Card
            padding="var(--space-4)"
            radius="md"
            style={{
              background: "var(--surface-raised)",
              border: "1px solid var(--border)",
              boxShadow: "var(--shadow-raised)",
              position: "sticky",
              top: "calc(64px + var(--space-6))",
            }}
          >
            <Stack gap="var(--space-4)">
              <Group justify="space-between">
                <Text fw={650}>{t("pos.ticket")}</Text>
                {lines.length > 0 ? (
                  <Button variant="subtle" size="compact-sm" onClick={() => setLines([])}>
                    {t("pos.clear")}
                  </Button>
                ) : null}
              </Group>

              {lines.length === 0 ? (
                <Text size="sm" c="dimmed" py="var(--space-6)" ta="center">
                  {t("pos.empty")}
                </Text>
              ) : (
                <Stack gap="var(--space-3)">
                  {lines.map((line) => (
                    <Group
                      key={line.itemId}
                      justify="space-between"
                      wrap="nowrap"
                      gap="var(--space-2)"
                    >
                      <Stack gap={0} style={{ flex: 1, minWidth: 0 }}>
                        <Text size="sm" fw={600} truncate>
                          {line.name}
                        </Text>
                        <Text size="xs" c="dimmed" className="numeric">
                          {formatMoney(line.unitPrice)}
                        </Text>
                      </Stack>

                      <Group gap={2} wrap="nowrap">
                        <Button
                          variant="default"
                          size="compact-sm"
                          aria-label={t("pos.decrease", { name: line.name })}
                          onClick={() =>
                            setLines((current) =>
                              setQuantity(current, line.itemId, line.quantity - 1),
                            )
                          }
                        >
                          <Icon name="minus" size="0.9rem" />
                        </Button>

                        <Text size="sm" fw={600} w="1.5rem" ta="center" className="numeric">
                          {line.quantity}
                        </Text>

                        <Button
                          variant="default"
                          size="compact-sm"
                          aria-label={t("pos.increase", { name: line.name })}
                          onClick={() =>
                            setLines((current) =>
                              setQuantity(current, line.itemId, line.quantity + 1),
                            )
                          }
                        >
                          <Icon name="plus" size="0.9rem" />
                        </Button>
                      </Group>

                      <Text size="sm" fw={600} w="4.5rem" ta="right" className="numeric">
                        {formatMoney(lineSubtotal(line))}
                      </Text>

                      <Button
                        variant="subtle"
                        size="compact-sm"
                        c="var(--state-err-text)"
                        aria-label={t("pos.removeLine", { name: line.name })}
                        onClick={() => setLines((current) => removeItem(current, line.itemId))}
                      >
                        <Icon name="trash" size="0.9rem" />
                      </Button>
                    </Group>
                  ))}
                </Stack>
              )}

              <Divider />

              <Stack gap="var(--space-2)">
                <Group justify="space-between">
                  <Text size="sm" c="dimmed">
                    {t("pos.subtotal")}
                  </Text>
                  <Text size="sm" className="numeric">
                    {formatMoney(foot.subtotal)}
                  </Text>
                </Group>
                <Group justify="space-between">
                  <Text size="sm" c="dimmed">
                    {t("pos.tax", { rate: String(TAX_PERCENT) })}
                  </Text>
                  <Text size="sm" className="numeric">
                    {formatMoney(foot.tax)}
                  </Text>
                </Group>
                <Group justify="space-between">
                  <Text fw={650}>{t("pos.total")}</Text>
                  <Text fw={650} fz="var(--text-lead)" className="numeric">
                    {formatMoney(foot.total)}
                  </Text>
                </Group>
              </Stack>

              <Button
                size="lg"
                fullWidth
                disabled={lines.length === 0}
                onClick={() => setPaying(true)}
              >
                {t("pos.charge", { count: String(foot.itemCount) })}
              </Button>
            </Stack>
          </Card>
        </Grid.Col>
      </Grid>

      <Modal
        opened={paying}
        onClose={() => setPaying(false)}
        title={t("pos.payTitle")}
        centered
        size="md"
      >
        <Stack gap="var(--space-4)">
          <Group justify="space-between">
            <Text c="dimmed">{t("pos.total")}</Text>
            <Text fw={650} fz="var(--text-lead)" className="numeric">
              {formatMoney(foot.total)}
            </Text>
          </Group>

          <TextInput
            label={t("pos.tendered")}
            inputMode="decimal"
            value={tendered}
            placeholder={foot.total}
            onChange={(event) => setTendered(event.currentTarget.value)}
          />

          {change === null ? null : (
            <Group justify="space-between">
              <Text c="dimmed">{change < 0 ? t("pos.short") : t("pos.change")}</Text>
              <Text
                fw={650}
                className="numeric"
                c={change < 0 ? "var(--state-err-text)" : "var(--state-ok-text)"}
              >
                {formatMoney(fromCents(Math.abs(change)))}
              </Text>
            </Group>
          )}

          <Divider label={t("pos.method")} />

          <SimpleGrid cols={2} spacing="var(--space-3)">
            {PAYMENT_METHODS.map((method) => (
              <Button
                key={method.key}
                variant="default"
                size="lg"
                leftSection={<Icon name={method.icon} size="1.1rem" />}
                // Cash cannot settle a ticket it does not cover; a card can.
                disabled={method.key === "pos.pay.cash" && change !== null && change < 0}
                onClick={() => finish(t(method.key))}
              >
                {t(method.key)}
              </Button>
            ))}
          </SimpleGrid>
        </Stack>
      </Modal>
    </Stack>
  );
}
