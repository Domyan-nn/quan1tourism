import { api, ApiError } from "@quan1/api-client";
import { JOURNEY_QUEUE_KEY, createJourneyOutbox, createRunId, journeyResult } from "@quan1/contracts";

// Queued in this browser so actions taken offline are sent when it reconnects.
export const journeys = createJourneyOutbox({
  load: () => localStorage.getItem(JOURNEY_QUEUE_KEY),
  save: (queue) => {
    if (queue.length) localStorage.setItem(JOURNEY_QUEUE_KEY, JSON.stringify(queue));
    else localStorage.removeItem(JOURNEY_QUEUE_KEY);
  },
}, async (event) => {
  try {
    await api<void>("/journeys", { method: "POST", body: JSON.stringify(event) });
    return "sent";
  } catch (error) {
    return journeyResult(error instanceof ApiError && error.status ? error.status : null);
  }
});

export function newRunId(): string {
  return createRunId(crypto.getRandomValues(new Uint8Array(16)));
}

window.addEventListener("online", () => { void journeys.flush(); });
