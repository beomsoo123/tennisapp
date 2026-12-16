import mongoose from "mongoose";
import { config } from "./config";
import { allModels } from "./models";

type Cache = { promise: Promise<typeof mongoose> | null };
const g = globalThis as unknown as { __mongoose?: Cache };
const cache: Cache = g.__mongoose ?? (g.__mongoose = { promise: null });

/**
 * 개발 서버의 핫 리로드에도 연결을 하나만 유지한다.
 * 코트 겹침 방지가 유니크 인덱스에 의존하므로, 연결 직후 인덱스 생성을 기다린다.
 */
export async function connectDb(uri = config.mongoUri): Promise<typeof mongoose> {
  if (!cache.promise) {
    cache.promise = (async () => {
      const conn = await mongoose.connect(uri);
      await Promise.all(allModels.map((m) => m.init()));
      return conn;
    })().catch((err) => {
      cache.promise = null;
      throw err;
    });
  }
  return cache.promise;
}

export async function disconnectDb(): Promise<void> {
  cache.promise = null;
  await mongoose.disconnect();
}
