## Plan: Edit Task dialog footer

In `src/components/edit-task-dialog.tsx`, update the `DialogFooter`:

- Left group: `[Cancel] [Delete]` (Cancel keeps `variant="ghost"`, Delete switches from `variant="destructive"` to `variant="secondary"` for modal gray; trash icon kept).
- Right side: `[Save]` alone, right-aligned via the existing `sm:justify-between`.

No handler, state, or behavior changes.