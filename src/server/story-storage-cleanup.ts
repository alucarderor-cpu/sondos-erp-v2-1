export interface StoryStorageCleanupState {
  status: "pending" | "deleted";
  storagePath: string;
  attempts: number;
  lastError?: string;
}

export function parseStoryStorageCleanupState(value: string): StoryStorageCleanupState | null {
  try {
    const parsed = JSON.parse(value) as Partial<StoryStorageCleanupState>;
    if ((parsed.status !== "pending" && parsed.status !== "deleted") ||
        typeof parsed.storagePath !== "string" ||
        !parsed.storagePath.startsWith("stories/") ||
        !Number.isFinite(Number(parsed.attempts))) return null;
    return {
      status: parsed.status,
      storagePath: parsed.storagePath,
      attempts: Math.max(0, Math.floor(Number(parsed.attempts))),
      ...(typeof parsed.lastError === "string" ? { lastError: parsed.lastError } : {}),
    };
  } catch {
    return null;
  }
}

export function serializeStoryStorageCleanupState(state: StoryStorageCleanupState): string {
  return JSON.stringify(state);
}
