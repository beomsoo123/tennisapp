import { describe, expect, it } from "vitest";
import { addDays, ageOn, kstDate, kstMonthRange, kstTime, kstToUtc, kstWeekday } from "@/lib/time";

describe("KST 변환 (§9 시간)", () => {
  it("KST 날짜·시각을 UTC로 저장한다", () => {
    expect(kstToUtc("2027-01-10", "19:00").toISOString()).toBe("2027-01-10T10:00:00.000Z");
  });
  it("KST 새벽은 UTC 전날이다 (자정 경계)", () => {
    const at = kstToUtc("2027-01-10", "08:30");
    expect(at.toISOString()).toBe("2027-01-09T23:30:00.000Z");
    expect(kstDate(at)).toBe("2027-01-10");
    expect(kstTime(at)).toBe("08:30");
  });
  it("UTC 15:00 이후는 KST 다음 날이다", () => {
    expect(kstDate(new Date("2027-01-09T15:00:00Z"))).toBe("2027-01-10");
    expect(kstDate(new Date("2027-01-09T14:59:59Z"))).toBe("2027-01-09");
  });
  it("요일과 주·월 경계", () => {
    expect(kstWeekday("2027-01-10")).toBe(0); // 일요일
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    const { from, to } = kstMonthRange("2026-12-15");
    expect(from.toISOString()).toBe("2026-11-30T15:00:00.000Z");
    expect(to.toISOString()).toBe("2026-12-31T15:00:00.000Z");
  });
});

describe("만 나이", () => {
  it("생일이 지나야 한 살 더한다", () => {
    expect(ageOn("2008-03-02", "2027-03-01")).toBe(18);
    expect(ageOn("2008-03-02", "2027-03-02")).toBe(19);
    expect(ageOn("2008-12-31", "2027-01-01")).toBe(18);
  });
});
