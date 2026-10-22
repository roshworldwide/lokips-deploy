import type {
  BookingStatus,
  BookingType,
  CampaignStatus,
  DeepLink,
  Frequency,
  TemplateArea,
  TemplateCategory,
} from "@/api/types";

export type { TemplateArea };

export const CATEGORY_LABEL: Record<TemplateCategory, string> = {
  exempt: "Unlimited",
  capped_activity: "Activity",
  capped_nudge: "Nudge",
  capped_reengage: "Re-engagement",
  transactional: "Transactional",
  inapp: "In-app",
};

export const TEMPLATE_AREAS: { id: "all" | TemplateArea; label: string }[] = [
  { id: "all", label: "All" },
  { id: "social", label: "Social" },
  { id: "drops", label: "Drops" },
  { id: "web_network", label: "Web Network" },
  { id: "nudges", label: "Nudges" },
  { id: "account", label: "Account" },
];

/**
 * The backend sends `area` on each template. This fallback groups the
 * Notifications v3 keys (and the sample keys) when it doesn't.
 */
export function templateArea(key: string, area?: TemplateArea): TemplateArea {
  if (area) return area;
  if (key.includes("drop")) return "drops";
  if (key.startsWith("wn_") || key.includes("_wn") || key.includes("web_network")) return "web_network";
  if (key.startsWith("tx_") || key === "booking_paid" || key === "welcome") return "account";
  if (
    key.startsWith("nudge_") ||
    key.startsWith("reengage_") ||
    key.startsWith("inapp_") ||
    key === "weekly_digest"
  ) {
    return "nudges";
  }
  return "social";
}

export const DEEP_LINKS: { value: DeepLink; label: string }[] = [
  { value: "home", label: "Home" },
  { value: "drops", label: "Drops" },
  { value: "web_network", label: "Web Network" },
  { value: "profile", label: "Profile" },
  { value: "edit_profile", label: "Edit profile" },
  { value: "developer_help", label: "Developer Help" },
  { value: "drop_composer", label: "Drop composer" },
];

export function deepLinkLabel(value: DeepLink | null): string {
  return DEEP_LINKS.find((item) => item.value === value)?.label ?? "Home";
}

export const FREQUENCY_OPTIONS: { value: Frequency; label: string }[] = [
  { value: "once", label: "Once ever" },
  { value: "every_7_days", label: "Once every 7 days" },
  { value: "every_30_days", label: "Once every 30 days" },
];

export function frequencyLabel(value: Frequency): string {
  return FREQUENCY_OPTIONS.find((item) => item.value === value)?.label ?? value;
}

export const CAMPAIGN_STATUS_LABEL: Record<CampaignStatus, string> = {
  draft: "Draft",
  scheduled: "Scheduled",
  sending: "Sending",
  sent: "Sent",
  cancelled: "Cancelled",
};

export const BOOKING_TYPE_LABEL: Record<BookingType, string> = {
  developer_help: "Developer Help",
  instant_help: "Instant Help",
};

export const BOOKING_STATUS_LABEL: Record<BookingStatus, string> = {
  paid: "Paid",
  pending: "Pending",
  refunded: "Refunded",
};

export function opLabel(op: "is" | "is_not" | "gte" | "lte"): string {
  if (op === "is") return "is";
  if (op === "is_not") return "is not";
  if (op === "gte") return "at least";
  return "at most";
}
