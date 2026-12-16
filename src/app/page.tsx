"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { api } from "@/lib/client";

/** 역할에 따라 첫 화면으로 보낸다. */
export default function Home() {
  const router = useRouter();
  useEffect(() => {
    api<{ role: string }>("/api/me")
      .then((me) => router.replace(me.role === "ACADEMY" ? "/dashboard" : "/calendar"))
      .catch(() => router.replace("/login"));
  }, [router]);
  return <p className="p-8 text-center text-sm text-zinc-500">불러오는 중…</p>;
}
