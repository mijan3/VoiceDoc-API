import assert from "node:assert/strict";
const origin = process.env.APP_ORIGIN ?? "http://localhost:3000";
for (const path of ["/api/forms", "/api/entries", "/api/audio"]) {
  const r = await fetch(origin + path);
  assert.equal(r.status, 401, `${path} must reject anonymous access`);
  assert.match(r.headers.get("cache-control") ?? "", /no-store/);
  console.log(`PASS: anonymous ${path} returns 401 and no-store`);
}
const denied = await fetch(origin + "/api/forms", {
  method: "POST", headers: { "Origin": "https://foreign.example", "Content-Type": "application/json" }, body: JSON.stringify({ title: "Blocked" }),
});
assert.equal(denied.status, 403);
console.log("PASS: foreign-origin mutation returns 403");
const callback = await fetch(origin + "/auth/callback?next=https://foreign.example", { redirect: "manual" });
assert.equal(new URL(callback.headers.get("location")).pathname, "/auth/error");
console.log("PASS: missing callback code goes to internal error page");
