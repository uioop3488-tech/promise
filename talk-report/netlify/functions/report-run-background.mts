// 백그라운드 함수 (최대 15분): 목차를 만들고 섹션 5개와 편지를 써서 Netlify Blobs에 조금씩 저장해요.
// 파일 이름이 -background로 끝나서 Netlify가 백그라운드 함수로 실행해요. 요청은 report-start가 보내요.
import { ctxKey, friendly, isId, jobKey, makePlan, partKey, readPlan, store, UserError, writePart, type Ctx, type Part, type PlanT } from "../lib/core.mts";


// 글이 늘어날 때마다 저장하면 너무 잦으니 1초에 한 번만 저장해요.
function saver(key: string, part: Part) {
  const s = store();
  let timer: ReturnType<typeof setTimeout> | null = null;
  let chain: Promise<unknown> = Promise.resolve();
  const flush = () => (chain = chain.then(() => s.setJSON(key, { ...part, updated: Date.now() })).catch(console.error));
  return {
    touch() { if (!timer) timer = setTimeout(() => { timer = null; flush(); }, 1000); },
    async final() { if (timer) { clearTimeout(timer); timer = null; } await flush(); },
  };
}

async function runPart(id: string, ctx: Ctx, plan: PlanT, k: number | "letter", onFirstText?: () => void) {
  const part: Part = { status: "writing", text: "" };
  const sv = saver(partKey(id, k), part);
  let first = onFirstText;
  await writePart(ctx, plan, k === "letter" ? -1 : k, part, () => {
    sv.touch();
    if (first && part.text) { first(); first = undefined; }
  });
  first?.();
  await sv.final();
}

async function cleanupIfComplete(id: string, plan: PlanT) {
  const s = store();
  const keys = [...plan.sections.map((_, i) => partKey(id, i)), partKey(id, "letter")];
  const parts = await Promise.all(keys.map((k) => s.get(k, { type: "json" }) as Promise<Part | null>));
  if (parts.every((p) => p?.status === "done")) await s.delete(ctxKey(id)); // 다 썼으면 원본 대화는 바로 지워요
}

export default async (req: Request) => {
  const s = store();
  const { id, part } = (await req.json().catch(() => ({}))) as any;
  if (!isId(id)) return;
  const ctx = (await s.get(ctxKey(id), { type: "json" })) as Ctx | null;
  if (!ctx) return;

  // 실패한 부분만 다시 쓰기
  if (part !== undefined && part !== null) {
    const meta: any = await s.get(jobKey(id), { type: "json" });
    const plan = readPlan(meta?.plan);
    if (!plan) return;
    await runPart(id, ctx, plan, part === "letter" ? "letter" : Number(part));
    await cleanupIfComplete(id, plan);
    return;
  }

  await s.setJSON(jobKey(id), { status: "planning", updated: Date.now() });
  let plan: PlanT;
  try {
    plan = await makePlan(ctx);
  } catch (e) {
    console.error(e);
    await s.setJSON(jobKey(id), { status: "error", error: e instanceof UserError ? e.message : friendly(e), updated: Date.now() });
    await s.delete(ctxKey(id));
    return;
  }
  const keys: (number | "letter")[] = [...plan.sections.map((_, i) => i), "letter"];
  await Promise.all(keys.map((k) => s.setJSON(partKey(id, k), { status: "wait", text: "", updated: Date.now() })));
  await s.setJSON(jobKey(id), { status: "writing", plan, updated: Date.now() });

  // 첫 섹션이 글을 쓰기 시작하면(= 대화 데이터가 프롬프트 캐시에 올라가면) 나머지를 한꺼번에 시작해요.
  let warm!: () => void;
  const warmed = new Promise<void>((r) => (warm = r));
  const first = runPart(id, ctx, plan, 0, warm);
  await warmed;
  await Promise.all([first, ...keys.slice(1).map((k) => runPart(id, ctx, plan, k))]);

  await s.setJSON(jobKey(id), { status: "done", plan, updated: Date.now() });
  await cleanupIfComplete(id, plan);
};
