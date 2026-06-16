On the Calendar tab, change the default view from Calendar to List:

1. In `src/routes/_authenticated.app.u.$unitId.calendar.tsx`:
   - Change `const [mode, setMode] = useState<"list" | "calendar">("calendar");` to default `"list"`.
   - Swap the order of the two toggle buttons so the **List** button renders first (left), then **Calendar**.

No other changes needed.