// @ts-ignore Bun supplies this test module at runtime; it is not a browser dependency.
import { describe, expect, test } from "bun:test";
import { calculateFinishedGoodsLotBalance, calculateAdjustedStoryCount, calculateStoryLinearMeters, calculateStoryMetrics, getStoryCutGroupKey, getStoryInventoryGroupKey, getStoryScheduleKey, isStoryScheduleLengthLabel, normalizeStoryColorCode, parseStoryDrawingCode, parseStoryIdFromFinishedGoodsLotNumber, parseStorySourceCount, resolveStorySize, resolveStoryWeight, sumUniqueStoryScheduleLengths } from "./story-calculations";

describe("story calculation lookup tables", () => {
  test("calculates a finished-goods lot balance after transfers without mistaking moved stock for missing stock", () => {
    expect(calculateFinishedGoodsLotBalance([
      { txType: "in", quantity: 6 },
      { txType: "transfer_out", quantity: 1 },
    ])).toBe(5);
    expect(calculateFinishedGoodsLotBalance([
      { txType: "in", quantity: 6 },
    ])).toBe(6);
    expect(calculateFinishedGoodsLotBalance([
      { txType: "in", quantity: 6 },
      { txType: "transfer_out", quantity: 7 },
    ])).toBeNull();
    expect(calculateFinishedGoodsLotBalance([
      { txType: "in", quantity: 6 },
      { txType: "adjustment", quantity: 1 },
    ])).toBeNull();
  });

  test("extracts story ids only from supported finished-goods lot identifiers", () => {
    expect(parseStoryIdFromFinishedGoodsLotNumber("FG-STORY-123")).toBe(123);
    expect(parseStoryIdFromFinishedGoodsLotNumber("FG-ST-123-98765")).toBe(123);
    expect(parseStoryIdFromFinishedGoodsLotNumber("FG-STORY-0")).toBeNull();
    expect(parseStoryIdFromFinishedGoodsLotNumber("FG-STORY-12-extra")).toBeNull();
    expect(parseStoryIdFromFinishedGoodsLotNumber("FG-ST-ABC-123")).toBeNull();
    expect(parseStoryIdFromFinishedGoodsLotNumber("OTHER-123")).toBeNull();
  });

  test("parses whole story counts including Arabic digits and comma thousands separators", () => {
    expect(parseStorySourceCount(1250)).toBe(1250);
    expect(parseStorySourceCount("1,250")).toBe(1250);
    expect(parseStorySourceCount("١٢٥٠")).toBe(1250);
    expect(parseStorySourceCount("1,250")).not.toBe(1.25);
    expect(Number.isNaN(parseStorySourceCount("1.5"))).toBe(true);
    expect(Number.isNaN(parseStorySourceCount(""))).toBe(true);
    expect(Number.isNaN(parseStorySourceCount("-2"))).toBe(true);
    expect(Number.isNaN(parseStorySourceCount("abc"))).toBe(true);
  });

  test("applies a configurable piece multiplier while preserving the historical default", () => {
    expect(calculateAdjustedStoryCount(5)).toBe(10);
    expect(calculateAdjustedStoryCount(5, 1)).toBe(5);
    expect(calculateAdjustedStoryCount(5, 3)).toBe(15);
    expect(() => calculateAdjustedStoryCount(5, 0)).toThrow();
    expect(() => calculateAdjustedStoryCount(5, 11)).toThrow();
  });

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

  test("calculates roll linear meters from parsed roll dimensions and adjusted count", () => {
    const roll = parseStoryDrawingCode("as584fbr_257_8x25");
    expect(roll.rollLengthCm).toBe(2500);
    expect(calculateStoryLinearMeters(6, roll.rollLengthCm)).toBe(150);
    expect(calculateStoryLinearMeters(3, 2000)).toBe(60);
    expect(calculateStoryLinearMeters(6, null)).toBeNull();
    expect(calculateStoryLinearMeters(6, 0)).toBeNull();
    expect(() => calculateStoryLinearMeters(-1, 2500)).toThrow();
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

  test("validates order cut totals for rolls and carpets after the piece multiplier", () => {
    const roll80 = resolveStorySize("8×25")!;
    const roll100 = resolveStorySize("1x25")!;
    const roll60 = resolveStorySize("6x25")!;
    const carpet160 = resolveStorySize("16x22")!;

    const adjusted = calculateAdjustedStoryCount(5, 2);
    expect(adjusted).toBe(10);
    expect(calculateStoryMetrics(adjusted, roll80, null).squareMeters).toBe(200);
    expect(calculateStoryLinearMeters(adjusted, roll80.rollLengthM! * 100)).toBe(250);
    expect(calculateStoryMetrics(adjusted, roll100, null).squareMeters).toBe(250);
    expect(calculateStoryLinearMeters(adjusted, roll100.rollLengthM! * 100)).toBe(250);
    expect(calculateStoryMetrics(adjusted, roll60, null).squareMeters).toBe(150);
    expect(calculateStoryMetrics(adjusted, carpet160, null).squareMeters).toBe(35.2);
    expect(calculateStoryLinearMeters(adjusted, carpet160.rollLengthM)).toBeNull();
  });

  test("parses legacy EP codes without guessing missing design or color metadata", () => {
    expect(parseStoryDrawingCode("m021kh1_2x24_2x28")).toMatchObject({
      drawingCode: "m021kh1_2x24_2x28",
      designCode: "m021kh1_2x24_2x28",
      colorCode: "",
      sizeCode: "2x28",
      isValid: true,
    });
    expect(parseStoryDrawingCode("as245kh_2x48_2x28f").sizeCode).toBe("2x28");
    expect(parseStoryDrawingCode("m021kh1_2x24_2x28").rollWidthCm).toBeNull();
  });

  test("rejects EP codes that have a color marker but no final size", () => {
    expect(parseStoryDrawingCode("as584fbr_257")).toMatchObject({
      designCode: "as584",
      colorCode: "br",
      sizeCode: "",
      isValid: false,
    });
  });

  test("rejects syntactically valid but unconfigured final sizes", () => {
    expect(parseStoryDrawingCode("as584fbr_257_99x99")).toMatchObject({
      designCode: "as584",
      colorCode: "br",
      sizeCode: "99x99",
      isValid: false,
      rollWidthCm: null,
      rollLengthCm: null,
    });
  });

  test("accepts only the known trailing f marker after an EP size", () => {
    expect(parseStoryDrawingCode("as584fbr_257_8x25f")).toMatchObject({
      sizeCode: "8x25",
      isValid: true,
    });
    expect(parseStoryDrawingCode("as584fbr_257_8x25abc")).toMatchObject({
      sizeCode: "",
      isValid: false,
    });
    expect(parseStoryDrawingCode("as584fbr_257_8x25z")).toMatchObject({
      sizeCode: "",
      isValid: false,
    });
  });

  test("accepts alternate dimension separators and Arabic numerals in EP size tokens", () => {
    expect(parseStoryDrawingCode("as584fbr_257_8×25")).toMatchObject({
      sizeCode: "8x25",
      isValid: true,
      rollWidthCm: 80,
      rollLengthCm: 2500,
    });
    expect(parseStoryDrawingCode("as584fbr_257_16X22")).toMatchObject({
      sizeCode: "16x22",
      isValid: true,
    });
    expect(parseStoryDrawingCode("as584fbr_257_٨x٢٥")).toMatchObject({
      sizeCode: "8x25",
      isValid: true,
    });
  });

  test("keeps inventory preview groups separate by order, batch, and physical dimensions", () => {
    const base = {
      orderId: 12, fileName: "a.xlsx", designCode: "as366", colorCode: normalizeStoryColorCode("ggr03", ["ggr"]),
      sizeCode: "16x22", productType: "carpet", widthCm: 160, lengthCm: 220,
    };
    const sameNormalizedColor = getStoryInventoryGroupKey({ ...base, colorCode: "ggr" });
    expect(getStoryInventoryGroupKey(base)).toBe(sameNormalizedColor);
    expect(getStoryInventoryGroupKey({ ...base, orderId: 13 })).not.toBe(sameNormalizedColor);
    expect(getStoryInventoryGroupKey({ ...base, widthCm: 180 })).not.toBe(sameNormalizedColor);
    expect(getStoryInventoryGroupKey({ ...base, lengthCm: 240 })).not.toBe(sameNormalizedColor);
    expect(getStoryInventoryGroupKey({ ...base, productType: "roll", rollLengthM: 25, lengthCm: null })).not.toBe(sameNormalizedColor);
    const unlinked = { ...base, orderId: null };
    expect(getStoryInventoryGroupKey({ ...unlinked, batchId: "batch-a" })).toBe(getStoryInventoryGroupKey({ ...unlinked, batchId: "batch-a" }));
    expect(getStoryInventoryGroupKey({ ...unlinked, batchId: "batch-a" })).not.toBe(getStoryInventoryGroupKey({ ...unlinked, batchId: "batch-b" }));
  });

  test("normalizes equivalent color spellings and numeric suffixes", () => {
    expect(normalizeStoryColorCode("br1")).toBe("br");
    expect(normalizeStoryColorCode("BR 1")).toBe("br");
    expect(normalizeStoryColorCode("br")).toBe("br");
    expect(normalizeStoryColorCode("br2")).toBe("br2");
    expect(normalizeStoryColorCode("blue2")).toBe("blue2");
    expect(parseStoryDrawingCode("as583fbr1_257d_8x25").colorCode).toBe("br");
    expect(parseStoryDrawingCode("as583fbr 1_257d_8x25").colorCode).toBe("br");
  });

  test("parses legacy color suffixes dynamically from the active factory color list", () => {
    const colors = ["br", "kh", "ggr"];
    expect(parseStoryDrawingCode("m021kh1_2x24_2x28", colors)).toMatchObject({
      designCode: "m021", colorCode: "kh", sizeCode: "2x28", isValid: true,
    });
    expect(parseStoryDrawingCode("as165ebr1_2x24_2x28", colors)).toMatchObject({
      designCode: "as165e", colorCode: "br", sizeCode: "2x28", isValid: true,
    });
    expect(parseStoryDrawingCode("as245br_2x48_2x28f", colors)).toMatchObject({
      designCode: "as245", colorCode: "br", sizeCode: "2x28", isValid: true,
    });
    expect(parseStoryDrawingCode("as245kh_2x48_2x28f", colors)).toMatchObject({
      designCode: "as245", colorCode: "kh", sizeCode: "2x28", isValid: true,
    });
    expect(parseStoryDrawingCode("as366fggrl02_148_12x25", colors)).toMatchObject({
      designCode: "as366", colorCode: "ggr", sizeCode: "12x25", isValid: true,
    });
    expect(normalizeStoryColorCode("kh1", colors)).toBe("kh");
    expect(normalizeStoryColorCode("ggr1", colors)).toBe("ggr");
    expect(normalizeStoryColorCode("ggr03", colors)).toBe("ggr");
    expect(normalizeStoryColorCode("GGR 03", colors)).toBe("ggr");
    expect(normalizeStoryColorCode("ggr03", [...colors, "ggr03"])).toBe("ggr03");
    expect(parseStoryDrawingCode("as366fggr03l02_148_12x25", colors)).toMatchObject({ designCode: "as366", colorCode: "ggr", sizeCode: "12x25", isValid: true });
  });

  test("parses modern EP codes and roll dimensions", () => {
    expect(parseStoryDrawingCode("as584fbr_257_1x25")).toMatchObject({
      designCode: "as584",
      colorCode: "br",
      sizeCode: "1x25",
      isValid: true,
    });
    expect(parseStoryDrawingCode("as366fggrl02_148_12x25")).toMatchObject({
      designCode: "as366",
      colorCode: "ggr",
      sizeCode: "12x25",
      rollWidthCm: 120,
      rollLengthCm: 2500,
      isValid: true,
    });
    expect(parseStoryDrawingCode("as583fbr1_257d_8x25")).toMatchObject({
      designCode: "as583",
      colorCode: "br",
      sizeCode: "8x25",
      rollWidthCm: 80,
      rollLengthCm: 2500,
      isValid: true,
    });
    expect(parseStoryDrawingCode("as245kh_2x48_2x28")).toMatchObject({
      sizeCode: "2x28",
      rollWidthCm: null,
      rollLengthCm: null,
      isValid: true,
    });
  });

  test("deduplicates Schedule length per uploaded file and sheet without merging separate uploads", () => {
    const fileAFirstRow = getStoryScheduleKey("stories/a.xlsx", "same-name.xlsx", "Sheet1");
    const fileASecondRow = getStoryScheduleKey("stories/a.xlsx", "same-name.xlsx", "Sheet1");
    const fileASecondSheet = getStoryScheduleKey("stories/a.xlsx", "same-name.xlsx", "Sheet2");
    const fileB = getStoryScheduleKey("stories/b.xlsx", "same-name.xlsx", "Sheet1");
    expect(fileAFirstRow).toBe(fileASecondRow);
    expect(fileAFirstRow).not.toBe(fileASecondSheet);
    expect(fileAFirstRow).not.toBe(fileB);
  });


  test("matches Schedule length without confusing the millimetre metadata field", () => {
    expect(isStoryScheduleLengthLabel("Schedule length")).toBe(true);
    expect(isStoryScheduleLengthLabel("Schedule_length")).toBe(true);
    expect(isStoryScheduleLengthLabel("Schedule length (mm)")).toBe(true);
    expect(isStoryScheduleLengthLabel("Schedule length in mm.")).toBe(false);
    expect(isStoryScheduleLengthLabel("Path lengths")).toBe(false);
    // Verified source workbook metadata: Schedule length = 102416;
    // Schedule length in mm. = 170693. They are distinct values.
    expect(isStoryScheduleLengthLabel("Schedule length in mm.")).not.toBe(isStoryScheduleLengthLabel("Schedule length"));
  });

  test("sums Schedule length once per workbook sheet, including across separate uploads", () => {
    const rows = [
      { storagePath: "stories/a.xlsx", fileName: "a.xlsx", sheetName: "Front", scheduleLength: 14562 },
      { storagePath: "stories/a.xlsx", fileName: "a.xlsx", sheetName: "Front", scheduleLength: 14562 },
      { storagePath: "stories/a.xlsx", fileName: "a.xlsx", sheetName: "Back", scheduleLength: 9000 },
      { storagePath: "stories/b.xlsx", fileName: "a.xlsx", sheetName: "Front", scheduleLength: 14562 },
      { storagePath: "stories/b.xlsx", fileName: "a.xlsx", sheetName: "Front", scheduleLength: 0 },
      { storagePath: "stories/b.xlsx", fileName: "a.xlsx", sheetName: "Other", scheduleLength: null },
    ];
    expect(sumUniqueStoryScheduleLengths(rows)).toBe(38124);
  });

  test("groups cutting rows across files in one upload batch without crossing orders or unrelated uploads", () => {
    const base = { orderId: 42, storagePath: "stories/a.xlsx", fileName: "a.xlsx", designCode: " AS584 ", colorCode: "br1", sizeCode: "8x25" };
    expect(getStoryCutGroupKey(base)).toBe(getStoryCutGroupKey({ ...base, designCode: "as584", colorCode: "BR 1", sizeCode: "8×25" }));
    expect(getStoryCutGroupKey(base)).not.toBe(getStoryCutGroupKey({ ...base, orderId: 43 }));
    expect(getStoryCutGroupKey(base)).not.toBe(getStoryCutGroupKey({ ...base, colorCode: "bl" }));
    expect(getStoryCutGroupKey(base)).not.toBe(getStoryCutGroupKey({ ...base, sizeCode: "12x25" }));
    const unlinkedA = { ...base, orderId: null, storagePath: "stories/a.xlsx", batchId: "batch-1" };
    const unlinkedB = { ...base, orderId: null, storagePath: "stories/b.xlsx", batchId: "batch-1" };
    const otherBatch = { ...unlinkedB, batchId: "batch-2" };
    expect(getStoryCutGroupKey(unlinkedA)).toBe(getStoryCutGroupKey(unlinkedB));
    expect(getStoryCutGroupKey(unlinkedA)).not.toBe(getStoryCutGroupKey(otherBatch));
    // Factory confirmed that historical unlinked uploads belong to one order; keep their merge scope consistent.
    expect(getStoryCutGroupKey({ ...unlinkedA, batchId: undefined })).toBe(getStoryCutGroupKey({ ...unlinkedB, batchId: undefined }));
  });
});