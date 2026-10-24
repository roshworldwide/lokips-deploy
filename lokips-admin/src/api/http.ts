import { startAuthentication, startRegistration } from "@simplewebauthn/browser";
import type { AdminApi } from "@/api/client";
import { ApiError } from "@/api/errors";
import { setSessionUser } from "@/lib/session";
import type { AdminUser, AnalyticsQuery, MetricKey, Passkey } from "@/api/types";

/** Pages that work without a session. A 401 there never redirects to the login screen. */
const PUBLIC_PATHS = ["/login", "/invite", "/forgot", "/reset"];

async function readMessage(response: Response, fallback: string): Promise<string> {
  try {
    const data = (await response.json()) as { message?: string };
    if (typeof data.message === "string" && data.message) return data.message;
  } catch {
    // Not JSON: use the fallback.
  }
  return fallback;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const base = import.meta.env.VITE_ADMIN_API_URL ?? "";
  const headers = new Headers(init?.headers);
  if (init?.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  const response = await fetch(`${base}${path}`, {
    ...init,
    headers,
    credentials: "include",
  });
  if (response.status === 401) {
    const message = await readMessage(response, "Sign in required.");
    // A 401 from sign-in, invite or reset calls is a wrong password or code: show its message, don't sign out.
    const authCall = path.startsWith("/admin/auth/") || path.startsWith("/admin/invites");
    if (!authCall) {
      setSessionUser(null);
      const here = typeof window !== "undefined" ? window.location.pathname : "/login";
      if (!PUBLIC_PATHS.some((prefix) => here.startsWith(prefix))) {
        const next = `${window.location.pathname}${window.location.search}`;
        window.location.assign(`/login?redirect=${encodeURIComponent(next)}`);
      }
    }
    throw new ApiError(401, message);
  }
  if (!response.ok) {
    throw new ApiError(response.status, await readMessage(response, "Something went wrong."));
  }
  if (response.status === 204) return undefined as T;
  const text = await response.text();
  if (!text) return undefined as T;
  return JSON.parse(text) as T;
}

function analyticsQuery(query: AnalyticsQuery): string {
  return qs({
    from: query.from,
    to: query.to,
    platform: query.platform,
    compare: query.compare ? "true" : "false",
  });
}

function qs(query: Record<string, string | undefined>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== "") params.set(key, value);
  }
  const text = params.toString();
  return text ? `?${text}` : "";
}

