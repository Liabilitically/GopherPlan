import Link from "next/link";

export function PortalFooter() {
  return (
    <footer className="mt-auto border-t border-zinc-200 bg-white py-5 px-5 text-xs text-zinc-500">
      <div className="mx-auto flex max-w-[84rem] flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-0.5">
          <p>
            Gradpath uses UMN Twin Cities catalog rules with historical{" "}
            <a
              href="https://umn.lol"
              target="_blank"
              rel="noreferrer"
              className="underline hover:text-[#7a0019]"
            >
              GopherGrades
            </a>{" "}
            data (Summer 2017 to Summer 2026). Official degree clearance remains governed by APAS.
          </p>
          <p>Not affiliated with the University of Minnesota</p>
        </div>
        <div className="shrink-0">
          <Link href="/privacy" className="underline hover:text-[#7a0019]">
            Privacy Policy
          </Link>
        </div>
      </div>
    </footer>
  );
}
