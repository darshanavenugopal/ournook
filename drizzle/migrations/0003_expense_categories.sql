CREATE TABLE public.expense_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  unit_id uuid NOT NULL REFERENCES public.units(id) ON DELETE CASCADE,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX expense_categories_unit_name ON public.expense_categories (unit_id, lower(name));
GRANT SELECT ON public.expense_categories TO authenticated;
GRANT ALL ON public.expense_categories TO service_role;
ALTER TABLE public.expense_categories ENABLE ROW LEVEL SECURITY;
CREATE POLICY "categories member read" ON public.expense_categories FOR SELECT TO authenticated USING (public.is_unit_member(unit_id));

INSERT INTO public.expense_categories (unit_id, name)
SELECT u.id, d.name FROM public.units u
CROSS JOIN (VALUES ('Travel'),('Grocery'),('Dining'),('Utilities'),('Entertainment'),('Other')) d(name)
ON CONFLICT DO NOTHING;
INSERT INTO public.expense_categories (unit_id, name)
SELECT DISTINCT ON (unit_id, lower(btrim(category))) unit_id, btrim(category) FROM public.expenses
WHERE category IS NOT NULL AND btrim(category) <> '' AND lower(btrim(category)) <> 'unassigned'
ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION public.seed_unit_categories() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  INSERT INTO public.expense_categories (unit_id, name)
  SELECT NEW.id, n FROM unnest(ARRAY['Travel','Grocery','Dining','Utilities','Entertainment','Other']) n
  ON CONFLICT DO NOTHING;
  RETURN NEW;
END; $$;
CREATE TRIGGER units_seed_categories AFTER INSERT ON public.units FOR EACH ROW EXECUTE FUNCTION public.seed_unit_categories();

CREATE OR REPLACE FUNCTION public.check_category_name(_name text) RETURNS text
LANGUAGE plpgsql IMMUTABLE SET search_path TO 'public' AS $$
DECLARE n text := btrim(coalesce(_name, ''));
BEGIN
  IF n = '' THEN RAISE EXCEPTION 'Category name is required'; END IF;
  IF lower(n) = 'unassigned' THEN RAISE EXCEPTION '"Unassigned" is reserved'; END IF;
  RETURN n;
END; $$;

CREATE OR REPLACE FUNCTION public.add_expense_category(_unit_id uuid, _name text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE n text := public.check_category_name(_name); new_id uuid;
BEGIN
  IF NOT public.is_unit_owner(_unit_id) THEN RAISE EXCEPTION 'Only the nook owner can manage categories'; END IF;
  IF EXISTS (SELECT 1 FROM public.expense_categories WHERE unit_id = _unit_id AND lower(name) = lower(n)) THEN
    RAISE EXCEPTION 'A category with that name already exists'; END IF;
  INSERT INTO public.expense_categories (unit_id, name) VALUES (_unit_id, n) RETURNING id INTO new_id;
  RETURN new_id;
END; $$;

CREATE OR REPLACE FUNCTION public.rename_expense_category(_id uuid, _name text, _merge boolean DEFAULT false) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE c public.expense_categories; n text := public.check_category_name(_name); other public.expense_categories;
BEGIN
  SELECT * INTO c FROM public.expense_categories WHERE id = _id;
  IF c.id IS NULL THEN RAISE EXCEPTION 'Category not found'; END IF;
  IF NOT public.is_unit_owner(c.unit_id) THEN RAISE EXCEPTION 'Only the nook owner can manage categories'; END IF;
  SELECT * INTO other FROM public.expense_categories WHERE unit_id = c.unit_id AND lower(name) = lower(n) AND id <> c.id;
  IF other.id IS NOT NULL THEN
    IF NOT _merge THEN RAISE EXCEPTION 'MERGE_REQUIRED'; END IF;
    UPDATE public.expenses SET category = other.name WHERE unit_id = c.unit_id AND lower(category) = lower(c.name);
    DELETE FROM public.expense_categories WHERE id = c.id;
  ELSE
    UPDATE public.expenses SET category = n WHERE unit_id = c.unit_id AND lower(category) = lower(c.name);
    UPDATE public.expense_categories SET name = n WHERE id = c.id;
  END IF;
END; $$;

CREATE OR REPLACE FUNCTION public.delete_expense_category(_id uuid) RETURNS uuid[]
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE c public.expense_categories; ids uuid[];
BEGIN
  SELECT * INTO c FROM public.expense_categories WHERE id = _id;
  IF c.id IS NULL THEN RAISE EXCEPTION 'Category not found'; END IF;
  IF NOT public.is_unit_owner(c.unit_id) THEN RAISE EXCEPTION 'Only the nook owner can manage categories'; END IF;
  WITH u AS (UPDATE public.expenses SET category = NULL WHERE unit_id = c.unit_id AND lower(category) = lower(c.name) RETURNING id)
  SELECT array_agg(id) INTO ids FROM u;
  DELETE FROM public.expense_categories WHERE id = c.id;
  RETURN COALESCE(ids, '{}');
END; $$;

CREATE OR REPLACE FUNCTION public.restore_expense_category(_unit_id uuid, _name text, _expense_ids uuid[]) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE n text := public.check_category_name(_name);
BEGIN
  IF NOT public.is_unit_owner(_unit_id) THEN RAISE EXCEPTION 'Only the nook owner can manage categories'; END IF;
  INSERT INTO public.expense_categories (unit_id, name) VALUES (_unit_id, n) ON CONFLICT DO NOTHING;
  UPDATE public.expenses SET category = n WHERE unit_id = _unit_id AND id = ANY(_expense_ids) AND category IS NULL;
END; $$;

ALTER PUBLICATION supabase_realtime ADD TABLE public.expense_categories;