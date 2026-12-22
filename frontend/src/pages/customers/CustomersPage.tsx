/**
 * Customers: who comes back.
 *
 * A searchable table. The search filters in the browser because these rows are
 * a fixture -- when there is an endpoint it moves to the server and into the
 * URL, like the catalogue's.
 *
 * **Preview.** Placeholder customers; nothing here can be edited, and no real
 * personal data is involved.
 */

import { Group, Stack, Table, Text } from "@mantine/core";
import { useState } from "react";

import { PageHeader } from "@/components/PageHeader";
import { SearchInput } from "@/components/SearchInput";
import { StatusBadge } from "@/components/StatusBadge";
import type { Tone } from "@/components/tone";
import { useI18n } from "@/i18n/context";
import type { MessageKey } from "@/i18n/messages";
import { formatMoney } from "@/lib/format";
import { CUSTOMERS, type Customer } from "@/mock/shop";

const TIER_LABEL: Record<Customer["tier"], MessageKey> = {
  regular: "customers.regular",
  frequent: "customers.frequent",
  vip: "customers.vip",
};

const TIER_TONE: Record<Customer["tier"], Tone> = {
  regular: "neutral",
  frequent: "warn",
  vip: "ok",
};

export function CustomersPage() {
  const { t } = useI18n();
  const [search, setSearch] = useState("");

  const term = search.trim().toLowerCase();
  const rows =
    term === ""
      ? CUSTOMERS
      : CUSTOMERS.filter(
          (customer) => customer.name.toLowerCase().includes(term) || customer.phone.includes(term),
        );

  return (
    <Stack gap="var(--space-6)">
      <PageHeader
        title={t("nav.customers")}
        eyebrow={t("nav.section.insight")}
        caption={t("customers.caption")}
        preview
      />

      <Group align="flex-end">
        <SearchInput
          value={search}
          placeholder={t("customers.searchPlaceholder")}
          onChange={setSearch}
        />
      </Group>

      <Table.ScrollContainer minWidth={700}>
        <Table highlightOnHover striped="even">
          <Table.Thead>
            <Table.Tr>
              <Table.Th>{t("customers.name")}</Table.Th>
              <Table.Th>{t("customers.phone")}</Table.Th>
              <Table.Th>{t("customers.tier")}</Table.Th>
              <Table.Th ta="right">{t("customers.visits")}</Table.Th>
              <Table.Th ta="right">{t("customers.spent")}</Table.Th>
              <Table.Th>{t("customers.lastVisit")}</Table.Th>
            </Table.Tr>
          </Table.Thead>

          <Table.Tbody>
            {rows.map((customer) => (
              <Table.Tr key={customer.id}>
                <Table.Td>
                  <Text size="sm" fw={600}>
                    {customer.name}
                  </Text>
                </Table.Td>
                <Table.Td>
                  <span className="numeric">{customer.phone}</span>
                </Table.Td>
                <Table.Td>
                  <StatusBadge tone={TIER_TONE[customer.tier]}>
                    {t(TIER_LABEL[customer.tier])}
                  </StatusBadge>
                </Table.Td>
                <Table.Td ta="right">
                  <span className="numeric">{customer.visits}</span>
                </Table.Td>
                <Table.Td ta="right">
                  <span className="numeric">{formatMoney(customer.spent)}</span>
                </Table.Td>
                <Table.Td>
                  <span className="numeric">{customer.lastVisit}</span>
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>

      {rows.length === 0 ? (
        <Text size="sm" c="dimmed">
          {t("customers.noMatch")}
        </Text>
      ) : null}
    </Stack>
  );
}
