import type {
  AbTest,
  AccountSession,
  ActivityItem,
  Automation,
  AutomationAttribute,
  AutomationEvent,
  Booking,
  Campaign,
  NotificationRules,
  Passkey,
  Segment,
  TemplateDetail,
  TemplateVersion,
} from "@/api/types";
import { addIstDays, istParts, istWallToUtc } from "@/lib/time";

export interface TemplateRecord extends TemplateDetail {
  sends7d: number;
  openRate7d: number;
  versions: TemplateVersion[];
}

export interface ActivityRecord extends ActivityItem {
  type: string;
}

export interface MockState {
  lastUpdated: string;
  rules: NotificationRules;
  templates: TemplateRecord[];
  abTests: AbTest[];
  segments: Segment[];
  campaigns: Campaign[];
  events: AutomationEvent[];
  attributes: AutomationAttribute[];
  automations: Automation[];
  automationRates: Record<string, { triggered7d: number; sent7d: number; openRate7d: number; goalRate7d: number }>;
  activity: ActivityRecord[];
  team: { id: string; name: string; email: string; lastActiveAt: string }[];
  sessions: AccountSession[];
  passkeys: Passkey[];
  bookings: Booking[];
  authFailures: number;
  lockedUntil: number;
  challenge: { id: string; email: string } | null;
  seq: number;
}

