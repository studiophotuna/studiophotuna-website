// The public client-side token is scoped by Paddle to frontend operations.
(() => {
  const token = "live_bd54a8a8a3bc243ace384ce0606";
  const params = new URLSearchParams(location.search);
  const link = document.getElementById("paddleLinkStatus");
  const button = document.getElementById("paddleLiveCta");
  if (!link && (!button || params.get("paddle")==="sandbox")) return;
  const note = link || document.getElementById("paddleLiveStatus");
  let loaded, busy=false, finished=false;
  function message(text) {
    note.hidden=false;
    note.textContent=text;
  }
  function unlock(){
    busy=false;
    if(button) button.disabled=false;
  }
  async function confirmLicense(){
    if(!button || !window.currentSupabaseUser) return;
    const user=window.currentSupabaseUser;
    for(const ms of [1500,2500,5000,9000]){
      await new Promise(r=>setTimeout(r,ms));
      if(window.currentSupabaseUser?.id!==user.id) return;
      const {data}=await supabaseClient.from("licenses").select("payment_provider,state,current_period_end").eq("user_id",user.id).maybeSingle();
      if(data?.payment_provider==="paddle" && data.state==="active" && Date.parse(data.current_period_end)>Date.now()){
        message("Your Studio Photuna Pro license is active. View your receipt in My account.");
        await loadAccountState(user);
        return;
      }
    }
    message("Payment received. Check My account shortly for license activation. Please don’t pay again.");
  }
  function initialize(){
    if(loaded) return loaded;
    loaded=new Promise((resolve,reject)=>{
      const script=document.createElement("script");
      script.src="https://cdn.paddle.com/paddle/v2/paddle.js";
      script.onerror=reject;
      script.onload=()=>{
        try {
          Paddle.Initialize({token,eventCallback:({name})=>{
            if(name==="checkout.completed"){
              finished=true;
              message("Payment received. Checking your subscription. You can view its status in My account.");
              void confirmLicense();
            } else if(name==="checkout.closed" && !finished) {
              unlock();
              message("Checkout closed. You can reopen it when ready.");
            } else if(name==="checkout.error" && !finished) {
              unlock();
              message("Paddle couldn’t open checkout. Please contact support if this continues.");
            }
          }});
          resolve();
        } catch(err){reject(err);}
      };
      document.head.append(script);
    });
    return loaded;
  }
  if(link){
    if(params.has("_ptxn")){
      message("Opening secure checkout…");
    }
    initialize().catch(()=>message("Checkout could not load. Please reopen your original payment link or contact support."));
    return;
  }
  button.hidden=false;
  button.addEventListener("click",async()=>{
    if(busy || finished) return;
    const user=window.currentSupabaseUser;
    if(!user){openAuthModal("login");return;}
    if(_appliedDiscount){message("Local discount codes apply only to the PHP checkout. Remove the code before choosing USD.");return;}
    const billing=selectedBilling;
    const plan="pro_"+billing;
    busy=true;
    button.disabled=true;
    message("Preparing secure "+billing+" checkout…");
    try {
      const {data,error}=await supabaseClient.functions.invoke("paddle-live/checkout",{body:{plan}});
      if(error?.context?.status===409){
        message("An existing subscription or payment under review prevents another purchase. Check My account or contact support.");
        unlock();
        return;
      }
      if(error || !data?.order || !data?.priceId) throw new Error();
      await initialize();
      if(user.id!==window.currentSupabaseUser?.id || billing!==selectedBilling){
        unlock();message("Selection changed. Please choose your plan again.");return;
      }
      Paddle.Checkout.open({items:[{priceId:data.priceId,quantity:1}],customData:{photuna_order:data.order},
        customer:{email:user.email},settings:{displayMode:"overlay",allowLogout:false}});
      message("Paddle checkout opens above. Your plan activates after payment is verified.");
    } catch {
      unlock();
      message("Paddle checkout is unavailable. Refresh the page or contact support.");
    }
  });
})();
