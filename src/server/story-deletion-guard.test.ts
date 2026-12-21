// @ts-ignore Bun supplies this test module at runtime; it is not a browser dependency.
import { describe, expect, test } from "bun:test";
import { hasLegacyFinishedGoodsLotForStoryFile } from "./story-deletion-guard";

describe("legacy finished-goods story deletion guard", () => {
  test("keeps a legacy lot protected when it has no story-row link", () => {
    expect(hasLegacyFinishedGoodsLotForStoryFile(
      "same-name.xlsx",
      [{ id: 1, sourceStoryFileName: "same-name.xlsx" }],
      [{ lotId: 1, sourceStoryRowId: null }],
    )).toBe(true);
  });

  test("keeps a legacy lot protected when it has no movement record", () => {
    expect(hasLegacyFinishedGoodsLotForStoryFile(
      "same-name.xlsx",
      [{ id: 1, sourceStoryFileName: "same-name.xlsx" }],
      [],
    )).toBe(true);
  });

  test("does not confuse a linked lot from another upload with a legacy lot of the same filename", () => {
    expect(hasLegacyFinishedGoodsLotForStoryFile(
      "same-name.xlsx",
      [{ id: 1, sourceStoryFileName: "same-name.xlsx" }],
      [{ lotId: 1, sourceStoryRowId: 9001 }],
    )).toBe(false);
  });

  test("ignores lots with a different filename", () => {
    expect(hasLegacyFinishedGoodsLotForStoryFile(
      "same-name.xlsx",
      [{ id: 1, sourceStoryFileName: "other-name.xlsx" }],
      [],
    )).toBe(false);
  });
});
