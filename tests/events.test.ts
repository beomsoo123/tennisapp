import { describe, expect, it } from "vitest";
import { layoutBands, layoutColumns, snapMinutes } from "@/components/calendar/layout";
import { AppError } from "@/lib/errors";
import {
  createEvent, deleteEvent, eventCreateSchema, eventUpdateSchema, listEvents, updateEvent,
} from "@/lib/services/events";
import { newAcademy, setupTestDb } from "./helpers";

setupTestDb();

const week = (start: string) =>
  Array.from({ length: 7 }, (_, i) => new Date(Date.parse(`${start}T00:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10));
const ev = (id: string, startDate: string, endDate: string) => ({ _id: id, startDate, endDate });

describe("종일 일정 띠 배치", () => {
  const days = week("2027-01-03"); // 일 ~ 토 (1/3 ~ 1/9)

  it("주를 넘는 일정은 이번 주 안으로 잘리고 이어짐 표시가 붙는다", () => {
    const { segments } = layoutBands([ev("a", "2026-12-30", "2027-01-05"), ev("b", "2027-01-08", "2027-01-12")], days);
    expect(segments.map(({ start, end, head, tail }) => ({ start, end, head, tail }))).toEqual([
      { start: 0, end: 2, head: false, tail: true },
      { start: 5, end: 6, head: true, tail: false },
    ]);
  });

  it("겹치는 일정은 다른 줄, 안 겹치면 같은 줄을 다시 쓴다", () => {
    const { segments, lanes } = layoutBands([
      ev("short", "2027-01-04", "2027-01-04"),
      ev("long", "2027-01-04", "2027-01-07"),
      ev("later", "2027-01-08", "2027-01-08"),
      ev("mid", "2027-01-05", "2027-01-05"),
    ], days);
    const lane = Object.fromEntries(segments.map((s) => [s.event._id, s.lane]));
    // 같은 날 시작하면 긴 일정이 위. mid는 short가 끝난 다음 날이라 둘째 줄을,
    // later는 long이 끝난 뒤라 맨 윗줄을 다시 쓴다.
    expect(lane).toEqual({ long: 0, short: 1, mid: 1, later: 0 });
    expect(lanes).toBe(2);
  });

  it("기간 밖 일정은 빠진다", () => {
    expect(layoutBands([ev("x", "2027-01-10", "2027-01-11")], days).segments).toEqual([]);
  });
});

describe("겹치는 시간 블록 나란히 놓기", () => {
  const t = (id: string, start: number, end: number) => ({ id, start, end });

  it("둘이 겹치면 반씩, 안 겹치는 블록은 한 칸 전체를 쓴다", () => {
    const m = layoutColumns([t("a", 600, 640), t("b", 620, 660), t("c", 700, 740)]);
    expect(Object.fromEntries(m)).toEqual({
      a: { col: 0, cols: 2 }, b: { col: 1, cols: 2 }, c: { col: 0, cols: 1 },
    });
  });

  it("셋이 이어서 겹치면 빈 왼쪽 칸을 다시 쓰고 묶음 전체가 같은 칸 수를 쓴다", () => {
    // a와 b가 겹치고, c는 a가 끝난 뒤 시작해 b와만 겹친다 → c는 a의 칸(0)을 다시 쓴다.
    const m = layoutColumns([t("a", 600, 640), t("b", 610, 700), t("c", 640, 680)]);
    expect(Object.fromEntries(m)).toEqual({
      a: { col: 0, cols: 2 }, b: { col: 1, cols: 2 }, c: { col: 0, cols: 2 },
    });
  });

  it("끝과 시작이 맞닿으면 겹치지 않는다", () => {
    const m = layoutColumns([t("a", 600, 640), t("b", 640, 680)]);
    expect([m.get("a")!.cols, m.get("b")!.cols]).toEqual([1, 1]);
  });

  it("끌기 위치는 30분 단위로 붙고 시간표 밖으로 나가지 않는다", () => {
    expect(snapMinutes(614, 30, 360, 1340)).toBe(600);
    expect(snapMinutes(616, 30, 360, 1340)).toBe(630);
    expect(snapMinutes(100, 30, 360, 1340)).toBe(360);
    expect(snapMinutes(1400, 30, 360, 1340)).toBe(1320); // 22:20이 끝이어도 22:00에 붙는다
  });
});

describe("종일 일정 서비스", () => {
  it("기간과 하루라도 겹치는 일정만 조회한다", async () => {
    const ctx = await newAcademy();
    const other = await newAcademy();
    await createEvent(ctx, eventCreateSchema.parse({ title: "휴무", startDate: "2027-01-01", endDate: "2027-01-01" }));
    await createEvent(ctx, eventCreateSchema.parse({ title: "대회", startDate: "2026-12-28", endDate: "2027-01-03" }));
    await createEvent(ctx, eventCreateSchema.parse({ title: "다음 달", startDate: "2027-02-01", endDate: "2027-02-02" }));
    await createEvent(other, eventCreateSchema.parse({ title: "다른 업체", startDate: "2027-01-01", endDate: "2027-01-01" }));

    const list = await listEvents(ctx, { from: "2027-01-01", to: "2027-01-31" });
    expect(list.map((e) => e.title)).toEqual(["대회", "휴무"]);
  });

  it("끝나는 날이 시작일보다 앞서면 거부한다", () => {
    expect(eventCreateSchema.safeParse({ title: "x", startDate: "2027-01-05", endDate: "2027-01-04" }).success).toBe(false);
    expect(eventUpdateSchema.safeParse({ startDate: "2027-01-05" }).success).toBe(false);
  });

  it("다른 업체의 일정은 고치거나 지울 수 없다", async () => {
    const ctx = await newAcademy();
    const other = await newAcademy();
    const e = await createEvent(ctx, eventCreateSchema.parse({ title: "휴무", startDate: "2027-01-01", endDate: "2027-01-02" }));

    await expect(updateEvent(other, e._id, { title: "해킹" })).rejects.toBeInstanceOf(AppError);
    await expect(deleteEvent(other, e._id)).rejects.toBeInstanceOf(AppError);

    const moved = await updateEvent(ctx, e._id, eventUpdateSchema.parse({ startDate: "2027-01-03", endDate: "2027-01-05" }));
    expect([moved.startDate, moved.endDate, moved.title]).toEqual(["2027-01-03", "2027-01-05", "휴무"]);
    await deleteEvent(ctx, e._id);
    expect(await listEvents(ctx, { from: "2027-01-01", to: "2027-01-31" })).toEqual([]);
  });
});
