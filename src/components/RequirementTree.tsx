"use client";

import { useState } from "react";
import { ChevronDown, ChevronRight, ExternalLink, Lock } from "lucide-react";
import { StatusBadge } from "@/components/StatusBadge";
import type { EvaluatedRequirementNode } from "@/lib/degree-engine/evaluator";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { InfoTip } from "@/components/ui/info-tip";

function nodeHasPlannedItems(node: EvaluatedRequirementNode): boolean {
  if (node.satisfiedBy.some((i) => i.status === "planned")) return true;
  return Boolean(node.children?.some((c) => nodeHasPlannedItems(c)));
}

function nodeHasApasInProgressItems(node: EvaluatedRequirementNode): boolean {
  if (node.satisfiedBy.some((i) => i.status === "in_progress")) return true;
  return Boolean(node.children?.some((c) => nodeHasApasInProgressItems(c)));
}

export function RequirementTree({ categories }: { categories: EvaluatedRequirementNode[] }) {
  const [openIds, setOpenIds] = useState<Set<string>>(
    () =>
      new Set(
        categories
          .filter((c) => c.status !== "complete")
          .map((c) => c.id),
      ),
  );

  const allExpanded = categories.every((c) => openIds.has(c.id));

  const toggleAll = () => {
    if (allExpanded) {
      setOpenIds(new Set());
    } else {
      setOpenIds(new Set(categories.map((c) => c.id)));
    }
  };

  const toggleOne = (id: string) => {
    setOpenIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-zinc-600">
          Expand any category below to inspect applied coursework, remaining credits, and eligible options.
        </p>
        <Button
          variant="outline"
          size="sm"
          onClick={toggleAll}
          aria-expanded={allExpanded}
          className="shrink-0"
        >
          {allExpanded ? "Collapse All" : "Expand All"}
        </Button>
      </div>

      <div className="space-y-3">
        {categories.map((cat) => {
          const isOpen = openIds.has(cat.id);
          const panelId = `req-panel-${cat.id}`;
          const catHasPlanned = nodeHasPlannedItems(cat);
          const catHasApasIp = nodeHasApasInProgressItems(cat);
          const catBadgeStatus =
            cat.status === "in_progress" && catHasPlanned && !catHasApasIp
              ? "locked"
              : cat.status;
          const catBadgeLabel =
            cat.status === "in_progress" && catHasPlanned
              ? catHasApasIp
                ? "In Progress / Locked"
                : "Locked in Plan"
              : undefined;

          return (
            <Card key={cat.id} className="overflow-hidden">
              <h2 className="m-0">
                <button
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={panelId}
                  onClick={() => toggleOne(cat.id)}
                  className="flex w-full items-center justify-between gap-3 bg-zinc-50/80 px-5 py-4 text-start transition-colors hover:bg-zinc-100/80"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    {isOpen ? (
                      <ChevronDown className="h-4 w-4 shrink-0 text-[#7a0019]" aria-hidden="true" />
                    ) : (
                      <ChevronRight className="h-4 w-4 shrink-0 text-[#7a0019]" aria-hidden="true" />
                    )}
                    <span className="font-editorial text-lg font-semibold text-zinc-950">
                      {cat.title}
                    </span>
                  </span>

                  <span className="flex items-center gap-3 shrink-0">
                    {cat.requiredCredits != null ? (
                      <span className="hidden sm:inline font-code text-xs text-zinc-600">
                        {cat.earnedCredits} + {cat.inProgressCredits}{" "}
                        {catHasPlanned ? "IP/Locked" : "IP"} / {cat.requiredCredits} cr
                      </span>
                    ) : null}
                    <StatusBadge status={catBadgeStatus} customLabel={catBadgeLabel} />
                  </span>
                </button>
              </h2>

              <div id={panelId} hidden={!isOpen} className="border-t border-zinc-200 p-5 space-y-4">
                {cat.children && cat.children.length > 0 ? (
                  <div className="divide-y divide-zinc-200/70">
                    {cat.children.map((sub) => {
                      const subHasPlanned = nodeHasPlannedItems(sub);
                      const subHasApasIp = nodeHasApasInProgressItems(sub);
                      const subBadgeStatus =
                        sub.status === "in_progress" && subHasPlanned && !subHasApasIp
                          ? "locked"
                          : sub.status;
                      const subBadgeLabel =
                        sub.status === "in_progress" && subHasPlanned
                          ? subHasApasIp
                            ? "In Progress / Locked"
                            : "Covered / Locked"
                          : undefined;
                      const hasSubDetails =
                        sub.notes.length > 0 ||
                        (sub.status !== "complete" && sub.eligibleOptions.length > 0);

                      return (
                        <div key={sub.id} className="py-3.5 first:pt-0 last:pb-0 space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5">
                              <h3 className="text-sm font-semibold text-zinc-950">{sub.title}</h3>
                              {hasSubDetails ? (
                                <InfoTip label={`Details and options for ${sub.title}`} title={sub.title}>
                                  {sub.status !== "complete" && sub.eligibleOptions.length > 0 ? (
                                    <p>
                                      <strong className="text-zinc-900">Approved options: </strong>
                                      <span className="font-code">
                                        {sub.eligibleOptions.slice(0, 14).join(", ")}
                                        {sub.eligibleOptions.length > 14
                                          ? `, +${sub.eligibleOptions.length - 14} more`
                                          : ""}
                                      </span>
                                    </p>
                                  ) : null}
                                  {sub.notes.length > 0 ? (
                                    <p>{sub.notes.join(" ")}</p>
                                  ) : null}
                                </InfoTip>
                              ) : null}
                            </div>
                            <div className="flex items-center gap-2.5">
                              {sub.requiredCredits != null ? (
                                <span className="font-code text-xs text-zinc-500">
                                  {sub.earnedCredits} + {sub.inProgressCredits}{" "}
                                  {subHasPlanned ? "IP/Locked" : "IP"} / {sub.requiredCredits} cr
                                </span>
                              ) : sub.requiredCount != null ? (
                                <span className="font-code text-xs text-zinc-500">
                                  {sub.earnedCount} + {sub.inProgressCount}{" "}
                                  {subHasPlanned ? "IP/Locked" : "IP"} / {sub.requiredCount} courses
                                </span>
                              ) : null}
                              <StatusBadge status={subBadgeStatus} customLabel={subBadgeLabel} />
                            </div>
                          </div>

                          {sub.satisfiedBy.length > 0 ? (
                            <div className="flex flex-wrap gap-2">
                              {sub.satisfiedBy.map((item) => (
                                <span
                                  key={`${sub.id}-${item.course_code}`}
                                  className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs ${
                                    item.status === "completed"
                                      ? "border-[#8cb369]/70 bg-[#8cb369]/18 text-[#354e1d]"
                                      : item.status === "planned"
                                        ? "border-[#d4be4c] bg-[#f4e285]/38 text-[#594908]"
                                        : "border-[#5b8e7d]/60 bg-[#5b8e7d]/15 text-[#24473c]"
                                  }`}
                                >
                                  {item.status === "planned" ? (
                                    <Lock className="h-3 w-3 shrink-0 text-[#594908]" aria-hidden="true" />
                                  ) : null}
                                  <strong className="font-code">{item.course_code}</strong>
                                  <span>
                                    (
                                    {item.rawCredits && item.rawCredits > item.credits
                                      ? `${item.credits} of ${item.rawCredits} cr`
                                      : `${item.credits} cr`}
                                    )
                                  </span>
                                  {item.status === "planned" ? (
                                    <span className="font-code font-semibold">
                                      LOCKED{item.term ? ` · ${item.term}` : ""}
                                    </span>
                                  ) : item.grade ? (
                                    <span className="font-code font-semibold">{item.grade}</span>
                                  ) : (
                                    <span className="uppercase font-code">IP</span>
                                  )}
                                </span>
                              ))}
                            </div>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                ) : null}

                <div className="border-t border-zinc-100 pt-3 flex items-center justify-between gap-2">
                  <div>
                    {cat.notes.length > 0 ? (
                      <div className="flex items-center gap-1 text-xs text-zinc-500">
                        <span>Rule notes</span>
                        <InfoTip label={`Rule notes for ${cat.title}`} title={`${cat.title} Notes`}>
                          <ul className="space-y-1 list-disc ps-4">
                            {cat.notes.map((n, i) => (
                              <li key={i}>{n}</li>
                            ))}
                          </ul>
                        </InfoTip>
                      </div>
                    ) : null}
                  </div>
                  <a
                    href={cat.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#7a0019] hover:underline"
                  >
                    <span>Official Catalog Source</span>
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                </div>
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
