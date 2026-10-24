import type { AdminApi } from "@/api/client";
import { ApiError } from "@/api/errors";
import { waitForMock } from "@/api/mock/delay";
import { buildHistory, metricValue, platformScale, previousWindow, sliceHistory } from "@/api/mock/history";
import { createState, type MockState, type TemplateRecord } from "@/api/mock/store";
import { markMockSignedIn, clearMockSignedIn, mockSignedInEmail } from "@/lib/session";
import type {
  AnalyticsQuery,
  Automation,
  AutomationSummary,
  Booking,
  Campaign,
  CampaignPatch,
  DropEventItem,
  DropsSummary,
  Kpi,
  MetricKey,
  TemplateSummary,
} from "@/api/types";
import { addIstDays, eachIstDay, istParts, istWallToUtc } from "@/lib/time";

const state: MockState = createState();
const history = buildHistory();

const KPI_DEFS: { key: string; label: string; format: Kpi["format"]; pick: (rows: ReturnType<typeof sliceHistory>) => number }[] = [
  { key: "dau", label: "Daily active users", format: "number", pick: (rows) => avg(rows.map((row) => row.dau)) },
  { key: "wau", label: "Weekly active users", format: "number", pick: (rows) => last(rows, "wau") },
  { key: "mau", label: "Monthly active users", format: "number", pick: (rows) => last(rows, "mau") },
  { key: "signups", label: "New signups", format: "number", pick: (rows) => sum(rows.map((row) => row.signups)) },
  { key: "weekly_engaged", label: "Weekly engaged users", format: "number", pick: (rows) => last(rows, "weekly_engaged") },
  { key: "d7_retention", label: "Day-7 retention", format: "percent", pick: (rows) => avgFloat(rows.map((row) => row.d7_retention)) },
  { key: "posts_per_day", label: "Posts per day", format: "number", pick: (rows) => avg(rows.map((row) => row.posts)) },
  { key: "drops_posted", label: "Drops posted", format: "number", pick: (rows) => sum(rows.map((row) => row.drops_posted)) },
  { key: "wn_searches", label: "Web Network searches", format: "number", pick: (rows) => sum(rows.map((row) => row.wn_searches)) },
  {
    key: "wn_click_rate",
    label: "Search to tool click rate",
    format: "percent",
    pick: (rows) => {
      const searches = sum(rows.map((row) => row.wn_searches));
      const clicks = sum(rows.map((row) => row.wn_tool_clicks));
      return searches === 0 ? 0 : clicks / searches;
    },
  },
  { key: "bookings", label: "Service bookings", format: "number", pick: (rows) => sum(rows.map((row) => row.bookings)) },
  {
    key: "service_revenue",
    label: "Service revenue",
    format: "inr",
    pick: (rows) => sum(rows.map((row) => row.revenue_dev_help + row.revenue_instant_help)),
  },
];

