import assert from "node:assert/strict";
import test from "node:test";
import type pg from "pg";
import { saleContractPaymentSchema } from "@speego/shared";
import { PostgresCrmRepository } from "../adapters/postgres/crm.repository";
import { CrmService } from "../services/crm.service";

test("sale can save payments larger than the contract total", async () => {
  const query = async () => ({ rows: [], rowCount: 1 });
  const repo = new PostgresCrmRepository({ query, connect: async () => ({ query, release: () => {} }) } as unknown as pg.Pool);
  const current = { currency: "VND", payments: [], amounts: { product: [{ currency: "VND", amount: 100 }], shipping: [] } };
  (repo as unknown as { findContractById: () => Promise<unknown> }).findContractById = async () => current;
  const input = saleContractPaymentSchema.parse({ payments: [{ amount: 500, currency: "VND", paidOn: "", note: "", images: [] }] });
  const result = await repo.updateCommercialContract("vn", "contract-id", input);
  assert.notEqual(result, "invalid");
});

test("sale is notified when operations updates a contract", async () => {
  const notified: unknown[][] = [];
  const repo = { updateOpsContract: async () => ({ id: "c1", code: "HD-1" }) };
  const service = new CrmService(repo as never, { notifyContractOpsUpdated: async (...args: unknown[]) => { notified.push(args); } } as never);
  const actor = { id: "u1", name: "Vận hành" } as never;
  await service.updateOpsContract("vn", "c1", {} as never, actor);
  assert.equal(notified.length, 1);
  assert.deepEqual(notified[0]!.slice(1), ["vn", "HD-1", "c1"]);
});
