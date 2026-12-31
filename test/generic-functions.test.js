// Runs against the compiled code: `npm run build && npm test`
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createHmac } = require("node:crypto");
const { buildPostBody, splitList, verifySignature } = require("../dist/nodes/ApiWings/GenericFunctions.js");
const NODE = { id: "1", name: "APIWings", type: "n8n-nodes-apiwings.apiWings", typeVersion: 1, position: [0, 0], parameters: {} };

test("buildPostBody maps the node fields to POST /v1/posts", () => {
  assert.deepEqual(
    buildPostBody(NODE, {
      profileId: "p1",
      content: "Hello",
      targets: [{ platform: "instagram", accountId: "a1", options: "{}" }, { platform: "tiktok", options: '{"privacy_level":"SELF_ONLY"}' }],
      mediaUrls: "https://x.test/a.jpg,\nhttps://x.test/b.jpg",
      scheduledAt: "2027-01-02T10:00:00Z",
      idempotencyKey: "k1",
    }),
    {
      profile_id: "p1",
      content: "Hello",
      platforms: [{ platform: "instagram", account_id: "a1" }, { platform: "tiktok", options: { privacy_level: "SELF_ONLY" } }],
      idempotency_key: "k1",
      media_urls: ["https://x.test/a.jpg", "https://x.test/b.jpg"],
      scheduled_at: "2027-01-02T10:00:00.000Z",
    },
  );
});

test("buildPostBody refuses no networks and bad JSON options", () => {
  assert.throws(() => buildPostBody(NODE, { profileId: "p", content: "x", targets: [], idempotencyKey: "k" }), /at least one network/);
  assert.throws(() => buildPostBody(NODE, { profileId: "p", content: "x", targets: [{ platform: "x", options: "{nope" }], idempotencyKey: "k" }), /not valid JSON/);
});

test("splitList drops blanks", () => {
  assert.deepEqual(splitList(" a, ,b\n"), ["a", "b"]);
  assert.deepEqual(splitList(undefined), []);
});

test("verifySignature accepts APIWings' signature and rejects tampering, old deliveries and a wrong secret", () => {
  const secret = "whsec_test";
  const body = '{"id":"evt_1","type":"post.published"}';
  const header = (t, b = body) => `t=${t},v1=${createHmac("sha256", secret).update(`${t}.${b}`).digest("hex")}`;
  const now = Date.now();
  assert.equal(verifySignature(secret, header(now), body, now), true);
  assert.equal(verifySignature(secret, header(now), body.replace("published", "failed"), now), false);
  assert.equal(verifySignature(secret, header(now - 10 * 60_000), body, now), false);
  assert.equal(verifySignature("whsec_other", header(now), body, now), false);
  assert.equal(verifySignature(secret, undefined, body, now), false);
  assert.equal(verifySignature("", header(now), body, now), false);
});
