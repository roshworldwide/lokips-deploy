import { useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearch } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getApi } from "@/api/client";
import { errorText } from "@/api/errors";
import type { Automation, Condition, DeepLink, DelayUnit, Frequency } from "@/api/types";
import { TrendChart } from "@/components/charts";
import { MessageFields, useCopyOk } from "@/components/message-fields";
import { Button, Card, Dialog, EmptyState, ErrorState, inputClass, SkeletonStack } from "@/components/kit";
import { DEEP_LINKS, FREQUENCY_OPTIONS, deepLinkLabel, frequencyLabel, opLabel } from "@/lib/labels";
import { formatNumber } from "@/lib/format";
import { toAnalyticsQuery } from "@/lib/filters";

export function NewAutomationPage() {
  const navigate = useNavigate();
  const search = useSearch({ from: "/_app" });
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="grid gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        setBusy(true);
        setError("");
        void getApi()
          .createAutomation({ name })
          .then((automation) => navigate({ to: "/notifications/automations/$id/edit", params: { id: automation.id }, search }))
          .catch((err: unknown) => setError(errorText(err)))
          .finally(() => setBusy(false));
      }}
    >
      <Link to="/notifications" search={{ ...search, tab: "automations" }} className="text-sm font-medium text-primary">
        Back
      </Link>
      <label className="text-sm font-medium" htmlFor="auto-name">
        Name
        <input id="auto-name" className={`${inputClass} mt-1`} value={name} onChange={(event) => setName(event.target.value)} required />
      </label>
      {error ? <p className="text-sm text-down">{error}</p> : null}
      <Button type="submit" disabled={busy || !name.trim()}>
        Continue
      </Button>
    </form>
  );
}

