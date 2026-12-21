import assert from "node:assert/strict";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import test from "node:test";
import express from "express";
import type pg from "pg";
import { createDirectContractSchema, directContractCostCurrency, opsContractSchema, type CreateDirectContractInput, type CrmLane, type OpsContractInput, type PublicUser, type Role } from "@speego/shared";
import { PostgresCrmRepository } from "../adapters/postgres/crm.repository";
import type { AppContainer } from "../container";
import { CrmController } from "../controllers/crm.controller";
import { crmActor } from "../lib/crm-actor";
import { requestRoles } from "../lib/request-roles";
import { errorHandler } from "../middlewares/error-handler";
import type { ContractRecord, CrmRepository } from "../repositories/crm.repository";
import { crmRoutes } from "../routes/crm.routes";
import { CrmService } from "../services/crm.service";

const draft = {
  customerName: "Khách trực tiếp", saleName: "Sale", shipTo: "", product: "Ghế", quantity: 2,
  currency: "USD", productValue: 100.15, shippingCost: 20.1, paidAmount: 30, signedOn: "",
};
const actor = (role: Role) => ({ id: "sale-id", role, name: "Sale hiện tại" } as PublicUser);
const opsDraft = { opsStatus: "", tracking: "", note1: "", note2: "", chinaWarehouseOn: "", containerOn: "", arrivalOn: "" };

test("direct costs default to CNY without relabeling recorded amounts", () => {
  assert.equal(directContractCostCurrency(), "CNY");
  assert.equal(directContractCostCurrency({ currency: "USD", goods: null, shipping: null }), "CNY");
  assert.equal(directContractCostCurrency({ currency: "USD", goods: 0, shipping: null }), "USD");
  assert.equal(directContractCostCurrency({ currency: "VND", goods: null, shipping: 100 }), "VND");
});

test("direct contract derives its total, validates payments and needs no quote", () => {
  const parsed = createDirectContractSchema.parse({ ...draft, totalValue: 999, quoteId: "forged-quote" });
  assert.equal(parsed.totalValue, 120.25);
  assert.equal("quoteId" in parsed, false);
  assert.deepEqual(parsed.vndRates, {});
  assert.equal(parsed.industry, null);
  for (const patch of [
    { customerName: "   " }, { productValue: -1 }, { shippingCost: -1 }, { quantity: -1 },
    { productValue: 1_000_000_000, shippingCost: 1 },
    { currency: "invalid" }, { vndRates: { USD: 0 } }, { productValue: 0.005 }, { paidAmount: 0.005 },
  ]) assert.equal(createDirectContractSchema.safeParse({ ...draft, ...patch }).success, false, JSON.stringify(patch));
  assert.equal(createDirectContractSchema.parse({ ...draft, productValue: 0.1, shippingCost: 0.2, paidAmount: 0.3 }).totalValue, 0.3);
  // Khách được trả dư: thanh toán lớn hơn tổng giá trị vẫn hợp lệ.
  assert.equal(createDirectContractSchema.safeParse({ ...draft, paidAmount: 121 }).success, true);
});

