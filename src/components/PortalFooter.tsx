import Link from "next/link";

export function PortalFooter() {
  return (
    <footer className="mt-auto bg-transparent px-5 pb-7 pt-6 text-xs text-zinc-500">
      <div className="mx-auto flex max-w-[84rem] flex-col gap-2 border-t border-zinc-200/70 pt-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-0.5">
          <p>
            GopherPlan uses UMN Twin Cities catalog rules with historical{" "}
            <a
              href="https://umn.lol"
              target="_blank"
              rel="noreferrer"
              className="underline hover:text-[#6d001f]"
            >
              GopherGrades
            </a>{" "}
            data (Summer 2017 to Summer 2026). Official degree clearance remains governed by APAS.
          </p>
          <p>Not affiliated with the University of Minnesota</p>
        </div>
        <div className="shrink-0">
          <Link href="/privacy" className="underline hover:text-[#6d001f]">
            Privacy Policy
          </Link>
        </div>
      </div>
    </footer>
  );
}
