import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/app/u/$unitId/")({
  beforeLoad: ({ params }) => {
    throw redirect({
      to: "/app/u/$unitId/lists",
      params: { unitId: params.unitId },
    });
  },
});
