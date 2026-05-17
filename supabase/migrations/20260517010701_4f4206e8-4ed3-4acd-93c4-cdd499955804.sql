
-- LISTS additions
ALTER TABLE public.lists
  ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'todo',
  ADD COLUMN IF NOT EXISTS deleted_at timestamptz;

-- LIST_ITEMS additions
ALTER TABLE public.list_items
  ADD COLUMN IF NOT EXISTS deleted_at timestamptz,
  ADD COLUMN IF NOT EXISTS task_id uuid;

-- REMINDERS additions (Tasks tab)
ALTER TABLE public.reminders
  ADD COLUMN IF NOT EXISTS completed_at timestamptz,
  ADD COLUMN IF NOT EXISTS list_item_id uuid,
  ADD COLUMN IF NOT EXISTS deleted_at timestamptz;

-- UNITS / EXPENSES currency
ALTER TABLE public.units
  ADD COLUMN IF NOT EXISTS default_currency text NOT NULL DEFAULT 'INR';
ALTER TABLE public.expenses
  ADD COLUMN IF NOT EXISTS currency text NOT NULL DEFAULT 'INR';

-- EVENTS table
CREATE TABLE IF NOT EXISTS public.events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  unit_id uuid NOT NULL,
  created_by uuid NOT NULL,
  title text NOT NULL,
  description text,
  location_text text,
  location_place_id text,
  location_lat double precision,
  location_lng double precision,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  all_day boolean NOT NULL DEFAULT false,
  google_event_id text,
  google_calendar_id text,
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "events rw" ON public.events;
CREATE POLICY "events rw" ON public.events
  FOR ALL TO authenticated
  USING (public.is_unit_member(unit_id))
  WITH CHECK (public.is_unit_member(unit_id));
CREATE INDEX IF NOT EXISTS events_unit_starts_idx ON public.events(unit_id, starts_at);

