import { describe, expect, it } from "vitest";
import { formatPhone } from "@/lib/client";

/** 한 글자씩 치는 것처럼 차례로 넣어 본다 */
const typeIn = (keys: string) => [...keys].reduce((v, k) => formatPhone(v + k, v), "");

describe("전화번호 자동 하이픈", () => {
  it("휴대폰 번호는 치는 동안 3-3-4, 다 치면 3-4-4로 나뉜다", () => {
    expect(typeIn("010123")).toBe("010-123");
    expect(typeIn("0101234567")).toBe("010-123-4567");
    expect(typeIn("01012345678")).toBe("010-1234-5678");
  });

  it("서울(02)과 지역번호", () => {
    expect(typeIn("021234567")).toBe("02-123-4567");
    expect(typeIn("0212345678")).toBe("02-1234-5678");
    expect(typeIn("0311234567")).toBe("031-123-4567");
  });

  it("숫자가 아닌 글자는 버리고, 자리 수를 넘으면 자른다", () => {
    expect(formatPhone("010 1234 5678")).toBe("010-1234-5678");
    expect(formatPhone("010-1234-56789")).toBe("010-1234-5678");
    expect(formatPhone("abc")).toBe("");
  });

  it("하이픈 뒤에서 지우면 하이픈 앞 숫자가 지워진다", () => {
    // "010-1234-5678"에서 두 번째 하이픈을 지운 것처럼
    expect(formatPhone("010-12345678", "010-1234-5678")).toBe("010-123-5678");
    // 끝에서 "010-"의 하이픈을 지운 것처럼
    expect(formatPhone("010", "010-")).toBe("01");
  });
});
