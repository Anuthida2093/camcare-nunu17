-- =============================================================================
-- CAMCARE - Integrated Management System
-- Supabase schema: tables, Row Level Security, triggers, notifications,
-- audit log and storage policies.
--
-- Security model
--   * Every table has RLS enabled. The browser only ever holds the anon key.
--   * Business rules (who may change which column, initial status, assignment)
--     are enforced by triggers in the database, not by the UI.
--   * Notifications and audit entries are written by SECURITY DEFINER
--     triggers only; clients cannot insert them.
--   * Passwords are handled by Supabase Auth (bcrypt). No password column.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 0. Domains and helpers
-- -----------------------------------------------------------------------------
create domain public.short_text as text check (value is null or char_length(value) <= 300);
create domain public.long_text  as text check (value is null or char_length(value) <= 5000);

create or replace function public.gen_ticket_id(p_prefix text)
returns text language sql volatile set search_path = public as $$
  select p_prefix || '-' || to_char(now() at time zone 'Asia/Bangkok', 'YYMMDD') || '-'
         || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
$$;

-- -----------------------------------------------------------------------------
-- 1. Profiles (one row per auth user)
-- -----------------------------------------------------------------------------
create table public.profiles (
  id                   uuid primary key references auth.users(id) on delete cascade,
  username             text not null unique check (username ~ '^[a-z0-9._@-]{3,64}$'),
  full_name            text not null check (char_length(full_name) between 1 and 120),
  role                 text not null default 'user'
                       check (role in ('superadmin', 'admin', 'employee', 'user')),
  permissions          text[] not null default '{}'
                       check (permissions <@ array['repairs','claims','borrows','installations','inventory']::text[]),
  status               text not null default 'pending' check (status in ('pending', 'active', 'suspended')),
  must_change_password boolean not null default false,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);
create index profiles_role_status_idx on public.profiles (role, status);

-- Role helpers. SECURITY DEFINER so they can read profiles from inside RLS
-- policies without recursion. They only ever describe the *calling* user.
create or replace function public.my_role()
returns text language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid() and status = 'active';
$$;

create or replace function public.is_active_user()
returns boolean language sql stable security definer set search_path = public as $$
  select public.my_role() is not null;
$$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.my_role() in ('admin', 'superadmin'), false);
$$;

create or replace function public.is_staff()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.my_role() in ('admin', 'superadmin', 'employee'), false);
$$;

create or replace function public.has_module(p_module text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and status = 'active'
      and (role in ('admin', 'superadmin', 'employee') or p_module = any(permissions))
  );
$$;

create or replace function public.is_assignable(p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles
    where id = p_user and status = 'active' and role in ('employee', 'admin', 'superadmin')
  );
$$;

