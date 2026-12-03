import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { Shell, Heading, primaryBtn } from "@/components/Shell";
import { pageHead } from "@/lib/head";
import { useLang, tx } from "@/integration/lang";
import { resolveQr } from "@/integration/qr";

export const Route = createFileRoute("/qr/$code")({
  head: pageHead("Opening… · UCL East", "Opening the right part of the UCL East app."),
  component: Qr,
});

function Qr() {
  const { code } = Route.useParams();
  const { lang, zh } = useLang();
  const nav = useNavigate();
  const target = resolveQr(code, lang);
  useEffect(() => {
    if (target.kind === "game") window.location.replace(target.href);
    else if (target.kind === "place") void nav({ to: "/place/$id", params: { id: target.id }, replace: true });
    else if (target.kind === "route") void nav({ to: "/route/$id", params: { id: target.id }, replace: true });
    else if (target.kind === "spa") void nav({ to: target.to, ...(target.search ? { search: target.search } : {}), replace: true } as never);
  }, [code]); // eslint-disable-line react-hooks/exhaustive-deps

  if (target.kind !== "unknown") return <Shell tabs><p role="status" className="text-muted-foreground">{tx(zh, "Opening…", "正在打开…")}</p></Shell>;
  return (
    <Shell tabs>
      <Heading>{tx(zh, "We couldn't find that code", "找不到这个二维码对应的内容")}</Heading>
      <p className="text-muted-foreground">{tx(zh, "The QR code may be out of date. You can start from the home screen instead.", "这个二维码可能已经过期。你可以从首页开始。")}</p>
      <Link to="/" className={primaryBtn}>{tx(zh, "UCL East home", "UCL East 首页")}</Link>
    </Shell>
  );
}
