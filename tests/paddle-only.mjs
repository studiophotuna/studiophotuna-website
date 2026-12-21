// Run after npm run build.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const home = readFileSync("index.html", "utf8");
const account = readFileSync("account.html", "utf8");
for (const page of [home, account]) {
  assert.doesNotMatch(page, /handleSubscribePlan\(|id="(?:proPlanCta|gatewayChoiceWrap|discountCodeWrap|gcashProofForm)"|backup-only:/);
}
assert.equal(home.match(/id="paddleLiveCta"/g)?.length, 1);
assert.match(home, /Pay US\$190\/year with Paddle/);
assert.doesNotMatch(home, /Pay in PHP|₱|PayMongo|GCash|PayPal/i);
assert.match(account, /View Paddle plans/);
assert.match(account, /id="paddlePortal"/);
console.log("Paddle-only website checks passed");
