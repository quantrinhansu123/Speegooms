import type { Request, Response } from "express";
import type pg from "pg";
import { z } from "zod";
import { salesReportPeriods, targetQuerySchema, targetRoles } from "@speego/shared";
import { marketingTaskSchema, marketingReportSchema, marketingKpiSettingsSchema, marketingKinds, canonicalPostUrl, marketingTeamRoles, isMarketingLeader, canOrderMarketing, type MarketingKpiSettings, type MarketingMember, type MarketingTask, type MarketingReport } from "@speego/shared";
import { AppError } from "../lib/errors";
import { queryPage, readPagination } from "../lib/pagination";
import { manualReports, mktServiceOptions, type ManualReportKind } from "@speego/shared";

// JSONB may reorder object keys; compare KPI values independently of serialization order.
const kpiSignature = (kpis: MarketingTask["kpis"], includeActual: boolean) => JSON.stringify(
  [...kpis].sort((a,b) => a.id.localeCompare(b.id)).map(k => [k.id,k.name,k.unit,k.direction,k.target,...(includeActual ? [k.actual] : [])]),
);

export class MarketingController {
  constructor(private readonly pool: pg.Pool | null) {}
  private db() { if (!this.pool) throw new AppError(503, "UNAVAILABLE", "Marketing cần kết nối Postgres"); return this.pool; }
  private actor(req: Request, write = false) {
    const u = req.user;
    if (!u || !(write ? marketingTeamRoles : [...marketingTeamRoles,"ban-gd"]).includes(u.role)) throw new AppError(403, "FORBIDDEN", "Không có quyền Marketing");
    return u;
  }
  private readonly mktRoles = marketingTeamRoles.filter((role) => role !== "admin");

  mktReportMembers = async (req: Request, res: Response) => {
    this.actor(req, true);
    const { rows } = await this.db().query(
      `select ma_nguoi_dung::text as id, ho_ten as name, thu_dien_tu as email
       from public.nguoi_dung
       where vai_tro = any($1::text[]) or vai_tro_phu && $1::text[]
       order by ho_ten, ma_nguoi_dung`,
      [this.mktRoles],
    );
    res.json({ rows });
  };

  mktReportSuggestions = async (req: Request, res: Response) => {
    this.actor(req, true);
    const { rows } = await this.db().query<{ field: string; value: string }>(
      `select 'san_pham' as field, san_pham as value from app.bao_cao_mkt where san_pham <> ''
       union
       select 'thi_truong' as field, thi_truong as value from app.bao_cao_mkt where thi_truong <> ''
       order by field, value`,
    );
    res.json({ rows });
  };

  mktReport = async (req: Request, res: Response) => {
    this.actor(req);
    const result = await queryPage(this.db(),
      `select r.id::text, to_char(r.ngay_bao_cao, 'YYYY-MM-DD') as ngay_bao_cao, r.mkt as mkt_id, coalesce(u.ho_ten, r.mkt) as mkt, r.team, r.dich_vu, r.san_pham,
              r.thi_truong, r.cpqc::text, r.so_mess, round(r.cpqc / nullif(r.so_mess, 0), 2)::text as gia_mess
       from app.bao_cao_mkt r
       left join public.nguoi_dung u on u.ma_nguoi_dung = r.mkt`,
      [], readPagination(req), { orderBy: "ngay_bao_cao desc nulls last, mkt, team, san_pham, thi_truong, id" });
    res.json(result);
  };

  /** Kiểm tra dữ liệu báo cáo MKT, dùng chung cho thêm và sửa. */
  private mktReportValues(body: unknown) {
    const text = z.string().trim().min(1).max(200);
    const parsed = z.object({
      ngay_bao_cao: z.iso.date(),
      mkt: text,
      team: text,
      dich_vu: z.enum(mktServiceOptions),
      san_pham: text,
      thi_truong: text,
      cpqc: z.string().regex(/^\d{1,16}(?:\.\d{1,2})?$/),
      so_mess: z.number().int().min(0).max(2147483647),
    }).safeParse(body);
    if (!parsed.success) throw new AppError(400, "INVALID", "Dữ liệu báo cáo MKT không hợp lệ");
    const { mkt, team, dich_vu, san_pham, thi_truong, cpqc, so_mess, ngay_bao_cao } = parsed.data;
    return [mkt, team, dich_vu, san_pham, thi_truong, cpqc, so_mess, this.mktRoles, ngay_bao_cao];
  }

