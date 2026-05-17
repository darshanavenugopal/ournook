CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, display_name)
  VALUES (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email,'@',1))
  )
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.unit_members (unit_id, user_id, role)
  SELECT i.unit_id, new.id, 'member'
  FROM public.unit_invites i
  WHERE i.status = 'pending'
    AND lower(i.email) = lower(new.email)
  ON CONFLICT DO NOTHING;

  UPDATE public.unit_invites
  SET status = 'accepted'
  WHERE status = 'pending'
    AND lower(email) = lower(new.email);

  RETURN new;
END;
$$;