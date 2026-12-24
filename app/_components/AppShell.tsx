import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { BrandMark, SocialLinks } from "./SocialLinks";
import { ThemeToggle } from "./ThemeToggle";

type NavItem = { label: string; href: string };

export type AppShellProps = {
  variant: "marketing" | "dashboard";
  activeNav?:
    | "dashboard"
    | "scheduler"
    | "safety"
    | "simulator"
    | "contacts"
    | "analytics"
    | "settings";
  statusText?: string;
  cta?: { label: string; href: string };
  children: React.ReactNode;
  hideFooter?: boolean;
};

const marketingNav: NavItem[] = [
  { label: "Features", href: "/#features" },
  { label: "Scheduler", href: "/dashboard/scheduler" },
  { label: "Safety & AI", href: "/dashboard/safety" },
  { label: "Simulator", href: "/dashboard/simulator" },
];

const dashboardNav: NavItem[] = [
  { label: "Overview", href: "/dashboard" },
  { label: "Scheduler", href: "/dashboard/scheduler" },
  { label: "Safety & AI", href: "/dashboard/safety" },
  { label: "Simulator", href: "/dashboard/simulator" },
  { label: "Contacts", href: "/dashboard/contacts" },
  { label: "Analytics", href: "/dashboard/analytics" },
  { label: "Settings", href: "/dashboard/settings" },
];

function isActive(item: NavItem, current?: string) {
  if (!current) return false;
  if (item.href === "/dashboard") return current === "dashboard";
  return item.href.endsWith(`/${current}`);
}

export function AppShell({
  variant,
  activeNav,
  statusText = "Cloud Ready",
  cta,
  children,
  hideFooter = false,
}: AppShellProps) {
  const isMarketing = variant === "marketing";

  return (
    <div className="flex min-h-screen flex-col bg-[#faf9f6] text-[#22221f] transition-colors duration-200 dark:bg-[#09090b] dark:text-neutral-100">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-[100] focus:rounded-lg focus:bg-white focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-[#22221f] focus:shadow"
      >
        Skip to content
      </a>

      <header className="sticky top-0 z-40 border-b border-[#deded7] bg-[#faf9f6]/95 backdrop-blur-md dark:border-neutral-800 dark:bg-[#09090b]/90">
        <div
          className={`mx-auto flex items-center justify-between gap-4 px-5 sm:px-8 ${
            isMarketing ? "min-h-[72px] max-w-[1280px]" : "h-16 max-w-7xl"
          }`}
        >
          <div className="flex items-center gap-4">
            <BrandMark href={variant === "dashboard" ? "/dashboard" : "/"} />

            {variant === "dashboard" && (
              <nav className="ml-2 hidden items-center gap-1 lg:flex">
                {dashboardNav.map((item) => {
                  const active = isActive(item, activeNav);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={`rounded-full px-3 py-1.5 text-xs font-medium transition-all ${
                        active
                          ? "bg-[#22221f] text-white shadow-sm dark:bg-white dark:text-black"
                          : "text-[#62625e] hover:bg-[#f3f3ee] hover:text-[#22221f] dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-white"
                      }`}
                    >
                      {item.label}
                    </Link>
                  );
                })}
              </nav>
            )}
          </div>

          {isMarketing && (
            <nav
              aria-label="Main navigation"
              className="hidden items-center gap-7 text-sm text-[#62625e] md:flex dark:text-neutral-400"
            >
              {marketingNav.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className="transition-colors hover:text-[#22221f] dark:hover:text-white"
                >
                  {item.label}
                </Link>
              ))}
            </nav>
          )}

          <div className="flex items-center gap-3">
            {variant === "dashboard" && (
              <div className="hidden items-center gap-2 rounded-full border border-emerald-500/20 bg-emerald-50/80 px-3 py-1 text-xs font-medium text-emerald-700 sm:flex dark:border-emerald-500/30 dark:bg-emerald-950/40 dark:text-emerald-400">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                {statusText}
              </div>
            )}

            {isMarketing && cta && (
              <Link
                href={cta.href}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#22221f] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[#3c3c36] dark:bg-white dark:text-neutral-950 dark:hover:bg-neutral-200"
              >
                {cta.label}
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            )}

            <ThemeToggle />
          </div>
        </div>

        {variant === "dashboard" && (
          <div className="flex gap-1 overflow-x-auto border-t border-neutral-200/70 px-4 py-2 lg:hidden dark:border-neutral-800">
            {dashboardNav.map((item) => {
              const active = isActive(item, activeNav);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium ${
                    active
                      ? "bg-[#22221f] text-white dark:bg-white dark:text-black"
                      : "text-neutral-600 dark:text-neutral-400"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </div>
        )}
      </header>

      <main id="main" className="flex-1">
        {children}
      </main>

      {!hideFooter && (
        <footer className="border-t border-[#deded7] bg-[#faf9f6] py-8 dark:border-neutral-800 dark:bg-[#09090b]">
          <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-6 sm:flex-row sm:px-8">
            <div className="flex items-center gap-3 text-xs text-neutral-500 dark:text-neutral-400">
              <span className="font-semibold text-neutral-800 dark:text-neutral-200">
                Charan Social Studio
              </span>
              <span>·</span>
              <span>Official Meta API · Neon Postgres · GitHub Actions</span>
            </div>
            <div className="flex items-center gap-4 text-xs text-neutral-500 dark:text-neutral-400">
              <Link href="/privacy" className="hover:text-neutral-900 dark:hover:text-white">
                Privacy
              </Link>
              <Link href="/terms" className="hover:text-neutral-900 dark:hover:text-white">
                Terms
              </Link>
              <Link href="/data-deletion" className="hover:text-neutral-900 dark:hover:text-white">
                Data Deletion
              </Link>
              <SocialLinks />
            </div>
          </div>
        </footer>
      )}
    </div>
  );
}
