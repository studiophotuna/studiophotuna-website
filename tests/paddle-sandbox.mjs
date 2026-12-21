import { readFileSync } from "node:fs";
import { createHmac } from "node:crypto";
import assert from "node:assert/strict";
import vm from "node:vm";
const src=readFileSync("supabase/functions/paddle-sandbox/index.js","utf8");
const key="unit-test-only";
const now=Math.floor(Date.now()/1000);
const raw=JSON.stringify({event_id:"evt_test",event_type:"subscription.created",data:{
  id:"sub_test",custom_data:{sandbox_checkout_id:"11111111-1111-4111-8111-111111111111"},
  items:[{price:{id:"pri_test"},quantity:1}],status:"active"}});
const sign=ts=>"ts="+ts+";h1="+createHmac("sha256",key).update(ts+":"+raw).digest("hex");
let handler,stored;
const db={from(name){
  if(name==="paddle_sandbox_checkouts")return {select:()=>({eq:()=>({maybeSingle:()=>({data:{price_id:"pri_test"}})})})};
  assert.equal(name,"paddle_sandbox_events");
  return {insert:row=>{if(stored)return {error:{code:"23505"}};stored=row;return {}}};
}};
vm.runInNewContext(src.slice(src.indexOf("export async")).replace("export ",""),{
  Deno:{serve:f=>handler=f},Response,URL,crypto,TextEncoder,db,secret:key,origins:["https://example.org"]
});
const send=(sig,body=raw,path="")=>handler(new Request("https://example.org/paddle-sandbox"+path,
 {method:"POST",body,headers:sig?{"Paddle-Signature":sig}:{}})).then(r=>r.status);
assert.equal(await send(null,raw,"/checkout"),401);
assert.equal(await send(null),401);
assert.equal(await send(sign(now-30)),401);
assert.equal(await send(sign(now),raw+" "),401);
assert.equal(stored,undefined);
assert.equal(await send(sign(now)),200);
assert.equal(await send(sign(now)),200);
assert.equal(stored.subscription_id,"sub_test");
const js=readFileSync("paddle-sandbox.js","utf8");
vm.runInNewContext(js,{location:{search:""},URLSearchParams});
for(const plan of ["monthly","yearly"]){
  let button,opened,mode;
  const context={URLSearchParams,location:{search:"?paddle=sandbox"},selectedBilling:plan,
    document:{getElementById:()=>({after:b=>button=b}),createElement:()=>({setAttribute(){}}),head:{append:s=>s.onload()}},
    window:{currentSupabaseUser:{}},isAdminProfile:()=>true,currentProfile:{},
    supabaseClient:{functions:{invoke:async(_,args)=>({data:{token:"test_mock",priceId:args.body.plan,checkoutId:"test"}})}},
    Paddle:{Environment:{set:v=>mode=v},Initialize(){},Checkout:{open:o=>opened=o}}};
  vm.runInNewContext(js,context);
  await button.onclick();
  assert.equal(mode,"sandbox");assert.equal(opened.items[0].priceId,plan);
  assert.equal(opened.customData.sandbox_checkout_id,"test");
}
console.log("Sandbox checks passed");
