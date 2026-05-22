import { useState } from "react";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";

export type RecurrenceScope = "this" | "future" | "all";

export function RecurrenceScopeDialog({
  open, onOpenChange, action, onConfirm,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  action: "edit" | "delete";
  onConfirm: (scope: RecurrenceScope) => void;
}) {
  const [scope, setScope] = useState<RecurrenceScope>("this");
  const verb = action === "edit" ? "Edit" : "Delete";
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{verb} recurring item</DialogTitle>
        </DialogHeader>
        <RadioGroup value={scope} onValueChange={(v) => setScope(v as RecurrenceScope)} className="space-y-2">
          <div className="flex items-center gap-3">
            <RadioGroupItem value="this" id="scope-this" />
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
            {verb}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