test("contract routes enforce the Sale creation and Operations update permissions", async () => {
  let currentRole: Role | null = "sale-vn";
  let extraRoles: Role[] = [];
  const saved: { lane: CrmLane; input: CreateDirectContractInput }[] = [];
  const notified: string[] = [];
  const service = new CrmService({
    pageContracts: async () => ({ rows: [], pagination: { page: 1, pages: 1, total: 0, pageSize: 20, summary: {} } }),
    findQuote: async () => { throw new Error("Direct creation must not read quotes"); },
    createDirectContract: async (lane: CrmLane, input: CreateDirectContractInput) => {
      saved.push({ lane, input });
      return { ...input, lane, id: "contract", code: "HD-DIRECT", quoteId: null, quoteCode: null } as unknown as ContractRecord;
    },
    updateOpsContract: async (lane: CrmLane, id: string, input: OpsContractInput) =>
      ({ id, code: "HD-DIRECT", lane, directCosts: input.directCosts }),
  } as unknown as CrmRepository, {
    notifyContractCreated: async (_actor: PublicUser, lane: CrmLane) => { notified.push(lane); },
    notifyContractOpsUpdated: async () => {},
  } as never);
  const app = express();
  app.use(express.json());
  app.use("/contracts-test", crmRoutes({
    crmController: new CrmController(service),
    authenticate: (req, res, next) => {
      if (!currentRole) { res.status(401).json({ error: { message: "Chưa đăng nhập" } }); return; }
      req.user = { ...actor(currentRole), extraRoles };
      requestRoles.run({ role: currentRole, extraRoles }, next);
    },
  } as AppContainer));
  app.use(errorHandler);
  const server = app.listen(0, "127.0.0.1");
  try {
    await once(server, "listening");
    const post = (lane: string, body = draft) => fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/contracts-test/contracts?lane=${lane}`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
    for (const [role, lane] of [["sale-vn", "vn"], ["sale-global", "global"], ["sale-global-lead", "global"], ["admin", "vn"], ["admin", "global"]] as const) {
      currentRole = role;
      const response = await post(lane);
      assert.equal(response.status, 201);
      const { contract } = await response.json();
      assert.equal(contract.quoteId, null);
      assert.equal(contract.totalValue, 120.25);
      assert.equal(saved.at(-1)?.lane, lane);
      assert.equal(saved.at(-1)?.input.saleName, "Sale hiện tại");
    }
    assert.equal(notified.length, 5);
    for (const role of ["ban-gd", "van-hanh", "sourcing", "logistics", "ke-toan", "marketing", "sale-intern"] as const) {
      currentRole = role;
      assert.equal((await post("vn")).status, 403);
    }
    currentRole = null;
    assert.equal((await post("vn")).status, 401);
    currentRole = "sale-vn";
    assert.equal((await post("global")).status, 403);
    assert.equal((await post("vn", { ...draft, paidAmount: 121 })).status, 201);
    assert.equal((await post("vn", { ...draft, customerName: "" })).status, 422);
    currentRole = "sale-global";
    assert.equal((await post("vn")).status, 403);
    assert.equal(saved.length, 6);
    extraRoles = ["sale-vn"];
    assert.equal((await post("vn")).status, 201);
    assert.equal(saved.at(-1)?.lane, "vn");
    assert.equal((await post("global")).status, 201);
    extraRoles = [];

    const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/contracts-test/contracts`;
    const list = (view: string, lane = "vn") => fetch(`${baseUrl}?lane=${lane}&view=${view}`);
    currentRole = "van-hanh";
    assert.equal((await list("sale")).status, 403);
    extraRoles = ["sale-vn"];
    assert.equal((await list("sale")).status, 200);
    assert.equal((await list("ops")).status, 200);
    assert.equal((await list("accounting")).status, 403);
    assert.equal((await list("sale", "global")).status, 403);
    assert.equal((await post("vn")).status, 201);
    assert.equal(saved.at(-1)?.lane, "vn");
    assert.equal((await post("global")).status, 403);
    extraRoles = [];
    currentRole = "sale-global";

    const patchOps = (goods: number) => fetch(`${baseUrl}/00000000-0000-4000-8000-000000000001/ops?lane=global`, {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...opsDraft, directCosts: { currency: "USD", goods, shipping: 25.5 } }),
    });
    assert.equal((await patchOps(0)).status, 403);
    for (const role of ["van-hanh", "sourcing"] as const) {
      currentRole = role;
      const response = await patchOps(0);
      assert.equal(response.status, 200);
      assert.deepEqual((await response.json()).contract.directCosts, { currency: "USD", goods: 0, shipping: 25.5 });
      assert.equal((await patchOps(-1)).status, 422);
    }
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

function repositoryFixture(lane: CrmLane, input: CreateDirectContractInput, failSnapshot = false, quoteId: string | null = null, pastContainerDate = false) {
  const calls: { sql: string; values: unknown[] }[] = [];
  let directCosts = input.directCosts;
  const client = {
    query: async (sql: string, values: unknown[] = []) => {
      calls.push({ sql, values });
      if (sql.includes("insert into crm.hop_dong (")) return { rows: [{ id: "direct-id" }] };
      if (failSnapshot && sql.includes("update crm.hop_dong set ban_gui_van_hanh")) throw new Error("snapshot failed");
      // Vận hành nhập/sửa giá gốc được cho cả hợp đồng từ báo giá.
      if (sql.includes("ngay_bat_dau_van_chuyen = case") && typeof values[13] === "string") directCosts = JSON.parse(values[13]);
      if (sql.includes("select h.id")) return { rows: [{
        id: "direct-id", code: "HD-DIRECT", lane, quote_id: quoteId, quote_code: null, quote_desk: null,
        customer_name: input.customerName, currency: input.currency, product_value: input.productValue,
        shipping_cost: input.shippingCost, total_value: input.totalValue, paid_amount: input.paidAmount,
        balance: input.totalValue - input.paidAmount, created_at: new Date(), updated_at: new Date(),
        amounts_body: { product: [{ currency: input.currency, amount: input.productValue }], shipping: [{ currency: input.currency, amount: input.shippingCost }], vndRates: input.vndRates, directCosts },
      }] };
      if (sql.includes("ngay_xuat_container < current_date")) return { rows: [], rowCount: pastContainerDate ? 1 : 0 };
      if (sql.includes("jsonb_build_object('directCosts', $3::jsonb)")) { directCosts = JSON.parse(values[2] as string); return { rows: [], rowCount: 1 }; }
      if (sql.includes("update crm.hop_dong h set ten_khach_hang")) return { rows: [], rowCount: 1 };
      if (sql.includes("from crm.bao_gia")) {
        if (quoteId) return { rows: [], rowCount: 0 };
        throw new Error("Direct contract must not query a quote");
      }
      return { rows: [], rowCount: 1 };
    },
    release: () => { calls.push({ sql: "release", values: [] }); },
  };
  return { calls, repo: new PostgresCrmRepository({ connect: async () => client, query: client.query } as unknown as pg.Pool) };
}

test("direct contracts persist amounts, initial payment and ops snapshot atomically on both lanes", async () => {
  for (const lane of ["vn", "global"] as const) for (const paidAmount of [0, 30]) {
    const input = createDirectContractSchema.parse({ ...draft, paidAmount });
    const { repo, calls } = repositoryFixture(lane, input);
    const contract = await crmActor.run(actor(lane === "vn" ? "sale-vn" : "sale-global"), () => repo.createDirectContract(lane, input));
    assert.equal(contract.quoteId, null);
    assert.equal(contract.quoteCode, null);
    assert.equal(contract.totalValue, 120.25);
    assert.equal(contract.balance, 120.25 - paidAmount);
    const insert = calls.find(call => call.sql.includes("insert into crm.hop_dong ("))!;
    assert.equal(insert.values[0], lane);
    assert.equal(insert.values[9], 120.25);
    assert.equal(insert.values[10], paidAmount);
    assert.equal(insert.sql.includes("ma_bao_gia"), false);
    assert.deepEqual(JSON.parse(String(insert.values[14])).shipping, [{ currency: "USD", amount: 20.1 }]);
    assert.equal(calls.filter(call => call.sql.includes("insert into crm.hop_dong_dong_thanh_toan")).length, paidAmount ? 1 : 0);
    assert.ok(calls.some(call => call.sql.includes("ban_gui_van_hanh = jsonb_build_object")));
    assert.ok(calls.some(call => call.sql.includes("app.crm_actor_id")));
    assert.equal(calls.at(-2)?.sql, "commit");
    assert.equal(calls.at(-1)?.sql, "release");
  }
});

test("direct creation rolls back the contract and payment if saving the snapshot fails", async () => {
  const input = createDirectContractSchema.parse(draft);
  const { repo, calls } = repositoryFixture("vn", input, true);
  await assert.rejects(repo.createDirectContract("vn", input));
  assert.ok(calls.some(call => call.sql === "rollback"));
  assert.equal(calls.some(call => call.sql === "commit"), false);
  assert.equal(calls.at(-1)?.sql, "release");
});

test("updateDirectContract rewrites commercial columns, keeps payments", async () => {
  const parsed = createDirectContractSchema.parse({ ...draft, customerName: "Khách sửa" });
  const { calls, repo } = repositoryFixture("vn", parsed);
  const result = await crmActor.run(actor("admin"), () => repo.updateDirectContract("vn", "direct-id", parsed));
  assert.notEqual(result, "missing");
  const update = calls.find((call) => call.sql.includes("ten_khach_hang = $3"));
  assert.ok(update, "update statement issued");
  assert.equal(update.values[2], "Khách sửa");
  assert.equal(update.values[8], 120.25);
  assert.equal("directCosts" in JSON.parse(String(update.values[12])), false);
  assert.match(update.sql, /khoan_tien = coalesce\(h\.khoan_tien, '\{\}'::jsonb\) \|\| \$13::jsonb/);
  assert.equal(calls.some((call) => /^s*(insert into|delete from) crm.hop_dong_dong_thanh_toan/i.test(call.sql)), false);
});

test("direct contract cost edits store both fields, preserve the sale total and reject quote-based contracts", async () => {
  const directCosts = { currency: "USD", goods: 0, shipping: 25.5 };
  const input = createDirectContractSchema.parse({ ...draft, directCosts });
  assert.equal(createDirectContractSchema.safeParse({ ...draft, directCosts: { ...directCosts, goods: -1 } }).success, false);
  const { calls, repo } = repositoryFixture("global", input);
  const updated = await crmActor.run(actor("sale-global"), () => repo.updateDirectContract("global", "direct-id", input));
  assert.ok(typeof updated === "object");
  assert.deepEqual(updated.directCosts, directCosts);
  assert.equal(updated.totalValue, 120.25);
  const write = calls.find((call) => call.sql.includes("ten_khach_hang = $3"));
  assert.deepEqual(JSON.parse(String(write?.values[12])).directCosts, directCosts);
  assert.deepEqual((await repo.findContractById("global", "direct-id", "ops"))?.directCosts, directCosts);

  const linked = repositoryFixture("global", createDirectContractSchema.parse({ ...draft, vndRates: { USD: 25000 } }), false, "quote-id");
  await assert.rejects(linked.repo.updateDirectContract("global", "direct-id", input), /lấy theo báo giá/);
  assert.ok(!linked.calls.some((call) => call.sql.includes("ten_khach_hang = $3")));
});

test("operations can store direct costs without changing commercial amounts; status-only edits preserve costs", async () => {
  const input = createDirectContractSchema.parse(draft);
  const { calls, repo } = repositoryFixture("global", input);
  const directCosts = { currency: "USD", goods: 0, shipping: 25.5 };
  const ops = opsContractSchema.parse({ ...opsDraft, directCosts });
  const updated = await repo.updateOpsContract("global", "direct-id", ops);
  assert.ok(updated !== "missing");
  assert.deepEqual(updated.directCosts, directCosts);
  assert.equal(updated.totalValue, input.totalValue);
  const ordinaryUpdate = await repo.updateOpsContract("global", "direct-id", opsContractSchema.parse(opsDraft));
  assert.ok(ordinaryUpdate !== "missing");
  assert.deepEqual(ordinaryUpdate.directCosts, directCosts);
  const writes = calls.filter((call) => call.sql.includes("ngay_bat_dau_van_chuyen = case"));
  assert.doesNotMatch(writes[0].sql, /ma_bao_gia is null/);
  assert.equal(writes[1].values[13], null);
  const linked = repositoryFixture("global", input, false, "quote-id");
  // Hợp đồng từ báo giá cũng cho Vận hành nhập/sửa giá gốc (ghi đè giá theo báo giá).
  assert.notEqual(await linked.repo.updateOpsContract("global", "direct-id", ops), "missing");
  assert.notEqual(await linked.repo.updateOpsContract("global", "direct-id", opsContractSchema.parse(opsDraft)), "missing");
});

test("original costs can still be saved after the container date while commercial edits stay locked", async () => {
  const input = createDirectContractSchema.parse(draft);
  const { calls, repo } = repositoryFixture("global", input, false, null, true);
  const costs = { currency: "CNY" as const, goods: 1200, shipping: 300 };
  const saved = await repo.updateDirectContract("global", "direct-id", { ...input, directCosts: costs });
  assert.ok(saved !== "missing" && saved !== "invalid");
  assert.deepEqual(saved.directCosts, costs);
  assert.ok(!calls.some((call) => call.sql.includes("ten_khach_hang = $3")), "chỉ ghi giá gốc, không ghi thông tin thương mại");
  assert.equal(await repo.updateDirectContract("global", "direct-id", { ...input, directCosts: undefined }), "invalid");
});
