import type { AdminUser } from "@/api/types";

const FLAG = "lokips-admin-mock-signed-in";
const EMAIL = "lokips-admin-mock-email";

type Listener = () => void;

let user: AdminUser | null = null;
let memoryOn = false;
let memoryEmail: string | null = null;
const listeners = new Set<Listener>();

export function getSessionUser(): AdminUser | null {
  return user;
}

export function setSessionUser(next: AdminUser | null) {
  user = next;
  listeners.forEach((listener) => listener());
}

export function subscribeSession(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function markMockSignedIn(email: string) {
  memoryOn = true;
  memoryEmail = email;
  try {
    sessionStorage.setItem(FLAG, "1");
    sessionStorage.setItem(EMAIL, email);
  } catch {
    // Storage can throw in a private webview. This tab still stays signed in.
  }
}

export function clearMockSignedIn() {
  memoryOn = false;
  memoryEmail = null;
  try {
    sessionStorage.removeItem(FLAG);
    sessionStorage.removeItem(EMAIL);
  } catch {
    // Ignore blocked storage.
  }
}

export function mockSignedInEmail(): string | null {
  try {
    if (sessionStorage.getItem(FLAG) === "1") {
      return sessionStorage.getItem(EMAIL) || memoryEmail || "member1@example.com";
    }
  } catch {
    // Fall through to the in-memory flag.
  }
  if (!memoryOn) return null;
  return memoryEmail || "member1@example.com";
}
