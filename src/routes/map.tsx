import { createFileRoute, redirect } from "@tanstack/react-router";

/** Sensory Map = the Neuro Nook Navigate screen (From/To, Calmest/Quickest, route map, sensory overlay). */
export const Route = createFileRoute("/map")({
  beforeLoad: () => { throw redirect({ to: "/navigate", search: { from: "stratford", to: "marshgate", mode: "calm" }, replace: true }); },
});
