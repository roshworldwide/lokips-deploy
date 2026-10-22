import { useState } from "react";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getApi } from "@/api/client";
import { errorText } from "@/api/errors";
import type { NotificationRules, TemplateSummary } from "@/api/types";
import { Button, Card, Dialog, EmptyState, ErrorState, inputClass, SkeletonStack, Switch } from "@/components/kit";
import { CAMPAIGN_STATUS_LABEL, CATEGORY_LABEL, TEMPLATE_AREAS, templateArea } from "@/lib/labels";
import { formatDateTimeIST, formatNumber, formatPercent } from "@/lib/format";
import type { AppSearch, NotifTab } from "@/lib/filters";
import { cn } from "@/lib/cn";

const TABS: { id: NotifTab; label: string }[] = [
  { id: "templates", label: "Templates" },
  { id: "automations", label: "Automations" },
  { id: "campaigns", label: "Campaigns" },
  { id: "ab", label: "A/B tests" },
  { id: "rules", label: "Rules" },
];

export function NotificationsPage() {
  const search = useSearch({ from: "/_app" });
  const navigate = useNavigate();
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap gap-2">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            aria-pressed={search.tab === tab.id}
            className={cn(
              "min-h-11 whitespace-nowrap rounded-full border px-3 text-xs sm:text-sm",
              search.tab === tab.id ? "border-primary bg-primary text-primary-ink" : "border-line bg-card",
            )}
            onClick={() =>
              void navigate({
                to: "/notifications",
                search: (prev) => ({ ...(prev as AppSearch), tab: tab.id }),
              })
            }
          >
            {tab.label}
          </button>
        ))}
      </div>
      {search.tab === "templates" ? <Templates /> : null}
      {search.tab === "automations" ? <Automations /> : null}
      {search.tab === "campaigns" ? <Campaigns /> : null}
      {search.tab === "ab" ? <AbTests /> : null}
      {search.tab === "rules" ? <Rules /> : null}
    </div>
  );
}