export function createMockApi(): AdminApi {
  return {
    async login(body) {
      assertUnlocked();
      await waitForMock(null, false);
      const email = body.email.trim();
      if (!email || body.password.length < 1) {
        noteFailure();
        throw new ApiError(401, "Wrong email or password.");
      }
      state.challenge = { id: `ch_${state.seq++}`, email };
      return { challengeId: state.challenge.id };
    },
    async verify2fa(body) {
      assertUnlocked();
      await waitForMock(null, false);
      const code = body.code.trim().toLowerCase() === "test" ? "123456" : body.code.trim();
      if (!state.challenge || state.challenge.id !== body.challengeId || code === "000000" || !/^\d{6}$/.test(code)) {
        noteFailure();
        throw new ApiError(401, "That code didn't work. Try again.");
      }
      state.authFailures = 0;
      const email = state.challenge.email;
      state.challenge = null;
      markMockSignedIn(email);
      return { user: { id: "mem_1", name: "Member 1", email } };
    },
    async passkeyLogin() {
      await waitForMock(null, false);
      state.authFailures = 0;
      state.lockedUntil = 0;
      markMockSignedIn("member1@example.com");
      return { user: { id: "mem_1", name: "Member 1", email: "member1@example.com" } };
    },
    async logout() {
      await waitForMock(null, false);
      state.challenge = null;
      clearMockSignedIn();
      return {};
    },
    async me() {
      await waitForMock(null, false);
      const email = mockSignedInEmail();
      if (!email) throw new ApiError(401, "Sign in required.");
      return { id: "mem_1", name: "Member 1", email };
    },
    async lastUpdated() {
      state.lastUpdated = new Date().toISOString();
      return waitForMock({ at: state.lastUpdated }, false);
    },
    async overview(query) {
      const current = rowsFor(query);
      const previous = query.compare ? rowsFor(shift(query)) : null;
      const kpis: Kpi[] = KPI_DEFS.map((def) => ({
        key: def.key,
        label: def.label,
        value: current.length ? def.pick(current) : 0,
        previous: previous && previous.length ? def.pick(previous) : null,
        format: def.format,
        spark: sparkFor(def.key, current),
      }));
      return waitForMock({ kpis });
    },
    async timeseries(query) {
      const current = rowsFor(query);
      const points = aggregate(current, query.metric, query.interval);
      const result = { points, previous: undefined as { t: string; v: number }[] | undefined };
      if (query.compare) {
        result.previous = aggregate(rowsFor(shift(query)), query.metric, query.interval);
      }
      return waitForMock(result);
    },
    async retention(query) {
      const current = rowsFor(query);
      const cohorts = current
        .filter((_, index) => index % 7 === 0)
        .slice(-10)
        .map((row, index, list) => {
          const ageWeeks = list.length - index;
          const pct = [100];
          let seed = 0;
          for (let i = 0; i < row.key.length; i += 1) seed = (seed * 33 + row.key.charCodeAt(i)) >>> 0;
          let rate = 0.5 + (seed % 18) / 100;
          for (let week = 1; week <= Math.min(8, ageWeeks + 2); week += 1) {
            rate *= 0.8 + ((seed >> (week % 16)) % 12) / 100;
            pct.push(Math.round(Math.max(rate, 0.04) * 1000) / 10);
          }
          return { week: row.iso, size: Math.max(1, row.signups * 7), pct };
        });
      return waitForMock({ cohorts });
    },
    async funnel(query) {
      const signups = sum(rowsFor(query).map((row) => row.signups)) || 0;
      const steps = [
        { key: "signed_up", label: "Signed up", count: signups },
        { key: "completed_profile", label: "Completed profile", count: Math.round(signups * 0.68) },
        { key: "first_post", label: "First post", count: Math.round(signups * 0.41) },
        { key: "returned_7d", label: "Came back within 7 days", count: Math.round(signups * 0.29) },
      ];
      return waitForMock({ steps });
    },
    async platformSplit(query) {
      const active = last(rowsFor({ ...query, platform: "all" }), "wau") || 0;
      if (query.platform === "ios") return waitForMock({ ios: Math.round(active * 0.46), android: 0, web: 0 });
      if (query.platform === "android") return waitForMock({ ios: 0, android: Math.round(active * 0.41), web: 0 });
      if (query.platform === "web") return waitForMock({ ios: 0, android: 0, web: Math.round(active * 0.13) });
      return waitForMock({
        ios: Math.round(active * 0.46),
        android: Math.round(active * 0.41),
        web: Math.round(active * 0.13),
      });
    },
    async topCategories(query) {
      const scale = platformScale(query.platform);
      const base = [8200, 6400, 5900, 5100, 4700, 3900, 3400, 2800, 2300, 1900];
      const names = ["Writing", "Image tools", "Code", "Search", "Design", "Video", "Audio", "Research", "Data", "Productivity"];
      return waitForMock({
        items: names.map((name, index) => ({ name, searches: Math.round(base[index] * scale) })),
      });
    },
    async revenueSummary(query) {
      const rows = rowsFor(query);
      const gross = sum(rows.map((row) => row.revenue_dev_help + row.revenue_instant_help));
      const pending = bookingsInRange(query)
        .filter((booking) => booking.status === "pending")
        .reduce((total, booking) => total + booking.amountPaise, 0);
      return waitForMock({
        bookings: sum(rows.map((row) => row.bookings)),
        grossPaise: gross,
        lokipsSharePaise: Math.round(gross * 0.2),
        payoutsPendingPaise: pending,
      });
    },
    async bookings(query) {
      const all = bookingsInRange(query);
      const offset = query.cursor ? Number(query.cursor) : 0;
      const items = all.slice(offset, offset + 8);
      const next = offset + 8 < all.length ? String(offset + 8) : null;
      return waitForMock({ items, nextCursor: next });
    },
    async dropsSummary(query) {
      const current = summarizeDrops(rowsFor(query));
      if (!query.compare) return waitForMock(current);
      return waitForMock({ ...current, previous: summarizeDrops(rowsFor(shift(query))) });
    },
    async topDropEvents(query) {
      return waitForMock({ items: topEvents(query, query.limit ?? 5) });
    },
    async notificationRules() {
      return waitForMock(state.rules);
    },
    async updateNotificationRules(body) {
      state.rules = { ...body, bannedWords: [...body.bannedWords] };
      log("updated rules", "notification rules", "rules");
      return waitForMock(state.rules, false);
    },
    async templates() {
      return waitForMock({ items: state.templates.map(toSummary) });
    },
    async template(key) {
      return waitForMock(requireTemplate(key));
    },
    async updateTemplate(key, body) {
      const template = requireTemplate(key);
      template.version += 1;
      template.title = body.title;
      template.body = body.body;
      template.versions.unshift({
        version: template.version,
        at: new Date().toISOString(),
        by: "Member 1",
        title: body.title,
        body: body.body,
      });
      log("edited template", template.key, "template");
      return waitForMock(template, false);
    },
    async toggleTemplate(key, body) {
      const template = requireTemplate(key);
      template.enabled = body.enabled;
      log(body.enabled ? "switched on template" : "switched off template", template.key, "template");
      return waitForMock(toSummary(template), false);
    },
    async templateVersions(key) {
      const template = requireTemplate(key);
      return waitForMock({ items: template.versions });
    },
    async abTests() {
      return waitForMock({ items: state.abTests });
    },
    async segments() {
      return waitForMock({ items: state.segments });
    },
    async campaigns() {
      return waitForMock({ items: state.campaigns.map(toCampaignSummary) });
    },
    async createCampaign(body) {
      const campaign: Campaign = {
        id: `cmp_${state.seq++}`,
        name: body.name,
        status: "draft",
        audience: null,
        sendAt: null,
        openRate: null,
        segmentId: null,
        title: "",
        body: "",
        deepLink: null,
        delivered: null,
        opened: null,
        optedOut: null,
      };
      state.campaigns.unshift(campaign);
      log("created campaign", campaign.name, "campaign");
      return waitForMock(campaign, false);
    },
    async updateCampaign(id, patch) {
      const campaign = requireCampaign(id);
      applyPatch(campaign, patch);
      return waitForMock(campaign, false);
    },
    async estimateCampaign(id) {
      const campaign = requireCampaign(id);
      const audience = audienceFor(campaign.segmentId);
      campaign.audience = audience;
      return waitForMock({ audience }, false);
    },
    async testCampaign(id) {
      requireCampaign(id);
      log("sent a test", requireCampaign(id).name, "campaign");
      return waitForMock({ sent: true as const }, false);
    },
    async scheduleCampaign(id, body) {
      if (body.confirm !== "SEND") throw new ApiError(400, "Type SEND to confirm.");
      const campaign = requireCampaign(id);
      const sendAt = campaign.sendAt ? new Date(campaign.sendAt) : new Date();
      const future = sendAt.getTime() > Date.now() + 60_000;
      campaign.status = future ? "scheduled" : "sent";
      campaign.sendAt = sendAt.toISOString();
      if (!future) {
        const audience = campaign.audience ?? audienceFor(campaign.segmentId);
        campaign.audience = audience;
        campaign.delivered = Math.round(audience * 0.97);
        campaign.opened = Math.round(audience * 0.24);
        campaign.optedOut = Math.round(audience * 0.004);
        campaign.openRate = campaign.delivered ? campaign.opened / campaign.delivered : 0;
      }
      log(future ? "scheduled campaign" : "sent campaign", campaign.name, "campaign");
      return waitForMock(campaign, false);
    },
    async cancelCampaign(id) {
      const campaign = requireCampaign(id);
      campaign.status = "cancelled";
      log("cancelled campaign", campaign.name, "campaign");
      return waitForMock(campaign, false);
    },
    async campaign(id) {
      return waitForMock(requireCampaign(id));
    },
    async automationEvents() {
      return waitForMock({ items: state.events });
    },
    async automationAttributes() {
      return waitForMock({ items: state.attributes });
    },
    async automations() {
      return waitForMock({ items: state.automations.map(toAutomationSummary) });
    },
    async createAutomation(body) {
      const automation: Automation = {
        id: `auto_${state.seq++}`,
        name: body.name,
        enabled: false,
        triggerEvent: "",
        conditions: [],
        delay: { value: 10, unit: "minutes" },
        cancelIfEvent: null,
        title: "",
        body: "",
        deepLink: "home",
        frequency: "once",
        goal: null,
      };
      state.automations.unshift(automation);
      state.automationRates[automation.id] = { triggered7d: 0, sent7d: 0, openRate7d: 0, goalRate7d: 0 };
      log("created automation", automation.name, "automation");
      return waitForMock(automation, false);
    },
    async automation(id) {
      return waitForMock(requireAutomation(id));
    },
    async updateAutomation(id, body) {
      const index = state.automations.findIndex((item) => item.id === id);
      if (index < 0) throw new ApiError(404, "Automation not found.");
      const next = { ...body, id };
      state.automations[index] = next;
      log("edited automation", next.name, "automation");
      return waitForMock(next, false);
    },
    async toggleAutomation(id, body) {
      const automation = requireAutomation(id);
      automation.enabled = body.enabled;
      log(body.enabled ? "turned on automation" : "turned off automation", automation.name, "automation");
      return waitForMock(toAutomationSummary(automation), false);
    },
    async testAutomation(id) {
      log("sent a test", requireAutomation(id).name, "automation");
      return waitForMock({ sent: true as const }, false);
    },
    async automationStats(id, query) {
      requireAutomation(id);
      const rates = state.automationRates[id] ?? { triggered7d: 120, sent7d: 80, openRate7d: 0.2, goalRate7d: 0.1 };
      const days = eachIstDay(new Date(query.from), new Date(query.to));
      // An automation that has never sent shows zeros, not invented sends.
      const sentBase = rates.sent7d / 7;
      const daily = days.map((day, index) => {
        const sent = Math.round(sentBase * (0.8 + ((index * 17) % 10) / 20));
        return { t: day.iso, sent, opened: Math.round(sent * rates.openRate7d) };
      });
      const sent = daily.reduce((total, day) => total + day.sent, 0);
      const opened = daily.reduce((total, day) => total + day.opened, 0);
      const triggered = Math.round((rates.triggered7d / 7) * days.length);
      return waitForMock({
        triggered,
        cancelled: Math.round(triggered * 0.12),
        heldBack: Math.round(triggered * 0.08),
        sent,
        opened,
        goalReached: Math.round(sent * rates.goalRate7d),
        daily,
      });
    },
    async activity(query) {
      const filtered = state.activity.filter((item) => {
        if (query.actor && item.actor !== query.actor) return false;
        if (query.type && item.type !== query.type) return false;
        return true;
      });
      const offset = query.cursor ? Number(query.cursor) : 0;
      const items = filtered.slice(offset, offset + 8).map(({ type: _type, ...item }) => item);
      const next = offset + 8 < filtered.length ? String(offset + 8) : null;
      return waitForMock({ items, nextCursor: next });
    },
    async team() {
      return waitForMock({ items: state.team });
    },
    async invite(body) {
      const id = `mem_${state.seq++}`;
      const name = `Member ${state.team.length + 1}`;
      state.team.push({ id, name, email: body.email, lastActiveAt: new Date().toISOString() });
      log("invited", body.email, "team");
      return waitForMock({ invited: true as const }, false);
    },
    async removeMember(id) {
      const member = state.team.find((item) => item.id === id);
      state.team = state.team.filter((item) => item.id !== id);
      log("removed team member", member?.name ?? id, "team");
      await waitForMock(null, false);
    },
    async sessions() {
      return waitForMock({ items: state.sessions });
    },
    async revokeSession(id) {
      state.sessions = state.sessions.filter((item) => item.id !== id);
      await waitForMock(null, false);
    },
    async revokeAllSessions() {
      state.sessions = state.sessions.filter((item) => item.current);
      await waitForMock(null, false);
    },

    /**
     * Passkeys, invite and reset in sample mode.
     *
     * No WebAuthn ceremony here on purpose: the real client calls
     * `startRegistration()`/`startAuthentication()`, which need a platform
     * authenticator and a secure origin. The sample client has to work in any
     * browser tab with no hardware, so it fakes the result. What it does keep
     * honest are the shapes and the failure cases the screens have to render.
     */
    async passkeys() {
      return waitForMock({ items: state.passkeys });
    },
    async addPasskey(name) {
      const created = {
        id: `pk_${state.passkeys.length + 1}_${Date.now().toString(36)}`,
        name,
        createdAt: new Date().toISOString(),
        lastUsedAt: null,
      };
      state.passkeys = [created, ...state.passkeys];
      return waitForMock(created, false);
    },
    async removePasskey(id) {
      state.passkeys = state.passkeys.filter((item) => item.id !== id);
      await waitForMock(null, false);
    },

    async checkInvite(bodyIn) {
      await waitForMock(null, false);
      // "expired" as the token is the sample way to see the 410 screen.
      if (bodyIn.token === "expired") {
        throw new ApiError(410, "This invite has expired. Ask a team member for a new one.");
      }
      return { email: "invited@example.com" };
    },
    async startInvite(bodyIn) {
      await waitForMock(null, false);
      if (bodyIn.password.length < 12) {
        throw new ApiError(400, "password: String must contain at least 12 character(s)");
      }
      // A real base32 secret, so the QR code renders something an
      // authenticator would actually accept the shape of.
      const secret = "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP";
      return {
        secret,
        otpauthUrl: `otpauth://totp/${encodeURIComponent("Lokips Admin:invited@example.com")}?secret=${secret}&issuer=Lokips%20Admin&algorithm=SHA1&digits=6&period=30`,
      };
    },
    async finishInvite(bodyIn) {
      await waitForMock(null, false);
      if (bodyIn.code !== "123456") {
        throw new ApiError(401, "That code didn't work. Try again.");
      }
      markMockSignedIn("invited@example.com");
      return { user: { id: "mem_new", name: "New member", email: "invited@example.com" } };
    },

    async forgotPassword() {
      // Always 200, whether or not the account exists — same as the server,
      // so the screen cannot be written to depend on the difference.
      await waitForMock(null, false);
      return {};
    },
    async resetPassword(bodyIn) {
      await waitForMock(null, false);
      if (bodyIn.token === "expired") {
        throw new ApiError(410, "This link has expired. Ask for a new one.");
      }
      return {};
    },
  };
}