  createMktReport = async (req: Request, res: Response) => {
    this.actor(req, true);
    const result = await this.db().query<{ id: string }>(
      `insert into app.bao_cao_mkt (mkt, team, dich_vu, san_pham, thi_truong, cpqc, so_mess, ngay_bao_cao)
       select ma_nguoi_dung, $2, $3, $4, $5, $6, $7, $9::date
       from public.nguoi_dung
       where ma_nguoi_dung = $1 and (vai_tro = any($8::text[]) or vai_tro_phu && $8::text[])
       returning id`,
      this.mktReportValues(req.body),
    );
    if (!result.rows[0]) throw new AppError(400, "INVALID", "Nhân sự Marketing đã chọn không hợp lệ");
    res.status(201).json(result.rows[0]);
  };

  updateMktReport = async (req: Request, res: Response) => {
    this.actor(req, true);
    const id = z.uuid().safeParse(req.params.id);
    if (!id.success) throw new AppError(404, "NOT_FOUND", "Không tìm thấy báo cáo MKT");
    const result = await this.db().query(
      `update app.bao_cao_mkt r set mkt = u.ma_nguoi_dung, team = $2, dich_vu = $3, san_pham = $4,
         thi_truong = $5, cpqc = $6, so_mess = $7, ngay_bao_cao = $9::date
       from public.nguoi_dung u
       where r.id = $10::uuid and u.ma_nguoi_dung = $1 and (u.vai_tro = any($8::text[]) or u.vai_tro_phu && $8::text[])`,
      [...this.mktReportValues(req.body), id.data],
    );
    if (!result.rowCount) throw new AppError(400, "INVALID", "Không tìm thấy báo cáo hoặc nhân sự Marketing không hợp lệ");
    res.status(204).end();
  };

  deleteMktReport = async (req: Request, res: Response) => {
    this.actor(req, true);
    const id = z.uuid().safeParse(req.params.id);
    const result = id.success ? await this.db().query(`delete from app.bao_cao_mkt where id = $1::uuid`, [id.data]) : null;
    if (!result?.rowCount) throw new AppError(404, "NOT_FOUND", "Không tìm thấy báo cáo MKT");
    res.status(204).end();
  };

  private manualKind(req: Request): ManualReportKind {
    const kind = req.params.kind;
    if (kind !== "media" && kind !== "content") throw new AppError(404, "NOT_FOUND", "Không tìm thấy báo cáo");
    return kind;
  }

  private manualValues(kind: ManualReportKind, body: unknown) {
    const parsed = z.object({
      ngay_bao_cao: z.iso.date(),
      mkt: z.string().trim().min(1).max(200),
      data: z.object(Object.fromEntries(manualReports[kind].fields.map((field) =>
        [field.key, field.options ? z.enum(field.options) : z.number().int().min(0).max(1_000_000_000)]))),
    }).safeParse(body);
    if (!parsed.success) throw new AppError(400, "INVALID", "Dữ liệu báo cáo không hợp lệ");
    return [kind, parsed.data.ngay_bao_cao, parsed.data.mkt, JSON.stringify(parsed.data.data), this.mktRoles];
  }

  manualReportList = async (req: Request, res: Response) => {
    this.actor(req);
    res.json(await queryPage(this.db(),
      `select r.id::text, to_char(r.ngay_bao_cao, 'YYYY-MM-DD') as ngay_bao_cao, r.mkt as mkt_id, coalesce(u.ho_ten, r.mkt) as mkt, r.du_lieu as data, r.tao_luc
       from app.bao_cao_mkt_nhap_tay r left join public.nguoi_dung u on u.ma_nguoi_dung = r.mkt where r.loai = $1`,
      [this.manualKind(req)], readPagination(req), { orderBy: "ngay_bao_cao desc, tao_luc desc, id" }));
  };

  createManualReport = async (req: Request, res: Response) => {
    this.actor(req, true);
    const result = await this.db().query<{ id: string }>(
      `insert into app.bao_cao_mkt_nhap_tay (loai, ngay_bao_cao, mkt, du_lieu)
       select $1, $2::date, ma_nguoi_dung, $4::jsonb from public.nguoi_dung
       where ma_nguoi_dung = $3 and (vai_tro = any($5::text[]) or vai_tro_phu && $5::text[])
       returning id`,
      this.manualValues(this.manualKind(req), req.body),
    );
    if (!result.rows[0]) throw new AppError(400, "INVALID", "Nhân sự Marketing đã chọn không hợp lệ");
    res.status(201).json(result.rows[0]);
  };

