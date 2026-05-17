import { createFileRoute, redirect } from "@tanstack/react-router";

// Members management moved to the Unit Settings page.
// Keep this route as a redirect so any stale links/bookmarks still work.
export const Route = createFileRoute("/_authenticated/app/u/$unitId/members")({
  beforeLoad: ({ params }) => {
    throw redirect({
      to: "/app/u/$unitId/settings",
      params: { unitId: params.unitId },
    });
  },
});
