import assert from "node:assert/strict";
import { test } from "node:test";
import { performanceRows } from "./sales-report-metrics.ts";

const metrics = (potentials: number) => ({ selfSourced: 0, potentials, quoted: 0, closed: 0, revenue: 0, missingRates: 0 });
const members = [{ id: "a", name: "A", department: "sale-global" as const }, { id: "b", name: "B", department: "sale-global" as const }];

test("khách bàn giao đếm cho cả hai người, dòng tổng chỉ đếm một lần", () => {
  const report = { members, headcounts: { "sale-vn": 0, "sale-global": 2 }, definitions: [],
    rows: [{ id: "a", current: metrics(3), previous: metrics(0) }, { id: "b", current: metrics(2), previous: metrics(0) }],
    shared: [{ ids: ["a", "b"], isCurrent: true, potentials: 2 }] };
  const count = (selected: typeof members) => performanceRows(report, selected, { start: "2026-12-01", end: "2027-01-01" })
    .rows.find((row) => row.key === "potentials")!.actual;
  assert.deepEqual([count([members[0]!]), count([members[1]!]), count(members)], [3, 2, 3]);
});