  updateManualReport = async (req: Request, res: Response) => {
    this.actor(req, true);
    const id = z.uuid().safeParse(req.params.id);
    const values = this.manualValues(this.manualKind(req), req.body);
    const result = id.success ? await this.db().query(
      `update app.bao_cao_mkt_nhap_tay r set ngay_bao_cao = $2::date, mkt = u.ma_nguoi_dung, du_lieu = $4::jsonb
       from public.nguoi_dung u
       where r.id = $6::uuid and r.loai = $1 and u.ma_nguoi_dung = $3 and (u.vai_tro = any($5::text[]) or u.vai_tro_phu && $5::text[])`,
      [...values, id.data],
    ) : null;
    if (!result?.rowCount) throw new AppError(400, "INVALID", "Không tìm thấy báo cáo hoặc nhân sự Marketing không hợp lệ");
    res.status(204).end();
  };

  deleteManualReport = async (req: Request, res: Response) => {
    this.actor(req, true);
    const id = z.uuid().safeParse(req.params.id);
    const result = id.success ? await this.db().query(
      `delete from app.bao_cao_mkt_nhap_tay where id = $1::uuid and loai = $2`, [id.data, this.manualKind(req)]) : null;
    if (!result?.rowCount) throw new AppError(404, "NOT_FOUND", "Không tìm thấy báo cáo");
    res.status(204).end();
  };

