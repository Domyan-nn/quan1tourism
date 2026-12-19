import { File, Paths } from "expo-file-system";
import * as Crypto from "expo-crypto";
import { createJourneyOutbox, createRunId, journeyResult } from "@quan1/contracts";
import { ApiError, request } from "../../services/api";

// A file, not SecureStore: the queue can exceed secure-storage value limits and
// holds only anonymous run ids, release ids and stop ids.
const queue = new File(Paths.document, "journey-queue.json");

export const journeys = createJourneyOutbox({
  load: async () => queue.exists ? await queue.text() : null,
  save: (events) => {
    if (!events.length) { if (queue.exists) queue.delete(); return; }
    if (!queue.exists) queue.create({ intermediates: true });
    queue.write(JSON.stringify(events));
  },
}, async (event) => {
  try {
    await request<void>("/journeys", { method: "POST", body: JSON.stringify(event) });
    return "sent";
  } catch (error) {
    // Network failures and timeouts reach here as non-HTTP errors and are retried.
    return journeyResult(error instanceof ApiError ? error.status : null);
  }
});

export function newRunId(): string {
  return createRunId(Crypto.getRandomBytes(16));
}
