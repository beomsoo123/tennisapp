"use client";
import { type DependencyList, useCallback, useEffect, useState } from "react";
import { errorMessage } from "@/lib/client";

/**
 * 화면 데이터 불러오기. 화면마다 같은 세 상태를 그리게 한다:
 *   - 처음 불러오는 중 → 스켈레톤 (loading && !data)
 *   - 불러오지 못함 → 오류 상태 + 다시 시도 (error)
 *   - 다 불러옴 → 내용, 비어 있으면 빈 상태
 * reload()로 다시 불러오는 동안에는 이전 데이터를 그대로 보여 줘 화면이 깜빡이지 않는다.
 */
export function useLoad<T>(fetcher: () => Promise<T>, deps: DependencyList) {
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState<{ version: number; data?: T; error?: string }>({ version: -1 });

  useEffect(() => {
    let alive = true;
    fetcher().then(
      (data) => { if (alive) setResult({ version, data }); },
      (e) => { if (alive) setResult((r) => ({ version, data: r.data, error: errorMessage(e) })); },
    );
    return () => { alive = false; };
    // fetcher는 매번 새로 만들어지므로 deps로만 다시 불러온다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, version]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);
  /** 저장 응답처럼 서버가 돌려준 새 값으로 바로 바꿀 때 */
  const setData = useCallback((data: T) => setResult((r) => ({ ...r, data })), []);
  return {
    data: result.data ?? null,
    error: result.version === version ? result.error ?? null : null,
    loading: result.version !== version,
    reload,
    setData,
  };
}
