import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
const source=readFileSync("supabase/functions/paddle-live/index.js","utf8");
const secret="unit-test-secret";
let handler,received;
const db={rpc:async(name,{e})=>{assert.equal(name,"photuna_paddle_event");received=e;return {data:"recorded"}}};
const scope={db,env:()=>secret,Deno:{serve:f=>handler=f},Response,URL,crypto,TextEncoder};
vm.runInNewContext(source.slice(source.indexOf("const origins")).replaceAll("export ",""),scope);
const price="pri_01maba4rb848ne7ep192pcyjmg";
const data={id:"txn_example",subscription_id:"sub_example",status:"completed",
 items:[{price:{id:price},quantity:1}],details:{totals:{grand_total:"3000"}},currency_code:"USD",
 custom_data:{photuna_order:"11111111-1111-4111-8111-111111111111"}};
const body={event_type:"transaction.completed",event_id:"evt_1",occurred_at:new Date().toISOString(),data};
const url="https://example.org/paddle-live";
const send=async (message,stale=0,change="")=>{
 const raw=JSON.stringify(message),ts=Math.floor(Date.now()/1000)-stale;
 const sig=createHmac("sha256",secret).update(ts+":"+raw).digest("hex");
 received=null;
 return (await handler(new Request(url,{method:"POST",headers:{"Paddle-Signature":"ts="+ts+";h1="+sig},body:raw+change}))).status;
};
assert.equal((await handler(new Request(url+"/checkout",{method:"POST"}))).status,401);
assert.equal(await send(body,30),401);
assert.equal(await send(body,0," "),401);
assert.equal(await send(body),200);assert.equal(received.kind,"paid");assert.equal(received.amount,3000);
await send({...body,data:{...data,origin:"subscription_recurring",billing_period:{ends_at:"2027-04-01T00:00:00Z"}}});
assert.equal(received.kind,"renewal");assert(received.end);
await send({...body,event_type:"subscription.created",data:{...data,id:"sub_example",transaction_id:data.id,current_billing_period:{ends_at:"2027-03-01T00:00:00Z"}}});
assert.equal(received.tx,data.id);assert(received.end);
for(const override of [{custom_data:{}},{items:[]},{status:"pending"}]){
 await send({...body,data:{...data,...override}});assert.equal(received,null);
}
const app=readFileSync("app.js","utf8");
for(const billing of ["monthly","yearly"]){
 let visible=false,element={reset(){}};
 const ctx={selectedBilling:billing,window:{currentSupabaseUser:{}},currentLicense:null,supabaseClient:{},getSubscriptionBlocker:()=>null,getActiveAppGateway:async()=>"manual_gcash",SELECTABLE_GATEWAYS:[],_chosenGateway:null,document:{getElementById:()=>element,querySelectorAll:()=>[]},gcashModal:{classList:{add(){},remove(){}},setAttribute(k,v){visible=v==="false"}}};
 vm.runInNewContext(app.match(/const PHP_AMOUNTS = .*;/)[0]+"\n"+app.slice(app.indexOf("async function handleSubscribePlan"),app.indexOf("function getSubscriptionBlocker"))+app.slice(app.indexOf("function openGcashModal"),app.indexOf("function closeGcashModal")),ctx);
 await ctx.handleSubscribePlan("proPlanCta");
 assert(visible);assert(element.textContent.startsWith(billing==="monthly"?"₱1,800.00":"₱11,400.00"));
 let click,opened;
 const btn={addEventListener:(_,f)=>click=f};
 const user={id:"tester",email:"test@example.org"};
 const context={URLSearchParams,location:{search:""},selectedBilling:billing,window:{currentSupabaseUser:user},_appliedDiscount:null,
 document:{getElementById:id=>id==="paddleLiveCta"?btn:id==="paddleLinkStatus"?null:{},createElement:()=>({}),head:{append:s=>s.onload()}},
 supabaseClient:{functions:{invoke:async(path,{body})=>{assert.equal(path,"paddle-live/checkout");assert.equal(body.plan,"pro_"+billing);return {data:{order:"test",priceId:price}}}}},
 Paddle:{Initialize:({token})=>assert(token.startsWith("live_")),Checkout:{open:options=>opened=options}}};
 vm.runInNewContext(readFileSync("paddle-live.js","utf8"),context);
 await click();assert.equal(opened.customData.photuna_order,"test");assert.equal(opened.items[0].quantity,1);
}
console.log("Live checkout, GCash, signature and event mapping tests passed");
