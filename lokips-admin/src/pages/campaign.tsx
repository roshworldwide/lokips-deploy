import { useState } from "react";
import { Link, useNavigate, useParams, useSearch } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getApi } from "@/api/client";
import { errorText } from "@/api/errors";
import type { Campaign, DeepLink } from "@/api/types";
import { MessageFields, useCopyOk } from "@/components/message-fields";
import { Button, Card, Dialog, EmptyState, ErrorState, inputClass, SkeletonStack } from "@/components/kit";
import { CAMPAIGN_STATUS_LABEL, DEEP_LINKS, deepLinkLabel } from "@/lib/labels";
import { formatDateTimeIST, formatNumber, formatPercent } from "@/lib/format";
import { isQuietHour, istParts, istWallToUtc, nextQuietEnd } from "@/lib/time";

export function NewCampaignPage() {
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
        void getApi()
          .createCampaign({ name })
          .then((campaign) => navigate({ to: "/notifications/campaigns/$id", params: { id: campaign.id }, search }))
          .catch((err: unknown) => setError(errorText(err)))
          .finally(() => setBusy(false));
      }}
    >
      <Link to="/notifications" search={{ ...search, tab: "campaigns" }} className="text-sm font-medium text-primary">
        Back
      </Link>
      <label className="text-sm font-medium" htmlFor="cmp-name">
        Name
        <input id="cmp-name" className={`${inputClass} mt-1`} value={name} required onChange={(event) => setName(event.target.value)} />
      </label>
      {error ? <p className="text-sm text-down">{error}</p> : null}
      <Button type="submit" disabled={busy || !name.trim()}>
        Continue
      </Button>
    </form>
  );
}

export function CampaignPage() {
  const { id } = useParams({ from: "/_app/notifications/campaigns/$id" });
  const search = useSearch({ from: "/_app" });
  const queryClient = useQueryClient();
  const campaign = useQuery({ queryKey: ["campaign", id], queryFn: () => getApi().campaign(id) });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);

  if (campaign.isPending) return <SkeletonStack />;
  if (campaign.isError) return <ErrorState message={errorText(campaign.error)} onRetry={() => void campaign.refetch()} />;
  if (!campaign.data) return <EmptyState text="This campaign is not available." />;

  async function cancel() {
    setBusy(true);
    setError("");
    try {
      await getApi().cancelCampaign(id);
      await queryClient.invalidateQueries({ queryKey: ["campaign", id] });
      await queryClient.invalidateQueries({ queryKey: ["campaigns"] });
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-4">
      <Link to="/notifications" search={{ ...search, tab: "campaigns" }} className="text-sm font-medium text-primary">
        Back
      </Link>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">{campaign.data.name}</h2>
        <span className="rounded-full border border-line px-2 py-1 text-xs font-medium">{CAMPAIGN_STATUS_LABEL[campaign.data.status]}</span>
      </div>
      {campaign.data.status === "draft" ? (
        <CampaignWizard campaign={campaign.data} />
      ) : (
        <Card className="grid gap-2 text-sm">
          <Stat label="Audience" value={campaign.data.audience === null ? "Not set" : formatNumber(campaign.data.audience)} />
          <Stat label="Send time" value={campaign.data.sendAt ? formatDateTimeIST(campaign.data.sendAt) : "Not set"} />
          <Stat label="Delivered" value={campaign.data.delivered === null ? "—" : formatNumber(campaign.data.delivered)} />
          <Stat label="Opened" value={campaign.data.opened === null ? "—" : formatNumber(campaign.data.opened)} />
          <Stat label="Open rate" value={campaign.data.openRate === null ? "—" : formatPercent(campaign.data.openRate)} />
          <Stat label="Turned off notifications" value={campaign.data.optedOut === null ? "—" : formatNumber(campaign.data.optedOut)} />
          <p>Opens {deepLinkLabel(campaign.data.deepLink)}</p>
          {campaign.data.status === "scheduled" || campaign.data.status === "sending" ? (
            <Button variant="outline" className="w-auto border-down text-down" disabled={busy} onClick={() => setConfirmCancel(true)}>
              Cancel
            </Button>
          ) : null}
          {error ? <p className="text-sm text-down">{error}</p> : null}
        </Card>
      )}
      <Dialog open={confirmCancel} title="Cancel this campaign? It won't be sent." onClose={() => setConfirmCancel(false)}>
        <div className="mt-4 flex gap-2">
          <Button variant="outline" onClick={() => setConfirmCancel(false)}>
            Keep it
          </Button>
          <Button
            variant="outline"
            className="border-down text-down"
            disabled={busy}
            onClick={() => {
              setConfirmCancel(false);
              void cancel();
            }}
          >
            Cancel campaign
          </Button>
        </div>
      </Dialog>
    </div>
  );
}