function Templates() {
  const search = useSearch({ from: "/_app" });
  const queryClient = useQueryClient();
  const list = useQuery({ queryKey: ["templates"], queryFn: () => getApi().templates() });
  const [confirm, setConfirm] = useState<TemplateSummary | null>(null);
  const [area, setArea] = useState<(typeof TEMPLATE_AREAS)[number]["id"]>("all");
  const [toggleError, setToggleError] = useState("");
  const toggle = useMutation({
    mutationFn: (item: TemplateSummary) => getApi().toggleTemplate(item.key, { enabled: !item.enabled }),
    onMutate: () => setToggleError(""),
    onError: (err) => setToggleError(errorText(err)),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["templates"] }),
  });
  if (list.isPending) return <SkeletonStack />;
  if (list.isError) return <ErrorState message={errorText(list.error)} onRetry={() => void list.refetch()} />;
  if (!list.data.items.length) return <EmptyState text="No templates yet." />;
  const items = list.data.items.filter((item) => area === "all" || templateArea(item.key, item.area) === area);
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap gap-2">
        {TEMPLATE_AREAS.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={area === item.id}
            className={cn(
              "min-h-11 rounded-full border px-3 text-xs",
              area === item.id ? "border-primary bg-primary text-primary-ink" : "border-line bg-card",
            )}
            onClick={() => setArea(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>
      {toggleError ? <p className="text-sm text-down">{toggleError}</p> : null}
      {items.length === 0 ? <EmptyState text="No templates in this area." /> : null}
      {items.map((item) => (
        <Card key={item.key} className="grid gap-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <Link to="/notifications/templates/$key" params={{ key: item.key }} search={search} className="font-semibold">
                {item.name}
              </Link>
              <div className="num text-xs text-muted">{item.key}</div>
            </div>
            <Switch
              checked={item.enabled}
              label={`${item.enabled ? "Switch off" : "Switch on"} ${item.name}`}
              disabled={toggle.isPending}
              onChange={() => {
                if (item.enabled) setConfirm(item);
                else toggle.mutate(item);
              }}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded-full bg-primary-soft px-2 py-1 font-medium text-primary">{CATEGORY_LABEL[item.category]}</span>
            <span className="num text-muted">{formatNumber(item.sends7d)} sends in 7 days</span>
            <span className="num text-muted">{formatPercent(item.openRate7d)} open rate</span>
          </div>
        </Card>
      ))}
      <Dialog open={Boolean(confirm)} title="Switch off this template?" onClose={() => setConfirm(null)}>
        <p className="text-sm text-muted">
          {confirm ? `${confirm.name} will stop sending until you switch it on again.` : ""}
        </p>
        <div className="mt-4 flex gap-2">
          <Button variant="outline" onClick={() => setConfirm(null)}>
            Cancel
          </Button>
          <Button
            variant="danger"
            onClick={() => {
              if (confirm) toggle.mutate(confirm);
              setConfirm(null);
            }}
          >
            Switch off
          </Button>
        </div>
      </Dialog>
    </div>
  );
}

function Automations() {
  const search = useSearch({ from: "/_app" });
  const queryClient = useQueryClient();
  const list = useQuery({ queryKey: ["automations"], queryFn: () => getApi().automations() });
  const [pendingOff, setPendingOff] = useState<string | null>(null);
  const toggle = useMutation({
    mutationFn: (input: { id: string; enabled: boolean }) => getApi().toggleAutomation(input.id, { enabled: input.enabled }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["automations"] }),
  });
  if (list.isPending) return <SkeletonStack />;
  if (list.isError) return <ErrorState message={errorText(list.error)} onRetry={() => void list.refetch()} />;
  if (!list.data.items.length) return <EmptyState text="No automations yet." />;
  return (
    <div className="grid gap-3">
      <Link to="/notifications/automations/new" search={search} className="inline-flex min-h-11 items-center justify-center rounded-xl bg-primary px-4 text-sm font-semibold text-primary-ink">
        New automation
      </Link>
      {list.data.items.map((item) => (
        <Card key={item.id} className="grid gap-2">
          <div className="flex items-start justify-between gap-3">
            <div>
              <Link to="/notifications/automations/$id" params={{ id: item.id }} search={search} className="font-semibold">
                {item.name}
              </Link>
              <div className="text-sm text-muted">{item.triggerLabel}</div>
            </div>
            <Switch
              checked={item.enabled}
              label={`${item.enabled ? "Switch off" : "Switch on"} ${item.name}`}
              onChange={(enabled) => {
                if (!enabled) setPendingOff(item.id);
                else toggle.mutate({ id: item.id, enabled: true });
              }}
            />
          </div>
          <div className="num flex flex-wrap gap-3 text-xs text-muted">
            <span>{formatNumber(item.triggered7d)} triggered</span>
            <span>{formatNumber(item.sent7d)} sent</span>
            <span>{formatPercent(item.openRate7d)} open</span>
            <span>{formatPercent(item.goalRate7d)} goal</span>
          </div>
        </Card>
      ))}
      <Dialog open={Boolean(pendingOff)} title="Switch off this automation?" onClose={() => setPendingOff(null)}>
        <p className="text-sm text-muted">People already waiting will not be notified.</p>
        <div className="mt-4 flex gap-2">
          <Button variant="outline" onClick={() => setPendingOff(null)}>
            Cancel
          </Button>
          <Button
            variant="danger"
            onClick={() => {
              if (pendingOff) toggle.mutate({ id: pendingOff, enabled: false });
              setPendingOff(null);
            }}
          >
            Switch off
          </Button>
        </div>
      </Dialog>
    </div>
  );
}

