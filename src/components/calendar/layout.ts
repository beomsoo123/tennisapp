/** 종일 일정 띠 배치. 브라우저 API를 쓰지 않는 순수 함수라 테스트에서 바로 부른다. */

export interface DateRange { startDate: string; endDate: string }

export interface Segment<E extends DateRange> {
  event: E;
  /** days 배열 안의 첫 칸과 마지막 칸 (둘 다 포함) */
  start: number;
  end: number;
  /** 위에서부터 몇 번째 줄인지 (0부터) */
  lane: number;
  /** 일정이 이 구간 안에서 시작·끝나는지. 아니면 띠가 앞뒤 주로 이어진다. */
  head: boolean;
  tail: boolean;
}

const diff = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

/**
 * 연속된 날짜 days(한 주 또는 하루)에 걸치는 일정을 띠 구간으로 자르고 줄을 배정한다.
 * 먼저 시작하는 일정, 같은 날 시작하면 긴 일정이 위로 간다. 각 띠는 빈 줄 중 가장 위에 놓인다.
 */
export function layoutBands<E extends DateRange>(events: E[], days: string[]): { segments: Segment<E>[]; lanes: number } {
  if (days.length === 0) return { segments: [], lanes: 0 };
  const first = days[0];
  const last = days[days.length - 1];
  const items = events
    .filter((e) => e.startDate <= last && e.endDate >= first)
    .map((event) => ({
      event,
      start: Math.max(0, diff(first, event.startDate)),
      end: Math.min(days.length - 1, diff(first, event.endDate)),
      head: event.startDate >= first,
      tail: event.endDate <= last,
    }))
    .sort((a, b) => a.event.startDate.localeCompare(b.event.startDate)
      || b.event.endDate.localeCompare(a.event.endDate));

  const laneEnds: number[] = [];
  const segments = items.map((it) => {
    let lane = laneEnds.findIndex((end) => end < it.start);
    if (lane === -1) lane = laneEnds.length;
    laneEnds[lane] = it.end;
    return { ...it, lane };
  });
  return { segments, lanes: laneEnds.length };
}

/** 두 날짜를 앞뒤 순서로 정렬한다 (뒤에서 앞으로 끌어도 같은 일정이 된다). */
export const ordered = (a: string, b: string): [string, string] => (a <= b ? [a, b] : [b, a]);

export interface Timed { id: string; start: number; end: number }

/**
 * 시간이 겹치는 블록을 나란히 놓을 칸을 정한다. 서로 이어서 겹치는 블록 묶음마다 필요한 칸 수(cols)를 세고,
 * 각 블록은 비어 있는 가장 왼쪽 칸(col)에 놓는다. 두 개가 겹치면 반씩, 세 개면 1/3씩 차지한다.
 * 끝나는 시각과 다음 시작 시각이 같으면 겹치지 않는 것으로 본다.
 */
export function layoutColumns(items: Timed[]): Map<string, { col: number; cols: number }> {
  const out = new Map<string, { col: number; cols: number }>();
  const sorted = [...items].sort((a, b) => a.start - b.start || b.end - a.end);
  let group: { id: string; col: number }[] = [];
  let colEnds: number[] = [];
  let groupEnd = -Infinity;
  const flush = () => {
    for (const g of group) out.set(g.id, { col: g.col, cols: colEnds.length });
    group = [];
    colEnds = [];
    groupEnd = -Infinity;
  };
  for (const it of sorted) {
    if (it.start >= groupEnd) flush();
    let col = colEnds.findIndex((end) => end <= it.start);
    if (col === -1) col = colEnds.length;
    colEnds[col] = it.end;
    groupEnd = Math.max(groupEnd, it.end);
    group.push({ id: it.id, col });
  }
  flush();
  return out;
}

/** 분 단위 값을 step 분 단위로 반올림하고 [min, max] 안의 step 배수로 맞춘다. */
export const snapMinutes = (m: number, step: number, min: number, max: number) =>
  Math.min(Math.floor(max / step) * step, Math.max(Math.ceil(min / step) * step, Math.round(m / step) * step));
