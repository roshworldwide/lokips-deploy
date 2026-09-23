import { apiGet, apiPost } from "@/lib/apiClient";

export interface ApiUser {
  id: string;
  name: string;
  username: string;
  email: string;
  phone?: string | null;
}

export interface LoginPayload {
  identifier: string; // email or username
  password: string;
}

export interface SessionResponse {
  token: string;
  user: ApiUser;
}

export const login = (payload: LoginPayload) => apiPost<SessionResponse>("/auth/login", payload);

export const fetchMe = () => apiGet<{ user: ApiUser }>("/auth/me").then((r) => r.user);

export async function logout(): Promise<void> {
  try {
    await apiPost<{ ok: true }>("/auth/logout");
  } catch {
    // best-effort — the client clears its local session regardless
  }
}
