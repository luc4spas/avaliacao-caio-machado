import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/cadastro")({
  ssr: false,
  beforeLoad: () => {
    throw redirect({ to: "/acesso", replace: true });
  },
});