function rowsFor(query: { from: string; to: string; platform: AnalyticsQuery["platform"] }) {
  return sliceHistory(history, new Date(query.from), new Date(query.to), query.platform);
}

function bookingsInRange(query: { from: string; to: string; platform: AnalyticsQuery["platform"] }): Booking[] {
  const items: Booking[] = [];
  let seq = 1001;
  for (const row of rowsFor(query)) {
    const count = row.bookings;
    if (count <= 0) continue;
    const devCount = Math.min(count, Math.max(0, Math.round(count * 0.62)));
    const instantCount = count - devCount;
    const day: Booking[] = [];
    seq = pushBookings(day, row.iso, "developer_help", devCount, row.revenue_dev_help, seq);
    seq = pushBookings(day, row.iso, "instant_help", instantCount, row.revenue_instant_help, seq);
    day.sort((a, b) => (a.at < b.at ? -1 : 1));
    items.push(...day);
  }
  return items.reverse();
}

function pushBookings(
  items: Booking[],
  at: string,
  type: Booking["type"],
  count: number,
  amount: number,
  seq: number,
): number {
  if (count <= 0 || amount <= 0) return seq;
  let remaining = amount;
  for (let index = 0; index < count; index += 1) {
    const last = index === count - 1;
    const slotsLeft = count - index;
    let paise = remaining;
    if (!last) {
      const seed = mix(`${at}:${type}:${index}`);
      const jitter = 0.55 + (seed % 90) / 100;
      const share = Math.round((remaining / slotsLeft) * jitter);
      const keep = Math.max(0, remaining - (slotsLeft - 1));
      paise = Math.min(Math.max(share, 1), keep);
      const rounded = Math.round(paise / 100) * 100;
      if (rounded >= 100 && rounded < keep) paise = rounded;
    }
    remaining -= paise;
    const seed = mix(`${at}:${type}:${index}:time`);
    const parts = istParts(new Date(at));
    items.push({
      id: `BK-${seq + index}`,
      at: istWallToUtc(parts.y, parts.m, parts.d, 7 + (seed % 15), (seed >>> 8) % 60).toISOString(),
      type,
      amountPaise: paise,
      status: index % 11 === 0 ? "refunded" : index % 5 === 0 ? "pending" : "paid",
    });
  }
  return seq + count;
}

