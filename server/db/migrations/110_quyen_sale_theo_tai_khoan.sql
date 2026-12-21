ALTER TABLE nguoi_dung
  ADD COLUMN IF NOT EXISTS quyen_sale jsonb NOT NULL DEFAULT '[]',
  ADD COLUMN IF NOT EXISTS phien_ban_quyen_sale integer NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS lich_su_quyen_sale (
  ma_nguoi_dung text NOT NULL,
  phien_ban integer NOT NULL,
  nguoi_doi_id text NOT NULL,
  ten_nguoi_doi text NOT NULL,
  quyen_truoc jsonb NOT NULL,
  quyen_sau jsonb NOT NULL,
  doi_luc timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (ma_nguoi_dung, phien_ban)
);

REVOKE ALL ON TABLE lich_su_quyen_sale FROM PUBLIC;

CREATE OR REPLACE FUNCTION crm.track_handler_activity() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  actor_id text := nullif(current_setting('app.crm_actor_id', true), '');
  actor_role text;
  sales_action text := CASE WHEN current_setting('app.crm_sales_lane', true) = TG_ARGV[0]
    THEN current_setting('app.crm_sales_action', true) END;
  sales_team boolean := coalesce(current_setting('app.crm_sales_scope', true) = 'team', false);
  before_row jsonb := CASE WHEN TG_OP = 'INSERT' THEN '{}'::jsonb ELSE to_jsonb(OLD) END;
  after_row jsonb := CASE WHEN TG_OP = 'DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;
  lead_id uuid;
  previous_lead_id uuid;
  previous_handler text;
  next_handler text;
  sales_role text := CASE WHEN TG_ARGV[0] = 'vn' THEN 'sale-vn' ELSE 'sale-global' END;
  derived_columns text[];
  lead record;
BEGIN
  SELECT vai_tro INTO actor_role FROM public.nguoi_dung WHERE ma_nguoi_dung = actor_id;
  IF TG_ARGV[1] = 'message' THEN
    FOR lead IN EXECUTE format('SELECT id, nguoi_xu_ly_id FROM %s WHERE ma_tin_nhan = $1 AND xoa_luc IS NULL FOR UPDATE', TG_ARGV[2]) USING (after_row->>'id')::uuid LOOP
      IF actor_role IS NOT NULL AND actor_role <> 'admin' AND lead.nguoi_xu_ly_id IS NOT NULL AND lead.nguoi_xu_ly_id <> actor_id
        AND NOT (sales_team AND coalesce(sales_action = 'mess.edit', false)) THEN
        -- The conversion transaction marks the source Mess only after assigning the lead.
        -- Generated columns are not populated in NEW until after BEFORE triggers run.
        SELECT coalesce(array_agg(attname::text), ARRAY[]::text[]) || ARRAY['trang_thai', 'cap_nhat_luc', 'phan_hoi_dau_luc']
          INTO derived_columns FROM pg_attribute WHERE attrelid = TG_RELID AND attgenerated <> '';
        IF TG_OP = 'UPDATE' AND OLD.trang_thai::text <> 'CONVERTED' AND NEW.trang_thai::text = 'CONVERTED'
          AND (to_jsonb(NEW) - derived_columns) = (to_jsonb(OLD) - derived_columns) THEN RETURN NEW; END IF;
        RAISE EXCEPTION 'Mess đã bàn giao cho người khác; bạn chỉ có quyền xem.' USING ERRCODE = '42501';
      END IF;
    END LOOP;
  ELSIF TG_ARGV[1] = 'potential' THEN
    lead_id := (after_row->>'id')::uuid;
    previous_handler := before_row->>'nguoi_xu_ly_id';
    IF TG_OP = 'INSERT' THEN
      NEW.nguoi_tao_id := coalesce(NEW.nguoi_tao_id, actor_id);
      NEW.nguoi_xu_ly_id := coalesce(NEW.nguoi_xu_ly_id, actor_id);
    END IF;
    next_handler := CASE WHEN TG_OP = 'DELETE' THEN previous_handler ELSE NEW.nguoi_xu_ly_id END;
    IF actor_role IN ('sale-vn', 'sale-global') AND previous_handler IS NOT NULL AND previous_handler <> actor_id
        AND NOT (sales_team AND coalesce(sales_action = 'lead.edit', false)) THEN
      RAISE EXCEPTION 'Khách đã bàn giao cho người khác; bạn chỉ có quyền xem.' USING ERRCODE = '42501';
    END IF;
    IF next_handler IS DISTINCT FROM previous_handler AND next_handler IS NOT NULL THEN
      IF NOT EXISTS (
        SELECT 1 FROM public.nguoi_dung u WHERE u.ma_nguoi_dung = next_handler
          AND (
            u.vai_tro = ANY (ARRAY[sales_role, sales_role || '-lead'])
            OR u.vai_tro_phu && ARRAY[sales_role, sales_role || '-lead']
            OR (u.vai_tro = 'admin' AND next_handler = actor_id)
            OR (next_handler = actor_id AND sales_action IN ('lead.create', 'quote.create'))
            OR EXISTS (SELECT 1 FROM jsonb_array_elements(u.quyen_sale) grant_row
              WHERE grant_row->>'lane' = TG_ARGV[0] AND grant_row->>'action' = 'lead.edit')
          )
      ) THEN
        RAISE EXCEPTION 'Chọn Sale xử lý đúng tuyến khách hàng.' USING ERRCODE = '23514';
      END IF;
    END IF;
  ELSE
    lead_id := (after_row->>'ma_khach_hang_tiem_nang')::uuid;
    previous_lead_id := (before_row->>'ma_khach_hang_tiem_nang')::uuid;
    -- Lock both leads when moving a quote, so reassignment cannot bypass ownership.
    FOR lead IN EXECUTE format('SELECT id, nguoi_xu_ly_id FROM %s WHERE id = $1 OR id = $2 ORDER BY id FOR UPDATE', TG_ARGV[2]) USING lead_id, previous_lead_id LOOP
      IF actor_role IN ('sale-vn', 'sale-global') AND lead.nguoi_xu_ly_id IS NOT NULL AND lead.nguoi_xu_ly_id <> actor_id
        AND NOT (sales_team AND coalesce(sales_action IN ('quote.create', 'quote.edit', 'quote.outcome', 'contract.create'), false)) THEN
        RAISE EXCEPTION 'Báo giá thuộc khách đã bàn giao; bạn chỉ có quyền xem.' USING ERRCODE = '42501';
      END IF;
      IF lead.id = lead_id THEN next_handler := lead.nguoi_xu_ly_id; END IF;
    END LOOP;
    previous_handler := next_handler;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
