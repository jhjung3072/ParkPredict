import type { components } from "@/shared/api/generated/parking";
import { breadcrumb } from "@/shared/telemetry/browser";
import type { Action } from "@/shared/telemetry/privacy";

type Schemas = components["schemas"];
type Payloads = {
  PARKING_SEARCHED: Schemas["InteractionSearch"];
  PARKING_SELECTED: Schemas["InteractionSelection"];
  AVAILABILITY_REQUESTED: Schemas["InteractionAvailability"];
  FEE_ESTIMATED: Schemas["InteractionFee"];
  RECOMMENDATION_EXECUTED: Schemas["InteractionRecommendation"];
  RECOMMENDATION_PRESET_CONFIRMED: Schemas["InteractionPresetConfirmed"];
  COMPARISON_EXECUTED: Schemas["InteractionComparison"];
};

const waiting: string[] = [];
let active = 0;
const retryStatuses = [429, 502, 503, 504];
const breadcrumbActions: Partial<Record<keyof Payloads, Action>> = {
  PARKING_SEARCHED: "search", PARKING_SELECTED: "selection", AVAILABILITY_REQUESTED: "availability",
  FEE_ESTIMATED: "fees", RECOMMENDATION_EXECUTED: "recommendation", COMPARISON_EXECUTED: "comparison",
};

function newId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, value => value.toString(16).padStart(2, "0")).join("");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}

export function startInteraction<T extends keyof Payloads>(eventType: T) {
  const eventId = newId();
  const occurredAt = new Date().toISOString();
  let completed = false;
  return (payload: Payloads[T]) => {
    if (completed) return;
    completed = true;
    const action = breadcrumbActions[eventType];
    if (action) breadcrumb(action);
    if (active + waiting.length >= 8) return;
    const body = JSON.stringify({ eventId, eventType, schemaVersion: 1, occurredAt, payload } satisfies Schemas["InteractionEventInput"]);
    waiting.push(body);
    flush();
  };
}

function flush() {
  while (active < 2) {
    const next = waiting.shift();
    if (!next) return;
    active++;
    void transmit(next).finally(() => { active--; flush(); });
  }
}

async function transmit(body: string) {
  if (await attempt(body)) {
    await new Promise(resolve => setTimeout(resolve, 250));
    await attempt(body);
  }
}

async function attempt(body: string) {
  try {
    const response = await fetch("/api/v1/analytics/events", {
      method: "POST", headers: { "Content-Type": "application/json" }, body,
      cache: "no-store", keepalive: true, signal: AbortSignal.timeout(4500), priority: "low",
    });
    if (!retryStatuses.includes(response.status)) return false;
    if (response.status === 503) {
      const problem = await response.json().catch(() => null);
      return problem?.code !== "ANALYTICS_DISABLED";
    }
    return true;
  } catch {
    return true;
  }
}