  list = async (req: Request, res: Response) => {
    const actor = this.actor(req);
    const parsed = z.object({
      view: z.enum(["tasks", "reports", "kpi"]).default("tasks"), kind: z.enum(["", ...marketingKinds]).default(""),
      month: z.string().regex(/^$|^\d{4}-(0[1-9]|1[0-2])$/).default(""), channel: z.string().max(200).default(""),
      owner: z.string().max(200).default(""), q: z.string().max(200).default(""),
      groupBy: z.enum(["assignee", "channel", "kind", "kpi"]).default("assignee"), drill: z.string().max(200).default(""),
      from: z.union([z.literal(""), z.iso.date()]).default(""), to: z.union([z.literal(""), z.iso.date()]).default(""),
      today: z.iso.date().default(new Date().toISOString().slice(0, 10)),
      mine: z.enum(["", "true"]).default(""),
    }).safeParse(req.query);
    if (!parsed.success) throw new AppError(400, "INVALID", "Bộ lọc Marketing không hợp lệ");
    const f = parsed.data;
    if (f.from && f.to && f.from > f.to) throw new AppError(400, "INVALID", "Từ ngày không được sau đến ngày");
    const page = readPagination(req);
    const values = [f.month, f.channel, f.owner, f.q, f.kind, f.today, f.drill, f.mine === "true" ? actor.id : "", f.from, f.to];
    const group = f.groupBy === "kind" ? "case data->>'kind' when 'media' then 'Media' when 'ads' then 'Ads' when 'seo' then 'SEO' else 'Content' end" : f.groupBy === "assignee" ? "coalesce(nullif(data->>'assigneeId',''),data->>'assignee')" : "data->>'channel'";
    const source = `select id::text, data || jsonb_build_object('version', version) as data, updated_at
      from app.marketing_tasks where ($1 = '' or data->>'month' = $1) and ($2 = '' or data->>'channel' = $2)
        and ($3 = '' or data->>'assigneeId' = $3 or (coalesce(data->>'assigneeId','') = '' and data->>'assignee' = $3))
        and ($4 = '' or strpos(lower(concat_ws(' ', data->>'title', data->>'brief', data->>'note')), lower($4)) > 0)
        and ($5 = '' or data->>'kind' = $5) and ($8::text = '' or data->>'assigneeId' = $8)
        and ($9 = '' or data->>'deadline' >= $9) and ($10 = '' or data->>'assignedOn' <= $10)
        and $6::text is not null and $7::text is not null`;
    const summary = `jsonb_build_object('assigned', count(*) filter (where data->>'status' <> 'Hủy'),
      'done', count(*) filter (where data->>'status' <> 'Hủy' and data->>'acceptance' = 'Đạt'))`;
    const [users, owners] = await Promise.all([
      this.db().query("select ma_nguoi_dung as id, ho_ten as name, thu_dien_tu as email, vai_tro as role from public.nguoi_dung where vai_tro = any($1::text[]) order by ho_ten", [marketingTeamRoles]),
      this.db().query<{ name: string }>("select distinct data->>'assignee' as name from app.marketing_tasks order by name"),
    ]);
    const common = { users: users.rows, owners: owners.rows.map(row => row.name) };
    if (f.view === "reports") {
      const result = await queryPage<{ id: string; data: MarketingReport }>(this.db(),
        `select concat_ws(':', platform, channel, post_id) as id, data, updated_at from app.marketing_reports
         where ($1 = '' or starts_with(data->>'publishedOn', $1)) and ($2 = '' or channel = $2)
           and ($3 = '' or strpos(lower(data->>'title'), lower($3)) > 0)
           and ($4 = '' or data->>'observedOn' >= $4)
           and ($5 = '' or coalesce(nullif(data->>'observedFrom',''),data->>'observedOn') <= $5)`, [f.month, f.channel, f.q, f.from, f.to], page, { orderBy: "updated_at desc, id" });
      const urls = new Set(result.rows.map(row => canonicalPostUrl(row.data.postUrl)));
      const links = urls.size ? (await this.db().query<{ data: Pick<MarketingTask, "kind" | "title" | "postUrl"> }>(
        "select jsonb_build_object('kind', data->>'kind', 'title', data->>'title', 'postUrl', data->>'postUrl') as data from app.marketing_tasks where coalesce(data->>'postUrl', '') <> ''",
      )).rows.filter(row => urls.has(canonicalPostUrl(row.data.postUrl))).map(row => row.data) : [];
      res.json({ ...common, tasks: links, reports: result.rows.map(row => row.data), groups: [], pagination: result.pagination });
      return;
    }
    if (f.view === "kpi") {
      if (f.groupBy === "kpi") {
        const result = await queryPage(this.db(), `select k->>'id' as id, min(k->>'name') as key, min(k->>'unit') as unit,
          min(k->>'direction') as direction,
          (case when min(k->>'direction') = 'at-most' then avg((k->>'target')::numeric) else sum((k->>'target')::numeric) end)::float8 as assigned,
          coalesce(case when min(k->>'direction') = 'at-most' then avg((k->>'actual')::numeric) filter (where data->>'acceptance' = 'Đạt')
            else sum((k->>'actual')::numeric) filter (where data->>'acceptance' = 'Đạt') end,0)::float8 as done,
          count(*)::int as tasks, count(*) filter (where data->>'acceptance' = 'Đạt' and k->>'actual' is not null)::int as measured,
          count(*) filter (where data->>'acceptance' = 'Đạt' and case when k->>'direction' = 'at-most'
            then (k->>'actual')::numeric <= (k->>'target')::numeric else (k->>'actual')::numeric >= (k->>'target')::numeric end)::int as achieved
          from (${source}) tasks cross join lateral jsonb_array_elements(coalesce(data->'kpis','[]')) k
          where data->>'status' <> 'Hủy' group by k->>'id'`, values, page, { orderBy: "key" });
        res.json({ ...common, tasks: [], reports: [], groups: result.rows, pagination: result.pagination });
        return;
      }
      const grouped = `select ${group} as id, ${f.groupBy === "assignee" ? "min(data->>'assignee')" : group} as key,
        (count(*) filter (where data->>'status' <> 'Hủy'))::int as assigned,
        (count(*) filter (where data->>'status' <> 'Hủy' and data->>'acceptance' = 'Đạt'))::int as done,
        (count(*) filter (where data->>'status' <> 'Hủy' and nullif(data->>'completedOn', '') > data->>'deadline'))::int as late,
        (count(*) filter (where data->>'status' <> 'Hủy' and coalesce(data->>'completedOn', '') = '' and data->>'deadline' < $6))::int as overdue,
        (count(*) filter (where data->>'status' <> 'Hủy' and data->>'acceptance' = 'Đạt' and nullif(data->>'completedOn', '') <= data->>'deadline'))::int as ontime
        from (${source}) tasks group by ${group}`;
      const result = await queryPage<{ id: string; key: string; assigned: number; done: number }>(this.db(), grouped, values, page, {
        orderBy: "key", summary: "jsonb_build_object('assigned', coalesce(sum(assigned), 0), 'done', coalesce(sum(done), 0))",
      });
      res.json({ ...common, tasks: [], reports: [], groups: result.rows.map(row => ({ ...row, rate: row.assigned ? row.done / row.assigned * 100 : null })), pagination: result.pagination });
      return;
    }
    const drillFilter = f.groupBy === "kpi" ? "data->>'status' <> 'Hủy' and exists(select 1 from jsonb_array_elements(coalesce(data->'kpis','[]')) k where k->>'id' = $7)" : `${group} = $7`;
    const result = await queryPage<{ id: string; data: MarketingTask }>(this.db(), `${source} and ($7 = '' or ${drillFilter})`, values, page, { orderBy: "updated_at desc, id", summary });
    res.json({ ...common, tasks: result.rows.map(row => row.data), reports: [], groups: [], pagination: result.pagination });
  };
  /**
   * Mục tiêu tháng/tuần đã giao theo người so với kết quả đã nghiệm thu trong kỳ.
   * Kết quả: việc không Hủy, nghiệm thu Đạt, tính theo ngày hoàn thành (chưa có thì theo deadline).
   * KPI tối thiểu cộng dồn, KPI tối đa lấy trung bình, giống bảng Tổng hợp KPI.
   */
  targetReport = async (req: Request, res: Response) => {
    this.actor(req);
    const query = targetQuerySchema.safeParse({ ...req.query, department: "marketing" });
    if (!query.success) throw new AppError(400, "INVALID", query.error.issues[0]!.message);
    const { period, start } = query.data;
    const { end } = salesReportPeriods(period, start).current;
    const [members, settings, targets, results] = await Promise.all([
      this.db().query<{ id: string; name: string }>("select ma_nguoi_dung as id, ho_ten as name from public.nguoi_dung where vai_tro = any($1::text[]) order by ho_ten, ma_nguoi_dung", [targetRoles.marketing]),
      this.db().query<{ types: { id: string; name: string; unit: string; direction?: string; active?: boolean }[] }>("select types from app.marketing_kpi_settings where id = true"),
      this.db().query<{ user_id: string; code: string; value: number }>("select user_id, code, value::float8 as value from app.kpi_targets where department = 'marketing' and period = $1 and start_date = $2::date", [period, start]),
      this.db().query<{ user_id: string; code: string; actual: number; tasks: number }>(
        `select data->>'assigneeId' as user_id, k->>'id' as code,
           (case when min(k->>'direction') = 'at-most' then avg((k->>'actual')::numeric) else sum((k->>'actual')::numeric) end)::float8 as actual,
           count(*)::int as tasks
         from app.marketing_tasks cross join lateral jsonb_array_elements(coalesce(data->'kpis', '[]'::jsonb)) k
         where data->>'status' <> 'Hủy' and data->>'acceptance' = 'Đạt' and k->>'actual' is not null and coalesce(data->>'assigneeId', '') <> ''
           and coalesce(nullif(data->>'completedOn', ''), data->>'deadline') >= $1 and coalesce(nullif(data->>'completedOn', ''), data->>'deadline') < $2
         group by data->>'assigneeId', k->>'id'`, [start, end]),
    ]);
    const targetMap: Record<string, Record<string, number>> = {};
    for (const row of targets.rows) (targetMap[row.user_id] ??= {})[row.code] = row.value;
    const resultMap: Record<string, Record<string, { actual: number; tasks: number }>> = {};
    for (const row of results.rows) (resultMap[row.user_id] ??= {})[row.code] = { actual: row.actual, tasks: row.tasks };
    const metrics = (settings.rows[0]?.types ?? []).map((type) => ({ code: type.id, name: type.name, unit: type.unit, direction: type.direction === "at-most" ? "at-most" : "at-least", active: type.active !== false }));
    res.setHeader("Cache-Control", "private, no-store");
    res.json({ period, start, end, members: members.rows, metrics, targets: targetMap, results: resultMap });
  };
  settings = async (req: Request, res: Response) => {
    this.actor(req);
    const result = await this.db().query("select version, types from app.marketing_kpi_settings where id = true");
    res.json(result.rows[0] ?? { version: 0, types: [] });
  };
  saveSettings = async (req: Request, res: Response) => {
    const actor = this.actor(req, true);
    if (actor.role !== "admin") throw new AppError(403, "FORBIDDEN", "Chỉ Admin được cấu hình KPI Marketing trong Cài đặt");
    const parsed = marketingKpiSettingsSchema.safeParse(req.body);
    if (!parsed.success) throw new AppError(400, "INVALID", parsed.error.issues[0]!.message);
    const c = await this.db().connect();
    try {
      await c.query("begin");
      const old = (await c.query<MarketingKpiSettings>("select version, types from app.marketing_kpi_settings where id = true for update")).rows[0];
      if (!old || old.version !== parsed.data.version) throw new AppError(409, "CONFLICT", "Cấu hình đã thay đổi; tải lại trước khi lưu");
      for (const type of old.types) {
        const next = parsed.data.types.find(t => t.id === type.id);
        if (!next || next.kind !== type.kind || next.name !== type.name || next.unit !== type.unit || next.direction !== type.direction)
          throw new AppError(400, "INVALID", "Loại KPI đã lưu giữ nguyên tên, nhóm, đơn vị và cách đánh giá; hãy ngừng sử dụng và tạo loại mới");
      }
      const result = await c.query("update app.marketing_kpi_settings set types=$1, version=version+1, updated_by=$2, updated_at=now() where id = true returning version, types", [JSON.stringify(parsed.data.types), actor.id]);
      await c.query("commit"); res.json(result.rows[0]);
    } catch (e) { await c.query("rollback"); throw e; } finally { c.release(); }
  };
  task = async (req: Request, res: Response) => {
    this.actor(req);
    const id = z.string().uuid().safeParse(req.params.id);
    if (!id.success) throw new AppError(404,"NOT_FOUND","Không tìm thấy giao việc");
    const result = await this.db().query("select data || jsonb_build_object('version',version) as data from app.marketing_tasks where id=$1",[id.data]);
    if (!result.rows[0]) throw new AppError(404,"NOT_FOUND","Không tìm thấy giao việc");
    res.json({ row: result.rows[0].data });
  };
  saveTasks = async (req: Request, res: Response) => {
    const actor = this.actor(req, true);
    const parsed = z.array(marketingTaskSchema).min(1).max(500).safeParse(req.body.rows);
    if (!parsed.success) throw new AppError(400, "INVALID", parsed.error.issues[0]!.message);
    if (new Set(parsed.data.map(t => t.id)).size !== parsed.data.length) throw new AppError(400, "INVALID", "Trùng mã giao việc");
    const c = await this.db().connect();
    try {
      await c.query("begin");
      const settings = (await c.query<MarketingKpiSettings>("select version, types from app.marketing_kpi_settings where id = true for share")).rows[0];
      const members = (await c.query<MarketingMember>("select ma_nguoi_dung as id, ho_ten as name, thu_dien_tu as email, vai_tro as role from public.nguoi_dung where vai_tro = any($1::text[])",[marketingTeamRoles])).rows;
      for (const t of parsed.data) {
        await c.query("select pg_advisory_xact_lock(hashtext($1))", [t.id]);
        const old = await c.query<{data: MarketingTask; version: number}>("select data, version from app.marketing_tasks where id=$1 for update", [t.id]);
        const existing = old.rows[0];
        if (!existing && t.version !== 0) throw new AppError(409, "CONFLICT", "Không tìm thấy bản giao việc đang sửa");
        if (existing && existing.version !== t.version) throw new AppError(409, "CONFLICT", "Dữ liệu đã thay đổi; tải lại trước khi sửa");
        if (!isMarketingLeader(actor.role) && t.acceptance !== (existing?.data.acceptance ?? "Chưa nghiệm thu")) throw new AppError(403, "FORBIDDEN", "Chỉ Admin/Leader được nghiệm thu");
        const oldTask = existing?.data;
        const author = oldTask?.createdById;
        const isOrderer = canOrderMarketing(actor.role) && (!oldTask || author === actor.id);
        if (!isMarketingLeader(actor.role) && !isOrderer) {
          if (!oldTask || oldTask.assigneeId !== actor.id) throw new AppError(403,"FORBIDDEN","Chỉ được cập nhật việc được giao cho bạn");
          const progress = new Set(["version","status","completedOn","assetUrl","postUrl","note","kpis"]);
          for (const key of Object.keys(t) as (keyof MarketingTask)[]) {
            if (!progress.has(key) && (t[key] ?? "") !== (oldTask[key] ?? "")) throw new AppError(403,"FORBIDDEN","Người nhận chỉ được cập nhật tiến độ, sản phẩm và ghi chú");
          }
          if (kpiSignature(t.kpis,false) !== kpiSignature(oldTask.kpis ?? [],false)) throw new AppError(403,"FORBIDDEN","Người nhận chỉ được nhập kết quả KPI, không được sửa chỉ tiêu");
        }
        for (const kpi of t.kpis) {
          const previous = oldTask?.kind === t.kind ? oldTask.kpis?.find(k => k.id === kpi.id) : undefined;
          const definition = settings?.types.find(k => k.id === kpi.id && k.kind === t.kind && k.active);
          if (!previous && !definition) throw new AppError(400,"INVALID","Loại KPI không thuộc nhóm công việc hoặc đã ngừng sử dụng");
          const canonical = previous ?? definition!;
          kpi.name = canonical.name; kpi.unit = canonical.unit; kpi.direction = canonical.direction;
        }
        if (!isMarketingLeader(actor.role) && oldTask?.acceptance === "Đạt" && kpiSignature(t.kpis,true) !== kpiSignature(oldTask.kpis ?? [],true)) t.acceptance = "Chưa nghiệm thu";
        if (t.acceptance === "Đạt" && t.kpis.some(k => k.actual === null)) throw new AppError(400,"INVALID","Nhập kết quả cho tất cả KPI trước khi nghiệm thu Đạt");
        if (actor.role === "marketing-content" && isOrderer && t.kind === "media" && t.format !== "Video") throw new AppError(403,"FORBIDDEN","Content được order Media định dạng Video");
        const matched = members.filter(u => t.assigneeId ? u.id === t.assigneeId : [u.name,u.email].some(v=>v.trim().toLowerCase()===t.assignee.trim().toLowerCase()));
        if (matched.length !== 1) throw new AppError(400,"INVALID",`Chọn tài khoản nhận việc cụ thể cho: ${t.title}. Tên/email không tồn tại hoặc bị trùng.`);
        const member = matched[0]!;
        t.assigneeId = member.id; t.assignee = member.name;
        t.createdById = oldTask?.createdById || (!oldTask ? actor.id : "");
        t.createdByName = oldTask?.createdByName || (!oldTask ? actor.name : "");
        await c.query(`insert into app.marketing_tasks(id,data,updated_by) values($1,$2,$3)
          on conflict(id) do update set data=excluded.data, version=marketing_tasks.version+1, updated_by=excluded.updated_by,updated_at=now()`, [t.id, t, actor.id]);
        if (!oldTask || oldTask.assigneeId !== t.assigneeId) await c.query(
          `insert into app.thong_bao(nguoi_nhan_id,nguoi_gui_id,loai,tieu_de,noi_dung,duong_dan,tham_chieu_loai,tham_chieu_id,da_xem)
           values($1,$2,'marketing.assignment','Bạn được giao việc Marketing',$3,$4,'marketing-task',$5,false)`,
          [t.assigneeId,actor.id,`${actor.name} giao: ${t.title}. Deadline: ${t.deadline}.`,`/marketing/giao-viec?task=${t.id}`,t.id]);
      }
      await c.query("commit"); res.json({ count: parsed.data.length });
    } catch (e) { await c.query("rollback"); throw e; } finally { c.release(); }
  };
  saveReports = async (req: Request, res: Response) => {
    const actor = this.actor(req, true);
    if (actor.role === "marketing-content") throw new AppError(403,"FORBIDDEN","Content chỉ được order và cập nhật công việc; không quản lý báo cáo kênh");
    const parsed = z.array(marketingReportSchema).min(1).max(1500).safeParse(req.body.rows);
    if (!parsed.success) throw new AppError(400, "INVALID", parsed.error.issues[0]!.message);
    const c = await this.db().connect();
    try {
      await c.query("begin");
      for (const item of parsed.data) {
        const r: MarketingReport = { ...item, postUrl: canonicalPostUrl(item.postUrl) };
        await c.query(`insert into app.marketing_reports(platform,channel,post_id,data,updated_by) values($1,$2,$3,$4,$5)
          on conflict(platform,channel,post_id) do update set data=excluded.data,updated_by=excluded.updated_by,updated_at=now()
          where excluded.data->>'observedOn' >= marketing_reports.data->>'observedOn'`, [r.platform,r.channel,r.postId,r,actor.id]);
      }
      await c.query("commit"); res.json({ count: parsed.data.length });
    } catch (e) { await c.query("rollback"); throw e; } finally { c.release(); }
  };
}
