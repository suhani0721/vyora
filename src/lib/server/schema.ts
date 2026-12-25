/**
 * Whole database, written so it can be run again safely.
 *
 * Rules the database itself enforces:
 *  1. Every shop table has row-level security. App queries run as `vyora_app`,
 *     which only sees rows of the shop set in `app.shop_id`.
 *  2. Links between shop tables include shop_id, so a bill can never point at
 *     another shop's product (plain foreign keys skip row-level security).
 *  3. stock_moves and ledger are append-only. products.stock_milli and
 *     customers.balance_paise are totals kept by triggers.
 *
 * Money is whole paise and quantity is whole thousandths (1 kg = 1000), so
 * there is no decimal rounding drift.
 */
export const SCHEMA = `
create schema if not exists vyora;
set local search_path = vyora;

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'vyora_app') then
    create role vyora_app nologin;
  end if;
  execute format('grant vyora_app to %I', current_user);
end $$;

create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  name text not null,
  pass_hash text not null,
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);
create table if not exists sessions (
  token_hash text primary key,
  user_id uuid not null references users on delete cascade,
  expires_at timestamptz not null
);
create table if not exists shops (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  phone text not null default '',
  city text not null default '',
  online_orders boolean not null default false,
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);
create table if not exists members (
  shop_id uuid not null references shops on delete cascade,
  user_id uuid not null references users on delete cascade,
  role text not null check (role in ('owner','staff')),
  primary key (shop_id, user_id)
);
create table if not exists invites (
  code_hash text primary key,
  shop_id uuid not null references shops on delete cascade,
  expires_at timestamptz not null
);
create table if not exists rate_hits (
  key text primary key,
  window_start timestamptz not null,
  hits int not null
);

create table if not exists products (
  id uuid not null default gen_random_uuid(),
  shop_id uuid not null references shops on delete cascade,
  name text not null,
  aliases text not null default '',
  category text not null default '',
  unit text not null check (unit in ('kg','l','pc')),
  price_paise int not null check (price_paise >= 0),
  cost_paise int not null default 0 check (cost_paise >= 0),
  low_milli int not null default 0 check (low_milli >= 0),
  lead_days int not null default 2 check (lead_days between 0 and 60),
  cover_days int not null default 7 check (cover_days between 1 and 60),
  expires_on date,
  stock_milli int not null default 0,
  online boolean not null default true,
  active boolean not null default true,
  primary key (id),
  unique (shop_id, id)
);
create unique index if not exists products_name on products (shop_id, lower(name)) where active;

create table if not exists customers (
  id uuid not null default gen_random_uuid(),
  shop_id uuid not null references shops on delete cascade,
  name text not null,
  phone text not null default '',
  token text not null unique,
  balance_paise int not null default 0,
  created_at timestamptz not null default now(),
  primary key (id),
  unique (shop_id, id)
);

create table if not exists sales (
  id uuid primary key,
  shop_id uuid not null references shops on delete cascade,
  customer_id uuid,
  total_paise int not null check (total_paise >= 0),
  paid_paise int not null check (paid_paise >= 0),
  mode text not null check (mode in ('cash','upi','credit')),
  source text not null check (source in ('manual','voice','order')),
  created_by uuid references users on delete set null,
  sold_at timestamptz not null,
  synced_at timestamptz not null default now(),
  voided_at timestamptz,
  unique (shop_id, id),
  foreign key (shop_id, customer_id) references customers (shop_id, id) on delete cascade,
  check (paid_paise <= total_paise),
  check (paid_paise = total_paise or customer_id is not null)
);
create index if not exists sales_time on sales (shop_id, sold_at desc);

create table if not exists sale_items (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null,
  sale_id uuid not null,
  product_id uuid not null,
  name text not null,
  unit text not null,
  qty_milli int not null check (qty_milli > 0),
  price_paise int not null check (price_paise >= 0),
  cost_paise int not null,
  line_paise int not null,
  foreign key (shop_id, sale_id) references sales (shop_id, id) on delete cascade,
  foreign key (shop_id, product_id) references products (shop_id, id) on delete cascade
);
create index if not exists sale_items_sale on sale_items (sale_id);
create index if not exists sale_items_product on sale_items (shop_id, product_id);

create table if not exists stock_moves (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null,
  product_id uuid not null,
  delta_milli int not null,
  kind text not null check (kind in ('opening','purchase','sale','void','recount')),
  ref_id uuid,
  note text not null default '',
  at timestamptz not null default now(),
  foreign key (shop_id, product_id) references products (shop_id, id) on delete cascade
);
create index if not exists stock_moves_product on stock_moves (shop_id, product_id, at desc);
create unique index if not exists stock_moves_once on stock_moves (ref_id, product_id, kind) where ref_id is not null;

create table if not exists ledger (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null,
  customer_id uuid not null,
  delta_paise int not null,
  kind text not null check (kind in ('sale','payment','void')),
  ref_id uuid,
  note text not null default '',
  at timestamptz not null default now(),
  foreign key (shop_id, customer_id) references customers (shop_id, id) on delete cascade
);
create index if not exists ledger_customer on ledger (shop_id, customer_id, at desc);
create unique index if not exists ledger_once on ledger (ref_id, kind) where ref_id is not null;

create table if not exists orders (
  id uuid primary key,
  shop_id uuid not null references shops on delete cascade,
  token text not null unique,
  customer_name text not null,
  phone text not null,
  note text not null default '',
  status text not null default 'new' check (status in ('new','accepted','ready','done','cancelled')),
  total_paise int not null,
  created_at timestamptz not null default now(),
  unique (shop_id, id)
);
create index if not exists orders_time on orders (shop_id, created_at desc);
create table if not exists order_items (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null,
  order_id uuid not null,
  product_id uuid not null,
  name text not null,
  unit text not null,
  qty_milli int not null check (qty_milli > 0),
  price_paise int not null,
  line_paise int not null,
  foreign key (shop_id, order_id) references orders (shop_id, id) on delete cascade,
  foreign key (shop_id, product_id) references products (shop_id, id) on delete cascade
);

create or replace function apply_stock_move() returns trigger language plpgsql as $$
begin
  update vyora.products set stock_milli = stock_milli + new.delta_milli where id = new.product_id;
  return new;
end $$;
drop trigger if exists stock_move_total on stock_moves;
create trigger stock_move_total after insert on stock_moves for each row execute function apply_stock_move();

create or replace function apply_ledger() returns trigger language plpgsql as $$
begin
  update vyora.customers set balance_paise = balance_paise + new.delta_paise where id = new.customer_id;
  return new;
end $$;
drop trigger if exists ledger_total on ledger;
create trigger ledger_total after insert on ledger for each row execute function apply_ledger();

do $$
declare t text;
begin
  foreach t in array array['users','sessions','shops','members','invites','rate_hits'] loop
    execute format('alter table vyora.%I enable row level security', t);
  end loop;
  foreach t in array array['products','customers','sales','sale_items','stock_moves','ledger','orders','order_items'] loop
    execute format('alter table vyora.%I enable row level security', t);
    execute format('drop policy if exists own_shop on vyora.%I', t);
    execute format(
      'create policy own_shop on vyora.%I to vyora_app
         using (shop_id = nullif(current_setting(''app.shop_id'', true), '''')::uuid)
         with check (shop_id = nullif(current_setting(''app.shop_id'', true), '''')::uuid)', t);
    execute format('grant select, insert on vyora.%I to vyora_app', t);
  end loop;
end $$;
grant usage on schema vyora to vyora_app;
grant update on products, customers, sales, orders to vyora_app;
`;