function Campaigns() {
  const search = useSearch({ from: "/_app" });
  const list = useQuery({ queryKey: ["campaigns"], queryFn: () => getApi().campaigns() });
  if (list.isPending) return <SkeletonStack />;
  if (list.isError) return <ErrorState message={errorText(list.error)} onRetry={() => void list.refetch()} />;
  return (
    <div className="grid gap-3">
      <Link to="/notifications/campaigns/new" search={search} className="inline-flex min-h-11 items-center justify-center rounded-xl bg-primary px-4 text-sm font-semibold text-primary-ink">
        New campaign
      </Link>
      {list.data.items.length === 0 ? <EmptyState text="No campaigns yet." /> : null}
      {list.data.items.map((item) => (
        <Link key={item.id} to="/notifications/campaigns/$id" params={{ id: item.id }} search={search} className="rounded-xl border border-line bg-card p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold">{item.name}</span>
            <span className="rounded-full border border-line px-2 py-1 text-xs font-medium">{CAMPAIGN_STATUS_LABEL[item.status]}</span>
          </div>
          <div className="num mt-2 text-xs text-muted">
            {item.audience === null ? "Audience not set" : `${formatNumber(item.audience)} people`}
            {item.sendAt ? ` · ${formatDateTimeIST(item.sendAt)}` : ""}
            {item.openRate !== null ? ` · ${formatPercent(item.openRate)} open` : ""}
          </div>
        </Link>
      ))}
    </div>
  );
}

function AbTests() {
  const list = useQuery({ queryKey: ["ab"], queryFn: () => getApi().abTests() });
  const templates = useQuery({ queryKey: ["templates"], queryFn: () => getApi().templates() });
  if (list.isPending || templates.isPending) return <SkeletonStack />;
  if (list.isError) return <ErrorState message={errorText(list.error)} onRetry={() => void list.refetch()} />;
  if (!list.data.items.length) return <EmptyState text="No A/B tests running." />;
  return (
    <div className="grid gap-3">
      {list.data.items.map((item) => {
        const name = templates.data?.items.find((template) => template.key === item.templateKey)?.name ?? item.templateKey;
        return (
          <Card key={item.templateKey} className="grid gap-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-semibold">{name}</h2>
              <span className="num text-xs text-muted">{item.split === "50/50" ? "50 / 50" : "80 / 20"}</span>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <VariantCard label="A" variant={item.a} winner={item.winner === "a"} />
              <VariantCard label="B" variant={item.b} winner={item.winner === "b"} />
            </div>
          </Card>
        );
      })}
    </div>
  );
}

function VariantCard({
  label,
  variant,
  winner,
}: {
  label: string;
  variant: { title: string; body: string; sends: number; opens: number };
  winner: boolean;
}) {
  const rate = variant.sends ? variant.opens / variant.sends : 0;
  return (
    <div className={cn("rounded-xl border p-3", winner ? "border-primary bg-primary-soft" : "border-line")}>
      <div className="flex items-center justify-between">
        <span className="text-sm font-semibold">Variant {label}</span>
        {winner ? <span className="rounded-full bg-primary px-2 py-0.5 text-xs font-semibold text-primary-ink">Winner</span> : null}
      </div>
      <p className="mt-2 text-sm font-medium">{variant.title}</p>
      <p className="text-sm text-muted">{variant.body}</p>
      <p className="num mt-2 text-xs text-muted">
        {formatNumber(variant.sends)} sends · {formatNumber(variant.opens)} opens · {formatPercent(rate)} open rate
      </p>
    </div>
  );
}

