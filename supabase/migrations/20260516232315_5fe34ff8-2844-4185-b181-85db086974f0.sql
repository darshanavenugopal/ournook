
REVOKE EXECUTE ON FUNCTION public.is_unit_member(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.is_unit_owner(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_unit_member(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_unit_owner(uuid) TO authenticated;
