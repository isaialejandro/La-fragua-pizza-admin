/**
 * The kitchen display: three columns, oldest ticket first.
 *
 * Laid out from the approved template (docs/design/mockups/cocina.html). Read
 * across a hot room from two metres away: big ticket numbers, a visible age on
 * every card, and late tickets outlined and worded, never tinted alone.
 *
 * The late threshold is set in the kitchen settings dialog, checked with the
 * shared rules (whole number, 5 to 60) before it is used.
 *
 * **Preview.** Placeholder tickets; the stage buttons do not move anything.
 */

import { useState } from "react";

import { PageHeader } from "@/components/PageHeader";
import { SmokeDialog } from "@/components/SmokeDialog";
import { StatusBadge } from "@/components/StatusBadge";
import { useI18n } from "@/i18n/context";
import type { MessageKey } from "@/i18n/messages";
import { integer, range } from "@/lib/validate";
import { KITCHEN, type KitchenTicket } from "@/mock/shop";

/** A pizzeria's ticket is late past fifteen minutes on the rail, by default. */
const DEFAULT_LATE_MINUTES = 15;
const MIN_LATE = 5;
const MAX_LATE = 60;

const STAGES: readonly {
  key: KitchenTicket["stage"];
  label: MessageKey;
  tone: "neutral" | "warn" | "ok";
}[] = [
  { key: "queued", label: "kitchen.queued", tone: "neutral" },
  { key: "firing", label: "kitchen.firing", tone: "warn" },
  { key: "ready", label: "kitchen.ready", tone: "ok" },
];

function TicketCard({ ticket, lateMinutes }: { ticket: KitchenTicket; lateMinutes: number }) {
  const { t } = useI18n();
  const late = ticket.age >= lateMinutes;
  const where =
    ticket.table === null
      ? t(`order.channel.${ticket.channel}` as MessageKey)
      : t("order.table", { number: String(ticket.table) });

  return (
    <article className={`ticket-card${late ? " late" : ""}`} aria-label={ticket.id}>
      <div className="top">
        <span className="id">{ticket.id}</span>
        {late ? <StatusBadge tone="err">{t("kitchen.late")}</StatusBadge> : null}
      </div>
      <div className="meta">
        <span>{where}</span> · <span>{t("order.minutes", { n: String(ticket.age) })}</span>
      </div>
      <ul>
        {ticket.lines.map((line) => (
          <li key={line.name}>
            <span>
              {line.quantity} × {line.name}
            </span>
            {line.note ? <em>{line.note}</em> : null}
          </li>
        ))}
      </ul>
      {late ? (
        <div className="late-msg">{t("kitchen.lateAfter", { n: String(lateMinutes) })}</div>
      ) : null}
      <div className="bar" aria-hidden="true">
        <i style={{ width: `${Math.min(100, (ticket.age / lateMinutes) * 100)}%` }} />
      </div>
      <div className="actions">
        <button type="button" className="btn sm" disabled>
          {ticket.stage === "ready" ? t("kitchen.handOver") : t("kitchen.advance")}
        </button>
      </div>
    </article>
  );
}

export function KitchenPage() {
  const { t } = useI18n();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [lateMinutes, setLateMinutes] = useState(DEFAULT_LATE_MINUTES);
  const [draft, setDraft] = useState(String(DEFAULT_LATE_MINUTES));

  // Shared rules: a whole number inside the range, or the setting is refused.
  const draftError = integer(draft) ?? range(draft, MIN_LATE, MAX_LATE);

  return (
    <div className="content-stack">
      <PageHeader
        title={t("nav.kitchen")}
        eyebrow={t("nav.section.operate")}
        caption={t("kitchen.caption")}
        preview
        actions={
          <button type="button" className="btn" onClick={() => setSettingsOpen(true)}>
            {t("kitchen.settings")}
          </button>
        }
      />

      <div className="kanban">
        {STAGES.map((stage) => {
          // Oldest first: the rail is a queue, not a list.
          const tickets = KITCHEN.filter((ticket) => ticket.stage === stage.key).sort(
            (a, b) => b.age - a.age,
          );
          return (
            <section className="col" aria-labelledby={`stage-${stage.key}`} key={stage.key}>
              <div className="col-head">
                <h2 id={`stage-${stage.key}`}>{t(stage.label)}</h2>
                <span className="num">{tickets.length}</span>
              </div>
              {tickets.length === 0 ? (
                <div className="empty">{t("kitchen.emptyStage")}</div>
              ) : (
                tickets.map((ticket) => (
                  <TicketCard key={ticket.id} ticket={ticket} lateMinutes={lateMinutes} />
                ))
              )}
            </section>
          );
        })}
      </div>

      <SmokeDialog
        open={settingsOpen}
        onClose={() => {
          setDraft(String(lateMinutes));
          setSettingsOpen(false);
        }}
        title={t("kitchen.settings")}
        subtitle={t("kitchen.settingsNote")}
        footer={
          <>
            <button type="button" className="btn" data-close onClick={() => setSettingsOpen(false)}>
              {t("action.cancel")}
            </button>
            <button
              type="button"
              className="btn primary"
              disabled={draftError !== null}
              onClick={() => {
                setLateMinutes(Number(draft));
                setSettingsOpen(false);
              }}
            >
              {t("kitchen.saveSettings")}
            </button>
          </>
        }
      >
        <div className="field" data-invalid={draftError !== null}>
          <label htmlFor="late-minutes">{t("kitchen.lateThreshold")}</label>
          <input
            id="late-minutes"
            inputMode="numeric"
            value={draft}
            aria-invalid={draftError !== null}
            aria-describedby="late-minutes-help"
            onChange={(event) => setDraft(event.currentTarget.value)}
          />
          <span id="late-minutes-help" className={draftError ? "err" : "hint"}>
            {draftError ? t("validate.range") : t("kitchen.lateHint")}
          </span>
        </div>
      </SmokeDialog>
    </div>
  );
}
