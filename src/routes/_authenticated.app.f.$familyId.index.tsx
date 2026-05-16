import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/app/f/$familyId/")({
  beforeLoad: ({ params }) => {
    throw redirect({ to: "/app/f/$familyId/lists", params });
  },
});
