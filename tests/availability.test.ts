import { describe, expect, it } from "vitest";
import { config } from "@/lib/config";
import { freeStartTimes, listAvailability, type Rules } from "@/lib/services/availability";
import { createEvent, eventCreateSchema } from "@/lib/services/events";
import { createLesson, updateLesson } from "@/lib/services/lessons";
import { kstToUtc } from "@/lib/time";
import { couponFor, id, newAcademy, NOW, seed, setupTestDb } from "./helpers";

setupTestDb();

/** 계산을 눈으로 따라가기 쉽게 짧은 운영 시간을 쓴다: 10:00~11:00, 20분 레슨, 10분 슬롯 */
const rules: Rules = { openTime: "10:00", closeTime: "11:00", stepMinutes: 20, lessonMinutes: 20, slotMinutes: 10 };
const slot = (date: string, time: string) => kstToUtc(date, time).getTime();
const longAgo = new Date("2000-01-01T00:00:00Z");

describe("하루 안의 빈 시작 시각 (순수 함수)", () => {
  it("아무것도 없으면 운영 시간 안에서 레슨이 끝까지 들어가는 시각만 나온다", () => {
    // 10:40 시작이면 11:00에 끝나므로 포함, 11:00 시작은 운영 시간을 넘으므로 제외
    expect(freeStartTimes("2027-01-10", new Set(), rules, longAgo)).toEqual(["10:00", "10:20", "10:40"]);
  });

  it("점유된 슬롯에 조금이라도 걸치는 시각은 뺀다", () => {
    // 10:30 슬롯 하나만 점유 → 10:20 시작(10:20~10:40)이 걸린다
    const occupied = new Set([slot("2027-01-10", "10:30")]);
    expect(freeStartTimes("2027-01-10", occupied, rules, longAgo)).toEqual(["10:00", "10:40"]);
  });

  it("이미 지난 시각은 뺀다", () => {
    const now = kstToUtc("2027-01-10", "10:05");
    expect(freeStartTimes("2027-01-10", new Set(), rules, now)).toEqual(["10:20", "10:40"]);
  });
});

describe("레슨 가능 시간 조회 (DB)", () => {
  it("잡힌 레슨 시간은 빠지고, 취소하면 다시 가능해진다", async () => {
    const ctx = await newAcademy();
    const s = await seed(ctx);
    await couponFor(ctx, s.member._id, 5);
    const lesson = await createLesson(ctx, {
      date: "2027-01-10", time: "10:20", coachId: id(s.coach), participants: [{ memberId: id(s.member) }], memo: "",
    }, NOW);

    const before = await listAvailability(ctx, { from: "2027-01-10", days: 1 }, NOW, rules);
    expect(before.days[0].times).toEqual(["10:00", "10:40"]);

    await updateLesson(ctx, lesson._id, { status: "CANCELED" }, NOW);
    const after = await listAvailability(ctx, { from: "2027-01-10", days: 1 }, NOW, rules);
    expect(after.days[0].times).toEqual(["10:00", "10:20", "10:40"]);
  });

  it("날짜마다 요일과 그날의 종일 일정을 함께 준다", async () => {
    const ctx = await newAcademy();
    await createEvent(ctx, eventCreateSchema.parse({ title: "동계 대회", startDate: "2027-01-10", endDate: "2027-01-11" }));
    const res = await listAvailability(ctx, { from: "2027-01-09", days: 3 }, NOW, rules);
    expect(res.days.map((d) => [d.date, d.weekday, d.events])).toEqual([
      ["2027-01-09", 6, []],
      ["2027-01-10", 0, ["동계 대회"]],
      ["2027-01-11", 1, ["동계 대회"]],
    ]);
  });

  it("다른 업체의 레슨은 영향을 주지 않는다", async () => {
    const a = await newAcademy();
    const b = await newAcademy();
    const s = await seed(b);
    await couponFor(b, s.member._id, 5);
    await createLesson(b, {
      date: "2027-01-10", time: "10:00", coachId: id(s.coach), participants: [{ memberId: id(s.member) }], memo: "",
    }, NOW);
    const res = await listAvailability(a, { from: "2027-01-10", days: 1 }, NOW, rules);
    expect(res.days[0].times).toEqual(["10:00", "10:20", "10:40"]);
  });

  it("기본 설정은 레슨 길이 간격으로 찾는다", async () => {
    const ctx = await newAcademy();
    const res = await listAvailability(ctx, { from: "2027-01-10", days: 1 }, NOW);
    expect(res.rules.stepMinutes).toBe(config.lessonMinutes);
    expect(res.days[0].times[0]).toBe(config.openTime);
  });
});
