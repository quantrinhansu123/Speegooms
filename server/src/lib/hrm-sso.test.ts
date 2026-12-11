import assert from "node:assert/strict";
import { generateKeyPairSync, verify } from "node:crypto";
import test from "node:test";
import { signHrmSsoToken } from "./hrm-sso";

test("HRM SSO token is a 60s ES256 JWT bound to the lower-cased email and verifiable with the public key", () => {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const [head, body, sig] = signHrmSsoToken(privateKey.export({ type: "pkcs8", format: "der" }).toString("base64"), " Sale09@SpeegoCorp.com ", 1_000_000).split(".");
  assert.ok(verify("sha256", Buffer.from(`${head}.${body}`), { key: publicKey, dsaEncoding: "ieee-p1363" }, Buffer.from(sig, "base64url")));
  const claims = JSON.parse(Buffer.from(body, "base64url").toString());
  assert.equal(claims.sub, "sale09@speegocorp.com");
  assert.equal(claims.aud, "hrm");
  assert.equal(claims.exp - claims.iat, 60);
});