function mix(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i += 1) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return h >>> 0;
}

function summarizeDrops(rows: ReturnType<typeof sliceHistory>): Omit<DropsSummary, "previous"> {
  const postedAccount = sum(rows.map((row) => row.drops_posted_account));
  const postedEvent = sum(rows.map((row) => row.drops_posted_event));
  const views = sum(rows.map((row) => row.drops_viewed));
  const completed = sum(rows.map((row) => row.drop_completed));
  const droppers = sum(rows.map((row) => row.droppers));
  const dau = sum(rows.map((row) => row.dau));
  const eventsCreated = sum(rows.map((row) => row.drop_events_created));
  const eventPeople = sum(rows.map((row) => row.drop_event_people));
  return {
    postedAccount,
    postedEvent,
    views,
    completedRate: views ? completed / views : 0,
    dropperShareOfDau: dau ? droppers / dau : 0,
    likes: sum(rows.map((row) => row.drop_likes)),
    replies: sum(rows.map((row) => row.drop_replies)),
    eventsCreated,
    eventDrops: postedEvent,
    avgPeoplePerEvent: eventsCreated ? Math.round((eventPeople / eventsCreated) * 10) / 10 : 0,
  };
}

const DROP_EVENT_CATALOG: { id: string; name: string; daysAgo: number; hours: number; drops: number; people: number; views: number }[] = [
  { id: "evt_wankhede", name: "IND vs AUS Wankhede", daysAgo: 0, hours: 36, drops: 1860, people: 940, views: 82000 },
  { id: "evt_diwali", name: "Diwali at home", daysAgo: 1, hours: 48, drops: 3120, people: 2040, views: 148000 },
  { id: "evt_sunburn", name: "Sunburn Goa Day 2", daysAgo: 6, hours: 30, drops: 2680, people: 1490, views: 96000 },
  { id: "evt_derby", name: "MI vs CSK", daysAgo: 11, hours: 20, drops: 4010, people: 2360, views: 188000 },
  { id: "evt_rain", name: "First rain in the city", daysAgo: 3, hours: 18, drops: 760, people: 480, views: 27000 },
  { id: "evt_fest", name: "College fest night", daysAgo: 16, hours: 36, drops: 1340, people: 720, views: 41000 },
  { id: "evt_walk", name: "Sunday food walk", daysAgo: 2, hours: 14, drops: 540, people: 310, views: 16000 },
];

