import { createClient } from "npm:@supabase/supabase-js@2.49.8";
const env = (name) => Deno.env.get(name) || "";
const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), {
  auth: { persistSession:false, autoRefreshToken:false }
});
const origins = ["https://www.studiophotuna.com","https://studiophotuna.com"];
const prices = { monthly:env("PADDLE_SANDBOX_MONTHLY_PRICE_ID"), yearly:env("PADDLE_SANDBOX_YEARLY_PRICE_ID") };
const token = env("PADDLE_SANDBOX_CLIENT_TOKEN");
const secret = env("PADDLE_SANDBOX_WEBHOOK_SECRET");

export async function validSignature(header, raw, key, now = Date.now()) {
  const parts = header.split(";").map(x=>x.trim());
  const ts = parts.find(x=>x.startsWith("ts="))?.slice(3);
  if (!key || !ts || !/^\d+$/.test(ts) || Math.abs(Math.floor(now/1000)-Number(ts)) > 5) return false;
  const enc = new TextEncoder();
  const hmac = await crypto.subtle.importKey("raw",enc.encode(key),{name:"HMAC",hash:"SHA-256"},false,["verify"]);
  for (const part of parts) {
    if (!/^h1=[a-f0-9]{64}$/i.test(part)) continue;
    const bytes = Uint8Array.from(part.slice(3).match(/../g),x=>parseInt(x,16));
    if (await crypto.subtle.verify("HMAC",hmac,bytes,enc.encode(ts+":"+raw))) return true;
  }
  return false;
}

async function receive(req) {
  if (!req.headers.has("paddle-signature")) return new Response("Signature required",{status:401});
  if (!secret) return new Response("Sandbox unavailable",{status:503});
  const raw = await req.text();
  if (!await validSignature(req.headers.get("paddle-signature"),raw,secret)) return new Response("Invalid signature",{status:401});
  const {event_type,event_id,occurred_at,data} = JSON.parse(raw);
  const ack = () => new Response("OK");
  if (!/^(transaction|subscription)\./.test(event_type)) return ack();
  const id = data?.custom_data?.sandbox_checkout_id;
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) return ack();
  const {data:checkout,error} = await db.from("paddle_sandbox_checkouts").select("price_id").eq("id",id).maybeSingle();
  if (error) throw error;
  if (!checkout || data.items?.length !== 1 || data.items[0].price?.id !== checkout.price_id || data.items[0].quantity !== 1) return ack();
  const result = await db.from("paddle_sandbox_events").insert({
    event_id, event_type, occurred_at, checkout_id:id, entity_id:data.id,
    subscription_id:event_type.startsWith("subscription.") ? data.id : data.subscription_id,
    status:data.status
  });
  if (result.error && result.error.code !== "23505") throw result.error;
  return ack();
}

Deno.serve(async req => {
  const origin = req.headers.get("origin");
  const cors = {
    "Access-Control-Allow-Origin": origins.includes(origin) ? origin : origins[0],
    "Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods":"POST, OPTIONS", "Cache-Control":"no-store", "Vary":"Origin"
  };
  const reply = (body,status=200)=>Response.json(body,{status,headers:cors});
  if (req.method==="OPTIONS") return new Response(null,{headers:cors});
  if (req.method!=="POST") return reply({},405);
  try {
    if (!new URL(req.url).pathname.endsWith("/checkout")) return await receive(req);
    const jwt = req.headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1];
    if (!jwt) return reply({},401);
    const {data:{user}} = await db.auth.getUser(jwt);
    if (!user) return reply({},401);
    const profile = await db.from("profiles").select("role").eq("id",user.id).single();
    if (!["admin","superadmin"].includes(profile.data?.role?.toLowerCase())) return reply({},403);
    const {plan} = await req.json();
    if (plan!=="monthly" && plan!=="yearly") return reply({},400);
    if (!secret || !token.startsWith("test_") || prices.monthly===prices.yearly ||
        !Object.values(prices).every(p=>/^pri_[a-z0-9]{26}$/.test(p))) return reply({},503);
    const priceId=prices[plan];
    const {data,error}=await db.from("paddle_sandbox_checkouts").insert({tester:user.id,plan,price_id:priceId}).select("id").single();
    if (error) throw error;
    return reply({token,priceId,checkoutId:data.id});
  } catch {
    return reply({error:"Sandbox request failed"},500);
  }
});
