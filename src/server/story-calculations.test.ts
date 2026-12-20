// @ts-ignore Bun supplies this test module at runtime; it is not a browser dependency.
import { describe, expect, test } from "bun:test";
import { calculateStoryMetrics, resolveStorySize, resolveStoryWeight } from "./story-calculations";

describe("story calculation lookup tables", () => {
  test("uses the general weight table for non-104 looms", () => {
    expect(resolveStoryWeight("102", "s102_harir010_53_5")).toEqual({
      weightValue: 1300,
      gearCode: "53_5",
    });
  });

  test("reads the operating gear from the final Schedule tokens when story names contain underscores", () => {
    expect(resolveStoryWeight("102", "s102_harir_special_53_5")).toEqual({
      weightValue: 1300,
      gearCode: "53_5",
    });
    expect(resolveStoryWeight("102", "s102_harir_special_45")).toEqual({
      weightValue: 1100,
      gearCode: "45",
    });
  });

  test("uses only the dedicated S104 weight table", () => {
    expect(resolveStoryWeight("104", "s104_story_50_5")).toEqual({
      weightValue: 1500,
      gearCode: "50_5",
    });
    expect(resolveStoryWeight("104", "s104_story_45")).toEqual({
      weightValue: null,
      gearCode: "45",
    });
  });

  test("resolves the agreed carpet and roll size codes", () => {
    expect(resolveStorySize("16x22")?.areaPerUnitM2).toBe(3.52);
    expect(resolveStorySize("24x32.5")?.areaPerUnitM2).toBe(7.8);
    expect(resolveStorySize("8x25")).toMatchObject({
      productType: "roll",
      widthCm: 80,
      rollLengthM: 25,
      areaPerUnitM2: 20,
    });
    expect(resolveStorySize("1x25")?.widthCm).toBe(100);
  });

  test("calculates area from actual quantity without inventing kilogram weight", () => {
    const size = resolveStorySize("8x25");
    expect(size).not.toBeNull();
    expect(calculateStoryMetrics(4, size!, 1300)).toEqual({
      adjustedCount: 4,
      squareMeters: 80,
      weightValue: 1300,
      weightKg: null,
    });
  });
});