export function createState(now = new Date()): MockState {
  const iso = (daysAgo: number, hour = 10, minute = 0) => {
    const parts = addIstDays(istParts(now), -daysAgo);
    return istWallToUtc(parts.y, parts.m, parts.d, hour, minute).toISOString();
  };

  const templates: TemplateRecord[] = [
    record(
      {
        key: "new_like",
        name: "New like",
        category: "capped_activity",
        enabled: true,
        title: "{name} liked your post",
        body: "Open Lokips to see the post they liked.",
        variables: ["name"],
        version: 3,
        sampleValues: { name: "Member 4" },
      },
      18420,
      0.31,
      iso(6),
      iso(20),
    ),
    record(
      {
        key: "new_follow",
        name: "New follower",
        category: "capped_activity",
        enabled: true,
        title: "{name} followed you",
        body: "See their profile and posts on Lokips.",
        variables: ["name"],
        version: 2,
        sampleValues: { name: "Member 5" },
      },
      6420,
      0.28,
      iso(4),
      iso(18),
    ),
    record(
      {
        key: "new_reply",
        name: "New reply",
        category: "capped_activity",
        enabled: true,
        title: "New reply on your post",
        body: "{name} replied. Open the thread to read it.",
        variables: ["name"],
        version: 4,
        sampleValues: { name: "Member 6" },
      },
      9104,
      0.36,
      iso(2),
      iso(12),
    ),
    record(
      {
        key: "weekly_digest",
        name: "Weekly digest",
        category: "capped_reengage",
        enabled: false,
        title: "Your week on Lokips",
        body: "You have {count} new updates from people you follow.",
        variables: ["count"],
        version: 5,
        sampleValues: { count: "12" },
      },
      0,
      0.18,
      iso(1),
      iso(30),
    ),
    record(
      {
        key: "booking_paid",
        name: "Booking paid",
        category: "transactional",
        enabled: true,
        title: "Booking {booking_id} is paid",
        body: "Open Developer Help to see the booking details.",
        variables: ["booking_id"],
        version: 2,
        sampleValues: { booking_id: "BK-1001" },
      },
      860,
      0.64,
      iso(3),
      iso(15),
    ),
    record(
      {
        key: "welcome",
        name: "Welcome",
        category: "exempt",
        enabled: true,
        title: "Welcome to Lokips",
        body: "Post, reply, and search tools on Web Network.",
        variables: [],
        version: 1,
        sampleValues: {},
      },
      2210,
      0.52,
      iso(9),
      iso(9),
    ),
    ...dropTemplates().map((item, index) =>
      record(item, 420 + index * 180, 0.18 + (index % 5) * 0.03, iso(index % 9), iso(10 + index)),
    ),
    record(
      {
        key: "inapp_tip",
        name: "In-app tip",
        category: "inapp",
        enabled: true,
        title: "Add a short bio",
        body: "A bio helps people know what you post about.",
        variables: [],
        version: 1,
        sampleValues: {},
      },
      3100,
      0.14,
      iso(8),
      iso(8),
    ),
  ];

  const bookings: Booking[] = Array.from({ length: 24 }, (_, index) => {
    const n = index + 1;
    const statuses = ["paid", "pending", "refunded"] as const;
    const status = statuses[index % 5 === 4 ? 2 : index % 4 === 3 ? 1 : 0];
    return {
      id: `BK-${1000 + n}`,
      at: iso(index % 14, 9 + (index % 8), (index * 7) % 60),
      type: index % 2 === 0 ? "developer_help" : "instant_help",
      amountPaise: (index % 2 === 0 ? 149900 : 19900) + index * 1000,
      status,
    };
  });

  const profilePhoto: Automation = {
    id: "auto_profile_photo",
    name: "Add a profile photo",
    enabled: true,
    triggerEvent: "left_edit_profile",
    conditions: [{ attribute: "has_profile_photo", op: "is", value: false }],
    delay: { value: 10, unit: "minutes" },
    cancelIfEvent: "profile_photo_added",
    title: "Add a profile photo",
    body: "Help people recognise you when you post and reply on Lokips.",
    deepLink: "edit_profile",
    frequency: "every_7_days",
    goal: { event: "profile_photo_added", withinHours: 24 },
  };

  return {
    lastUpdated: now.toISOString(),
    rules: {
      dailyCap: 5,
      quietStart: "00:00",
      quietEnd: "08:00",
      titleMax: 40,
      bodyMax: 90,
      bannedWords: ["guaranteed", "act now", "free money"],
      noEmoji: true,
      noExclamation: true,
    },
    templates,
    abTests: [
      {
        templateKey: "new_like",
        a: { title: "{name} liked your post", body: "Open Lokips to see the post they liked.", sends: 2400, opens: 528 },
        b: { title: "{name} liked a post", body: "Tap to open the post on Lokips.", sends: 2380, opens: 738 },
        split: "80/20",
        winner: "b",
      },
      {
        templateKey: "weekly_digest",
        a: { title: "Your week on Lokips", body: "You have {count} new updates from people you follow.", sends: 180, opens: 32 },
        b: { title: "This week on Lokips", body: "{count} updates are waiting from people you follow.", sends: 176, opens: 34 },
        split: "50/50",
        winner: null,
      },
      {
        templateKey: "drop_like",
        a: { title: "{name} liked your drop", body: "Your moment hit. See who else watched.", sends: 2100, opens: 462 },
        b: { title: "Your drop got a like", body: "{name} liked it. Your drop is doing its thing.", sends: 2080, opens: 540 },
        split: "50/50",
        winner: null,
      },
    ],
    segments: [
      { id: "all", name: "All users", description: "Everyone with an account, except house and staff accounts." },
      { id: "android", name: "Android users", description: "People whose latest session was on Android." },
      { id: "ios", name: "iOS users", description: "People whose latest session was on iOS." },
      { id: "inactive_7", name: "Inactive for 7+ days", description: "No session in the last 7 days." },
      { id: "joined_30", name: "Joined in the last 30 days", description: "Accounts created in the last 30 days." },
      { id: "dropped_7", name: "Dropped in the last 7 days", description: "People who posted at least one drop in the last 7 days." },
      { id: "never_dropped", name: "Never dropped", description: "People who have never posted a drop." },
      { id: "event_30", name: "Dropped in an event (30 days)", description: "People who posted into a Drop event in the last 30 days." },
    ],
    campaigns: [
      {
        id: "cmp_diwali",
        name: "Diwali",
        status: "scheduled",
        audience: 48000,
        sendAt: iso(-1, 19, 0),
        openRate: null,
        segmentId: "all",
        title: "Diwali on Lokips",
        body: "See what people are posting today.",
        deepLink: "home",
        delivered: null,
        opened: null,
        optedOut: null,
      },
      {
        id: "cmp_tools",
        name: "Weekly tools",
        status: "sent",
        audience: 12000,
        sendAt: iso(3, 11, 30),
        openRate: 0.27,
        segmentId: "joined_30",
        title: "Tools people searched",
        body: "Open Web Network to see the tools trending this week.",
        deepLink: "web_network",
        delivered: 11840,
        opened: 3197,
        optedOut: 46,
      },
      {
        id: "cmp_draft",
        name: "Draft message",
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
      },
      {
        id: "cmp_cancelled",
        name: "Cancelled send",
        status: "cancelled",
        audience: 8600,
        sendAt: iso(2, 18, 0),
        openRate: null,
        segmentId: "inactive_7",
        title: "We saved a place for you",
        body: "Open Lokips to catch up on posts from this week.",
        deepLink: "home",
        delivered: null,
        opened: null,
        optedOut: null,
      },
    ],
    events: [
      { key: "left_edit_profile", label: "Left Edit profile", description: "The user closed Edit profile." },
      { key: "profile_photo_added", label: "Profile photo added", description: "The user added a profile photo." },
      { key: "signed_up", label: "Signed up", description: "The user created an account." },
      { key: "completed_profile", label: "Completed profile", description: "The user finished their profile." },
      { key: "first_post", label: "First post", description: "The user published their first post." },
      { key: "opened_app", label: "Opened the app", description: "The user opened Lokips." },
      { key: "posted_drop", label: "Posted a drop", description: "The user posted a drop." },
      { key: "dropped_in_event", label: "Dropped in an event", description: "The user posted a drop into a Drop event." },
      { key: "opened_drop_event", label: "Opened a Drop event", description: "The user opened a Drop event." },
      { key: "created_drop_event", label: "Created a Drop event", description: "The user created a Drop event." },
      { key: "left_drops", label: "Left Drops", description: "The user closed Drops." },
      { key: "searched_web_network", label: "Searched Web Network", description: "The user searched Web Network." },
    ],
    attributes: [
      { key: "has_profile_photo", label: "Has profile photo", type: "boolean" },
      { key: "has_bio", label: "Has bio", type: "boolean" },
      { key: "posts_count", label: "Posts count", type: "number" },
      { key: "days_since_signup", label: "Days since signup", type: "number" },
      { key: "platform", label: "Platform", type: "enum", options: ["iOS", "Android", "Web"] },
      { key: "has_posted_drop", label: "Has posted a drop", type: "boolean" },
      { key: "drops_posted_7d", label: "Drops posted in the last 7 days", type: "number" },
      { key: "has_created_drop_event", label: "Has created a Drop event", type: "boolean" },
    ],
    automations: [
      profilePhoto,
      {
        id: "auto_return",
        name: "Come back this week",
        enabled: false,
        triggerEvent: "signed_up",
        conditions: [],
        delay: { value: 1, unit: "days" },
        cancelIfEvent: "opened_app",
        title: "See what is new",
        body: "Open Lokips to read posts from the last few days.",
        deepLink: "home",
        frequency: "every_7_days",
        goal: { event: "opened_app", withinHours: 48 },
      },
      {
        id: "auto_tools",
        name: "Try Web Network",
        enabled: true,
        triggerEvent: "opened_app",
        conditions: [{ attribute: "days_since_signup", op: "gte", value: 2 }],
        delay: { value: 1, unit: "hours" },
        cancelIfEvent: "searched_web_network",
        title: "Search tools on Web Network",
        body: "Find a tool, then open it from the results.",
        deepLink: "web_network",
        frequency: "once",
        goal: { event: "searched_web_network", withinHours: 24 },
      },
      {
        id: "auto_first_drop",
        name: "Post your first drop",
        enabled: false,
        triggerEvent: "signed_up",
        conditions: [{ attribute: "has_posted_drop", op: "is", value: false }],
        delay: { value: 1, unit: "days" },
        cancelIfEvent: "posted_drop",
        title: "Drop your first moment",
        body: "What did today look like? Share one photo or clip.",
        deepLink: "drop_composer",
        frequency: "once",
        goal: { event: "posted_drop", withinHours: 48 },
      },
    ],
    automationRates: {
      auto_profile_photo: { triggered7d: 1280, sent7d: 940, openRate7d: 0.34, goalRate7d: 0.22 },
      auto_return: { triggered7d: 640, sent7d: 0, openRate7d: 0, goalRate7d: 0 },
      auto_tools: { triggered7d: 2100, sent7d: 1660, openRate7d: 0.19, goalRate7d: 0.11 },
      auto_first_drop: { triggered7d: 0, sent7d: 0, openRate7d: 0, goalRate7d: 0 },
    },
    activity: [
      { id: "act_1", at: iso(0, 9, 10), actor: "Member 1", action: "switched off template", target: "weekly_digest", type: "template" },
      { id: "act_2", at: iso(0, 8, 40), actor: "Member 2", action: "scheduled campaign", target: "Diwali", type: "campaign" },
      { id: "act_3", at: iso(1, 16, 5), actor: "Member 2", action: "edited template", target: "new_reply", type: "template" },
      { id: "act_4", at: iso(1, 12, 20), actor: "Member 3", action: "turned on automation", target: "Add a profile photo", type: "automation" },
      { id: "act_5", at: iso(2, 18, 15), actor: "Member 1", action: "updated rules", target: "quiet hours", type: "rules" },
      { id: "act_6", at: iso(2, 11, 0), actor: "Member 4", action: "invited", target: "member4@example.com", type: "team" },
      { id: "act_7", at: iso(3, 15, 45), actor: "Member 2", action: "sent campaign", target: "Weekly tools", type: "campaign" },
      { id: "act_8", at: iso(4, 10, 5), actor: "Member 3", action: "edited automation", target: "Try Web Network", type: "automation" },
      { id: "act_9", at: iso(5, 13, 30), actor: "Member 1", action: "restored template", target: "new_like", type: "template" },
      { id: "act_10", at: iso(6, 17, 10), actor: "Member 4", action: "cancelled campaign", target: "Cancelled send", type: "campaign" },
      { id: "act_11", at: iso(7, 9, 50), actor: "Member 2", action: "edited template", target: "drop_like", type: "template" },
      { id: "act_12", at: iso(8, 14, 25), actor: "Member 3", action: "turned off automation", target: "Come back this week", type: "automation" },
      { id: "act_13", at: iso(9, 11, 40), actor: "Member 1", action: "removed team member", target: "Member 5", type: "team" },
      { id: "act_14", at: iso(10, 16, 5), actor: "Member 4", action: "sent a test", target: "Diwali", type: "campaign" },
      { id: "act_15", at: iso(11, 8, 55), actor: "Member 2", action: "edited rules", target: "daily limit", type: "rules" },
      { id: "act_16", at: iso(12, 19, 20), actor: "Member 3", action: "edited template", target: "welcome", type: "template" },
    ],
    team: [
      { id: "mem_1", name: "Member 1", email: "member1@example.com", lastActiveAt: iso(0, 9, 12) },
      { id: "mem_2", name: "Member 2", email: "member2@example.com", lastActiveAt: iso(0, 8, 40) },
      { id: "mem_3", name: "Member 3", email: "member3@example.com", lastActiveAt: iso(1, 16, 5) },
      { id: "mem_4", name: "Member 4", email: "member4@example.com", lastActiveAt: iso(2, 11, 2) },
    ],
    sessions: [
      { id: "ses_1", device: "Phone", location: "City 1", lastActiveAt: now.toISOString(), current: true },
      { id: "ses_2", device: "Desktop", location: "City 2", lastActiveAt: iso(1, 21, 10), current: false },
    ],
    passkeys: [{ id: "pk_1", name: "iPhone", createdAt: iso(30, 9, 0), lastUsedAt: iso(0, 8, 12) }],
    bookings,
    authFailures: 0,
    lockedUntil: 0,
    challenge: null,
    seq: 100,
  };
}

