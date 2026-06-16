REVOKE EXECUTE ON FUNCTION public.regenerate_calendar_feed_token() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.regenerate_calendar_feed_token() TO authenticated;