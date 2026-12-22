import assert from "node:assert/strict";
import { test } from "node:test";
import { leadSaleScope, potentialViewScope } from "../adapters/postgres/crm-sale-scope";
import { crmActor } from "../lib/crm-actor";

test("người bàn giao đi vẫn xem được khách, nhưng quyền sửa chỉ theo người đang xử lý", () => {
  crmActor.run({ id: "giver", role: "sale-global" } as never, () => {
    const view = potentialViewScope("global", []);
    assert.match(view, /l\.nguoi_tao_id = \$1/);
    assert.match(view, /handover\.nguoi_cu_id = \$1/);
    assert.equal(leadSaleScope("global", []), " and coalesce(l.nguoi_xu_ly_id, l.nguoi_tao_id) = $1");
  });
});