export function AutomationDetailPage() {
  const { id } = useParams({ from: "/_app/notifications/automations/$id/" });
  const search = useSearch({ from: "/_app" });
  const query = toAnalyticsQuery(search);
  const queryClient = useQueryClient();
  const automation = useQuery({ queryKey: ["automation", id], queryFn: () => getApi().automation(id) });
  const stats = useQuery({
    queryKey: ["automation", id, "stats", query.from, query.to],
    queryFn: () => getApi().automationStats(id, { from: query.from, to: query.to }),
  });
  const events = useQuery({ queryKey: ["events"], queryFn: () => getApi().automationEvents() });
  const [confirm, setConfirm] = useState(false);
  const toggle = useMutation({
    mutationFn: (enabled: boolean) => getApi().toggleAutomation(id, { enabled }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["automation", id] }),
  });
  if (automation.isPending) return <SkeletonStack />;
  if (automation.isError) return <ErrorState message={errorText(automation.error)} onRetry={() => void automation.refetch()} />;
  const goalLabel = events.data?.items.find((item) => item.key === automation.data.goal?.event)?.label;
  const steps = stats.data
    ? [
        ["Triggered", stats.data.triggered],
        ["Cancelled", stats.data.cancelled],
        ["Held back", stats.data.heldBack],
        ["Sent", stats.data.sent],
        ["Opened", stats.data.opened],
        ["Goal reached", stats.data.goalReached],
      ]
    : [];
  return (
    <div className="grid gap-4">
      <Link to="/notifications" search={{ ...search, tab: "automations" }} className="text-sm font-medium text-primary">
        Back
      </Link>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">{automation.data.name}</h2>
          <p className="text-sm text-muted">{automation.data.enabled ? "On" : "Off"}</p>
        </div>
        <Button variant="outline" onClick={() => (automation.data.enabled ? setConfirm(true) : toggle.mutate(true))}>
          {automation.data.enabled ? "Switch off" : "Turn on"}
        </Button>
      </div>
      <Card className="grid gap-1 text-sm">
        <p>Opens {deepLinkLabel(automation.data.deepLink)}</p>
        <p>{frequencyLabel(automation.data.frequency)}</p>
        <p>{goalLabel ? `Goal: ${goalLabel} within ${automation.data.goal?.withinHours} hours` : "No goal"}</p>
        <Link to="/notifications/automations/$id/edit" params={{ id }} search={search} className="mt-2 font-medium text-primary">
          Edit
        </Link>
      </Card>
      <Card>
        <h3 className="mb-3 text-sm font-semibold">Funnel</h3>
        {stats.isPending ? (
          <SkeletonStack />
        ) : stats.isError ? (
          <ErrorState message={errorText(stats.error)} onRetry={() => void stats.refetch()} />
        ) : stats.data.triggered === 0 ? (
          <EmptyState text="No one entered this automation in the selected range." />
        ) : (
          <ul className="grid gap-2">
            {steps.map(([label, count]) => (
              <li key={String(label)} className="flex justify-between text-sm">
                <span>{label}</span>
                <span className="num font-semibold">{formatNumber(Number(count))}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card>
        <h3 className="mb-3 text-sm font-semibold">Sent and opened</h3>
        {stats.data && stats.data.daily.length ? (
          <TrendChart
            data={stats.data.daily.map((day) => ({ t: day.t, sent: day.sent, opened: day.opened }))}
            lines={[
              { key: "sent", name: "Sent", color: "var(--color-primary)" },
              { key: "opened", name: "Opened", color: "var(--color-ink)" },
            ]}
          />
        ) : null}
      </Card>
      <Dialog open={confirm} title="Switch off this automation?" onClose={() => setConfirm(false)}>
        <p className="text-sm text-muted">People already waiting will not be notified.</p>
        <div className="mt-4 flex gap-2">
          <Button variant="outline" onClick={() => setConfirm(false)}>
            Cancel
          </Button>
          <Button
            variant="danger"
            onClick={() => {
              toggle.mutate(false);
              setConfirm(false);
            }}
          >
            Switch off
          </Button>
        </div>
      </Dialog>
    </div>
  );
}

export function AutomationEditPage() {
  const { id } = useParams({ from: "/_app/notifications/automations/$id/edit" });
  const search = useSearch({ from: "/_app" });
  const navigate = useNavigate();
  const automation = useQuery({ queryKey: ["automation", id], queryFn: () => getApi().automation(id) });
  const events = useQuery({ queryKey: ["events"], queryFn: () => getApi().automationEvents() });
  const attributes = useQuery({ queryKey: ["attributes"], queryFn: () => getApi().automationAttributes() });
  const rules = useQuery({ queryKey: ["rules"], queryFn: () => getApi().notificationRules() });
  const [draft, setDraft] = useState<Automation | null>(null);
  const [confirmOn, setConfirmOn] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    if (automation.data && !draft) setDraft(structuredClone(automation.data));
  }, [automation.data, draft]);
  const copyOk = useCopyOk(draft?.title ?? "", draft?.body ?? "", rules.data);
  const delayIssue = draft ? delayError(draft.delay.value, draft.delay.unit) : "Enter a wait time.";
  const ready = Boolean(draft?.triggerEvent) && copyOk && !delayIssue;

  async function save(enabled: boolean) {
    if (!draft) return;
    setError("");
    try {
      await getApi().updateAutomation(id, { ...draft, enabled });
      setMessage(enabled ? "Automation is on." : "Saved as draft.");
      await navigate({ to: "/notifications/automations/$id", params: { id }, search });
    } catch (err) {
      setError(errorText(err));
    }
  }

  if (automation.isPending || events.isPending || attributes.isPending || rules.isPending || !draft) return <SkeletonStack />;
  if (automation.isError) return <ErrorState message={errorText(automation.error)} onRetry={() => void automation.refetch()} />;
  const eventItems = events.data?.items ?? [];
  const attributeItems = attributes.data?.items ?? [];

  return (
    <div className="grid gap-4">
      <Link to="/notifications/automations/$id" params={{ id }} search={search} className="text-sm font-medium text-primary">
        Back to automation
      </Link>
      <h2 className="text-lg font-semibold">{draft.name}</h2>
      <Card className="grid gap-3">
        <h3 className="text-sm font-semibold">1. When</h3>
        <label className="text-sm" htmlFor="trigger">
          Trigger
          <select
            id="trigger"
            className={`${inputClass} mt-1`}
            value={draft.triggerEvent}
            onChange={(event) => setDraft({ ...draft, triggerEvent: event.target.value })}
          >
            <option value="">Choose an event</option>
            {eventItems.map((item) => (
              <option key={item.key} value={item.key}>
                {item.label}
              </option>
            ))}
          </select>
          <p className="mt-1 text-xs text-muted">{triggerHelp(eventItems.find((item) => item.key === draft.triggerEvent)?.description)}</p>
        </label>
      </Card>
      <Card className="grid gap-3">
        <h3 className="text-sm font-semibold">2. Only if (optional)</h3>
        {draft.conditions.map((condition, index) => (
          <ConditionRow
            key={`${condition.attribute}-${index}`}
            condition={condition}
            attributes={attributeItems}
            onChange={(next) => {
              const conditions = draft.conditions.slice();
              conditions[index] = next;
              setDraft({ ...draft, conditions });
            }}
            onRemove={() => setDraft({ ...draft, conditions: draft.conditions.filter((_, item) => item !== index) })}
          />
        ))}
        <Button
          variant="outline"
          onClick={() =>
            setDraft({
              ...draft,
              conditions: [...draft.conditions, { attribute: attributeItems[0]?.key ?? "", op: "is", value: false }],
            })
          }
        >
          Add condition
        </Button>
        <p className="text-xs text-muted">Conditions are checked again just before sending.</p>
      </Card>
      <Card className="grid gap-3">
        <h3 className="text-sm font-semibold">3. Wait</h3>
        <div className="grid grid-cols-2 gap-2">
          <input
            className={`${inputClass} num`}
            type="number"
            min={1}
            aria-label="Wait amount"
            value={draft.delay.value}
            onChange={(event) => setDraft({ ...draft, delay: { ...draft.delay, value: Number(event.target.value) } })}
          />
          <select
            className={inputClass}
            aria-label="Wait unit"
            value={draft.delay.unit}
            onChange={(event) => setDraft({ ...draft, delay: { ...draft.delay, unit: event.target.value as DelayUnit } })}
          >
            <option value="minutes">minutes</option>
            <option value="hours">hours</option>
            <option value="days">days</option>
          </select>
        </div>
        {delayIssue ? <p className="text-xs text-down">{delayIssue}</p> : null}
      </Card>
      <Card className="grid gap-3">
        <h3 className="text-sm font-semibold">4. Cancel if (optional)</h3>
        <select
          className={inputClass}
          aria-label="Cancel if"
          value={draft.cancelIfEvent ?? ""}
          onChange={(event) => setDraft({ ...draft, cancelIfEvent: event.target.value || null })}
        >
          <option value="">Do not cancel</option>
          {eventItems.map((item) => (
            <option key={item.key} value={item.key}>
              {item.label}
            </option>
          ))}
        </select>
      </Card>
      <Card className="grid gap-3">
        <h3 className="text-sm font-semibold">5. Message</h3>
        <MessageFields
          title={draft.title}
          body={draft.body}
          rules={rules.data!}
          variables={[]}
          sampleValues={{}}
          onTitle={(title) => setDraft({ ...draft, title })}
          onBody={(body) => setDraft({ ...draft, body })}
        />
        <label className="text-sm font-medium">
          Opens
          <select
            className={`${inputClass} mt-1`}
            value={draft.deepLink}
            onChange={(event) => setDraft({ ...draft, deepLink: event.target.value as DeepLink })}
          >
            {DEEP_LINKS.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
      </Card>
      <Card className="grid gap-3">
        <h3 className="text-sm font-semibold">6. How often</h3>
        <select
          className={inputClass}
          aria-label="How often"
          value={draft.frequency}
          onChange={(event) => setDraft({ ...draft, frequency: event.target.value as Frequency })}
        >
          {FREQUENCY_OPTIONS.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </select>
        <p className="text-xs text-muted">
          Counts as a nudge: at most 2 nudges a day, within each user's limit of {rules.data?.dailyCap ?? 5}. Quiet hours apply.
        </p>
      </Card>
      <Card className="grid gap-3">
        <h3 className="text-sm font-semibold">7. Goal (optional)</h3>
        <select
          className={inputClass}
          aria-label="Goal event"
          value={draft.goal?.event ?? ""}
          onChange={(event) =>
            setDraft({
              ...draft,
              goal: event.target.value ? { event: event.target.value, withinHours: draft.goal?.withinHours ?? 24 } : null,
            })
          }
        >
          <option value="">No goal</option>
          {eventItems.map((item) => (
            <option key={item.key} value={item.key}>
              {item.label}
            </option>
          ))}
        </select>
        {draft.goal ? (
          <label className="text-sm">
            Within hours
            <input
              className={`${inputClass} num mt-1`}
              type="number"
              min={1}
              value={draft.goal.withinHours}
              onChange={(event) =>
                setDraft({ ...draft, goal: { event: draft.goal?.event ?? "", withinHours: Number(event.target.value) } })
              }
            />
          </label>
        ) : null}
      </Card>
      <Card className="grid gap-3">
        <h3 className="text-sm font-semibold">8. Test</h3>
        <TestButton id={id} />
        {error ? <p className="text-sm text-down">{error}</p> : null}
        {message ? <p className="text-sm text-up">{message}</p> : null}
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={!ready} onClick={() => void save(false)}>
            Save as draft
          </Button>
          <Button disabled={!ready} onClick={() => setConfirmOn(true)}>
            Turn on
          </Button>
        </div>
      </Card>
      <Dialog open={confirmOn} title="Turn on this automation?" onClose={() => setConfirmOn(false)}>
        <p className="text-sm text-muted">It will start waiting on the trigger you chose.</p>
        <div className="mt-4 flex gap-2">
          <Button variant="outline" onClick={() => setConfirmOn(false)}>
            Cancel
          </Button>
          <Button
            onClick={() => {
              setConfirmOn(false);
              void save(true);
            }}
          >
            Turn on
          </Button>
        </div>
      </Dialog>
    </div>
  );
}

function triggerHelp(description: string | undefined): string {
  const text = description?.trim();
  if (!text) return "Pick the moment that starts the wait.";
  const sentence = text.charAt(0).toUpperCase() + text.slice(1);
  return /[.!?]$/.test(sentence) ? sentence : `${sentence}.`;
}

function TestButton({ id }: { id: string }) {
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <div>
      <Button
        variant="outline"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          setError("");
          void getApi()
            .testAutomation(id)
            .then(() => setNote("Sent to your phone."))
            .catch((err: unknown) => setError(errorText(err)))
            .finally(() => setBusy(false));
        }}
      >
        Send test to my phone
      </Button>
      {note ? <p className="mt-2 text-sm text-up">{note}</p> : null}
      {error ? <p className="mt-2 text-sm text-down">{error}</p> : null}
    </div>
  );
}

function ConditionRow({
  condition,
  attributes,
  onChange,
  onRemove,
}: {
  condition: Condition;
  attributes: { key: string; label: string; type: "boolean" | "number" | "enum"; options?: string[] }[];
  onChange: (next: Condition) => void;
  onRemove: () => void;
}) {
  const attribute = attributes.find((item) => item.key === condition.attribute) ?? attributes[0];
  return (
    <div className="grid gap-2 rounded-xl border border-line p-3">
      <select
        className={inputClass}
        aria-label="Attribute"
        value={condition.attribute}
        onChange={(event) => {
          const next = attributes.find((item) => item.key === event.target.value);
          onChange({
            attribute: event.target.value,
            op: next?.type === "number" ? "gte" : "is",
            value: next?.type === "boolean" ? false : next?.type === "number" ? 1 : (next?.options?.[0] ?? ""),
          });
        }}
      >
        {attributes.map((item) => (
          <option key={item.key} value={item.key}>
            {item.label}
          </option>
        ))}
      </select>
      <select
        className={inputClass}
        aria-label="Operator"
        value={condition.op}
        onChange={(event) => onChange({ ...condition, op: event.target.value as Condition["op"] })}
      >
        {(attribute?.type === "number" ? (["gte", "lte"] as const) : (["is", "is_not"] as const)).map((op) => (
          <option key={op} value={op}>
            {opLabel(op)}
          </option>
        ))}
      </select>
      {attribute?.type === "boolean" ? (
        <select
          className={inputClass}
          aria-label="Value"
          value={String(condition.value)}
          onChange={(event) => onChange({ ...condition, value: event.target.value === "true" })}
        >
          <option value="true">Yes</option>
          <option value="false">No</option>
        </select>
      ) : attribute?.type === "enum" ? (
        <select
          className={inputClass}
          aria-label="Value"
          value={String(condition.value)}
          onChange={(event) => onChange({ ...condition, value: event.target.value })}
        >
          {(attribute.options ?? []).map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      ) : (
        <input
          className={`${inputClass} num`}
          type="number"
          aria-label="Value"
          value={Number(condition.value)}
          onChange={(event) => onChange({ ...condition, value: Number(event.target.value) })}
        />
      )}
      <Button variant="ghost" onClick={onRemove}>
        Remove
      </Button>
    </div>
  );
}

function delayError(value: number, unit: DelayUnit): string | null {
  if (!Number.isFinite(value) || value <= 0) return "Enter a wait time.";
  const minutes = unit === "minutes" ? value : unit === "hours" ? value * 60 : value * 24 * 60;
  if (minutes < 5) return "Wait must be at least 5 minutes.";
  if (minutes > 7 * 24 * 60) return "Wait must be at most 7 days.";
  return null;
}
