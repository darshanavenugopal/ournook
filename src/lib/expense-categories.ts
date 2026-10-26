import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type ExpenseCategory = { id: string; name: string };

/** Returns an error message, or null when the name is acceptable. */
export function validateCategoryName(name: string, existing: string[], ignore?: string): string | null {
  const n = name.trim();
  if (!n) return "Category name is required";
  if (n.toLowerCase() === "unassigned") return '"Unassigned" is reserved';
  const clash = existing.some(
    (e) => e.toLowerCase() === n.toLowerCase() && e.toLowerCase() !== ignore?.toLowerCase(),
  );
  return clash ? "A category with that name already exists" : null;
}

export function useExpenseCategories(unitId: string) {
  const qc = useQueryClient();
  useEffect(() => {
    const ch = supabase
      .channel(`expense-categories-${unitId}-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes",
        { event: "*", schema: "public", table: "expense_categories", filter: `unit_id=eq.${unitId}` },
        () => qc.invalidateQueries({ queryKey: ["expense-categories", unitId] }))
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [unitId, qc]);
  return useQuery({
    queryKey: ["expense-categories", unitId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("expense_categories").select("id, name").eq("unit_id", unitId);
      if (error) throw error;
      return (data as ExpenseCategory[]).sort((a, b) => a.name.localeCompare(b.name));
    },
  });
}
