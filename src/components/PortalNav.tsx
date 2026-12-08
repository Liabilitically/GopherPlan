"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { Menu, BookOpenCheck, Upload } from "lucide-react";

const NAV_ITEMS = [
  { href: "/dashboard", label: "Overview" },
  { href: "/requirements", label: "Degree Requirements" },
  { href: "/courses", label: "My Courses" },
  { href: "/plan", label: "Graduation Plan" },
  { href: "/settings", label: "Account Settings" },
];

export function PortalNav({ userEmail }: { userEmail?: string | null }) {
  const pathname = usePathname();
  const headerRef = useRef<HTMLElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    // Conditionally load Popover polyfill only where missing
    if (!Object.hasOwn(HTMLElement.prototype, "popover")) {
      // Graceful degradation if native popover is missing
      menuRef.current?.removeAttribute("popover");
    }

    const header = headerRef.current;
    const inner = innerRef.current;
    const menu = menuRef.current;
    if (!header || !inner || !menu) return;

    let prevWidth = 0;

    const measure = () => {
      const wasWide = header.classList.contains("is-wide");
      const currentWidth = header.clientWidth;
      if (!wasWide && currentWidth <= prevWidth && prevWidth !== 0) {
        return;
      }
      prevWidth = currentWidth;

      let wasOpen = false;
      try {
        wasOpen = menu.hasAttribute("popover") && menu.matches(":popover-open");
      } catch {
        wasOpen = false;
      }

      header.classList.add("is-measuring", "is-wide");
      menu.removeAttribute("popover");

      const fits = inner.scrollWidth <= inner.clientWidth;

      if (!fits) {
        header.classList.remove("is-wide");
        menu.setAttribute("popover", "auto");
        if (wasOpen) {
          try {
            (menu as HTMLElement & { showPopover?: () => void }).showPopover?.();
          } catch {
            // Ignore if top-layer unavailable
          }
        }
      }

      requestAnimationFrame(() => {
        header.classList.remove("is-measuring");
      });
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(header);
    ro.observe(menu);

    return () => {
      ro.disconnect();
    };
  }, [pathname]);

  const closeMenuIfPopover = () => {
    const menu = menuRef.current as (HTMLUListElement & { hidePopover?: () => void }) | null;
    if (!menu || !menu.hasAttribute("popover")) return;
    try {
      if (menu.matches(":popover-open")) {
        menu.hidePopover?.();
      }
    } catch {
      // No-op
    }
  };

  return (
    <header ref={headerRef} className="site-header">
      <div ref={innerRef} className="header-inner">
        <div className="flex items-center gap-3">
          <Link
            href="/dashboard"
            className="flex items-center gap-2 text-[#7a0019] no-underline hover:opacity-90"
          >
            <span className="flex size-8 items-center justify-center rounded-lg bg-[#7a0019]/10 text-[#7a0019]">
              <BookOpenCheck className="h-4.5 w-4.5 shrink-0" aria-hidden="true" />
            </span>
            <span className="font-editorial text-xl font-semibold tracking-tight text-zinc-950">
              Gradpath
            </span>
          </Link>
          <span className="hidden sm:inline-block border-s border-zinc-200 ps-3 text-xs font-medium text-zinc-500">
            Academic Degree Planner
          </span>
        </div>

        <nav className="site-nav flex items-center gap-2" aria-label="Primary">
          <button
            className="menu-button"
            type="button"
            popoverTarget="site-menu"
            popoverTargetAction="toggle"
            aria-controls="site-menu"
          >
            <Menu className="h-4 w-4" aria-hidden="true" />
            <span>Menu</span>
          </button>

          <ul id="site-menu" ref={menuRef} className="site-menu" {...({ popover: "auto" } as Record<string, string>)}>
            {NAV_ITEMS.map((item) => {
              const isCurrent =
                pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className="site-nav-link"
                    aria-current={isCurrent ? "page" : undefined}
                    onClick={closeMenuIfPopover}
                  >
                    {item.label}
                  </Link>
                </li>
              );
            })}
            <li>
              <Link
                href="/upload"
                className="site-nav-link site-nav-cta"
                aria-current={pathname === "/upload" ? "page" : undefined}
                onClick={closeMenuIfPopover}
              >
                <Upload className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>APAS Upload</span>
              </Link>
            </li>
          </ul>

          {userEmail ? (
            <span
              className="hidden lg:inline-block border-s border-zinc-200 ps-3 text-xs font-medium text-zinc-500 max-w-[14rem] truncate"
              title={userEmail}
            >
              {userEmail}
            </span>
          ) : null}
        </nav>
      </div>
    </header>
  );
}