export const httpApi: AdminApi = {
  login: (body) => request("/admin/auth/login", { method: "POST", body: JSON.stringify(body) }),
  verify2fa: (body) => request("/admin/auth/2fa", { method: "POST", body: JSON.stringify(body) }),
  passkeyLogin: async () => {
    /**
     * Three steps, wrapped so the login screen stays a plain
     * `await getApi().passkeyLogin()` (spec 10.1 keeps this signature).
     *
     * `startAuthentication` is what talks to the platform authenticator. It
     * throws `NotAllowedError` when the person dismisses the sheet, which is
     * not a failure worth a red message — the caller sees it as a cancellation
     * and the server's challenge simply expires unused.
     */
    const { challengeId, options } = await request<{
      challengeId: string;
      options: Parameters<typeof startAuthentication>[0]["optionsJSON"];
    }>("/admin/auth/passkey/options", { method: "POST" });

    const response = await startAuthentication({ optionsJSON: options });

    return request<{ user: AdminUser }>("/admin/auth/passkey/verify", {
      method: "POST",
      body: JSON.stringify({ challengeId, response }),
    });
  },
  logout: () => request("/admin/auth/logout", { method: "POST" }),
  me: () => request("/admin/me"),
  lastUpdated: () => request("/admin/meta/last-updated"),
  overview: (query) => request(`/admin/metrics/overview${analyticsQuery(query)}`),
  timeseries: (query) =>
    request(
      `/admin/metrics/timeseries${analyticsQuery(query)}${analyticsQuery(query) ? "&" : "?"}metric=${encodeURIComponent(query.metric)}&interval=${query.interval}`,
    ),
  retention: (query) => request(`/admin/metrics/retention${analyticsQuery(query)}`),
  funnel: (query) => request(`/admin/metrics/funnel${analyticsQuery(query)}`),
  platformSplit: (query) => request(`/admin/metrics/platform-split${analyticsQuery(query)}`),
  topCategories: (query) => request(`/admin/metrics/top-categories${analyticsQuery(query)}`),
  revenueSummary: (query) => request(`/admin/revenue/summary${analyticsQuery(query)}`),
  bookings: (query) =>
    request(
      `/admin/revenue/bookings${qs({
        from: query.from,
        to: query.to,
        platform: query.platform,
        cursor: query.cursor,
      })}`,
    ),
  dropsSummary: (query) => request(`/admin/drops/summary${analyticsQuery(query)}`),
  topDropEvents: (query) =>
    request(
      `/admin/drops/events/top${qs({
        from: query.from,
        to: query.to,
        platform: query.platform,
        limit: String(query.limit ?? 5),
      })}`,
    ),
  notificationRules: () => request("/admin/notifications/rules"),
  updateNotificationRules: (body) =>
    request("/admin/notifications/rules", { method: "PUT", body: JSON.stringify(body) }),
  templates: () => request("/admin/notifications/templates"),
  template: (key) => request(`/admin/notifications/templates/${encodeURIComponent(key)}`),
  updateTemplate: (key, body) =>
    request(`/admin/notifications/templates/${encodeURIComponent(key)}`, {
      method: "PUT",
      body: JSON.stringify(body),
    }),
  toggleTemplate: (key, body) =>
    request(`/admin/notifications/templates/${encodeURIComponent(key)}/toggle`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  templateVersions: (key) => request(`/admin/notifications/templates/${encodeURIComponent(key)}/versions`),
  abTests: () => request("/admin/notifications/abtests"),
  segments: () => request("/admin/segments"),
  campaigns: () => request("/admin/notifications/campaigns"),
  createCampaign: (body) =>
    request("/admin/notifications/campaigns", { method: "POST", body: JSON.stringify(body) }),
  updateCampaign: (id, patch) =>
    request(`/admin/notifications/campaigns/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    }),
  estimateCampaign: (id) =>
    request(`/admin/notifications/campaigns/${encodeURIComponent(id)}/estimate`, { method: "POST" }),
  testCampaign: (id) =>
    request(`/admin/notifications/campaigns/${encodeURIComponent(id)}/test`, { method: "POST" }),
  scheduleCampaign: (id, body) =>
    request(`/admin/notifications/campaigns/${encodeURIComponent(id)}/schedule`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  cancelCampaign: (id) =>
    request(`/admin/notifications/campaigns/${encodeURIComponent(id)}/cancel`, { method: "POST" }),
  campaign: (id) => request(`/admin/notifications/campaigns/${encodeURIComponent(id)}`),
  automationEvents: () => request("/admin/automations/events"),
  automationAttributes: () => request("/admin/automations/attributes"),
  automations: () => request("/admin/automations"),
  createAutomation: (body) => request("/admin/automations", { method: "POST", body: JSON.stringify(body) }),
  automation: (id) => request(`/admin/automations/${encodeURIComponent(id)}`),
  updateAutomation: (id, body) =>
    request(`/admin/automations/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(body) }),
  toggleAutomation: (id, body) =>
    request(`/admin/automations/${encodeURIComponent(id)}/toggle`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  testAutomation: (id) => request(`/admin/automations/${encodeURIComponent(id)}/test`, { method: "POST" }),
  automationStats: (id, query) =>
    request(`/admin/automations/${encodeURIComponent(id)}/stats${qs({ from: query.from, to: query.to })}`),
  activity: (query) => request(`/admin/activity${qs({ cursor: query.cursor, actor: query.actor, type: query.type })}`),
  team: () => request("/admin/team"),
  invite: (body) => request("/admin/team/invite", { method: "POST", body: JSON.stringify(body) }),
  removeMember: (id) => request(`/admin/team/${encodeURIComponent(id)}`, { method: "DELETE" }),
  sessions: () => request("/admin/account/sessions"),
  revokeSession: (id) => request(`/admin/account/sessions/${encodeURIComponent(id)}`, { method: "DELETE" }),
  revokeAllSessions: () => request("/admin/account/sessions/revoke-all", { method: "POST" }),

  passkeys: () => request("/admin/account/passkeys"),
  addPasskey: async (name) => {
    const { challengeId, options } = await request<{
      challengeId: string;
      options: Parameters<typeof startRegistration>[0]["optionsJSON"];
    }>("/admin/account/passkeys/options", { method: "POST" });

    const response = await startRegistration({ optionsJSON: options });

    return request<Passkey>("/admin/account/passkeys/verify", {
      method: "POST",
      body: JSON.stringify({ challengeId, response, name }),
    });
  },
  removePasskey: (id) =>
    request(`/admin/account/passkeys/${encodeURIComponent(id)}`, { method: "DELETE" }),

  checkInvite: (body) => request("/admin/invites/check", { method: "POST", body: JSON.stringify(body) }),
  startInvite: (body) => request("/admin/invites/start", { method: "POST", body: JSON.stringify(body) }),
  finishInvite: (body) => request("/admin/invites/finish", { method: "POST", body: JSON.stringify(body) }),

  forgotPassword: (body) => request("/admin/auth/forgot", { method: "POST", body: JSON.stringify(body) }),
  resetPassword: (body) => request("/admin/auth/reset", { method: "POST", body: JSON.stringify(body) }),
};

export type { MetricKey };
