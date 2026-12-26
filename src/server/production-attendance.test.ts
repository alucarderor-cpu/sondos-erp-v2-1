// @ts-ignore Bun supplies this test module at runtime; it is not a browser dependency.
import { describe, expect, test } from "bun:test";
import { getShiftClockHours, isValidProductionParticipantRole } from "./production-attendance";

describe("production-derived attendance helpers", () => {
  test("uses configured same-day shift times", () => {
    expect(getShiftClockHours("08:00", "16:00", 8)).toBe(8);
    expect(getShiftClockHours("16:00", "23:00", 7)).toBe(7);
  });

  test("supports overnight shifts", () => {
    expect(getShiftClockHours("23:00", "07:00", 8)).toBe(8);
  });

  test("falls back to configured duration for invalid clock values", () => {
    expect(getShiftClockHours("", "", 7)).toBe(7);
    expect(getShiftClockHours("25:00", "07:00", 7)).toBe(7);
  });

  test("allows an assistant to work as the recorded weaver without changing their master role", () => {
    expect(isValidProductionParticipantRole("assistant", "weaver")).toBe(true);
    expect(isValidProductionParticipantRole("assistant", "assistant")).toBe(true);
    expect(isValidProductionParticipantRole("weaver", "assistant")).toBe(false);
  });
});