function topEvents(query: { from: string; to: string; platform: AnalyticsQuery["platform"] }, limit: number, now = new Date()): DropEventItem[] {
  const from = new Date(query.from).getTime();
  const to = new Date(query.to).getTime();
  const scale = platformScale(query.platform);
  const today = istParts(now);
  return DROP_EVENT_CATALOG.map((event) => {
    const startParts = addIstDays(today, -event.daysAgo);
    const start = istWallToUtc(startParts.y, startParts.m, startParts.d, 18, 0);
    const ends = new Date(start.getTime() + event.hours * 60 * 60 * 1000);
    return { event, start: start.getTime(), endsAt: ends.toISOString(), ends: ends.getTime() };
  })
    .filter((item) => item.ends >= from && item.start <= to)
    .map((item) => ({
      id: item.event.id,
      name: item.event.name,
      status: item.ends > now.getTime() ? ("live" as const) : ("ended" as const),
      drops: Math.max(1, Math.round(item.event.drops * scale)),
      people: Math.max(1, Math.round(item.event.people * scale)),
      views: Math.max(1, Math.round(item.event.views * scale)),
      endsAt: item.endsAt,
    }))
    .sort((a, b) => b.drops - a.drops)
    .slice(0, limit);
}

function shift(query: AnalyticsQuery): AnalyticsQuery {
  const window = previousWindow(new Date(query.from), new Date(query.to));
  return { ...query, from: window.from.toISOString(), to: window.to.toISOString(), compare: false };
}

