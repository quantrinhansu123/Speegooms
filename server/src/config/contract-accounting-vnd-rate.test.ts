import assert from "node:assert/strict";
import test from "node:test";
import type pg from "pg";
import { accountingContractSchema } from "@speego/shared";
import { PostgresCrmRepository } from "../adapters/postgres/crm.repository";

test("contract VND rates follow the admin's global rate; typed rates are replaced and existing rates are kept", async () => {
  const calls: { sql: string; values: unknown[] }[] = [];
  const query = async (sql: string, values: unknown[] = []) => {
    calls.push({ sql, values });
    return { rows: sql.includes("ty_gia_chung") ? [{ code: "USD", rate: 25500 }] : [], rowCount: 1 };
  };
  const repo = new PostgresCrmRepository({ query, connect: async () => ({ query, release: () => {} }) } as unknown as pg.Pool);
  const current = {
    currency: "USD", sentToAccountingAt: "2026-11-01", confirmations: [],
    amounts: { product: [{ currency: "USD", amount: 100 }], shipping: [], vndRates: { EUR: 27000 } },
  };
  (repo as unknown as { findContractById: () => Promise<unknown> }).findContractById = async () => current;
  const input = accountingContractSchema.parse({
    accountingStatus: "DA_HOAN_THANH_COC", vndRates: { USD: 99999, VND: 1 },
    confirmations: [{ amount: 50, currency: "USD", note: "", images: [] }],
  });
  await repo.updateAccountingContract("vn", "contract-id", input);
  const update = calls.find((call) => call.sql.includes("trang_thai_ke_toan"))!;
  assert.deepEqual(JSON.parse(String(update.values[4])), { EUR: 27000, USD: 25500 });
});

test("accounting payload without vndRates is still valid", () => {
  assert.equal(accountingContractSchema.safeParse({ accountingStatus: "DA_HOAN_THANH_COC", confirmations: [{ amount: 1, currency: "USD", note: "", images: [] }] }).success, true);
});

test("accounting accepts and stores an explicit zero confirmation", async () => {
  const payload = { accountingStatus: "DA_HOAN_THANH_THANH_TOAN", confirmations: [{ amount: 0, currency: "VND", note: "", images: [] }] };
  const input = accountingContractSchema.parse(payload);
  for (const amount of [undefined, "", -1]) {
    assert.equal(accountingContractSchema.safeParse({ ...payload, confirmations: [{ ...payload.confirmations[0], amount }] }).success, false);
  }

  const writes: { sql: string; values: unknown[] }[] = [];
  const query = async (sql: string, values: unknown[] = []) => { writes.push({ sql, values }); return { rows: [], rowCount: 1 }; };
  const repo = new PostgresCrmRepository({ query } as unknown as pg.Pool);
  const current = {
    currency: "USD", sentToAccountingAt: "2026-11-01", confirmations: [],
    amounts: { product: [{ currency: "USD", amount: 0 }], shipping: [] },
  };
  (repo as unknown as { findContractById: () => Promise<unknown> }).findContractById = async () => current;
  await repo.updateAccountingContract("global", "contract-id", input);
  assert.equal(writes.find(({ sql }) => sql.includes("so_tien_xac_nhan ="))?.values[2], 0);
  assert.deepEqual(writes.find(({ sql }) => sql.includes("insert into crm.hop_dong_dong_xac_nhan"))?.values,
    ["contract-id", 0, null, 1, "[]", "VND", null]);
});
