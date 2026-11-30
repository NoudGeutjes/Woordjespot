// Woordjespot – Edge Function "meldingen" (v56): Web Push-meldingen versturen.
// Uitrollen met verify_jwt UIT (de functie controleert zelf):
//   - actie "init" (vanuit de app, zonder geheim): maakt bij de eerste keer de VAPID-sleutels aan en bewaart ze
//     met het adres van deze functie in public.push_keys. Geeft de openbare sleutel terug. Doet daarna niets meer.
//   - actie "send" (vanuit de database via pg_net, met header x-push-secret = push_keys.secret):
//     { messages: [{ endpoint, p256dh, auth, title, body, url, tag }] } → versleutelen en versturen.
//     Verlopen abonnementen (404/410) worden opgeruimd (push_gone).
// Geen handmatige geheimen nodig: SUPABASE_URL en SUPABASE_SERVICE_ROLE_KEY zet Supabase zelf.
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const admin = createClient(SUPABASE_URL, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", { auth: { persistSession: false } });
const FN_URL = Deno.env.get("PUSH_FN_URL") || SUPABASE_URL.replace(/\/$/, "") + "/functions/v1/meldingen";
const SUBJECT = "https://woordjespot.nl";

type Keys = { public_key: string | null; private_key: string | null; secret: string; fn_url: string | null };
type Msg = { endpoint: string; p256dh: string; auth: string; title?: string; body?: string; url?: string; tag?: string | null };

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...cors, "Content-Type": "application/json" } });

let cache: Keys | null = null;
async function getKeys(): Promise<Keys> {
  if (cache?.public_key && cache.fn_url === FN_URL) return cache;
  const r = await admin.rpc("push_keys_get");
  if (r.error) throw new Error("push_keys_get: " + r.error.message);
  let k = r.data as Keys;
  if (!k.public_key || !k.private_key || k.fn_url !== FN_URL) {
    const fresh = k.public_key ? { publicKey: k.public_key, privateKey: k.private_key } : webpush.generateVAPIDKeys();
    const i = await admin.rpc("push_keys_init", { p_public: fresh.publicKey, p_private: fresh.privateKey, p_url: FN_URL });
    if (i.error) throw new Error("push_keys_init: " + i.error.message);
    k = i.data as Keys;   // bij twee tegelijk wint de eerste: altijd de sleutels uit de database gebruiken
  }
  cache = k;
  return k;
}

// tijdgevoelig: herinnering en "klaar" verlopen sneller dan een nieuwe lijst of een gehaald doel
const ttlFor = (tag?: string | null) => /^(remind|done-|test)/.test(tag ?? "") ? 3 * 3600 : 24 * 3600;

async function sendAll(k: Keys, msgs: Msg[]) {
  webpush.setVapidDetails(SUBJECT, k.public_key!, k.private_key!);
  const gone: string[] = [];
  let ok = 0, failed = 0;
  const errors: string[] = [];
  await Promise.all(msgs.map(async (m) => {
    if (!m?.endpoint?.startsWith("https://") || !m.p256dh || !m.auth) { failed++; return; }
    const payload = JSON.stringify({ title: m.title ?? "Woordjespot", body: m.body ?? "", url: m.url ?? "./", tag: m.tag ?? undefined });
    try {
      await webpush.sendNotification({ endpoint: m.endpoint, keys: { p256dh: m.p256dh, auth: m.auth } }, payload,
        { TTL: ttlFor(m.tag), urgency: "normal", timeout: 10000 });
      ok++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) gone.push(m.endpoint);
      else { failed++; if (errors.length < 5) errors.push(String(code ?? "") + " " + String((e as Error).message ?? e).slice(0, 120)); }
    }
  }));
  if (gone.length) { const g = await admin.rpc("push_gone", { p_endpoints: gone }); if (g.error) errors.push("push_gone: " + g.error.message); }
  return { ok, gone: gone.length, failed, errors };
}

function sameSecret(a: string, b: string) {
  if (!a || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Alleen POST" }, 405);
  let body: { action?: string; messages?: Msg[] } = {};
  try { body = await req.json(); } catch { return json({ error: "Ongeldige aanvraag" }, 400); }
  try {
    const k = await getKeys();
    if (body.action === "init") return json({ publicKey: k.public_key });
    if (body.action === "send") {
      if (!sameSecret(req.headers.get("x-push-secret") ?? "", k.secret)) return json({ error: "Geen toegang" }, 401);
      const msgs = Array.isArray(body.messages) ? body.messages.slice(0, 1000) : [];
      return json(await sendAll(k, msgs));
    }
    return json({ error: "Onbekende actie" }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: "Er ging iets mis" }, 500);
  }
});