function Rules() {
  const queryClient = useQueryClient();
  const rules = useQuery({ queryKey: ["rules"], queryFn: () => getApi().notificationRules() });
  const [draft, setDraft] = useState<NotificationRules | null>(null);
  const [confirm, setConfirm] = useState(false);
  const save = useMutation({
    mutationFn: (body: NotificationRules) => getApi().updateNotificationRules(body),
    onSuccess: async () => {
      setConfirm(false);
      setDraft(null);
      await queryClient.invalidateQueries({ queryKey: ["rules"] });
    },
  });
  if (rules.isPending) return <SkeletonStack />;
  if (rules.isError) return <ErrorState message={errorText(rules.error)} onRetry={() => void rules.refetch()} />;
  const view = draft ?? rules.data;
  const editing = Boolean(draft);
  return (
    <Card className="grid gap-3">
      {editing ? (
        <RulesForm value={view} onChange={setDraft} />
      ) : (
        <dl className="grid gap-3 text-sm">
          <Row label="Daily limit" value={String(view.dailyCap)} />
          <Row label="Quiet hours" value={`${view.quietStart} to ${view.quietEnd} IST`} />
          <Row label="Title length" value={`${view.titleMax} characters`} />
          <Row label="Body length" value={`${view.bodyMax} characters`} />
          <Row label="Emoji" value={view.noEmoji ? "Not allowed" : "Allowed"} />
          <Row label="Exclamation marks" value={view.noExclamation ? "Not allowed" : "Allowed"} />
          <Row label="Banned words" value={view.bannedWords.join(", ")} />
        </dl>
      )}
      {save.isError ? <p className="text-sm text-down">{errorText(save.error)}</p> : null}
      <div className="flex gap-2">
        {editing ? (
          <>
            <Button variant="outline" onClick={() => setDraft(null)}>
              Cancel
            </Button>
            <Button onClick={() => setConfirm(true)}>Save</Button>
          </>
        ) : (
          <Button onClick={() => setDraft({ ...rules.data, bannedWords: [...rules.data.bannedWords] })}>Edit</Button>
        )}
      </div>
      <Dialog open={confirm} title="Save these rules?" onClose={() => setConfirm(false)}>
        <p className="text-sm text-muted">New checks apply to templates, automations and campaigns.</p>
        <div className="mt-4 flex gap-2">
          <Button variant="outline" onClick={() => setConfirm(false)}>
            Cancel
          </Button>
          <Button disabled={save.isPending || !draft} onClick={() => draft && save.mutate(draft)}>
            Save
          </Button>
        </div>
      </Dialog>
    </Card>
  );
}

function RulesForm({ value, onChange }: { value: NotificationRules; onChange: (next: NotificationRules) => void }) {
  return (
    <div className="grid gap-3">
      <label className="text-sm font-medium">
        Daily limit
        <input className={`${inputClass} num mt-1`} type="number" min={1} value={value.dailyCap} onChange={(event) => onChange({ ...value, dailyCap: Number(event.target.value) })} />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className="text-sm font-medium">
          Quiet hours start
          <input className={`${inputClass} mt-1`} type="time" value={value.quietStart} onChange={(event) => onChange({ ...value, quietStart: event.target.value })} />
        </label>
        <label className="text-sm font-medium">
          Quiet hours end
          <input className={`${inputClass} mt-1`} type="time" value={value.quietEnd} onChange={(event) => onChange({ ...value, quietEnd: event.target.value })} />
        </label>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className="text-sm font-medium">
          Title max
          <input className={`${inputClass} num mt-1`} type="number" value={value.titleMax} onChange={(event) => onChange({ ...value, titleMax: Number(event.target.value) })} />
        </label>
        <label className="text-sm font-medium">
          Body max
          <input className={`${inputClass} num mt-1`} type="number" value={value.bodyMax} onChange={(event) => onChange({ ...value, bodyMax: Number(event.target.value) })} />
        </label>
      </div>
      <label className="flex min-h-11 items-center gap-2 text-sm">
        <input type="checkbox" checked={value.noEmoji} onChange={(event) => onChange({ ...value, noEmoji: event.target.checked })} />
        Block emoji
      </label>
      <label className="flex min-h-11 items-center gap-2 text-sm">
        <input type="checkbox" checked={value.noExclamation} onChange={(event) => onChange({ ...value, noExclamation: event.target.checked })} />
        Block exclamation marks
      </label>
      <label className="text-sm font-medium">
        Banned words, one per line
        <textarea
          className={`${inputClass} mt-1 min-h-24 py-2`}
          value={value.bannedWords.join("\n")}
          onChange={(event) =>
            onChange({
              ...value,
              bannedWords: event.target.value.split("\n").map((word) => word.trim()).filter(Boolean),
            })
          }
        />
      </label>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-line pb-2">
      <dt className="text-muted">{label}</dt>
      <dd className="text-right font-medium">{value}</dd>
    </div>
  );
}
