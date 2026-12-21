// Explicit admin-only test mode. Never replace the normal plan CTA or gateway.
(() => {
  if (new URLSearchParams(location.search).get("paddle") !== "sandbox") return;
  const cta = document.getElementById("paddleLiveCta");
  if (!cta) return;
  const test = document.createElement("button");
  test.type = "button";
  test.className = cta.className;
  test.textContent = "Test Paddle Sandbox";
  const info = document.createElement("p");
  info.className = "plan-note";
  info.setAttribute("role","status");
  info.textContent = "Admin test only. No charge or license change.";
  cta.after(test, info);
  let ready;
  function init(token) {
    return new Promise((resolve,reject)=>{
      const script = document.createElement("script");
      script.src = "https://cdn.paddle.com/paddle/v2/paddle.js";
      script.onerror = reject;
      script.onload = () => {
        try {
          Paddle.Environment.set("sandbox");
          Paddle.Initialize({token,eventCallback(event) {
            if (event.name==="checkout.completed") info.textContent="Test checkout completed. Verify receipt in the sandbox ledger.";
            if (event.name==="checkout.error") info.textContent="Test checkout failed. Check the sandbox settings.";
          }});
          resolve();
        } catch (err) { reject(err); }
      };
      document.head.append(script);
    });
  }
  test.onclick = async () => {
    if (!window.currentSupabaseUser || !isAdminProfile(currentProfile)) {
      info.textContent = "Sign in as a Studio Photuna administrator to test.";
      return;
    }
    test.disabled = true;
    const plan = selectedBilling;
    try {
      const {data,error} = await supabaseClient.functions.invoke("paddle-sandbox/checkout",{body:{plan}});
      if (error || !data?.token?.startsWith("test_")) throw new Error();
      ready ||= init(data.token);
      await ready;
      info.textContent = "Testing " + plan + " billing. Use sandbox card details only.";
      Paddle.Checkout.open({
        items:[{priceId:data.priceId,quantity:1}],
        customData:{sandbox_checkout_id:data.checkoutId},
        settings:{displayMode:"overlay"}
      });
    } catch {
      info.textContent = "Sandbox unavailable. Check the test credentials and admin access.";
    } finally { test.disabled=false; }
  };
})();
