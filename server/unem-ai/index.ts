// «Үнем» ЖИ-проксиі (Supabase Edge Function). Кілттер Secrets-те, қолданушы кілт енгізбейді.
// Мазмұн (хабарлама мәтіні) сақталмайды: тек күніне неше сұрау болғаны санала­ды.
import { createClient } from "jsr:@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type, x-client-info, apikey",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { ...CORS, "Content-Type": "application/json" } });

const LIM_DEV = Number(Deno.env.get("UNEM_LIMIT_DEVICE") ?? 120);
const LIM_IP = Number(Deno.env.get("UNEM_LIMIT_IP") ?? 250);
const LIM_ALL = Number(Deno.env.get("UNEM_LIMIT_ALL") ?? 3000);

const GEM = "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions";
const GRQ = "https://api.groq.com/openai/v1/chat/completions";
const CER = "https://api.cerebras.ai/v1/chat/completions";
const MIS = "https://api.mistral.ai/v1/chat/completions";
const ORT = "https://openrouter.ai/api/v1/chat/completions";
const BASE = [
  { name: "groq", url: GRQ, key: "GROQ_API_KEY", model: "openai/gpt-oss-120b" },
  { name: "gemini", url: GEM, key: "GEMINI_API_KEY", model: "gemini-3.5-flash-lite" },
  { name: "groq", url: GRQ, key: "GROQ_API_KEY", model: "openai/gpt-oss-20b" },
  { name: "gemini", url: GEM, key: "GEMINI_API_KEY", model: "gemini-3.6-flash" },
  { name: "gemini", url: GEM, key: "GEMINI_API_KEY", model: "gemini-3.8-flash" },
  { name: "cerebras", url: CER, key: "CEREBRAS_API_KEY", model: Deno.env.get("CEREBRAS_MODEL") ?? "gpt-oss-120b" },
  { name: "mistral", url: MIS, key: "MISTRAL_API_KEY", model: Deno.env.get("MISTRAL_MODEL") ?? "mistral-small-latest" },
  { name: "openrouter", url: ORT, key: "OPENROUTER_API_KEY", model: Deno.env.get("OPENROUTER_MODEL") ?? "openai/gpt-oss-120b:free" },
];
// Екінші кілт болса (GROQ_API_KEY_2, GEMINI_API_KEY_2 …), бірінші тізбек біткен соң сол арқылы қайталанады.
const CHAIN = [...BASE, ...BASE.filter((p) => ["groq", "gemini"].includes(p.name)).map((p) => ({ ...p, key: p.key + "_2" }))];
const dead = new Map<string, number>();

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
async function hit(k: string): Promise<number> {
  const { data, error } = await admin.rpc("unem_ai_hit", { p_k: k });
  if (error) throw new Error("quota");
  return Number(data ?? 0);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "POST") return json({ error: "POST керек" }, 405);

  const dev = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  if (!/^[A-Za-z0-9-]{16,64}$/.test(dev)) return json({ error: "Құрылғы белгісі қате" }, 401);
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "-";

  let b: any;
  try { b = await req.json(); } catch { return json({ error: "JSON қате" }, 400); }
  const msgs = Array.isArray(b?.messages) ? b.messages : [];
  if (!msgs.length || msgs.length > 40) return json({ error: "Хабарлама саны қате" }, 400);
  let total = 0;
  for (const m of msgs) {
    if (!m || typeof m.content !== "string" || !/^(system|user|assistant)$/.test(String(m.role))) return json({ error: "Хабарлама пішімі қате" }, 400);
    total += m.content.length;
  }
  if (total > 60000) return json({ error: "Сұрау тым үлкен" }, 413);

  let used = 0;
  try {
    used = await hit("d:" + dev);
    if (used > LIM_DEV) return json({ error: `Бүгінгі лимит (${LIM_DEV} сұрау) бітті. Ертең қайта көріңіз.`, limit: true, quota: { used: LIM_DEV, limit: LIM_DEV } }, 429);
    if ((await hit("i:" + ip)) > LIM_IP) return json({ error: "Бұл желіден сұрау көп болды. Кейінірек көріңіз.", limit: true }, 429);
    if ((await hit("all")) > LIM_ALL) return json({ error: "Қызметтің бүгінгі жалпы лимиті бітті. Ертең қайта көріңіз.", limit: true }, 429);
  } catch { return json({ error: "Лимит қызметі қолжетімсіз" }, 503); }
  if (Math.random() < 0.02) admin.from("unem_ai_usage").delete().lt("day", new Date(Date.now() - 14 * 864e5).toISOString().slice(0, 10)).then(() => {});

  const payload: Record<string, unknown> = {
    messages: msgs,
    temperature: typeof b.temperature === "number" ? Math.min(1.5, Math.max(0, b.temperature)) : 0.4,
    max_tokens: Math.min(2000, Number(b.max_tokens) > 0 ? Number(b.max_tokens) : 1200),
  };
  if (b.response_format?.type === "json_object") payload.response_format = { type: "json_object" };

  const errs: string[] = [];
  for (const p of CHAIN) {
    const key = Deno.env.get(p.key);
    if (!key) continue;
    const dk = p.key + p.model;
    if ((dead.get(dk) ?? 0) > Date.now()) continue;
    const body = JSON.stringify({ ...payload, model: p.model, ...((p.name === "gemini" || p.model.includes("gpt-oss")) && p.name !== "mistral" ? { reasoning_effort: "low" } : {}) });
    try {
      const r = await fetch(p.url, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + key }, body, signal: AbortSignal.timeout(30000) });
      if (!r.ok) {
        const t = (await r.text().catch(() => "")).replace(/\s+/g, " ").slice(0, 120);
        if ([401, 403, 404].includes(r.status)) dead.set(dk, Date.now() + 15 * 60e3);
        else if (r.status === 429) dead.set(dk, Date.now() + 60e3);
        errs.push(`${p.name}/${p.model}: ${r.status} ${t}`);
        continue;
      }
      const d = await r.json();
      const content = d.choices?.[0]?.message?.content;
      if (content == null || String(content).trim() === "") { errs.push(`${p.name}: бос жауап`); continue; }
      return json({ choices: [{ message: { role: "assistant", content: String(content) } }], provider: p.name, model: p.model, quota: { used, limit: LIM_DEV } });
    } catch (e) { errs.push(`${p.name}: ${(e as Error).name}`); }
  }
  return json({ error: "Қазір барлық ЖИ қызметтері бос емес. Кейінірек көріңіз.", detail: errs.slice(0, 4) }, 503);
});
