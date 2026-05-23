CREATE OR REPLACE FUNCTION public.next_occurrence(_freq text, _interval integer, _from timestamp with time zone)
 RETURNS timestamp with time zone
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
  SELECT CASE _freq
    WHEN 'daily'   THEN _from + (_interval || ' days')::interval
    WHEN 'weekly'  THEN _from + (_interval || ' weeks')::interval
    WHEN 'monthly' THEN _from + (_interval || ' months')::interval
    WHEN 'yearly'  THEN _from + (_interval || ' years')::interval
    ELSE NULL
  END;
$function$;