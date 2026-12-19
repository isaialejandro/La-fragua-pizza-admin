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
import { usePageParam } from "@/hooks/useSearchParam";
import { formatDecimalString, formatMoney } from "@/lib/format";

/** How the three base units read to a human. */
const UNIT_LABEL: Record<BaseUnit, string> = {
  g: "gramos",
  ml: "mililitros",
  each: "piezas",
};

type IngredientRowsProps = {
  rows: readonly Ingredient[];
};

/** Presentational: no hooks, no fetching, no surprises. */
export function IngredientRows({ rows }: IngredientRowsProps) {
  return (
    <Table.ScrollContainer minWidth={720}>
      <Table highlightOnHover striped="even" stickyHeader>
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Ingrediente</Table.Th>
            <Table.Th>Categoría</Table.Th>
            <Table.Th>Unidad base</Table.Th>
            <Table.Th ta="right">Nivel objetivo</Table.Th>
            <Table.Th ta="right">Mínimo</Table.Th>
            <Table.Th ta="right">Costo / unidad</Table.Th>
          </Table.Tr>
        </Table.Thead>

        <Table.Tbody>
          {rows.map((row) => {
            const hasEnglishName = Boolean(row.name_en) && row.name_en !== row.name;
            const categoryLabel =
              row.category === null || row.category === undefined
                ? "Sin categoría"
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
                      {UNIT_LABEL[row.base_unit]}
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
            Catálogo
          </Text>
          <Title order={1} style={{ letterSpacing: "var(--tracking-tight)" }}>
            Ingredientes
          </Title>
          {total !== undefined ? (
            <Text size="sm" c="dimmed">
              {total === 1 ? "1 ingrediente" : `${formatDecimalString(String(total))} ingredientes`}
            </Text>
          ) : null}
        </Stack>
      </div>

      {query.isLoading ? <TableSkeleton /> : null}

      {query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : null}

      {query.isSuccess && query.data.rows.length === 0 ? (
        <EmptyState
          title="Todavía no hay ingredientes"
          hint="Agrega el primero desde el panel de administración. Una vez registrado, podrás darle unidad base, densidad y niveles objetivo."
        />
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
                aria-label="Paginación de ingredientes"
              />
            </Group>
          ) : null}
        </>
      ) : null}
    </Stack>
  );
}

/**
 * The route-level wrapper.
 *
 * The page keeps taking `page`/`onPageChange` as props so it stays testable
 * without a router; this binds them to the URL. When the list framework
 * arrives the parameter moves to the router's typed search params and this
 * wrapper is where that change lands.
 */
export function IngredientsRoutePage() {
  const [page, setPage] = usePageParam();
  return <IngredientsPage page={page} onPageChange={setPage} />;
}
