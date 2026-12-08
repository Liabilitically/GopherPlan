import Link from "next/link";

export function PortalFooter() {
  return (
    <footer className="mt-auto border-t border-zinc-200 bg-white py-6 px-5 text-xs text-zinc-500">
      <div className="mx-auto flex max-w-[84rem] flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1 max-w-[68ch]">
          <p className="font-semibold text-zinc-900">
            Gradpath — Independent Collegiate Academic Planning Tool
          </p>
          <p>
            Not affiliated with or endorsed by the University of Minnesota. Official degree clearance
            remains governed by your college advising office and official APAS audit. Grade
            distributions from GopherGrades are historical indicators, not guarantees.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <Link href="/requirements" className="underline hover:text-[#7a0019]">
            Catalog Rules
          </Link>
          <Link href="/settings" className="underline hover:text-[#7a0019]">
            Privacy &amp; Data Deletion
          </Link>
        </div>
      </div>
    </footer>
  );
}
