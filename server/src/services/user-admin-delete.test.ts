import assert from "node:assert/strict";
import test from "node:test";
import { UserAdminService } from "./user-admin.service";

function service(total: number) {
  const deleted: { id: string; transferTo?: string }[] = [];
  const users = {
    assignments: async () => ({ potentials: total, quotes: 0, dataLanh: 0, total }),
    findById: async (id: string) => (id === "new-owner" ? ({ id } as never) : null),
    delete: async (id: string, transferTo?: string) => { deleted.push({ id, transferTo }); return true; },
  };
  const sessions = { revokeForUser: async () => undefined };
  return { deleted, admin: new UserAdminService(users as never, {} as never, sessions as never) };
}

test("deleting an account with assigned orders requires a valid transfer target", async () => {
  const { admin, deleted } = service(3);
  await assert.rejects(() => admin.delete("actor", "target"), { code: "ASSIGNMENTS_REQUIRE_TRANSFER" });
  await assert.rejects(() => admin.delete("actor", "target", "nobody"), { code: "VALIDATION_ERROR" });
  assert.equal(deleted.length, 0);
  await admin.delete("actor", "target", "new-owner");
  assert.deepEqual(deleted, [{ id: "target", transferTo: "new-owner" }]);
});

test("deleting an account without assigned orders needs no transfer", async () => {
  const { admin, deleted } = service(0);
  await admin.delete("actor", "target");
  assert.deepEqual(deleted, [{ id: "target", transferTo: undefined }]);
});