function dropTemplates() {
  const sample = {
    name: "Member 4",
    count: "1200",
    event: "IND vs AUS Wankhede",
    drops: "86",
    people: "40",
    reply_snippet: "That angle was perfect",
  };
  const rows: {
    key: string;
    name: string;
    category: TemplateRecord["category"];
    title: string;
    body: string;
    variables: string[];
  }[] = [
    { key: "drop_like", name: "Drop like", category: "exempt", title: "{name} liked your drop", body: "Your moment hit. See who else watched.", variables: ["name"] },
    { key: "drop_reply", name: "Drop reply", category: "exempt", title: "{name} replied to your drop", body: "{reply_snippet}", variables: ["name", "reply_snippet"] },
    { key: "mention_in_drop", name: "Mention in a drop", category: "capped_activity", title: "{name} mentioned you in a drop", body: "You're in their moment. Take a look.", variables: ["name"] },
    { key: "drop_views_milestone", name: "Drop views milestone", category: "capped_activity", title: "{count} people watched your drop", body: "Your moment is getting seen. Drop another while it's hot.", variables: ["count"] },
    { key: "following_dropped", name: "Following dropped", category: "capped_activity", title: "{name} just dropped", body: "Fresh moment from {name}. Tap to watch.", variables: ["name"] },
    { key: "drop_event_first", name: "First drop in an event", category: "capped_activity", title: "First drop in {event}", body: "Someone just dropped in your event. It's officially on.", variables: ["event"] },
    { key: "drop_event_activity", name: "Drop event activity", category: "capped_activity", title: "{count} people dropped in {event}", body: "Your event is filling up. Go see the moments.", variables: ["count", "event"] },
    { key: "drop_event_ending", name: "Drop event ending", category: "capped_activity", title: "{event} closes in 1 hour", body: "Last call for drops. Add yours before it wraps.", variables: ["event"] },
    { key: "drop_event_recap", name: "Drop event recap", category: "capped_activity", title: "{event} wrapped", body: "{drops} drops from {people} people. That was a whole moment.", variables: ["event", "drops", "people"] },
    { key: "nudge_first_drop_d1", name: "First drop, day 1", category: "capped_nudge", title: "Drop your first moment", body: "What did today look like? Share one photo or clip.", variables: [] },
    { key: "nudge_first_drop_d4", name: "First drop, day 4", category: "capped_nudge", title: "Your Drops tray is empty", body: "Show people your day. One drop is all it takes.", variables: [] },
    { key: "nudge_comeback_drop_d3", name: "Comeback drop, day 3", category: "capped_nudge", title: "No drops in 3 days", body: "Share what today looked like. Your followers see it first.", variables: [] },
    { key: "nudge_comeback_drop_d7", name: "Comeback drop, day 7", category: "capped_nudge", title: "Back with a drop?", body: "A week without one. Share a moment whenever you're ready.", variables: [] },
  ];
  return rows.map((row) => ({
    key: row.key,
    name: row.name,
    category: row.category,
    enabled: true,
    title: row.title,
    body: row.body,
    variables: row.variables,
    version: 1,
    sampleValues: Object.fromEntries(row.variables.map((name) => [name, sample[name as keyof typeof sample]])),
  }));
}

function record(
  detail: Omit<TemplateDetail, "enabled"> & { enabled: boolean },
  sends7d: number,
  openRate7d: number,
  recent: string,
  older: string,
): TemplateRecord {
  const versions: TemplateVersion[] = [
    { version: detail.version, at: recent, by: "Member 1", title: detail.title, body: detail.body },
  ];
  if (detail.version > 1) {
    versions.push({
      version: detail.version - 1,
      at: older,
      by: "Member 2",
      title: detail.title,
      body: detail.body,
    });
  }
  return { ...detail, sends7d, openRate7d, versions };
}