function CampaignWizard({ campaign }: { campaign: Campaign }) {
  const queryClient = useQueryClient();
  const segments = useQuery({ queryKey: ["segments"], queryFn: () => getApi().segments() });
  const rules = useQuery({ queryKey: ["rules"], queryFn: () => getApi().notificationRules() });
  const [segmentId, setSegmentId] = useState(campaign.segmentId ?? "");
  const [audience, setAudience] = useState<number | null>(campaign.audience);
  const [title, setTitle] = useState(campaign.title);
  const [body, setBody] = useState(campaign.body);
  const [deepLink, setDeepLink] = useState<DeepLink>(campaign.deepLink ?? "home");
  const [mode, setMode] = useState<"now" | "later">(campaign.sendAt ? "later" : "now");
  const parts = istParts();
  const [date, setDate] = useState(`${parts.y}-${String(parts.m).padStart(2, "0")}-${String(parts.d).padStart(2, "0")}`);
  const [time, setTime] = useState("19:00");
  const [confirmText, setConfirmText] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const copyOk = useCopyOk(title, body, rules.data);
  const planned = plannedSend(mode, date, time, rules.data?.quietStart, rules.data?.quietEnd);
  const canSend = copyOk && Boolean(segmentId) && confirmText === "SEND" && !busy;

  async function chooseSegment(next: string) {
    setSegmentId(next);
    setError("");
    try {
      await getApi().updateCampaign(campaign.id, { segmentId: next });
      const estimate = await getApi().estimateCampaign(campaign.id);
      setAudience(estimate.audience);
    } catch (err) {
      setError(errorText(err));
    }
  }

  async function sendTest() {
    setBusy(true);
    setError("");
    try {
      await getApi().updateCampaign(campaign.id, { title, body, deepLink, segmentId: segmentId || undefined });
      await getApi().testCampaign(campaign.id);
      setNote("Sent to your phone.");
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  async function schedule() {
    setBusy(true);
    setError("");
    try {
      await getApi().updateCampaign(campaign.id, {
        segmentId,
        title,
        body,
        deepLink,
        sendAt: planned.iso,
      });
      await getApi().scheduleCampaign(campaign.id, { confirm: "SEND" });
      await queryClient.invalidateQueries({ queryKey: ["campaign", campaign.id] });
      await queryClient.invalidateQueries({ queryKey: ["campaigns"] });
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  if (segments.isPending || rules.isPending) return <SkeletonStack />;
  if (segments.isError || rules.isError || !rules.data) {
    return <ErrorState message="Could not load campaign setup." onRetry={() => { void segments.refetch(); void rules.refetch(); }} />;
  }

  return (
    <div className="grid gap-4">
      <Card className="grid gap-3">
        <h3 className="text-sm font-semibold">1. Audience</h3>
        <select className={inputClass} aria-label="Segment" value={segmentId} onChange={(event) => void chooseSegment(event.target.value)}>
          <option value="">Choose a segment</option>
          {segments.data?.items.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
        {segmentId ? (
          <p className="text-xs text-muted">{segments.data?.items.find((item) => item.id === segmentId)?.description}</p>
        ) : null}
        <p className="num text-sm">{audience === null ? "Estimated audience appears after you pick a segment." : `Estimated audience: ${formatNumber(audience)}`}</p>
      </Card>
      <Card className="grid gap-3">
        <h3 className="text-sm font-semibold">2. Message</h3>
        <MessageFields title={title} body={body} rules={rules.data} variables={[]} sampleValues={{}} onTitle={setTitle} onBody={setBody} />
        <label className="text-sm font-medium">
          Opens
          <select className={`${inputClass} mt-1`} value={deepLink} onChange={(event) => setDeepLink(event.target.value as DeepLink)}>
            {DEEP_LINKS.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
      </Card>
      <Card className="grid gap-3">
        <h3 className="text-sm font-semibold">3. Schedule</h3>
        <div className="flex gap-2">
          <button type="button" className={chip(mode === "now")} onClick={() => setMode("now")}>
            Send now
          </button>
          <button type="button" className={chip(mode === "later")} onClick={() => setMode("later")}>
            Pick a time
          </button>
        </div>
        {mode === "later" ? (
          <div className="grid grid-cols-2 gap-2">
            <input className={inputClass} type="date" aria-label="Send date" value={date} onChange={(event) => setDate(event.target.value)} />
            <input className={inputClass} type="time" aria-label="Send time" value={time} onChange={(event) => setTime(event.target.value)} />
          </div>
        ) : null}
        {planned.quiet ? (
          <p className="text-sm text-down">Quiet hours. This will be sent at {clockLabel(rules.data?.quietEnd ?? "08:00")}.</p>
        ) : null}
        <p className="text-xs text-muted">Counts toward each user's limit of {rules.data?.dailyCap ?? 5} notifications a day.</p>
      </Card>
      <Card className="grid gap-3">
        <h3 className="text-sm font-semibold">4. Test</h3>
        <Button variant="outline" disabled={busy || !copyOk} onClick={() => void sendTest()}>
          Send test to my phone
        </Button>
        {note ? <p className="text-sm text-up">{note}</p> : null}
      </Card>
      <Card className="grid gap-2 text-sm">
        <h3 className="text-sm font-semibold">5. Review</h3>
        <p>Audience: {audience === null ? "not estimated" : formatNumber(audience)}</p>
        <p>Title: {title || "—"}</p>
        <p>Body: {body || "—"}</p>
        <p>Opens: {deepLinkLabel(deepLink)}</p>
        <p>{mode === "now" && !planned.quiet ? "Send now" : `Send ${planned.iso ? formatDateTimeIST(planned.iso) : ""}`}</p>
        <label className="text-sm font-medium" htmlFor="send-confirm">
          Type SEND to confirm
          <input id="send-confirm" className={`${inputClass} num mt-1 tracking-widest`} value={confirmText} onChange={(event) => setConfirmText(event.target.value)} />
        </label>
        {error ? <p className="text-sm text-down">{error}</p> : null}
        <Button disabled={!canSend} onClick={() => void schedule()}>
          Schedule campaign
        </Button>
      </Card>
    </div>
  );
}

function plannedSend(
  mode: "now" | "later",
  date: string,
  time: string,
  quietStart = "00:00",
  quietEnd = "08:00",
): { iso: string | null; quiet: boolean } {
  if (mode === "now") {
    const now = new Date();
    if (isQuietHour(now, quietStart, quietEnd)) return { iso: nextQuietEnd(now, quietEnd).toISOString(), quiet: true };
    return { iso: null, quiet: false };
  }
  const [y, m, d] = date.split("-").map((part) => Number(part));
  const [hh, mm] = time.split(":").map((part) => Number(part));
  if (!y || !m || !d) return { iso: null, quiet: false };
  const when = istWallToUtc(y, m, d, hh || 0, mm || 0);
  return { iso: when.toISOString(), quiet: isQuietHour(when, quietStart, quietEnd) };
}

/** "08:00" becomes "8:00 am". */
function clockLabel(value: string): string {
  const [hh, mm] = value.split(":").map((part) => Number(part));
  const h = hh || 0;
  const suffix = h < 12 ? "am" : "pm";
  return `${h % 12 === 0 ? 12 : h % 12}:${String(mm || 0).padStart(2, "0")} ${suffix}`;
}

function chip(active: boolean): string {
  return active
    ? "min-h-11 rounded-full bg-primary px-4 text-sm font-semibold text-primary-ink"
    : "min-h-11 rounded-full border border-line bg-card px-4 text-sm";
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3">
      <span className="text-muted">{label}</span>
      <span className="num font-semibold">{value}</span>
    </div>
  );
}