function sparkFor(key: string, rows: ReturnType<typeof sliceHistory>): number[] {
  const slice = rows.slice(-14);
  if (key === "signups") return slice.map((row) => row.signups);
  if (key === "posts_per_day") return slice.map((row) => row.posts);
  if (key === "drops_posted") return slice.map((row) => row.drops_posted);
  if (key === "wn_searches") return slice.map((row) => row.wn_searches);
  if (key === "wn_click_rate") {
    return slice.map((row) => (row.wn_searches ? row.wn_tool_clicks / row.wn_searches : 0));
  }
  if (key === "bookings") return slice.map((row) => row.bookings);
  if (key === "service_revenue") return slice.map((row) => row.revenue_dev_help + row.revenue_instant_help);
  if (key === "d7_retention") return slice.map((row) => row.d7_retention);
  if (key === "weekly_engaged") return slice.map((row) => row.weekly_engaged);
  if (key === "wau") return slice.map((row) => row.wau);
  if (key === "mau") return slice.map((row) => row.mau);
  return slice.map((row) => row.dau);
}

function aggregate(rows: ReturnType<typeof sliceHistory>, metric: MetricKey, interval: "day" | "week") {
  if (interval === "day") {
    return rows.map((row) => ({ t: row.iso, v: metricValue(row, metric) }));
  }
  const buckets: { t: string; v: number; n: number }[] = [];
  rows.forEach((row, index) => {
    if (index % 7 === 0 || buckets.length === 0) buckets.push({ t: row.iso, v: 0, n: 0 });
    const bucket = buckets[buckets.length - 1];
    bucket.v += metricValue(row, metric);
    bucket.n += 1;
  });
  const averageMetrics = new Set<MetricKey>(["dau", "wau", "mau"]);
  return buckets.map((bucket) => ({
    t: bucket.t,
    v: averageMetrics.has(metric) ? Math.round(bucket.v / Math.max(bucket.n, 1)) : bucket.v,
  }));
}

