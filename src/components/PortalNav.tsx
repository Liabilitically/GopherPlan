"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Menu, ChevronDown, Settings, LogOut, Upload, X } from "lucide-react";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";

const NAV_ITEMS = [
  { href: "/courses", label: "My Courses" },
  { href: "/plan", label: "Graduation Plan" },
  { href: "/requirements", label: "Degree Requirements" },
];

export function PortalNav({ userEmail }: { userEmail?: string | null }) {
  const pathname = usePathname();
  const router = useRouter();
  const [accountOpen, setAccountOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const accountContainerRef = useRef<HTMLDivElement>(null);
  const mobileContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (accountContainerRef.current && !accountContainerRef.current.contains(target)) {
        setAccountOpen(false);
      }
      if (mobileContainerRef.current && !mobileContainerRef.current.contains(target)) {
        setMobileOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setAccountOpen(false);
        setMobileOpen(false);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  const handleSignOut = async () => {
    setAccountOpen(false);
    setMobileOpen(false);
    const supabase = createBrowserSupabaseClient();
    if (!supabase) return;
    await supabase.auth.signOut();
    router.push("/");
    router.refresh();
  };

  return (
    <header className="sticky top-0 z-30 border-b border-zinc-200 bg-white/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-[84rem] items-center justify-between gap-4 px-5 py-3">
        <div className="flex items-center gap-6">
          <Link
            href="/plan"
            className="flex items-center gap-2.5 no-underline hover:opacity-90 shrink-0"
          >
            <Image
              src="/logo.png"
              alt="GopherPlan logo"
              width={512}
              height={512}
              priority
              className="size-8 rounded-full shrink-0 object-contain"
            />
            <span className="font-bold text-xl tracking-tight text-zinc-950">
              GopherPlan
            </span>
          </Link>

          <nav aria-label="Primary" className="hidden md:flex items-center gap-1">
            {NAV_ITEMS.map((item) => {
              const isCurrent =
                pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={isCurrent ? "page" : undefined}
                  className={`inline-flex min-h-9 items-center rounded-md px-3 py-1.5 text-sm transition-colors no-underline ${
                    isCurrent
                      ? "bg-[#6d001f]/10 font-semibold text-[#6d001f]"
                      : "font-medium text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Desktop APAS Upload Button + Account Dropdown */}
        <div className="hidden md:flex items-center gap-2.5 shrink-0">
          <Link
            href="/upload"
            aria-current={pathname === "/upload" ? "page" : undefined}
            className={`inline-flex min-h-9 items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-semibold no-underline transition-colors ${
              pathname === "/upload"
                ? "border-[#6d001f] bg-[#6d001f] text-white"
                : "border-[#6d001f]/25 bg-[#6d001f]/10 text-[#6d001f] hover:bg-[#6d001f]/15"
            }`}
          >
            <Upload className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>APAS Upload</span>
          </Link>

          <div ref={accountContainerRef} className="relative">
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={accountOpen}
              onClick={() => setAccountOpen((prev) => !prev)}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 shadow-xs transition-colors hover:bg-zinc-50 hover:text-zinc-950 cursor-pointer"
            >
              <span className="max-w-[14rem] truncate">{userEmail ?? "Account"}</span>
              <ChevronDown
                className={`h-3.5 w-3.5 text-zinc-400 transition-transform ${
                  accountOpen ? "rotate-180" : ""
                }`}
                aria-hidden="true"
              />
            </button>

            {accountOpen ? (
              <div
                role="menu"
                aria-label="Account menu"
                className="absolute end-0 top-full mt-2 w-52 rounded-xl border border-zinc-200 bg-white p-1.5 shadow-lg z-40"
              >
                <Link
                  href="/settings"
                  role="menuitem"
                  onClick={() => setAccountOpen(false)}
                  aria-current={pathname === "/settings" ? "page" : undefined}
                  className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm no-underline transition-colors ${
                    pathname === "/settings"
                      ? "bg-[#6d001f]/10 font-semibold text-[#6d001f]"
                      : "font-medium text-zinc-700 hover:bg-zinc-100 hover:text-zinc-950"
                  }`}
                >
                  <Settings className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Account Settings</span>
                </Link>

                {userEmail ? (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleSignOut}
                    className="mt-0.5 flex w-full items-center gap-2 rounded-lg px-3 py-2 text-start text-sm font-medium text-[#872429] transition-colors hover:bg-[#bc4b51]/10 cursor-pointer"
                  >
                    <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Log out</span>
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>

        {/* Mobile Icon-Only Menu Trigger + Full Nav & Account Drawer */}
        <div ref={mobileContainerRef} className="relative md:hidden shrink-0">
          <button
            type="button"
            aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
            aria-haspopup="menu"
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((prev) => !prev)}
            className="inline-flex size-9 items-center justify-center rounded-md border border-zinc-300 bg-white text-zinc-800 shadow-xs transition-colors hover:bg-zinc-50 cursor-pointer"
          >
            {mobileOpen ? (
              <X className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Menu className="h-4 w-4" aria-hidden="true" />
            )}
          </button>

          {mobileOpen ? (
            <div
              role="menu"
              aria-label="Mobile navigation menu"
              className="absolute end-0 top-full mt-2 w-60 rounded-xl border border-zinc-200 bg-white p-1.5 shadow-lg z-40"
            >
              {NAV_ITEMS.map((item) => {
                const isCurrent =
                  pathname === item.href || pathname.startsWith(`${item.href}/`);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    role="menuitem"
                    onClick={() => setMobileOpen(false)}
                    aria-current={isCurrent ? "page" : undefined}
                    className={`flex w-full items-center rounded-lg px-3 py-2 text-sm no-underline transition-colors ${
                      isCurrent
                        ? "bg-[#6d001f]/10 font-semibold text-[#6d001f]"
                        : "font-medium text-zinc-700 hover:bg-zinc-100 hover:text-zinc-950"
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}

              <Link
                href="/upload"
                role="menuitem"
                onClick={() => setMobileOpen(false)}
                aria-current={pathname === "/upload" ? "page" : undefined}
                className={`mt-1 flex w-full items-center gap-2 rounded-lg border px-3 py-2 text-sm font-semibold no-underline transition-colors ${
                  pathname === "/upload"
                    ? "border-[#6d001f] bg-[#6d001f] text-white"
                    : "border-[#6d001f]/25 bg-[#6d001f]/10 text-[#6d001f] hover:bg-[#6d001f]/15"
                }`}
              >
                <Upload className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>APAS Upload</span>
              </Link>

              <div className="my-1.5 border-t border-zinc-100" />

              {userEmail ? (
                <div className="px-3 py-1 text-[11px] font-medium text-zinc-400 truncate">
                  {userEmail}
                </div>
              ) : null}

              <Link
                href="/settings"
                role="menuitem"
                onClick={() => setMobileOpen(false)}
                aria-current={pathname === "/settings" ? "page" : undefined}
                className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm no-underline transition-colors ${
                  pathname === "/settings"
                    ? "bg-[#6d001f]/10 font-semibold text-[#6d001f]"
                    : "font-medium text-zinc-700 hover:bg-zinc-100 hover:text-zinc-950"
                }`}
              >
                <Settings className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Account Settings</span>
              </Link>

              {userEmail ? (
                <button
                  type="button"
                  role="menuitem"
                  onClick={handleSignOut}
                  className="mt-0.5 flex w-full items-center gap-2 rounded-lg px-3 py-2 text-start text-sm font-medium text-[#872429] transition-colors hover:bg-[#bc4b51]/10 cursor-pointer"
                >
                  <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Log out</span>
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    </header>
  );
}
