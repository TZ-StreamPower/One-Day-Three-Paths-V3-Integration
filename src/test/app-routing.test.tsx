import { createRouter, rootRouteId } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";

import { routeTree } from "@/routeTree.gen";

// Match routes without running loaders or rendering.
describe("App routing", () => {
  const router = createRouter({ routeTree });
  const leaf = (path: string) => router.matchRoutes(path).at(-1)?.routeId;

  it.each([
    ["/", "/"],
    ["/guide", "/guide"],
    ["/map", "/map"],
    ["/navigate", "/navigate"],
    ["/community", "/community/"],
    ["/community/new", "/community/new"],
    ["/place/marshgate", "/place/$id"],
    ["/route/stratford-marshgate", "/route/$id"],
    ["/qr/marshgate-cafe", "/qr/$code"],
    ["/credits", "/credits"],
  ])("matches %s", (path, id) => {
    expect(leaf(path)).toBe(id);
    expect(leaf(path)).not.toBe(rootRouteId);
  });
});
