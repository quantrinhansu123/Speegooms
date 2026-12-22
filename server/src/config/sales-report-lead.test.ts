import assert from "node:assert/strict";
import { test } from "node:test";
import { PostgresSalesReportRepository } from "../adapters/postgres/sales-report.repository";

const staff = [{ id: "a", name: "A", department: "sale-global" }, { id: "b", name: "B", department: "sale-global" }, { id: "c", name: "C", department: "sale-vn" }];
const pool = { query: async (sql: string) => ({ rows: sql.includes("order by ho_ten") ? staff : [] }) };
const seen = async (extraRoles: string[]) => (await new PostgresSalesReportRepository(pool as never)
  .read({ id: "a", role: "sale-global", extraRoles } as never, { view: "processing" })).members.map(({ id }) => id);

test("trưởng phòng qua vai trò kiêm nhiệm xem được cả phòng, Sale thường chỉ xem số của mình", async () => {
  assert.deepEqual(await seen(["sale-vn", "sale-global-lead"]), ["a", "b"]);
  assert.deepEqual(await seen(["sale-vn"]), ["a"]);
});
