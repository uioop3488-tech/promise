// POST /api/report/start
//   { ctx }            → 새 리포트 작업을 만들고 백그라운드 함수를 시작해요. 응답: { id }
//   { id, part }       → 실패한 섹션(part: 0~4) 또는 편지(part: "letter")만 다시 써요.
import type { Config } from "@netlify/functions";
import { ctxKey, isId, jobKey, partKey, readCtx, readPlan, store } from "../lib/core.mts";

export default async (req: Request) => {
  if (req.method !== "POST") return new Response("Method Not Allowed", { status: 405 });
  const body: any = await req.json().catch(() => null);
  const s = store();
  let id: string;
  let part: number | "letter" | undefined;

  if (body?.ctx) {
    const ctx = readCtx(body.ctx);
    if (typeof ctx === "string") return Response.json({ error: ctx }, { status: 400 });
    id = crypto.randomUUID();
    await s.setJSON(ctxKey(id), ctx);
    await s.setJSON(jobKey(id), { status: "queued", updated: Date.now() });
  } else if (isId(body?.id)) {
    id = body.id;
    const meta: any = await s.get(jobKey(id), { type: "json" });
    const plan = readPlan(meta?.plan);
    if (!plan || !(await s.getMetadata(ctxKey(id))))
      return Response.json({ error: "다시 쓸 수 있는 리포트가 아니에요. 처음부터 다시 만들어 주세요." }, { status: 404 });
    part = body.part === "letter" ? "letter" : Number(body.part);
    if (part !== "letter" && !(Number.isInteger(part) && part >= 0 && part < plan.sections.length))
      return Response.json({ error: "섹션 번호가 올바르지 않아요." }, { status: 400 });
    await s.setJSON(partKey(id, part), { status: "writing", text: "", updated: Date.now() });
  } else {
    return Response.json({ error: "요청 형식이 올바르지 않아요." }, { status: 400 });
  }

  const r = await fetch(new URL("/.netlify/functions/report-run-background", req.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ id, part }),
  });
  if (!r.ok) {
    console.error("background start failed", r.status);
    return Response.json({ error: `리포트 작업을 시작하지 못했어요 (${r.status}).` }, { status: 502 });
  }
  return Response.json({ id });
};

export const config: Config = { path: "/api/report/start" };
