export type Platform = "all" | "ios" | "android" | "web";

export interface AnalyticsQuery {
  from: string;
  to: string;
  platform: Platform;
  compare: boolean;
}

export interface AdminUser {
  id: string;
  name: string;
  email: string;
}

/** One enrolled passkey, as the Account screen lists it. */
export interface Passkey {
  id: string;
  name: string;
  createdAt: string;
  lastUsedAt: string | null;
}

/** What the invite flow's second step returns: the QR payload and the secret. */
export interface InviteSetup {
  otpauthUrl: string;
  secret: string;
}

export type KpiFormat = "number" | "percent" | "inr";

export interface Kpi {
  key: string;
  label: string;
  value: number | null;
  previous: number | null;
  format: KpiFormat;
  spark: number[];
}

export type MetricKey =
  | "dau"
  | "wau"
  | "mau"
  | "signups"
  | "posts"
  | "replies"
  | "likes"
  | "reposts"
  | "drops_posted"
  | "drops_posted_account"
  | "drops_posted_event"
  | "drops_viewed"
  | "drop_views"
  | "drop_likes"
  | "drop_replies"
  | "drop_events_created"
  | "wn_searches"
  | "wn_tool_clicks"
  | "bookings"
  | "revenue_dev_help"
  | "revenue_instant_help";

export interface TimeseriesPoint {
  t: string;
  v: number;
}

export interface Timeseries {
  points: TimeseriesPoint[];
  previous?: TimeseriesPoint[];
}

export interface Cohort {
  week: string;
  size: number;
  pct: number[];
}

export interface FunnelStep {
  key: string;
  label: string;
  count: number;
}

export interface RevenueSummary {
  bookings: number;
  grossPaise: number;
  lokipsSharePaise: number;
  payoutsPendingPaise: number;
}

export interface DropsSummary {
  postedAccount: number;
  postedEvent: number;
  views: number;
  completedRate: number;
  dropperShareOfDau: number;
  likes: number;
  replies: number;
  eventsCreated: number;
  eventDrops: number;
  avgPeoplePerEvent: number;
  previous?: Omit<DropsSummary, "previous">;
}

export interface DropEventItem {
  id: string;
  name: string;
  status: "live" | "ended";
  drops: number;
  people: number;
  views: number;
  endsAt: string;
}

export type BookingType = "developer_help" | "instant_help";
export type BookingStatus = "paid" | "pending" | "refunded";

export interface Booking {
  id: string;
  at: string;
  type: BookingType;
  amountPaise: number;
  status: BookingStatus;
}

export interface BookingPage {
  items: Booking[];
  nextCursor: string | null;
}

export interface NotificationRules {
  dailyCap: number;
  quietStart: string;
  quietEnd: string;
  titleMax: number;
  bodyMax: number;
  bannedWords: string[];
  noEmoji: boolean;
  noExclamation: boolean;
}

export type TemplateCategory =
  | "exempt"
  | "capped_activity"
  | "capped_nudge"
  | "capped_reengage"
  | "transactional"
  | "inapp";

export type TemplateArea = "social" | "drops" | "web_network" | "nudges" | "account";

export interface TemplateSummary {
  key: string;
  name: string;
  category: TemplateCategory;
  /** Which filter chip the template shows under on the Templates tab. */
  area?: TemplateArea;
  enabled: boolean;
  sends7d: number;
  openRate7d: number;
}

export interface TemplateDetail {
  key: string;
  name: string;
  category: TemplateCategory;
  enabled: boolean;
  title: string;
  body: string;
  variables: string[];
  version: number;
  sampleValues: Record<string, string>;
}

export interface TemplateVersion {
  version: number;
  at: string;
  by: string;
  title: string;
  body: string;
}

export interface Variant {
  title: string;
  body: string;
  sends: number;
  opens: number;
}

export interface AbTest {
  templateKey: string;
  a: Variant;
  b: Variant;
  split: "50/50" | "80/20";
  winner: "a" | "b" | null;
}

export interface Segment {
  id: string;
  name: string;
  description: string;
}

export type CampaignStatus = "draft" | "scheduled" | "sending" | "sent" | "cancelled";

export type DeepLink =
  | "home"
  | "drops"
  | "web_network"
  | "profile"
  | "edit_profile"
  | "developer_help"
  | "drop_composer";

export interface CampaignSummary {
  id: string;
  name: string;
  status: CampaignStatus;
  audience: number | null;
  sendAt: string | null;
  openRate: number | null;
}

export interface Campaign extends CampaignSummary {
  segmentId: string | null;
  title: string;
  body: string;
  deepLink: DeepLink | null;
  delivered: number | null;
  opened: number | null;
  optedOut: number | null;
}

export interface CampaignPatch {
  segmentId?: string;
  title?: string;
  body?: string;
  deepLink?: DeepLink;
  sendAt?: string | null;
}

export interface AutomationEvent {
  key: string;
  label: string;
  description: string;
}

export type AttributeType = "boolean" | "number" | "enum";

export interface AutomationAttribute {
  key: string;
  label: string;
  type: AttributeType;
  options?: string[];
}

export type ConditionOp = "is" | "is_not" | "gte" | "lte";

export interface Condition {
  attribute: string;
  op: ConditionOp;
  value: string | number | boolean;
}

export type DelayUnit = "minutes" | "hours" | "days";
export type Frequency = "once" | "every_7_days" | "every_30_days";

export interface Automation {
  id: string;
  name: string;
  enabled: boolean;
  triggerEvent: string;
  conditions: Condition[];
  delay: { value: number; unit: DelayUnit };
  cancelIfEvent: string | null;
  title: string;
  body: string;
  deepLink: DeepLink;
  frequency: Frequency;
  goal: { event: string; withinHours: number } | null;
}

export interface AutomationSummary {
  id: string;
  name: string;
  triggerLabel: string;
  enabled: boolean;
  triggered7d: number;
  sent7d: number;
  openRate7d: number;
  goalRate7d: number;
}

export interface AutomationStats {
  triggered: number;
  cancelled: number;
  heldBack: number;
  sent: number;
  opened: number;
  goalReached: number;
  daily: { t: string; sent: number; opened: number }[];
}

export interface ActivityItem {
  id: string;
  at: string;
  actor: string;
  action: string;
  target: string;
}

export interface ActivityPage {
  items: ActivityItem[];
  nextCursor: string | null;
}

export interface TeamMember {
  id: string;
  name: string;
  email: string;
  lastActiveAt: string;
}

export interface AccountSession {
  id: string;
  device: string;
  location: string;
  lastActiveAt: string;
  current: boolean;
}
