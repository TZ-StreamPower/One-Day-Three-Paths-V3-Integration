import { Outlet, Link, createRootRoute, HeadContent, useRouter, type ErrorComponentProps } from "@tanstack/react-router";
import { StoreProvider } from "../lib/store";
import { LangProvider } from "@/integration/lang";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <div className="retro max-w-md rounded-2xl bg-background p-6 text-center">
        <h1 className="text-5xl font-extrabold text-primary">404</h1>
        <h2 className="mt-3 text-xl font-bold text-primary">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">This page doesn't exist or has moved.</p>
        <Link to="/" className="retro mt-5 inline-flex min-h-12 items-center rounded-xl bg-teal px-5 font-bold text-primary-foreground">
          UCL East home
        </Link>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <div className="retro max-w-md rounded-2xl bg-background p-6 text-center">
        <h1 className="text-xl font-bold text-primary">This page didn't load</h1>
        <p className="mt-2 text-sm text-muted-foreground">Something went wrong. You can try again or go back home.</p>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <button onClick={() => { router.invalidate(); reset(); }} className="retro inline-flex min-h-12 items-center rounded-xl bg-teal px-5 font-bold text-primary-foreground">Try again</button>
          <a href="/" className="retro inline-flex min-h-12 items-center rounded-xl bg-background px-5 font-bold text-primary">UCL East home</a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRoute({
  head: () => ({ meta: [{ title: "UCL East · V3 Final Integration" }] }),
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootComponent() {
  return (
    <LangProvider>
      <StoreProvider>
        <HeadContent />
        <Outlet />
      </StoreProvider>
    </LangProvider>
  );
}
