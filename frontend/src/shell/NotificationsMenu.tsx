/**
 * The bell: stock lots that expire within a week, or already have.
 *
 * Only for people who may see stock; for anyone else it says there is nothing.
 * Low stock and waiting tickets will join once inventory and sales exist.
 */

import { Menu, Text } from "@mantine/core";

import { useStockLots } from "@/api/queries";
import { useAuth } from "@/auth/context";
import { Icon } from "@/components/icons/Icon";
import { useI18n } from "@/i18n/context";
import { formatDay } from "@/lib/format";
import { expiryKey, lotQuantity } from "@/lib/lots";

export function NotificationsMenu() {
  const { t, locale } = useI18n();
  const { can } = useAuth();
  const query = useStockLots({ expiring: true }, can("inventory.view_stock"));
  const lots = query.data?.rows ?? [];
  const total = query.data?.meta.total ?? lots.length;

  return (
    <Menu position="bottom-end" withArrow width={320} shadow="md">
      <Menu.Target>
        <button
          type="button"
          className="iconbtn bell"
          aria-label={total > 0 ? `${t("alerts.open")} (${total})` : t("alerts.open")}
        >
          <Icon name="bell" size="1.25rem" />
          {total > 0 ? (
            <span className="bell-count" aria-hidden="true">
              {total}
            </span>
          ) : null}
        </button>
      </Menu.Target>

      <Menu.Dropdown>
        <Menu.Label>{t("alerts.title")}</Menu.Label>
        {lots.map((lot) => (
          <Menu.Item key={lot.id} component="div">
            <div className={lot.days_left < 0 ? "bell-item err" : "bell-item"}>
              <Icon name={lot.days_left < 0 ? "alert" : "clock"} size="1rem" />
              <Text size="sm">
                <strong>
                  {lot.ingredient_name}
                  {lot.brand_name ? ` · ${lot.brand_name}` : ""}
                </strong>{" "}
                ({lotQuantity(lot)}):{" "}
                {t(expiryKey(lot.days_left), { days: Math.abs(lot.days_left) })},{" "}
                {formatDay(lot.expires_on, locale)}
              </Text>
            </div>
          </Menu.Item>
        ))}
        {query.isError ? <Menu.Label>{t("alerts.failed")}</Menu.Label> : null}
        {query.isError || lots.length > 0 ? null : <Menu.Label>{t("alerts.none")}</Menu.Label>}
      </Menu.Dropdown>
    </Menu>
  );
}