-- GOOGLE OAUTH TOKENS (phase 2 scaffold)
CREATE TABLE IF NOT EXISTS public.google_oauth_tokens (
  user_id uuid PRIMARY KEY,
  refresh_token text NOT NULL,
  access_token text,
  expires_at timestamptz,
  calendar_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.google_oauth_tokens ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "gtok self" ON public.google_oauth_tokens;
CREATE POLICY "gtok self" ON public.google_oauth_tokens
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- Helper RPCs: soft delete + restore for lists / list_items / reminders / events
CREATE OR REPLACE FUNCTION public.soft_delete_list(_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE u uuid;
BEGIN
  SELECT unit_id INTO u FROM public.lists WHERE id = _id;
  IF u IS NULL THEN RAISE EXCEPTION 'List not found'; END IF;
  IF NOT public.is_unit_member(u) THEN RAISE EXCEPTION 'Not a member'; END IF;
  UPDATE public.lists SET deleted_at = now() WHERE id = _id;
END; $$;

CREATE OR REPLACE FUNCTION public.restore_list(_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE u uuid;
BEGIN
  SELECT unit_id INTO u FROM public.lists WHERE id = _id;
  IF u IS NULL THEN RAISE EXCEPTION 'List not found'; END IF;
  IF NOT public.is_unit_member(u) THEN RAISE EXCEPTION 'Not a member'; END IF;
  UPDATE public.lists SET deleted_at = NULL WHERE id = _id;
END; $$;

CREATE OR REPLACE FUNCTION public.rename_list(_id uuid, _title text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE u uuid;
BEGIN
  SELECT unit_id INTO u FROM public.lists WHERE id = _id;
  IF u IS NULL THEN RAISE EXCEPTION 'List not found'; END IF;
  IF NOT public.is_unit_member(u) THEN RAISE EXCEPTION 'Not a member'; END IF;
  IF _title IS NULL OR length(btrim(_title)) = 0 THEN RAISE EXCEPTION 'Title required'; END IF;
  UPDATE public.lists SET title = btrim(_title) WHERE id = _id;
END; $$;

CREATE OR REPLACE FUNCTION public.soft_delete_list_item(_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE u uuid;
BEGIN
  SELECT unit_id INTO u FROM public.list_items WHERE id = _id;
  IF u IS NULL THEN RAISE EXCEPTION 'Item not found'; END IF;
  IF NOT public.is_unit_member(u) THEN RAISE EXCEPTION 'Not a member'; END IF;
  UPDATE public.list_items SET deleted_at = now() WHERE id = _id;
END; $$;

CREATE OR REPLACE FUNCTION public.restore_list_item(_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE u uuid;
BEGIN
  SELECT unit_id INTO u FROM public.list_items WHERE id = _id;
  IF u IS NULL THEN RAISE EXCEPTION 'Item not found'; END IF;
  IF NOT public.is_unit_member(u) THEN RAISE EXCEPTION 'Not a member'; END IF;
  UPDATE public.list_items SET deleted_at = NULL WHERE id = _id;
END; $$;

CREATE OR REPLACE FUNCTION public.soft_delete_reminder(_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE u uuid;
BEGIN
  SELECT unit_id INTO u FROM public.reminders WHERE id = _id;
  IF u IS NULL THEN RAISE EXCEPTION 'Task not found'; END IF;
  IF NOT public.is_unit_member(u) THEN RAISE EXCEPTION 'Not a member'; END IF;
  UPDATE public.reminders SET deleted_at = now() WHERE id = _id;
END; $$;

CREATE OR REPLACE FUNCTION public.restore_reminder(_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE u uuid;
BEGIN
  SELECT unit_id INTO u FROM public.reminders WHERE id = _id;
  IF u IS NULL THEN RAISE EXCEPTION 'Task not found'; END IF;
  IF NOT public.is_unit_member(u) THEN RAISE EXCEPTION 'Not a member'; END IF;
  UPDATE public.reminders SET deleted_at = NULL WHERE id = _id;
END; $$;

CREATE OR REPLACE FUNCTION public.soft_delete_event(_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE u uuid;
BEGIN
  SELECT unit_id INTO u FROM public.events WHERE id = _id;
  IF u IS NULL THEN RAISE EXCEPTION 'Event not found'; END IF;
  IF NOT public.is_unit_member(u) THEN RAISE EXCEPTION 'Not a member'; END IF;
  UPDATE public.events SET deleted_at = now() WHERE id = _id;
END; $$;

CREATE OR REPLACE FUNCTION public.restore_event(_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE u uuid;
BEGIN
  SELECT unit_id INTO u FROM public.events WHERE id = _id;
  IF u IS NULL THEN RAISE EXCEPTION 'Event not found'; END IF;
  IF NOT public.is_unit_member(u) THEN RAISE EXCEPTION 'Not a member'; END IF;
  UPDATE public.events SET deleted_at = NULL WHERE id = _id;
END; $$;

-- Convert a list item to a task (atomic)
CREATE OR REPLACE FUNCTION public.convert_list_item_to_task(_item_id uuid, _due_at timestamptz)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  uid uuid := auth.uid();
  item public.list_items;
  new_task_id uuid;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  SELECT * INTO item FROM public.list_items WHERE id = _item_id;
  IF item.id IS NULL THEN RAISE EXCEPTION 'Item not found'; END IF;
  IF NOT public.is_unit_member(item.unit_id) THEN RAISE EXCEPTION 'Not a member'; END IF;
  IF item.task_id IS NOT NULL THEN RETURN item.task_id; END IF;

  INSERT INTO public.reminders (unit_id, created_by, title, due_at, list_item_id)
  VALUES (item.unit_id, uid, item.content, _due_at, item.id)
  RETURNING id INTO new_task_id;

  UPDATE public.list_items SET task_id = new_task_id WHERE id = _item_id;
  RETURN new_task_id;
END; $$;
