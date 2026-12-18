/**
 * 레슨 길이 규칙. 길이는 상품마다 정하고(20분·30분 등), 결제한 수강권에 그대로 복사해 둔다.
 * - 길이를 정하기 전에 만든 상품·수강권은 기본 길이(config.lessonMinutes)로 본다.
 * - 단체 레슨은 참여자 수강권 중 가장 긴 길이로 잡는다 (짧게 잡으면 긴 수강권 회원이 손해를 본다).
 */
import { z } from "zod";
import { config } from "../config";

export const lessonLengthSchema = z
  .number()
  .int()
  .refine((n) => config.lessonLengths.includes(n), {
    message: `레슨 길이는 ${config.lessonLengths.join("·")}분 중에서 고르세요.`,
  });

/** 상품·수강권의 레슨 길이 */
export const ticketMinutes = (t: { lessonMinutes?: number | null }) => t.lessonMinutes ?? config.lessonMinutes;

/** 여러 수강권을 함께 쓰는 레슨의 길이 = 가장 긴 것 */
export const groupMinutes = (lengths: number[]) => (lengths.length ? Math.max(...lengths) : config.lessonMinutes);
