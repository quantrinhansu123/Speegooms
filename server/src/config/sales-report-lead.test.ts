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

test("hợp đồng và khách ở tuyến Việt Nam của Sale Global được cộng vào số của người đó", async () => {
  const contract = { id: "a", isCurrent: true, currency: "VND", shipping_currency: "VND", product_value: "500", shipping_cost: "0", amounts_body: null };
  const data = { query: async (sql: string) => ({ rows: sql.includes("order by ho_ten") ? staff
    : sql.includes("from crm.hop_dong h where h.tuyen = $6") ? [contract]
    : sql.includes("from activity group by") ? [{ id: "a", isCurrent: true, selfSourced: 0, potentials: 1, quoted: 0, closed: 0 }] : [] }) };
  const report = await new PostgresSalesReportRepository(data as never)
    .read({ id: "a", role: "sale-global", extraRoles: [] } as never, { view: "week", date: "2026-12-23" });
  const row = (report as { rows: { id: string; current: { potentials: number; revenue: number } }[] }).rows[0]!;
  assert.deepEqual([row.current.potentials, row.current.revenue], [2, 1000]);
});
