
-- Profiles
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  display_name text,
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, display_name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email,'@',1)))
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Families
create type public.family_role as enum ('owner','member');

create table public.families (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);
alter table public.families enable row level security;

create table public.family_members (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.family_role not null default 'member',
  joined_at timestamptz not null default now(),
  unique (family_id, user_id)
);
alter table public.family_members enable row level security;

create table public.family_invites (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  email text not null,
  invited_by uuid not null references auth.users(id),
  status text not null default 'pending' check (status in ('pending','accepted','revoked')),
  created_at timestamptz not null default now()
);
alter table public.family_invites enable row level security;
create index on public.family_invites (lower(email)) where status='pending';

-- Membership check (security definer to avoid recursion)
create or replace function public.is_family_member(_family_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.family_members
    where family_id = _family_id and user_id = auth.uid()
  );
$$;

create or replace function public.is_family_owner(_family_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.family_members
    where family_id = _family_id and user_id = auth.uid() and role = 'owner'
  );
$$;

-- Lists
create table public.lists (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  title text not null,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);
alter table public.lists enable row level security;

create table public.list_items (
  id uuid primary key default gen_random_uuid(),
  list_id uuid not null references public.lists(id) on delete cascade,
  family_id uuid not null references public.families(id) on delete cascade,
  content text not null,
  checked boolean not null default false,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);
alter table public.list_items enable row level security;
create index on public.list_items (list_id);

-- Expenses
create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  created_by uuid not null references auth.users(id),
  paid_by uuid not null references auth.users(id),
  amount numeric(12,2) not null check (amount > 0),
  description text not null,
  status text not null default 'open' check (status in ('open','settled')),
  created_at timestamptz not null default now()
);
alter table public.expenses enable row level security;

create table public.expense_splits (
  id uuid primary key default gen_random_uuid(),
  expense_id uuid not null references public.expenses(id) on delete cascade,
  family_id uuid not null references public.families(id) on delete cascade,
  user_id uuid not null references auth.users(id),
  percentage numeric(5,2) not null check (percentage >= 0 and percentage <= 100)
);
alter table public.expense_splits enable row level security;
create index on public.expense_splits (expense_id);

-- Reminders
create table public.reminders (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  title text not null,
  notes text,
  due_at timestamptz,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);
alter table public.reminders enable row level security;

-- RLS policies
-- profiles: each user reads/updates own; also members of same family can read each other's profile
create policy "profile self read" on public.profiles for select using (auth.uid() = id);
create policy "profile self update" on public.profiles for update using (auth.uid() = id);
create policy "profile family read" on public.profiles for select using (
  exists (
    select 1 from public.family_members fm1
    join public.family_members fm2 on fm1.family_id = fm2.family_id
    where fm1.user_id = auth.uid() and fm2.user_id = profiles.id
  )
);

-- families
create policy "families read members" on public.families for select using (public.is_family_member(id));
create policy "families insert any auth" on public.families for insert with check (auth.uid() = created_by);
create policy "families update owner" on public.families for update using (public.is_family_owner(id));
create policy "families delete owner" on public.families for delete using (public.is_family_owner(id));

-- family_members
create policy "fm read members" on public.family_members for select using (public.is_family_member(family_id));
create policy "fm self insert (creator bootstrap)" on public.family_members for insert with check (user_id = auth.uid());
create policy "fm owner insert" on public.family_members for insert with check (public.is_family_owner(family_id));
create policy "fm owner delete" on public.family_members for delete using (public.is_family_owner(family_id));

-- family_invites
create policy "invites read by family or invitee" on public.family_invites for select using (
  public.is_family_member(family_id) or lower(email) = lower(coalesce((auth.jwt() ->> 'email'), ''))
);
create policy "invites insert by owner" on public.family_invites for insert with check (public.is_family_owner(family_id) and invited_by = auth.uid());
create policy "invites update by invitee or owner" on public.family_invites for update using (
  public.is_family_owner(family_id) or lower(email) = lower(coalesce((auth.jwt() ->> 'email'), ''))
);

-- lists
create policy "lists rw" on public.lists for all using (public.is_family_member(family_id)) with check (public.is_family_member(family_id));

-- list_items
create policy "list_items rw" on public.list_items for all using (public.is_family_member(family_id)) with check (public.is_family_member(family_id));

-- expenses
create policy "expenses rw" on public.expenses for all using (public.is_family_member(family_id)) with check (public.is_family_member(family_id));

-- expense_splits
create policy "splits rw" on public.expense_splits for all using (public.is_family_member(family_id)) with check (public.is_family_member(family_id));

-- reminders
create policy "reminders rw" on public.reminders for all using (public.is_family_member(family_id)) with check (public.is_family_member(family_id));

-- Realtime
alter publication supabase_realtime add table public.list_items;
alter publication supabase_realtime add table public.lists;
