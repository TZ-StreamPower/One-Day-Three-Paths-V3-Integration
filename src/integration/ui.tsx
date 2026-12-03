import type { ReactNode } from "react";

/** V3's "sticker-window": lilac title bar with three storyboard dots over a cream body. */
export function WindowCard({ title, children, className = "", bodyClass = "p-4", right }: { title: ReactNode; children: ReactNode; className?: string; bodyClass?: string; right?: ReactNode }) {
  return (
    <section className={`retro overflow-hidden rounded-[18px] bg-background ${className}`}>
      <div className="flex min-h-11 items-center gap-2 border-b-[2.5px] border-primary bg-accent-lavender px-3">
        <span className="flex gap-1.5" aria-hidden="true">
          <span className="size-3 rounded-full border-2 border-primary bg-[var(--orange)]" />
          <span className="size-3 rounded-full border-2 border-primary bg-marker" />
          <span className="size-3 rounded-full border-2 border-primary bg-[#7BC496]" />
        </span>
        <span className="truncate text-sm font-extrabold text-primary">{title}</span>
        {right && <span className="ml-auto">{right}</span>}
      </div>
      <div className={bodyClass}>{children}</div>
    </section>
  );
}

/** V3's numbered yellow hotspot sticker. */
export function Marker({ n, className = "" }: { n: number | string; className?: string }) {
  return (
    <span aria-hidden="true" className={`grid size-8 shrink-0 place-items-center rounded-full border-[2.5px] border-primary bg-marker text-sm font-extrabold text-primary shadow-[0_2px_0_var(--ink)] ${className}`}>
      {n}
    </span>
  );
}

export const DISCLAIMER = {
  en: "Every autistic person is different. Use this as a guide.",
  zh: "每位自闭症人士都不相同。请把这当作参考。",
};

export const VERSION_LABEL = "V3 Final Integration";
