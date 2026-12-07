// GET    /api/report/status?id=…  → 리포트 작업의 현재 상태(목차, 섹션별 글)
// DELETE /api/report/status?id=…  → 다 본 리포트와 남은 데이터를 지워요
import type { Config } from "@netlify/functions";
import { ctxKey, isId, jobKey, jobPrefix, partKey, readPlan, store, type Part } from "../lib/core.mts";

const STALE = 16 * 60 * 1000; // 백그라운드 함수 제한(15분)을 넘기면 실패로 봐요

export default async (req: Request) => {
  const id = new URL(req.url).searchParams.get("id");
  if (!isId(id)) return Response.json({ error: "id가 올바르지 않아요." }, { status: 400 });
  const s = store();

  if (req.method === "DELETE") {
    const { blobs } = await s.list({ prefix: jobPrefix(id) });
    await Promise.all([...blobs.map((b) => s.delete(b.key)), s.delete(ctxKey(id))]);
    return new Response(null, { status: 204 });
  }
  if (req.method !== "GET") return new Response("Method Not Allowed", { status: 405 });

  const meta: any = await s.get(jobKey(id), { type: "json" });
  if (!meta) return Response.json({ error: "리포트를 찾을 수 없어요." }, { status: 404 });
  const now = Date.now();
  let status = meta.status, error = meta.error;
  if ((status === "queued" || status === "planning") && now - meta.updated > STALE) {
    status = "error"; error = "리포트를 만드는 데 시간이 너무 오래 걸렸어요. 다시 시도해 주세요.";
  }
  const plan = readPlan(meta.plan);
  let parts: Part[] = [], letter: Part | null = null;
  if (plan) {
    const fix = (p: any): Part => {
      if (!p) return { status: "wait", text: "" };
      if ((p.status === "writing" || p.status === "wait") && now - (p.updated ?? 0) > STALE)
        return { status: "error", text: p.text ?? "", error: "시간이 초과됐어요. 이 부분만 다시 써 주세요." };
      return { status: p.status, text: p.text ?? "", error: p.error };
    };
    const all = await Promise.all([
      ...plan.sections.map((_, i) => s.get(partKey(id, i), { type: "json" })),
      s.get(partKey(id, "letter"), { type: "json" }),
    ]);
    parts = all.slice(0, -1).map(fix);
    letter = fix(all[all.length - 1]);
  }
  return Response.json({ status, error, plan, parts, letter }, { headers: { "cache-control": "no-store" } });
};

export const config: Config = { path: "/api/report/status" };
