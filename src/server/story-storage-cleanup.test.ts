// @ts-ignore Bun supplies this test module at runtime; it is not a browser dependency.
import { describe, expect, test } from "bun:test";
import { isSafeStoryStoragePath, parseStoryStorageCleanupState, serializeStoryStorageCleanupState } from "./story-storage-cleanup";

describe("story storage path validation", () => {
  test("accepts generated story object keys with Unicode filenames", () => {
    expect(isSafeStoryStoragePath("stories/1766000000000-a1b2c3d4-سجادة_01.xlsx")).toBe(true);
  });

  test("rejects traversal, nested paths, backslashes, control characters and other buckets", () => {
    expect(isSafeStoryStoragePath("../designs/file.xlsx")).toBe(false);
    expect(isSafeStoryStoragePath("stories/../designs/file.xlsx")).toBe(false);
    expect(isSafeStoryStoragePath("stories/folder/file.xlsx")).toBe(false);
    expect(isSafeStoryStoragePath("stories\\\\file.xlsx")).toBe(false);
    expect(isSafeStoryStoragePath("stories/file.xlsx\\n")).toBe(false);
    expect(isSafeStoryStoragePath("designs/file.xlsx")).toBe(false);
  });
});

describe("story storage cleanup queue state", () => {
  test("recognizes a pending cleanup with a safe story path", () => {
    expect(parseStoryStorageCleanupState(JSON.stringify({
      status: "pending", storagePath: "stories/123-file.xlsx", attempts: 1,
    }))).toEqual({ status: "pending", storagePath: "stories/123-file.xlsx", attempts: 1 });
  });

  test("recognizes a completed cleanup", () => {
    expect(parseStoryStorageCleanupState(JSON.stringify({
      status: "deleted", storagePath: "stories/123-file.xlsx", attempts: 2,
    }))?.status).toBe("deleted");
  });

  test("rejects malformed state and paths outside the stories prefix", () => {
    expect(parseStoryStorageCleanupState("{bad json")).toBeNull();
    expect(parseStoryStorageCleanupState(JSON.stringify({
      status: "pending", storagePath: "../designs/file.xlsx", attempts: 0,
    }))).toBeNull();
  });

  test("recovers failed cleanup records written by the previous release", () => {
    expect(parseStoryStorageCleanupState(
      '{"storageDeleted":false}',
      '{"fileName":"old.xlsx","storagePath":"stories/old-file.xlsx"}',
      "stories/old-file.xlsx",
    )).toEqual({
      status: "pending",
      storagePath: "stories/old-file.xlsx",
      attempts: 0,
    });
  });

  test("does not recover a legacy record when its audit path does not match", () => {
    expect(parseStoryStorageCleanupState(
      '{"storageDeleted":false}',
      '{"storagePath":"stories/another-file.xlsx"}',
      "stories/old-file.xlsx",
    )).toBeNull();
  });

  test("normalizes invalid attempt counts before serialization", () => {
    const value = serializeStoryStorageCleanupState({
      status: "pending", storagePath: "stories/file.xlsx", attempts: 3,
    });
    expect(parseStoryStorageCleanupState(value)?.attempts).toBe(3);
  });
});

describe("aborted story upload cleanup eligibility", () => {
  test("only safe story storage keys can be considered for cleanup", () => {
    expect(isSafeStoryStoragePath("stories/1766000000000-a1b2c3d4-قصات.xlsx")).toBe(true);
    expect(isSafeStoryStoragePath("stories/../../other-bucket/file.xlsx")).toBe(false);
    expect(isSafeStoryStoragePath("story-files/file.xlsx")).toBe(false);
  });
});
