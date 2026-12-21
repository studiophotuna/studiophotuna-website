import { createClient } from "npm:@supabase/supabase-js@2.49.8";
const env = (name) => Deno.env.get(name) || "";
const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), {
  auth: { persistSession:false, autoRefreshToken:false }
});
const origins = ["https://www.studiophotuna.com","https://studiophotuna.com"];
const prices = {pro_monthly:"pri_01maba4rb848ne7ep192pcyjmg",pro_yearly:"pri_01maba4awp6a1ab4hd61gmjen4"};
const secret = env("PADDLE_LIVE_WEBHOOK_SECRET");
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

export function normalize({event_id:id,event_type:kind,occurred_at:time,data:d}) {
  if (!id || !kind || !time || !d?.id) return null;
  if (kind.startsWith("adjustment.")) {
    if (d.status==="approved" && d.type==="full" && ["refund","chargeback"].includes(d.action) && d.transaction_id)
      return {id,kind:"reversal",time,tx:d.transaction_id};
    return null;
  }
  const order=d.custom_data?.photuna_order;
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(order)) return null;
  const plan=Object.keys(prices).find(k=>prices[k]===d.items?.[0]?.price?.id);
  if (!plan || d.items.length!==1 || d.items[0].quantity!==1) return null;
  if (kind.startsWith("subscription.")) {
    const period=d.current_billing_period;
    return {id,kind,time,order,plan,sub:d.id,tx:d.transaction_id,status:d.status,
      cancel:d.scheduled_change?.action==="cancel",start:period?.starts_at,end:period?.ends_at};
  }
  if (kind!=="transaction.completed" || d.status!=="completed" || !d.subscription_id) return null;
  const amount=Number(d.details?.totals?.grand_total ?? d.details?.totals?.total);
  if (!Number.isSafeInteger(amount) || amount<=0 || !d.currency_code) return null;
  const recurring=d.origin==="subscription_recurring";
  return {id,kind:recurring?"renewal":"paid",time,order,plan,sub:d.subscription_id,
    tx:d.id,amount,currency:d.currency_code,start:d.billing_period?.starts_at,end:d.billing_period?.ends_at};
}

Deno.serve(async req=>{
 const path=new URL(req.url).pathname;
 const origin=req.headers.get("origin");
 const headers={"Access-Control-Allow-Origin":origins.includes(origin)?origin:origins[0],
   "Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info",
   "Access-Control-Allow-Methods":"POST, OPTIONS","Cache-Control":"no-store","Vary":"Origin"};
 const reply=(body,status=200)=>Response.json(body,{headers,status});
 if(req.method==="OPTIONS") return new Response(null,{headers});
 if(req.method!=="POST") return reply({},405);
 try {
  if(path.endsWith("/checkout")){
   const jwt=req.headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1];
   if(!jwt) return reply({},401);
   const {data:{user}}=await db.auth.getUser(jwt);
   if(!user) return reply({},401);
   if(!secret) return reply({},503);
   const {plan}=await req.json();
   if(!Object.hasOwn(prices,plan)) return reply({},400);
   const {data,error}=await db.rpc("photuna_paddle_order",{u:user.id,p:plan});
   if(error) throw error;
   if(!data) return reply({error:"Existing subscription or payment under review"},409);
   return reply({order:data,priceId:prices[plan]});
  }
  if(!req.headers.has("paddle-signature")) return reply({},401);
  if(!secret) return reply({},503);
  const raw=await req.text();
  if(!await validSignature(req.headers.get("paddle-signature"),raw,secret)) return reply({},401);
  const event=normalize(JSON.parse(raw));
  if(!event) return reply({ignored:true});
  const {data,error}=await db.rpc("photuna_paddle_event",{e:event});
  if(error) throw error;
  if(data==="review") console.warn("Check payment conflict",event.id);
  return reply({result:data});
 } catch(err) {
  console.error("Paddle request error",err?.code||"request");
  return reply({},500);
 }
});
