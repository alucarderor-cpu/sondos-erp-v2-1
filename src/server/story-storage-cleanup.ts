export function isSafeStoryStoragePath(value: unknown): value is string {
  const path = String(value ?? '');
  if (path.length > 512 || !path.startsWith("stories/") || path.includes("\\\\") || /[\\u0000-\\u001f\\u007f]/.test(path)) return false;
  const parts = path.split("/");
  if (parts.length !== 2 || parts[0] !== "stories" || !parts[1] || parts[1] === "." || parts[1] === "..") return false;
  return /^[\\p{L}\\p{N}._-]+$/u.test(parts[1]);
}

export interface StoryStorageCleanupState {
  status: "pending" | "deleted";
  storagePath: string;
  attempts: number;
  lastError?: string;
}

export function parseStoryStorageCleanupState(
  value: string,
  legacyBeforeData = "",
  recordId = "",
): StoryStorageCleanupState | null {
  try {
    const parsed = JSON.parse(value) as Partial<StoryStorageCleanupState> & { storageDeleted?: boolean };
    if ((parsed.status === "pending" || parsed.status === "deleted") &&
        typeof parsed.storagePath === "string" &&
        isSafeStoryStoragePath(parsed.storagePath) &&
        Number.isFinite(Number(parsed.attempts))) {
      return {
        status: parsed.status,
        storagePath: parsed.storagePath,
        attempts: Math.max(0, Math.floor(Number(parsed.attempts))),
        ...(typeof parsed.lastError === "string" ? { lastError: parsed.lastError } : {}),
      };
    }

    // Older releases wrote only { storageDeleted: false } to the audit row.
    // Recover their exact storage path from beforeData so those orphaned
    // objects can be retried instead of being permanently stranded.
    if (parsed.storageDeleted === false && isSafeStoryStoragePath(recordId)) {
      const before = JSON.parse(legacyBeforeData) as { storagePath?: unknown };
      if (before.storagePath === recordId) {
        return { status: "pending", storagePath: recordId, attempts: 0 };
      }
    }
    return null;
  } catch {
    return null;
  }
}

export function serializeStoryStorageCleanupState(state: StoryStorageCleanupState): string {
  return JSON.stringify(state);
}
