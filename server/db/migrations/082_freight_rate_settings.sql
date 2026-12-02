begin;

create table if not exists app.freight_rate_settings (
  id boolean primary key default true check (id),
  version integer not null default 1,
  routes jsonb not null default '[]'::jsonb,
  updated_by text,
  updated_by_name text,
  updated_at timestamptz not null default now()
);

create table if not exists app.freight_rate_settings_history (
  version integer primary key,
  routes jsonb not null,
  updated_by text,
  updated_by_name text,
  updated_at timestamptz not null default now()
);

insert into app.freight_rate_settings(id, version, routes)
values (true, 1, $$[
  {
    "id": "cn-us-sea",
    "origin": "cn",
    "destination": "us",
    "mode": "sea",
    "currency": "USD",
    "enabled": true,
    "effectiveFrom": null,
    "effectiveTo": "2026-10-31",
    "volumetricDivisor": 6000,
    "salesFromWeightKg": 1000,
    "tiers": [{"fromKg":12},{"fromKg":51},{"fromKg":101},{"fromKg":150},{"fromKg":500}],
    "zones": [
      {"id":"west1","name":"Tây Mỹ 1","postalRules":["84-96"],"rates":[2.8,2.7,2.4,2.4,2.3]},
      {"id":"west2","name":"Tây Mỹ 2","postalRules":["80-83","97-99"],"rates":[3.0,2.8,2.5,2.5,2.3]},
      {"id":"central1","name":"Trung Mỹ 1","postalRules":["50-51","56-59","64-79"],"rates":[3.2,3.0,2.7,2.7,2.5]},
      {"id":"central2","name":"Trung Mỹ 2","postalRules":["52-55","60-63"],"rates":[3.3,3.2,2.8,2.8,2.6]},
      {"id":"east","name":"Đông Mỹ","postalRules":["0","1","2","3","4"],"rates":[3.5,3.3,2.8,2.8,2.7]}
    ]
  },
  {
    "id": "vn-us-sea",
    "origin": "vn",
    "destination": "us",
    "mode": "sea",
    "currency": "VND",
    "enabled": true,
    "effectiveFrom": null,
    "effectiveTo": "2026-10-31",
    "volumetricDivisor": 6000,
    "salesFromWeightKg": null,
    "tiers": [{"fromKg":20},{"fromKg":50},{"fromKg":70},{"fromKg":100},{"fromKg":500}],
    "zones": [
      {"id":"zip90-93","name":"ZIP 90–93","postalRules":["90-93"],"rates":[66000,62500,59000,55500,50000]},
      {"id":"zip8-9","name":"ZIP 8–9","postalRules":["8","9"],"rates":[75000,72500,64500,59000,52500]},
      {"id":"zip7","name":"ZIP 7","postalRules":["7"],"rates":[78500,75000,68000,62500,55000]},
      {"id":"zip5-6","name":"ZIP 5–6","postalRules":["5","6"],"rates":[82500,78000,72500,66000,59000]},
      {"id":"zip3-4","name":"ZIP 3–4","postalRules":["3","4"],"rates":[86000,82000,75000,69500,66000]},
      {"id":"zip0-2","name":"ZIP 0–2","postalRules":["0","1","2"],"rates":[89000,85000,78500,73000,70000]}
    ]
  }
]$$::jsonb)
on conflict (id) do nothing;

commit;