function toSummary(template: TemplateRecord): TemplateSummary {
  return {
    key: template.key,
    name: template.name,
    category: template.category,
    enabled: template.enabled,
    sends7d: template.sends7d,
    openRate7d: template.openRate7d,
  };
}

function toCampaignSummary(campaign: Campaign) {
  return {
    id: campaign.id,
    name: campaign.name,
    status: campaign.status,
    audience: campaign.audience,
    sendAt: campaign.sendAt,
    openRate: campaign.openRate,
  };
}

function toAutomationSummary(automation: Automation): AutomationSummary {
  const event = state.events.find((item) => item.key === automation.triggerEvent);
  const rates = state.automationRates[automation.id] ?? { triggered7d: 0, sent7d: 0, openRate7d: 0, goalRate7d: 0 };
  return {
    id: automation.id,
    name: automation.name,
    triggerLabel: event ? `When: ${event.label}` : "When: not set",
    enabled: automation.enabled,
    ...rates,
  };
}

function requireTemplate(key: string): TemplateRecord {
  const template = state.templates.find((item) => item.key === key);
  if (!template) throw new ApiError(404, "Template not found.");
  return template;
}

function requireCampaign(id: string): Campaign {
  const campaign = state.campaigns.find((item) => item.id === id);
  if (!campaign) throw new ApiError(404, "Campaign not found.");
  return campaign;
}

