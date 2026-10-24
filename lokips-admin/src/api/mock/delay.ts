import { ApiError } from "@/api/errors";

type Listener = () => void;

let simulateErrors = false;
const listeners = new Set<Listener>();

export function getSimulateErrors(): boolean {
  return simulateErrors;
}

export function setSimulateErrors(next: boolean) {
  simulateErrors = next;
  listeners.forEach((listener) => listener());
}

export function subscribeSimulateErrors(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export async function waitForMock<T>(value: T, fallible = true): Promise<T> {
  const ms = 300 + Math.floor(Math.random() * 301);
  await new Promise((resolve) => setTimeout(resolve, ms));
  if (fallible && simulateErrors && Math.random() < 0.02) {
    throw new ApiError(503, "The sample service did not respond.");
  }
  return structuredClone(value);
}
