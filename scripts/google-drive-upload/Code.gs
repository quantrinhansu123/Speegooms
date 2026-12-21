const MAX_BYTES = 10 * 1024 * 1024;
const MAX_BODY = Math.ceil(MAX_BYTES / 3) * 4 + 4096;
const ALLOWED_MIME = new Set([
  "application/pdf",
  "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint", "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/vnd.rar", "application/zip",
]);

function json_(value) {
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}

function doPost(event) {
  const contents = event?.postData?.contents;
  if (typeof contents !== "string" || contents.length > MAX_BODY) return json_({ ok: false, code: "PAYLOAD_INVALID" });

  let input;
  try {
    input = JSON.parse(contents);
  } catch {
    return json_({ ok: false, code: "PAYLOAD_INVALID" });
  }

  const properties = PropertiesService.getScriptProperties();
  const secret = properties.getProperty("OMS_UPLOAD_TOKEN");
  const folderId = properties.getProperty("OMS_DRIVE_FOLDER_ID");
  if (!folderId || !secret || secret.length < 32) return json_({ ok: false, code: "NOT_CONFIGURED" });
  if (!input || input.token !== secret) return json_({ ok: false, code: "UNAUTHORIZED" });

  try {
    const folder = DriveApp.getFolderById(folderId);
    if (!isPrivateFolder_(folder)) return json_({ ok: false, code: "FOLDER_NOT_PRIVATE" });

    if (input.action === "read") {
      if (typeof input.id !== "string" || !/^[A-Za-z0-9_-]{10,160}$/.test(input.id)) {
        return json_({ ok: false, code: "NOT_FOUND" });
      }
      let file;
      try {
        file = DriveApp.getFileById(input.id);
      } catch {
        return json_({ ok: false, code: "NOT_FOUND" });
      }
      const parents = file.getParents();
      let belongsToFolder = false;
      while (parents.hasNext()) {
        if (parents.next().getId() === folderId) belongsToFolder = true;
      }
      if (!belongsToFolder || file.isTrashed() || !ALLOWED_MIME.has(file.getMimeType()) || file.getSize() > MAX_BYTES) {
        return json_({ ok: false, code: "NOT_FOUND" });
      }
      return json_({
        ok: true,
        name: file.getName(),
        mimeType: file.getMimeType(),
        base64: Utilities.base64Encode(file.getBlob().getBytes()),
      });
    }

    const { name, mimeType, base64 } = input;
    if (input.action !== "upload" || typeof name !== "string" || !name.trim() || name.length > 180 ||
        /[\\/\x00-\x1F\x7F]/.test(name) || !ALLOWED_MIME.has(mimeType) ||
        typeof base64 !== "string" || !base64.length || base64.length > Math.ceil(MAX_BYTES / 3) * 4 ||
        base64.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) {
      return json_({ ok: false, code: "FILE_INVALID" });
    }
    const bytes = Utilities.base64Decode(base64);
    if (!bytes.length || bytes.length > MAX_BYTES) return json_({ ok: false, code: "FILE_INVALID" });
    const file = folder.createFile(Utilities.newBlob(bytes, mimeType, name.trim()));
    return json_({ ok: true, id: file.getId(), size: bytes.length });
  } catch {
    return json_({ ok: false, code: "DRIVE_REQUEST_FAILED" });
  }
}

function isPrivateFolder_(folder) {
  const pending = [folder];
  const seen = new Set();
  while (pending.length) {
    const current = pending.pop();
    const id = current.getId();
    if (seen.has(id)) continue;
    if (current.getSharingAccess() !== DriveApp.Access.PRIVATE) return false;
    seen.add(id);
    const parents = current.getParents();
    while (parents.hasNext()) pending.push(parents.next());
  }
  return true;
}
