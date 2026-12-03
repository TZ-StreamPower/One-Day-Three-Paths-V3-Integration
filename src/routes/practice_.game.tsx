import { zodValidator, fallback } from "@tanstack/zod-adapter";
import { z } from "zod";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect } from "react";
import { DEFAULT_ROUTE } from "@/data/demo";
import { pageHead } from "@/lib/head";
import { useLang } from "@/integration/lang";
import { PRACTICE_FOR_ROUTE, playUrl } from "@/integration/play";

/** Legacy Neuro Nook link: the practice game is now Pan's V3 game at /play/. */
export const Route = createFileRoute("/practice_/game")({
  validateSearch: zodValidator(z.object({ route: fallback(z.string(), DEFAULT_ROUTE).default(DEFAULT_ROUTE) })),
  head: pageHead("Campus Practice game · UCL East", "Opening the V3 first-person game."),
  component: Game,
});

function Game() {
  const q = Route.useSearch();
  const { lang } = useLang();
  useEffect(() => {
    window.location.replace(playUrl(lang, PRACTICE_FOR_ROUTE[q.route] ?? { mode: "route" }));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}
