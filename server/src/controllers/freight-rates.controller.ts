import type { Pool } from "pg";
import type { Request, Response } from "express";
import { canManageFreightRates, freightRateSettingsSchema, freightRouteIsEffective, type FreightRateSettings } from "@speego/shared";
import { AppError } from "../lib/errors";

type SettingsRow = {
  version: number;
  routes: FreightRateSettings["routes"];
  updated_by: string | null;
  updated_by_name: string | null;
  updated_at: Date | string | null;
};

export class FreightRatesController {
  constructor(private readonly pool: Pool | null) {}

  private actor(req: Request) {
    if (!req.user) throw new AppError(401, "UNAUTHENTICATED", "Chưa đăng nhập");
    if (!canManageFreightRates(req.user.role)) throw new AppError(403, "FORBIDDEN", "Chỉ Vận hành, Logistics, Ban Giám đốc hoặc Admin được cấu hình bảng giá");
    return req.user;
  }

  private db() {
    if (!this.pool) throw new AppError(503, "UNAVAILABLE", "Cấu hình bảng giá cần kết nối Postgres");
    return this.pool;
  }

  private response(row: SettingsRow) {
    return {
      version: Number(row.version),
      routes: row.routes,
      updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : null,
      updatedByName: row.updated_by_name,
    };
  }

  settings = async (req: Request, res: Response) => {
    this.actor(req);
    const result = await this.db().query<SettingsRow>("select version, routes, updated_by, updated_by_name, updated_at from app.freight_rate_settings where id = true");
    if (!result.rows[0]) throw new AppError(503, "UNAVAILABLE", "Chưa khởi tạo cấu hình bảng giá");
    res.setHeader("Cache-Control", "private, no-store");
    res.json(this.response(result.rows[0]));
  };

  saveSettings = async (req: Request, res: Response) => {
    const actor = this.actor(req);
    const parsed = freightRateSettingsSchema.safeParse(req.body);
    if (!parsed.success) throw new AppError(400, "INVALID", parsed.error.issues[0]?.message ?? "Cấu hình bảng giá không hợp lệ");
    const client = await this.db().connect();
    try {
      await client.query("begin");
      const current = (await client.query<SettingsRow>("select version, routes, updated_by, updated_by_name, updated_at from app.freight_rate_settings where id = true for update")).rows[0];
      if (!current) throw new AppError(503, "UNAVAILABLE", "Chưa khởi tạo cấu hình bảng giá");
      if (Number(current.version) !== parsed.data.version) throw new AppError(409, "CONFLICT", "Bảng giá đã được người khác cập nhật; tải lại dữ liệu trước khi lưu");
      await client.query(
        "insert into app.freight_rate_settings_history(version, routes, updated_by, updated_by_name, updated_at) values($1,$2,$3,$4,$5) on conflict(version) do nothing",
        [current.version, JSON.stringify(current.routes), current.updated_by, current.updated_by_name, current.updated_at],
      );
      const saved = await client.query<SettingsRow>(
        "update app.freight_rate_settings set routes=$1, version=version+1, updated_by=$2, updated_by_name=$3, updated_at=now() where id=true returning version, routes, updated_by, updated_by_name, updated_at",
        [JSON.stringify(parsed.data.routes), actor.id, actor.name],
      );
      await client.query("commit");
      res.setHeader("Cache-Control", "private, no-store");
      res.json(this.response(saved.rows[0]!));
    } catch (error) {
      await client.query("rollback");
      throw error;
    } finally {
      client.release();
    }
  };

  publicRates = async (_req: Request, res: Response) => {
    const result = await this.db().query<SettingsRow>("select version, routes, updated_by, updated_by_name, updated_at from app.freight_rate_settings where id = true");
    if (!result.rows[0]) throw new AppError(503, "UNAVAILABLE", "Bảng giá chưa được cấu hình");
    const today = new Date().toISOString().slice(0, 10);
    const routes = result.rows[0].routes.filter(route => freightRouteIsEffective(route, today));
    res.setHeader("Cache-Control", "public, max-age=60, stale-while-revalidate=300");
    res.json({ version: Number(result.rows[0].version), routes });
  };
}