function requireAutomation(id: string): Automation {
  const automation = state.automations.find((item) => item.id === id);
  if (!automation) throw new ApiError(404, "Automation not found.");
  return automation;
}

function applyPatch(campaign: Campaign, patch: CampaignPatch) {
  if (patch.segmentId !== undefined) campaign.segmentId = patch.segmentId;
  if (patch.title !== undefined) campaign.title = patch.title;
  if (patch.body !== undefined) campaign.body = patch.body;
  if (patch.deepLink !== undefined) campaign.deepLink = patch.deepLink;
  if (patch.sendAt !== undefined) campaign.sendAt = patch.sendAt;
}

function audienceFor(segmentId: string | null): number {
  if (segmentId === "android") return 210000;
  if (segmentId === "ios") return 236000;
  if (segmentId === "inactive_7") return 86000;
  if (segmentId === "joined_30") return 18400;
  if (segmentId === "dropped_7") return 94000;
  if (segmentId === "never_dropped") return 268000;
  if (segmentId === "event_30") return 41000;
  return 512000;
}

function log(action: string, target: string, type: string) {
  state.activity.unshift({
    id: `act_${state.seq++}`,
    at: new Date().toISOString(),
    actor: "Member 1",
    action,
    target,
    type,
  });
}

function noteFailure() {
  state.authFailures += 1;
  if (state.authFailures >= 5) {
    state.lockedUntil = Date.now() + 15 * 60 * 1000;
    state.authFailures = 0;
    throw new ApiError(429, "Too many attempts. Try again in 15 minutes.");
  }
}

function assertUnlocked() {
  if (Date.now() < state.lockedUntil) {
    throw new ApiError(429, "Too many attempts. Try again in 15 minutes.");
  }
}

function sum(values: number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

function avg(values: number[]): number {
  if (!values.length) return 0;
  return Math.round(sum(values) / values.length);
}

function avgFloat(values: number[]): number {
  if (!values.length) return 0;
  return sum(values) / values.length;
}

function last(rows: { wau: number; mau: number; weekly_engaged: number }, key: "wau" | "mau" | "weekly_engaged"): number;
function last(rows: { wau: number; mau: number; weekly_engaged: number }[], key: "wau" | "mau" | "weekly_engaged"): number;
function last(
  rows: { wau: number; mau: number; weekly_engaged: number } | { wau: number; mau: number; weekly_engaged: number }[],
  key: "wau" | "mau" | "weekly_engaged",
): number {
  if (Array.isArray(rows)) {
    const row = rows[rows.length - 1];
    return row ? row[key] : 0;
  }
  return rows[key];
}
