import { createPrivateKey, randomUUID, sign } from "node:crypto";

const b64 = (value: string | Buffer) => Buffer.from(value).toString("base64url");

/**
 * Vé đăng nhập một lần sang HRM: JWT ES256 ký bằng khóa riêng của OMS (PKCS8 DER base64), hết hạn sau 60 giây.
 * HRM chỉ giữ khóa công khai nên không có bí mật nào nằm ở phía HRM.
 */
export function signHrmSsoToken(privateKeyBase64: string, email: string, now = Date.now()): string {
  const iat = Math.floor(now / 1000);
  const head = b64(JSON.stringify({ alg: "ES256", typ: "JWT" }));
  const body = b64(JSON.stringify({ sub: email.trim().toLowerCase(), aud: "hrm", iss: "oms", iat, exp: iat + 60, jti: randomUUID() }));
  const key = createPrivateKey({ key: Buffer.from(privateKeyBase64, "base64"), format: "der", type: "pkcs8" });
  return `${head}.${body}.${sign("sha256", Buffer.from(`${head}.${body}`), { key, dsaEncoding: "ieee-p1363" }).toString("base64url")}`;
}
