import { httpApi } from "@/api/http";
import type {
  AbTest,
  AccountSession,
  ActivityPage,
  AdminUser,
  AnalyticsQuery,
  Automation,
  AutomationAttribute,
  AutomationEvent,
  AutomationStats,
  AutomationSummary,
  BookingPage,
  Campaign,
  CampaignPatch,
  CampaignSummary,
  InviteSetup,
  Kpi,
  MetricKey,
  Passkey,
  NotificationRules,
  RevenueSummary,
  DropsSummary,
  DropEventItem,
  Segment,
  TemplateDetail,
  TemplateSummary,
  TemplateVersion,
  TeamMember,
  Timeseries,
} from "@/api/types";

export interface AdminApi {
  login(body: { email: string; password: string }): Promise<{ challengeId: string }>;
  verify2fa(body: { challengeId: string; code: string }): Promise<{ user: AdminUser }>;
  passkeyLogin(): Promise<{ user: AdminUser }>;
  logout(): Promise<Record<string, never>>;
  me(): Promise<AdminUser>;
  lastUpdated(): Promise<{ at: string }>;
  overview(query: AnalyticsQuery): Promise<{ kpis: Kpi[] }>;
  timeseries(query: AnalyticsQuery & { metric: MetricKey; interval: "day" | "week" }): Promise<Timeseries>;
  retention(query: AnalyticsQuery): Promise<{ cohorts: { week: string; size: number; pct: number[] }[] }>;
  funnel(query: AnalyticsQuery): Promise<{ steps: { key: string; label: string; count: number }[] }>;
  platformSplit(query: AnalyticsQuery): Promise<{ ios: number; android: number; web: number }>;
  topCategories(query: AnalyticsQuery): Promise<{ items: { name: string; searches: number }[] }>;
  revenueSummary(query: AnalyticsQuery): Promise<RevenueSummary>;
  bookings(query: { from: string; to: string; platform: AnalyticsQuery["platform"]; cursor?: string }): Promise<BookingPage>;
  dropsSummary(query: AnalyticsQuery): Promise<DropsSummary>;
  topDropEvents(query: { from: string; to: string; platform: AnalyticsQuery["platform"]; limit?: number }): Promise<{ items: DropEventItem[] }>;
  notificationRules(): Promise<NotificationRules>;
  updateNotificationRules(body: NotificationRules): Promise<NotificationRules>;
  templates(): Promise<{ items: TemplateSummary[] }>;
  template(key: string): Promise<TemplateDetail>;
  updateTemplate(key: string, body: { title: string; body: string }): Promise<TemplateDetail>;
  toggleTemplate(key: string, body: { enabled: boolean }): Promise<TemplateSummary>;
  templateVersions(key: string): Promise<{ items: TemplateVersion[] }>;
  abTests(): Promise<{ items: AbTest[] }>;
  segments(): Promise<{ items: Segment[] }>;
  campaigns(): Promise<{ items: CampaignSummary[] }>;
  createCampaign(body: { name: string }): Promise<Campaign>;
  updateCampaign(id: string, patch: CampaignPatch): Promise<Campaign>;
  estimateCampaign(id: string): Promise<{ audience: number }>;
  testCampaign(id: string): Promise<{ sent: true }>;
  scheduleCampaign(id: string, body: { confirm: "SEND" }): Promise<Campaign>;
  cancelCampaign(id: string): Promise<Campaign>;
  campaign(id: string): Promise<Campaign>;
  automationEvents(): Promise<{ items: AutomationEvent[] }>;
  automationAttributes(): Promise<{ items: AutomationAttribute[] }>;
  automations(): Promise<{ items: AutomationSummary[] }>;
  createAutomation(body: { name: string }): Promise<Automation>;
  automation(id: string): Promise<Automation>;
  updateAutomation(id: string, body: Automation): Promise<Automation>;
  toggleAutomation(id: string, body: { enabled: boolean }): Promise<AutomationSummary>;
  testAutomation(id: string): Promise<{ sent: true }>;
  automationStats(id: string, query: { from: string; to: string }): Promise<AutomationStats>;
  activity(query: { cursor?: string; actor?: string; type?: string }): Promise<ActivityPage>;
  team(): Promise<{ items: TeamMember[] }>;
  invite(body: { email: string }): Promise<{ invited: true }>;
  removeMember(id: string): Promise<void>;
  sessions(): Promise<{ items: AccountSession[] }>;
  revokeSession(id: string): Promise<void>;
  revokeAllSessions(): Promise<void>;

  /**
   * Passkeys. `addPasskey` wraps the server's two-step options/verify exchange
   * plus the browser's `startRegistration()`, the same way `passkeyLogin()`
   * wraps the sign-in exchange — so no screen has to know about WebAuthn
   * ceremony, and the mock can stay a plain function.
   */
  passkeys(): Promise<{ items: Passkey[] }>;
  addPasskey(name: string): Promise<Passkey>;
  removePasskey(id: string): Promise<void>;

  /** Invite, outside the signed-in layout — there is no session yet. */
  checkInvite(body: { token: string }): Promise<{ email: string }>;
  startInvite(body: { token: string; name: string; password: string }): Promise<InviteSetup>;
  finishInvite(body: { token: string; code: string }): Promise<{ user: AdminUser }>;

  forgotPassword(body: { email: string }): Promise<Record<string, never>>;
  resetPassword(body: { token: string; password: string }): Promise<Record<string, never>>;
}

let api: AdminApi = httpApi;

/**
 * Call once before the app renders. The sample client is loaded only when
 * VITE_USE_MOCK is "true", so production builds don't contain sample data.
 */
export async function initApi(): Promise<void> {
  if (import.meta.env.VITE_USE_MOCK === "true") {
    const { createMockApi } = await import("@/api/mock/index");
    api = createMockApi();
  }
}

export function getApi(): AdminApi {
  return api;
}

export function isMockMode(): boolean {
  return import.meta.env.VITE_USE_MOCK === "true";
}
