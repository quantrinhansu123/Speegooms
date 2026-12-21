import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { DriveStorage } from "./storage";

const source = readFileSync(new URL("../../../../scripts/google-drive-upload/Code.gs", import.meta.url), "utf8");
const endpoint = "https://script.google.com/macros/s/mock-deployment/exec";
const token = "test-token-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const fileId = "file-fixture-0123";
const pdf = Buffer.from("%PDF-1.7\n%%EOF\n");

test("OMS writes and reads private files through the Apps Script receiver", async (t) => {
  let visibility = "PRIVATE";
  let file: { bytes: Buffer; mime: string; name: string } | undefined;
  const iterator = (items: unknown[]) => ({ hasNext: () => items.length > 0, next: () => items.shift() });
  const folder = {
    getId: () => "fixture-folder",
    getSharingAccess: () => visibility,
    getParents: () => iterator([]),
    createFile(value: typeof file) {
      file = value;
      return { getId: () => fileId };
    },
  };
  let parent: unknown = folder;
  const script = runInNewContext(source + "\ndoPost;", {
    ContentService: { MimeType: { JSON: "json" }, createTextOutput: (body: string) => ({ setMimeType: () => body }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (key: string) => key === "OMS_UPLOAD_TOKEN" ? token : "fixture-folder" }) },
    Utilities: {
      base64Decode: (value: string) => Buffer.from(value, "base64"),
      base64Encode: (bytes: Buffer) => bytes.toString("base64"),
      newBlob: (bytes: Buffer, mime: string, name: string) => ({ bytes, mime, name }),
    },
    DriveApp: {
      Access: { PRIVATE: "PRIVATE" },
      getFolderById: () => folder,
      getFileById: (id: string) => {
        assert.equal(id, fileId);
        assert.ok(file);
        const stored = file;
        return {
          getParents: () => iterator([parent]),
          isTrashed: () => false,
          getMimeType: () => stored.mime,
          getSize: () => stored.bytes.length,
          getName: () => stored.name,
          getBlob: () => ({ getBytes: () => stored.bytes }),
        };
      },
    },
  });
  const mock = t.mock.method(globalThis, "fetch", async (...[request, init]: Parameters<typeof fetch>) => {
    assert.equal(request, endpoint);
    assert.equal(init?.method, "POST");
    return new Response(script({ postData: { contents: init?.body } }), { headers: { "Content-Type": "application/json" } });
  });

  const drive = new DriveStorage({ endpoint, token, origin: "https://oms.example.test", signingSecret: "test-fixture-no-production-credentials" });
  const uploaded = await drive.put(pdf, "document.pdf", "application/pdf");
  assert.equal(uploaded.publicId, "drive:" + fileId);
  const url = new URL(uploaded.url);
  const expires = url.searchParams.get("expires");
  const key = url.searchParams.get("key");
  assert.ok(Number(expires) > Date.now() / 1000);
  assert.deepEqual((await drive.read(fileId, expires, key)).bytes, pdf);

  await assert.rejects(drive.put(Buffer.from("image"), "bill.png", "image/png"), /Cloudinary/);
  const document = new URL(drive.documentUrl(uploaded.publicId)!);
  assert.ok(Number(document.searchParams.get("expires")) > Date.now() / 1000);
  const calls = mock.mock.callCount();
  await assert.rejects(drive.read(fileId, expires, "invalid"), /Không tìm thấy tệp/);
  assert.equal(mock.mock.callCount(), calls);

  parent = { getId: () => "other-folder" };
  await assert.rejects(drive.read(fileId, expires, key), /Không tìm thấy tệp/);
  visibility = "ANYONE_WITH_LINK";
  await assert.rejects(drive.put(pdf, "document.pdf", "application/pdf"), /Hạn chế/);
  const wrongToken = new DriveStorage({ endpoint, token: "wrong-token", origin: "https://oms.example.test", signingSecret: "test" });
  await assert.rejects(wrongToken.put(pdf, "document.pdf", "application/pdf"), /Google Drive chưa xử lý/);
});
