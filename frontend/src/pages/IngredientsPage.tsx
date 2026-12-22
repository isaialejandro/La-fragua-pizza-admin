/**
 * Ingredients.
 *
 * The container half of the container/presentational split: it owns the query
 * and the page state, and hands rows to a pure table.
 *
 * Two decisions worth naming:
 *
 * - Quantities are rendered as the strings the API sent. They are Decimals on
 *   the server and `string` in the contract, and parsing them to a JS number
 *   would reintroduce exactly the float error the backend took care to avoid.
 *   Formatting lives in `lib/format.ts` and never calls Number().
 * - The page number lives in the URL, not in component state, so a view is
 *   shareable and survives a reload.
 */

import { Badge, Group, Pagination, Stack, Table, Text, Title } from "@mantine/core";

import type { BaseUnit, Ingredient } from "@/api/queries";
import { useIngredients } from "@/api/queries";
import { EmptyState, ErrorState, TableSkeleton } from "@/components/StateMessage";
import { useT } from "@/i18n/context";
import type { MessageKey } from "@/i18n/messages";
import { formatDecimalString, formatMoney } from "@/lib/format";

/** How the three base units read to a human, in whichever language is on. */
const UNIT_LABEL_KEY: Record<BaseUnit, MessageKey> = {
  g: "unit.g",
  ml: "unit.ml",
  each: "unit.each",
};

type IngredientRowsProps = {
  rows: readonly Ingredient[];
};

/** Presentational: no fetching, no page state. Translation only. */
export function IngredientRows({ rows }: IngredientRowsProps) {
  const t = useT();

  return (
    <Table.ScrollContainer minWidth={720}>
      <Table highlightOnHover striped="even" stickyHeader>
        <Table.Thead>
          <Table.Tr>
            <Table.Th>{t("catalog.col.name")}</Table.Th>
            <Table.Th>{t("catalog.col.category")}</Table.Th>
            <Table.Th>{t("catalog.col.baseUnit")}</Table.Th>
            <Table.Th ta="right">{t("catalog.col.par")}</Table.Th>
            <Table.Th ta="right">{t("catalog.col.min")}</Table.Th>
            <Table.Th ta="right">{t("catalog.col.unitCost")}</Table.Th>
          </Table.Tr>
        </Table.Thead>

        <Table.Tbody>
          {rows.map((row) => {
            const hasEnglishName = Boolean(row.name_en) && row.name_en !== row.name;
            const categoryLabel =
              row.category === null || row.category === undefined
                ? t("catalog.noCategory")
                : String(row.category);

            return (
              <Table.Tr key={row.id}>
                <Table.Td>
                  <Stack gap={2}>
                    <Text fw={600} size="sm" lh={1.3}>
                      {row.name}
                    </Text>
                    {hasEnglishName ? (
                      <Text size="xs" c="dimmed">
                        {row.name_en}
                      </Text>
                    ) : null}
                  </Stack>
                </Table.Td>

                <Table.Td>
                  <Text size="sm" c={row.category === null ? "dimmed" : undefined}>
                    {categoryLabel}
                  </Text>
                </Table.Td>

                <Table.Td>
                  <Group gap={6} wrap="nowrap">
                    <Badge variant="light" color="basalt" radius="sm">
                      {row.base_unit}
                    </Badge>
                    <Text size="xs" c="dimmed">
                      {t(UNIT_LABEL_KEY[row.base_unit])}
                    </Text>
                  </Group>
                </Table.Td>

                <Table.Td ta="right">
                  <span className="numeric">{formatDecimalString(row.par_qty_base)}</span>
                </Table.Td>

                <Table.Td ta="right">
                  <span className="numeric">{formatDecimalString(row.min_on_hand_base)}</span>
                </Table.Td>

                <Table.Td ta="right">
                  <span className="numeric">{formatMoney(row.current_unit_cost)}</span>
                </Table.Td>
              </Table.Tr>
            );
          })}
        </Table.Tbody>
      </Table>
    </Table.ScrollContainer>
  );
}

type IngredientsPageProps = {
  page: number;
  onPageChange: (page: number) => void;
};

export function IngredientsPage({ page, onPageChange }: IngredientsPageProps) {
  const t = useT();
  const query = useIngredients({ page });

  const totalPages = query.data?.meta.pages ?? 1;
  const total = query.data?.meta.total;

  return (
    <Stack gap="lg">
      {/* A div, not a <header>: the site banner is the only banner landmark,
          and a second one makes "jump to header" ambiguous. The <h1> already
          carries this block's structure. */}
      <div>
        <Stack gap={4}>
          <Text
            size="xs"
            tt="uppercase"
            c="dimmed"
            style={{ letterSpacing: "var(--tracking-wide)" }}
          >
            {t("catalog.section")}
          </Text>
          <Title order={1} style={{ letterSpacing: "var(--tracking-tight)" }}>
            {t("nav.ingredients")}
          </Title>
          {total !== undefined ? (
            <Text size="sm" c="dimmed">
              {total === 1
                ? t("catalog.count.one")
                : t("catalog.count.other", { count: formatDecimalString(String(total)) })}
            </Text>
          ) : null}
        </Stack>
      </div>

      {query.isLoading ? <TableSkeleton /> : null}

      {query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : null}

      {query.isSuccess && query.data.rows.length === 0 ? (
        <EmptyState title={t("catalog.empty.title")} hint={t("catalog.empty.hint")} />
      ) : null}

      {query.isSuccess && query.data.rows.length > 0 ? (
        <>
          <IngredientRows rows={query.data.rows} />

          {totalPages > 1 ? (
            <Group justify="center" mt="sm">
              <Pagination
                total={totalPages}
                value={page}
                onChange={onPageChange}
                withEdges
                aria-label={t("catalog.pagination")}
              />
            </Group>
          ) : null}
        </>
      ) : null}
    </Stack>
  );
}