-- -----------------------------------------------------------------------------
-- 2. Business tables
-- -----------------------------------------------------------------------------
create table public.cctv_cameras (
  id          text primary key default public.gen_ticket_id('CAM'),
  name        public.short_text not null check (char_length(name) >= 1),
  lat         double precision not null check (lat between -90 and 90),
  lng         double precision not null check (lng between -180 and 180),
  status      text not null default 'normal' check (status in ('normal', 'abnormal', 'stream', 'external')),
  stream_url  public.short_text check (stream_url is null or stream_url ~* '^https://'),
  assignee_id uuid references public.profiles(id) on delete set null,
  created_by  uuid references public.profiles(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.repairs (
  id            text primary key default public.gen_ticket_id('REP'),
  report_date   date not null default (now() at time zone 'Asia/Bangkok')::date,
  customer_name public.short_text not null,
  phone         public.short_text not null,
  category      public.short_text,
  item_name     public.short_text not null,
  project       public.short_text,
  serial        public.short_text,
  problem       public.long_text not null,
  status        text not null default 'Rep_Pending' check (status in ('Rep_Pending', 'Rep_Purchasing', 'Rep_Completed')),
  assignee_id   uuid references public.profiles(id) on delete set null,
  created_by    uuid references public.profiles(id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table public.claims (
  id            text primary key default public.gen_ticket_id('CLM'),
  report_date   date not null default (now() at time zone 'Asia/Bangkok')::date,
  customer_name public.short_text not null,
  phone         public.short_text not null,
  vendor        public.short_text,
  project       public.short_text,
  category      public.short_text,
  item_name     public.short_text not null,
  serial        public.short_text,
  reason        public.long_text not null,
  status        text not null default 'Clm_Pending'
                check (status in ('Clm_Pending', 'Clm_Reviewing', 'Clm_Approved', 'Clm_Rejected')),
  assignee_id   uuid references public.profiles(id) on delete set null,
  created_by    uuid references public.profiles(id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table public.borrows (
  id            text primary key default public.gen_ticket_id('BRW'),
  borrower_name public.short_text not null,
  department    public.short_text,
  phone         public.short_text not null,
  category      public.short_text,
  borrow_item   public.short_text not null,
  item_model    public.short_text,
  borrow_date   date,
  return_date   date,
  reason        public.long_text,
  status        text not null default 'Brw_Pending'
                check (status in ('Brw_Pending', 'Brw_Reviewing', 'Brw_Borrowed', 'Brw_Returned')),
  assignee_id   uuid references public.profiles(id) on delete set null,
  created_by    uuid references public.profiles(id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint borrows_dates_chk check (return_date is null or borrow_date is null or return_date >= borrow_date)
);

create table public.installations (
  id            text primary key default public.gen_ticket_id('INS'),
  install_date  date,
  install_time  time,
  customer_name public.short_text not null,
  phone         public.short_text not null,
  project       public.short_text not null,
  location      public.short_text,
  details       public.long_text,
  status        text not null default 'Inst_Pending'
                check (status in ('Inst_Pending', 'Inst_InProgress', 'Inst_Completed')),
  assignee_id   uuid references public.profiles(id) on delete set null,
  created_by    uuid references public.profiles(id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table public.inventory (
  id          text primary key default public.gen_ticket_id('INV'),
  item_date   date default (now() at time zone 'Asia/Bangkok')::date,
  project     public.short_text,
  category    public.short_text,
  name        public.short_text not null,
  serial      public.short_text,
  price       numeric(14, 2) check (price is null or price >= 0),
  notes       public.long_text,
  status      text not null default 'Inv_Available' check (status in ('Inv_Available', 'Inv_Pending', 'Inv_Broken')),
  assignee_id uuid references public.profiles(id) on delete set null,
  created_by  uuid references public.profiles(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

do $$
declare t text;
begin
  foreach t in array array['cctv_cameras','repairs','claims','borrows','installations','inventory'] loop
    execute format('create index %I on public.%I (created_by)',  t || '_created_by_idx',  t);
    execute format('create index %I on public.%I (assignee_id)', t || '_assignee_idx',    t);
    execute format('create index %I on public.%I (status)',      t || '_status_idx',      t);
    execute format('create index %I on public.%I (created_at desc)', t || '_created_at_idx', t);
  end loop;
end $$;

-- Polymorphic children
create table public.comments (
  id          bigint generated always as identity primary key,
  entity_type text not null check (entity_type in ('cctv','repairs','claims','borrows','installations','inventory')),
  entity_id   text not null,
  author_id   uuid references public.profiles(id) on delete set null,
  author_name text not null default '',
  author_role text not null default 'user',
  body        text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at  timestamptz not null default now()
);
create index comments_entity_idx on public.comments (entity_type, entity_id, created_at);

create table public.attachments (
  id           uuid primary key default gen_random_uuid(),
  entity_type  text not null check (entity_type in ('cctv','repairs','claims','borrows','installations','inventory')),
  entity_id    text not null,
  kind         text not null check (kind in ('image', 'document')),
  storage_path text not null unique,
  file_name    text not null check (char_length(file_name) between 1 and 255),
  mime_type    text not null,
  size_bytes   bigint not null check (size_bytes > 0 and size_bytes <= 10485760),
  uploaded_by  uuid references public.profiles(id) on delete set null,
  created_at   timestamptz not null default now()
);
create index attachments_entity_idx on public.attachments (entity_type, entity_id);

create table public.notifications (
  id           bigint generated always as identity primary key,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  kind         text not null,
  message      text not null,
  entity_type  text,
  entity_id    text,
  is_read      boolean not null default false,
  created_at   timestamptz not null default now()
);
create index notifications_recipient_idx on public.notifications (recipient_id, is_read, created_at desc);

create table public.audit_log (
  id          bigint generated always as identity primary key,
  table_name  text not null,
  record_id   text,
  action      text not null,
  actor_id    uuid,
  actor_name  text,
  old_data    jsonb,
  new_data    jsonb,
  created_at  timestamptz not null default now()
);
create index audit_log_created_idx on public.audit_log (created_at desc);
create index audit_log_record_idx on public.audit_log (table_name, record_id);

-- -----------------------------------------------------------------------------
-- 3. Entity helpers (used by comments, attachments and storage policies)
-- -----------------------------------------------------------------------------
create or replace function public.entity_table(p_type text)
returns text language sql immutable set search_path = public as $$
  select case p_type
    when 'cctv' then 'cctv_cameras' when 'repairs' then 'repairs' when 'claims' then 'claims'
    when 'borrows' then 'borrows' when 'installations' then 'installations' when 'inventory' then 'inventory'
    else null end;
$$;

create or replace function public.initial_status(p_type text)
returns text language sql immutable set search_path = public as $$
  select case p_type
    when 'repairs' then 'Rep_Pending' when 'claims' then 'Clm_Pending' when 'borrows' then 'Brw_Pending'
    when 'installations' then 'Inst_Pending' when 'inventory' then 'Inv_Available' else null end;
$$;

create or replace function public.entity_meta(
  p_type text, p_id text,
  out created_by uuid, out assignee_id uuid, out status text, out is_found boolean)
language plpgsql stable security definer set search_path = public as $$
declare v_tbl text := public.entity_table(p_type);
begin
  is_found := false;
  if v_tbl is null or p_id is null then return; end if;
  execute format('select created_by, assignee_id, status from public.%I where id = $1', v_tbl)
    into created_by, assignee_id, status using p_id;
  is_found := status is not null;
end $$;

create or replace function public.can_view_entity(p_type text, p_id text)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare v_role text := public.my_role(); m record;
begin
  if v_role is null then return false; end if;
  select * into m from public.entity_meta(p_type, p_id);
  if not m.is_found then return false; end if;
  if v_role in ('admin', 'superadmin') then return true; end if;
  if v_role = 'employee' then
    return p_type <> 'cctv' or m.assignee_id = auth.uid();
  end if;
  return p_type <> 'cctv' and m.created_by = auth.uid();
end $$;

create or replace function public.can_edit_entity(p_type text, p_id text)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare v_role text := public.my_role(); m record;
begin
  if v_role is null then return false; end if;
  select * into m from public.entity_meta(p_type, p_id);
  if not m.is_found then return false; end if;
  if v_role in ('admin', 'superadmin') then return true; end if;
  if v_role = 'employee' then
    return m.assignee_id = auth.uid() or (m.assignee_id is null and p_type <> 'cctv');
  end if;
  return p_type <> 'cctv' and m.created_by = auth.uid() and m.status = public.initial_status(p_type);
end $$;

create or replace function public.status_label(p_status text)
returns text language sql immutable set search_path = public as $$
  select case p_status
    when 'Rep_Pending' then 'รอดำเนินการ' when 'Rep_Purchasing' then 'กำลังจัดซื้ออุปกรณ์' when 'Rep_Completed' then 'ซ่อมสำเร็จ'
    when 'Clm_Pending' then 'รอดำเนินการ' when 'Clm_Reviewing' then 'รอพิจารณา' when 'Clm_Approved' then 'อนุมัติ' when 'Clm_Rejected' then 'ไม่อนุมัติ'
    when 'Brw_Pending' then 'รอดำเนินการ' when 'Brw_Reviewing' then 'พิจารณา' when 'Brw_Borrowed' then 'ยืม' when 'Brw_Returned' then 'คืนแล้ว'
    when 'Inst_Pending' then 'รอดำเนินการ' when 'Inst_InProgress' then 'กำลังติดตั้ง' when 'Inst_Completed' then 'ติดตั้งสำเร็จ'
    when 'Inv_Available' then 'พร้อมใช้งาน' when 'Inv_Pending' then 'รอดำเนินการ' when 'Inv_Broken' then 'มีปัญหา'
    when 'normal' then 'ปกติ' when 'abnormal' then 'ขัดข้อง' when 'stream' then 'Streaming' when 'external' then 'หน่วยงานภายนอก'
    else p_status end;
$$;

-- -----------------------------------------------------------------------------
-- 4. Notification helpers (never callable by clients)
-- -----------------------------------------------------------------------------
create or replace function public.notify(p_recipient uuid, p_kind text, p_message text, p_type text, p_id text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_recipient is null or p_recipient is not distinct from auth.uid() then return; end if;
  insert into public.notifications (recipient_id, kind, message, entity_type, entity_id)
  select p_recipient, p_kind, left(p_message, 500), p_type, p_id
  where exists (select 1 from public.profiles where id = p_recipient and status = 'active');
end $$;

create or replace function public.notify_admins(p_kind text, p_message text, p_type text, p_id text)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into public.notifications (recipient_id, kind, message, entity_type, entity_id)
  select id, p_kind, left(p_message, 500), p_type, p_id
  from public.profiles
  where role in ('admin', 'superadmin') and status = 'active' and id is distinct from auth.uid();
end $$;

-- -----------------------------------------------------------------------------
-- 5. New auth user -> profile
-- -----------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_username text := lower(btrim(coalesce(new.raw_user_meta_data ->> 'username', split_part(new.email, '@', 1))));
  v_name     text := btrim(coalesce(new.raw_user_meta_data ->> 'full_name', ''));
  v_role     text := coalesce(new.raw_user_meta_data ->> 'requested_role', 'user');
begin
  if v_name = '' then v_name := v_username; end if;
  if v_role not in ('user', 'employee') then v_role := 'user'; end if;
  insert into public.profiles (id, username, full_name, role, status)
  values (new.id, v_username, left(v_name, 120), v_role, 'pending');

  if coalesce(new.raw_user_meta_data ->> 'created_by_admin', 'false') <> 'true' then
    insert into public.notifications (recipient_id, kind, message, entity_type, entity_id)
    select id, 'new_user', format('มีผู้ลงทะเบียนใหม่รออนุมัติ: %s (@%s)', left(v_name, 120), v_username), 'users', new.id::text
    from public.profiles where role in ('admin', 'superadmin') and status = 'active';
  end if;
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users for each row execute function public.handle_new_user();

-- -----------------------------------------------------------------------------
-- 6. Ticket triggers (generic, parameterised per table)
--    TG_ARGV[0] = initial status ('' when none), TG_ARGV[1] = id prefix,
--    TG_ARGV[2] = comma-separated columns that non-admins may edit.
-- -----------------------------------------------------------------------------
create or replace function public.ticket_before_insert()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_role text; v_initial text := nullif(TG_ARGV[0], '');
begin
  if auth.uid() is null then  -- service role (migration / maintenance)
    if new.id is null then new.id := public.gen_ticket_id(TG_ARGV[1]); end if;
    return new;
  end if;
  v_role := public.my_role();
  if v_role is null then
    raise exception 'บัญชีของคุณยังไม่ได้รับอนุญาตให้ใช้งาน' using errcode = '42501';
  end if;
  new.id := public.gen_ticket_id(TG_ARGV[1]);
  new.created_by := auth.uid();
  new.created_at := now();
  new.updated_at := now();
  if v_role not in ('admin', 'superadmin') then
    new.assignee_id := null;
    if v_initial is not null then new.status := v_initial; end if;
  elsif new.assignee_id is not null and not public.is_assignable(new.assignee_id) then
    raise exception 'ผู้รับผิดชอบที่เลือกไม่ใช่พนักงานที่ใช้งานอยู่' using errcode = '22023';
  end if;
  return new;
end $$;

create or replace function public.ticket_before_update()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_uid      uuid := auth.uid();
  v_role     text;
  v_initial  text := nullif(TG_ARGV[0], '');
  v_editable text[] := coalesce(string_to_array(nullif(TG_ARGV[2], ''), ','), '{}');
  v_new jsonb; v_old jsonb; k text;
begin
  new.updated_at := now();
  if v_uid is null then return new; end if;
  v_role := public.my_role();
  if v_role is null then
    raise exception 'บัญชีของคุณยังไม่ได้รับอนุญาตให้ใช้งาน' using errcode = '42501';
  end if;
  if new.id <> old.id or new.created_by is distinct from old.created_by or new.created_at <> old.created_at then
    raise exception 'ไม่อนุญาตให้แก้ไขข้อมูลระบบ (id/ผู้สร้าง/วันที่สร้าง)' using errcode = '42501';
  end if;
  if new.assignee_id is distinct from old.assignee_id and new.assignee_id is not null
     and not public.is_assignable(new.assignee_id) then
    raise exception 'ผู้รับผิดชอบที่เลือกไม่ใช่พนักงานที่ใช้งานอยู่' using errcode = '22023';
  end if;
  if v_role in ('admin', 'superadmin') then return new; end if;

  v_new := to_jsonb(new) - 'updated_at';
  v_old := to_jsonb(old) - 'updated_at';
  for k in select jsonb_object_keys(v_new) loop
    if (v_new -> k) is distinct from (v_old -> k) then
      if k = any(v_editable) then continue; end if;
      if v_role = 'employee' and k = 'status' then continue; end if;
      if v_role = 'employee' and k = 'assignee_id' and old.assignee_id is null and new.assignee_id = v_uid then continue; end if;
      raise exception 'คุณไม่มีสิทธิ์แก้ไขข้อมูลช่อง "%"', k using errcode = '42501';
    end if;
  end loop;

  if v_role = 'user' and v_initial is not null and old.status <> v_initial then
    raise exception 'รายการนี้อยู่ระหว่างดำเนินการแล้ว ไม่สามารถแก้ไขได้' using errcode = '42501';
  end if;
  return new;
end $$;

create or replace function public.ticket_notify()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_label text := TG_ARGV[0];
  v_type  text := TG_ARGV[1];
  v_actor uuid := auth.uid();
  v_actor_name text;
  v_role text;
begin
  if v_actor is null then return null; end if;
  select full_name, role into v_actor_name, v_role from public.profiles where id = v_actor;

  if TG_OP = 'INSERT' then
    if v_role not in ('admin', 'superadmin') then
      perform public.notify_admins('new_ticket',
        format('มีรายการ%sใหม่ %s จาก %s', v_label, new.id, v_actor_name), v_type, new.id);
    end if;
    if new.assignee_id is not null then
      perform public.notify(new.assignee_id, 'assign',
        format('คุณได้รับมอบหมายงาน%s ID: %s', v_label, new.id), v_type, new.id);
    end if;

  elsif TG_OP = 'UPDATE' then
    if new.status is distinct from old.status then
      perform public.notify(new.created_by, 'status',
        format('%s %s อัปเดตสถานะเป็น: %s', v_label, new.id, public.status_label(new.status)), v_type, new.id);
      if v_role = 'employee' then
        perform public.notify_admins('status',
          format('%s อัปเดตสถานะ%s %s เป็น: %s', v_actor_name, v_label, new.id, public.status_label(new.status)), v_type, new.id);
      end if;
    end if;
    if new.assignee_id is distinct from old.assignee_id and new.assignee_id is not null then
      perform public.notify(new.assignee_id, 'assign',
        format('คุณได้รับมอบหมายงาน%s ID: %s', v_label, new.id), v_type, new.id);
      perform public.notify(new.created_by, 'assign',
        format('%s %s มีพนักงานรับผิดชอบแล้ว', v_label, new.id), v_type, new.id);
      if v_role = 'employee' then
        perform public.notify_admins('assign',
          format('%s รับผิดชอบงาน%s %s', v_actor_name, v_label, new.id), v_type, new.id);
      end if;
    end if;

  elsif TG_OP = 'DELETE' then
    perform public.notify(old.created_by, 'deleted',
      format('%s %s ของคุณถูกลบ/ยกเลิกแล้ว', v_label, old.id), null, null);
  end if;
  return null;
end $$;

-- Remove polymorphic children when a ticket is deleted (runs for every caller)
create or replace function public.ticket_cleanup()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  delete from public.comments    where entity_type = TG_ARGV[0] and entity_id = old.id;
  delete from public.attachments where entity_type = TG_ARGV[0] and entity_id = old.id;
  delete from public.notifications where entity_type = TG_ARGV[0] and entity_id = old.id;
  return null;
end $$;

-- -----------------------------------------------------------------------------
-- 7. Audit log trigger
-- -----------------------------------------------------------------------------
create or replace function public.audit_trigger()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_actor uuid := auth.uid();
  v_name text;
  v_old jsonb; v_new jsonb; v_diff_old jsonb := '{}'; v_diff_new jsonb := '{}'; k text;
begin
  if v_actor is not null then select full_name into v_name from public.profiles where id = v_actor; end if;
  if TG_OP = 'UPDATE' then
    v_old := to_jsonb(old); v_new := to_jsonb(new);
    for k in select jsonb_object_keys(v_new) loop
      if k <> 'updated_at' and (v_new -> k) is distinct from (v_old -> k) then
        v_diff_old := v_diff_old || jsonb_build_object(k, v_old -> k);
        v_diff_new := v_diff_new || jsonb_build_object(k, v_new -> k);
      end if;
    end loop;
    if v_diff_new = '{}'::jsonb then return null; end if;
    insert into public.audit_log (table_name, record_id, action, actor_id, actor_name, old_data, new_data)
    values (TG_TABLE_NAME, (v_new ->> 'id'), 'UPDATE', v_actor, v_name, v_diff_old, v_diff_new);
  elsif TG_OP = 'INSERT' then
    insert into public.audit_log (table_name, record_id, action, actor_id, actor_name, new_data)
    values (TG_TABLE_NAME, (to_jsonb(new) ->> 'id'), 'INSERT', v_actor, v_name, to_jsonb(new));
  else
    insert into public.audit_log (table_name, record_id, action, actor_id, actor_name, old_data)
    values (TG_TABLE_NAME, (to_jsonb(old) ->> 'id'), 'DELETE', v_actor, v_name, to_jsonb(old));
  end if;
  return null;
end $$;

-- -----------------------------------------------------------------------------
-- 8. Wire triggers + RLS for every ticket table
-- -----------------------------------------------------------------------------
do $$
declare t record;
begin
  for t in
    select * from (values
      ('cctv_cameras',  'cctv',          '',              'CAM', '',                    'กล้อง'),
      ('repairs',       'repairs',       'Rep_Pending',   'REP', 'problem',             'แจ้งซ่อม'),
      ('claims',        'claims',        'Clm_Pending',   'CLM', 'reason,vendor',       'เคลมสินค้า'),
      ('borrows',       'borrows',       'Brw_Pending',   'BRW', 'reason,return_date',  'ยืม-คืน'),
      ('installations', 'installations', 'Inst_Pending',  'INS', 'details',             'งานติดตั้ง'),
      ('inventory',     'inventory',     'Inv_Available', 'INV', 'notes,price',         'คลังสินค้า')
    ) as v(tbl, module, initial, prefix, editable, label)
  loop
    execute format('create trigger %I before insert on public.%I for each row execute function public.ticket_before_insert(%L, %L, %L)',
                   t.tbl || '_bi', t.tbl, t.initial, t.prefix, t.editable);
    execute format('create trigger %I before update on public.%I for each row execute function public.ticket_before_update(%L, %L, %L)',
                   t.tbl || '_bu', t.tbl, t.initial, t.prefix, t.editable);
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public.ticket_notify(%L, %L)',
                   t.tbl || '_notify', t.tbl, t.label, t.module);
    execute format('create trigger %I after delete on public.%I for each row execute function public.ticket_cleanup(%L)',
                   t.tbl || '_cleanup', t.tbl, t.module);
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public.audit_trigger()',
                   t.tbl || '_audit', t.tbl);

    execute format('alter table public.%I enable row level security', t.tbl);

    if t.tbl = 'cctv_cameras' then
      execute 'create policy cctv_select on public.cctv_cameras for select to authenticated
               using (public.is_admin() or (public.my_role() = ''employee'' and assignee_id = auth.uid()))';
      execute 'create policy cctv_insert on public.cctv_cameras for insert to authenticated with check (public.is_admin())';
      execute 'create policy cctv_update on public.cctv_cameras for update to authenticated
               using (public.is_admin() or (public.my_role() = ''employee'' and assignee_id = auth.uid()))
               with check (public.is_admin() or (public.my_role() = ''employee'' and assignee_id = auth.uid()))';
      execute 'create policy cctv_delete on public.cctv_cameras for delete to authenticated using (public.is_admin())';
    else
      execute format('create policy %I on public.%I for select to authenticated
                      using (public.is_staff() or (created_by = auth.uid() and public.is_active_user()))',
                     t.tbl || '_select', t.tbl);
      execute format('create policy %I on public.%I for insert to authenticated with check (public.has_module(%L))',
                     t.tbl || '_insert', t.tbl, t.module);
      execute format('create policy %I on public.%I for update to authenticated
                      using (public.is_admin()
                             or (public.my_role() = ''employee'' and (assignee_id = auth.uid() or assignee_id is null))
                             or (public.my_role() = ''user'' and created_by = auth.uid()))
                      with check (public.is_admin()
                             or (public.my_role() = ''employee'' and (assignee_id = auth.uid() or assignee_id is null))
                             or (public.my_role() = ''user'' and created_by = auth.uid()))',
                     t.tbl || '_update', t.tbl);
      execute format('create policy %I on public.%I for delete to authenticated
                      using (public.is_admin() or (created_by = auth.uid() and status = %L and public.is_active_user()))',
                     t.tbl || '_delete', t.tbl, t.initial);
    end if;
  end loop;
end $$;

-- -----------------------------------------------------------------------------
-- 9. Comments
-- -----------------------------------------------------------------------------
create or replace function public.comment_before_insert()
returns trigger language plpgsql security definer set search_path = public as $$
declare p record;
begin
  if auth.uid() is null then return new; end if;
  select full_name, role into p from public.profiles where id = auth.uid();
  new.author_id := auth.uid();
  new.author_name := coalesce(p.full_name, '');
  new.author_role := coalesce(p.role, 'user');
  new.body := btrim(new.body);
  new.created_at := now();
  return new;
end $$;

create or replace function public.comment_notify()
returns trigger language plpgsql security definer set search_path = public as $$
declare m record;
begin
  if auth.uid() is null then return null; end if;
  select * into m from public.entity_meta(new.entity_type, new.entity_id);
  insert into public.notifications (recipient_id, kind, message, entity_type, entity_id)
  select distinct s.r, 'comment', left(format('%s: %s (ใบงาน %s)', new.author_name, left(new.body, 80), new.entity_id), 500),
         new.entity_type, new.entity_id
  from (
    select m.created_by as r
    union select m.assignee_id
    union select id from public.profiles where role in ('admin', 'superadmin') and status = 'active'
  ) s
  join public.profiles p on p.id = s.r and p.status = 'active'
  where s.r is not null and s.r <> new.author_id;
  return null;
end $$;

create trigger comments_bi before insert on public.comments for each row execute function public.comment_before_insert();
create trigger comments_notify after insert on public.comments for each row execute function public.comment_notify();

alter table public.comments enable row level security;
create policy comments_select on public.comments for select to authenticated
  using (public.can_view_entity(entity_type, entity_id));
create policy comments_insert on public.comments for insert to authenticated
  with check (public.can_view_entity(entity_type, entity_id));
create policy comments_delete on public.comments for delete to authenticated
  using (public.is_admin());

-- -----------------------------------------------------------------------------
-- 10. Attachments (metadata) + Storage bucket and policies
-- -----------------------------------------------------------------------------
create or replace function public.attachment_before_insert()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;
  new.uploaded_by := auth.uid();
  new.created_at := now();
  -- the object path must belong to the entity the row describes
  if split_part(new.storage_path, '/', 1) <> new.entity_type
     or split_part(new.storage_path, '/', 2) <> new.entity_id
     or split_part(new.storage_path, '/', 3) <> new.kind then
    raise exception 'storage_path ไม่ตรงกับรายการ' using errcode = '22023';
  end if;
  return new;
end $$;
create trigger attachments_bi before insert on public.attachments for each row execute function public.attachment_before_insert();

alter table public.attachments enable row level security;
create policy attachments_select on public.attachments for select to authenticated
  using (public.can_view_entity(entity_type, entity_id));
create policy attachments_select_public_cctv on public.attachments for select to anon, authenticated
  using (entity_type = 'cctv' and kind = 'image');
create policy attachments_insert on public.attachments for insert to authenticated
  with check (public.can_edit_entity(entity_type, entity_id));
create policy attachments_delete on public.attachments for delete to authenticated
  using (public.can_edit_entity(entity_type, entity_id));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('attachments', 'attachments', false, 10485760, array[
  'image/jpeg', 'image/png', 'image/webp', 'application/pdf',
  'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'])
on conflict (id) do update
  set public = excluded.public, file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy camcare_att_select on storage.objects for select to authenticated
  using (bucket_id = 'attachments'
         and public.can_view_entity((storage.foldername(name))[1], (storage.foldername(name))[2]));
create policy camcare_att_select_public_cctv on storage.objects for select to anon, authenticated
  using (bucket_id = 'attachments'
         and (storage.foldername(name))[1] = 'cctv' and (storage.foldername(name))[3] = 'image');
create policy camcare_att_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'attachments'
              and (storage.foldername(name))[3] in ('image', 'document')
              and public.can_edit_entity((storage.foldername(name))[1], (storage.foldername(name))[2]));
create policy camcare_att_delete on storage.objects for delete to authenticated
  using (bucket_id = 'attachments'
         and public.can_edit_entity((storage.foldername(name))[1], (storage.foldername(name))[2]));

-- -----------------------------------------------------------------------------
-- 11. Profiles RLS + admin RPCs
-- -----------------------------------------------------------------------------
alter table public.profiles enable row level security;
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid()
         or public.is_staff()
         or (public.is_active_user() and role in ('employee', 'admin', 'superadmin')));

create trigger profiles_audit after insert or update or delete on public.profiles
  for each row execute function public.audit_trigger();

create or replace function public.admin_update_user(p_user_id uuid, p_role text, p_permissions text[], p_status text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.my_role();
  v_target public.profiles;
  v_perms text[];
begin
  if v_actor is null or v_actor not in ('admin', 'superadmin') then
    raise exception 'คุณไม่มีสิทธิ์จัดการผู้ใช้งาน' using errcode = '42501';
  end if;
  if p_role not in ('superadmin', 'admin', 'employee', 'user') then raise exception 'ระดับสิทธิ์ไม่ถูกต้อง'; end if;
  if p_status not in ('pending', 'active', 'suspended') then raise exception 'สถานะไม่ถูกต้อง'; end if;

  select * into v_target from public.profiles where id = p_user_id for update;
  if not found then raise exception 'ไม่พบผู้ใช้งาน'; end if;

  if v_actor <> 'superadmin' and (v_target.role in ('admin', 'superadmin') or p_role in ('admin', 'superadmin')) then
    raise exception 'เฉพาะ Super Admin เท่านั้นที่จัดการบัญชีระดับผู้ดูแลระบบได้' using errcode = '42501';
  end if;
  if p_user_id = auth.uid() and (p_role <> v_target.role or p_status <> 'active') then
    raise exception 'ไม่สามารถเปลี่ยนระดับสิทธิ์หรือระงับบัญชีของตัวเองได้' using errcode = '42501';
  end if;
  if v_target.role = 'superadmin' and v_target.status = 'active' and (p_role <> 'superadmin' or p_status <> 'active')
     and (select count(*) from public.profiles where role = 'superadmin' and status = 'active') <= 1 then
    raise exception 'ต้องมี Super Admin ที่ใช้งานอยู่อย่างน้อย 1 บัญชี' using errcode = '42501';
  end if;

  v_perms := case when p_role = 'user'
                  then array(select distinct unnest(coalesce(p_permissions, '{}')) intersect
                             select unnest(array['repairs','claims','borrows','installations','inventory']))
                  else '{}'::text[] end;

  update public.profiles
     set role = p_role, permissions = v_perms, status = p_status, updated_at = now()
   where id = p_user_id;

  if v_target.status = 'pending' and p_status = 'active' then
    perform public.notify(p_user_id, 'system', 'บัญชีของคุณได้รับการอนุมัติแล้ว ยินดีต้อนรับสู่ CAMCARE', null, null);
  end if;
end $$;

create or replace function public.update_my_profile(p_full_name text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not authenticated' using errcode = '42501'; end if;
  if char_length(btrim(coalesce(p_full_name, ''))) not between 1 and 120 then raise exception 'ชื่อไม่ถูกต้อง'; end if;
  update public.profiles set full_name = btrim(p_full_name), updated_at = now() where id = auth.uid();
end $$;

create or replace function public.password_changed()
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not authenticated' using errcode = '42501'; end if;
  update public.profiles set must_change_password = false, updated_at = now() where id = auth.uid();
end $$;

-- -----------------------------------------------------------------------------
-- 12. Notifications + audit RLS
-- -----------------------------------------------------------------------------
alter table public.notifications enable row level security;
create policy notifications_select on public.notifications for select to authenticated using (recipient_id = auth.uid());
create policy notifications_update on public.notifications for update to authenticated
  using (recipient_id = auth.uid()) with check (recipient_id = auth.uid());
create policy notifications_delete on public.notifications for delete to authenticated using (recipient_id = auth.uid());

alter table public.audit_log enable row level security;
create policy audit_select on public.audit_log for select to authenticated using (public.is_admin());

-- -----------------------------------------------------------------------------
-- 13. Views
-- -----------------------------------------------------------------------------
-- Public map: only the columns that are safe to show anonymously.
create view public.cctv_public as
  select id, name, lat, lng, status, stream_url from public.cctv_cameras;

-- Unified list of every ticket; RLS of the base tables applies (security_invoker).
create view public.all_tickets with (security_invoker = true) as
  select id, 'repairs'::text as module, report_date as ticket_date, item_name::text as title, problem::text as detail,
         customer_name::text as person, assignee_id, status, created_by, created_at from public.repairs
  union all
  select id, 'claims', report_date, item_name, reason, customer_name, assignee_id, status, created_by, created_at from public.claims
  union all
  select id, 'borrows', borrow_date, borrow_item, reason, borrower_name, assignee_id, status, created_by, created_at from public.borrows
  union all
  select id, 'installations', install_date, project, details, customer_name, assignee_id, status, created_by, created_at from public.installations
  union all
  select id, 'inventory', item_date, name, notes, project, assignee_id, status, created_by, created_at from public.inventory;

-- -----------------------------------------------------------------------------
-- 14. Privileges (defence in depth on top of RLS)
-- -----------------------------------------------------------------------------
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
grant select on public.cctv_public to anon, authenticated;
grant select on public.attachments to anon;

revoke insert, update, delete, truncate on public.profiles from authenticated;
revoke insert, update, delete, truncate on public.audit_log from authenticated;
revoke insert, update, truncate on public.notifications from authenticated;
grant update (is_read) on public.notifications to authenticated;
revoke update, truncate on public.comments from authenticated;
revoke update, truncate on public.attachments from authenticated;
revoke truncate on public.cctv_cameras, public.repairs, public.claims, public.borrows,
                   public.installations, public.inventory from authenticated;
revoke insert, update, delete on public.all_tickets, public.cctv_public from authenticated;

-- Internal functions must never be called directly through the API
revoke execute on function public.notify(uuid, text, text, text, text) from public, anon, authenticated;
revoke execute on function public.notify_admins(text, text, text, text) from public, anon, authenticated;
revoke execute on function public.entity_meta(text, text) from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.ticket_before_insert() from public, anon, authenticated;
revoke execute on function public.ticket_before_update() from public, anon, authenticated;
revoke execute on function public.ticket_notify() from public, anon, authenticated;
revoke execute on function public.ticket_cleanup() from public, anon, authenticated;
revoke execute on function public.audit_trigger() from public, anon, authenticated;
revoke execute on function public.comment_before_insert() from public, anon, authenticated;
revoke execute on function public.comment_notify() from public, anon, authenticated;
revoke execute on function public.attachment_before_insert() from public, anon, authenticated;
revoke execute on function public.admin_update_user(uuid, text, text[], text) from public, anon;
revoke execute on function public.update_my_profile(text) from public, anon;
revoke execute on function public.password_changed() from public, anon;
grant execute on function public.admin_update_user(uuid, text, text[], text) to authenticated;
grant execute on function public.update_my_profile(text) to authenticated;
grant execute on function public.password_changed() to authenticated;

-- -----------------------------------------------------------------------------
-- 15. Realtime (RLS is respected by Supabase Realtime)
-- -----------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.notifications, public.comments;
  end if;
end $$;
