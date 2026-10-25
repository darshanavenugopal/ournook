import { useEffect, useState } from "react";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";

export type RecurrenceScope = "this" | "future" | "all";

/** Title and confirm button for the dialog. Editing has already been chosen, so it confirms a save. */
export function scopeDialogText(action: "edit" | "delete"): { title: string; confirm: string } {
  return action === "edit"
    ? { title: "Edit recurring item", confirm: "Save" }
    : { title: "Delete recurring item", confirm: "Delete" };
}

export function RecurrenceScopeDialog({
  open, onOpenChange, action, onConfirm, disabledScopes = [],
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  action: "edit" | "delete";
  onConfirm: (scope: RecurrenceScope) => void;
  /** Choices that don't apply, such as "Only this" after changing the repeat. */
  disabledScopes?: RecurrenceScope[];
}) {
  const [scope, setScope] = useState<RecurrenceScope>("this");
  const thisDisabled = disabledScopes.includes("this");
  useEffect(() => {
    if (open) setScope(thisDisabled ? "future" : "this");
  }, [open, thisDisabled]);
  const text = scopeDialogText(action);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{text.title}</DialogTitle>
        </DialogHeader>
        <RadioGroup value={scope} onValueChange={(v) => setScope(v as RecurrenceScope)} className="space-y-2">
          <div className="flex items-center gap-3">
            <RadioGroupItem value="this" id="scope-this" disabled={thisDisabled} />
            <Label htmlFor="scope-this">Only this occurrence</Label>
          </div>
          <div className="flex items-center gap-3">
            <RadioGroupItem value="future" id="scope-future" />
            <Label htmlFor="scope-future">This and following</Label>
          </div>
          <div className="flex items-center gap-3">
            <RadioGroupItem value="all" id="scope-all" />
            <Label htmlFor="scope-all">All occurrences</Label>
          </div>
        </RadioGroup>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button
            variant={action === "delete" ? "destructive" : "default"}
            onClick={() => { onConfirm(scope); onOpenChange(false); }}
          >
            {text.confirm}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
