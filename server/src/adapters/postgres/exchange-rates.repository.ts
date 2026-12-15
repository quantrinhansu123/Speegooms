import type pg from "pg";

export type GlobalRate = { currency: string; rate: number; updatedAt: string; updatedBy: string };

/** Tỷ giá chung do Admin cấu hình (số VND cho 1 đơn vị ngoại tệ). */
export class PostgresExchangeRatesRepository {
  constructor(private readonly pool: pg.Pool) {}

  async list(): Promise<GlobalRate[]> {
    const result = await this.pool.query<{ currency: string; rate: number; updatedAt: Date; updatedBy: string }>(
      `select tien_te as currency, vnd_moi_don_vi::float8 as rate, cap_nhat_luc as "updatedAt", cap_nhat_boi as "updatedBy"
         from app.ty_gia_chung order by tien_te`);
    return result.rows.map((row) => ({ ...row, currency: row.currency.trim(), updatedAt: new Date(row.updatedAt).toISOString() }));
  }

  async map(): Promise<Record<string, number>> {
    return Object.fromEntries((await this.list()).map((row) => [row.currency, row.rate]));
  }

  async set(currency: string, rate: number, actor: string): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query("begin");
      await client.query(
        `insert into app.ty_gia_chung (tien_te, vnd_moi_don_vi, cap_nhat_boi) values ($1, $2, $3)
         on conflict (tien_te) do update set vnd_moi_don_vi = excluded.vnd_moi_don_vi, cap_nhat_luc = now(), cap_nhat_boi = excluded.cap_nhat_boi`,
        [currency, rate, actor]);
      await client.query(`insert into app.ty_gia_chung_lich_su (tien_te, vnd_moi_don_vi, boi) values ($1, $2, $3)`, [currency, rate, actor]);
      await client.query("commit");
    } catch (cause) {
      await client.query("rollback").catch(() => undefined);
      throw cause;
    } finally {
      client.release();
    }
  }
}
