"use client";

import { useState } from "react";
import { ChevronDown, ChevronRight, Lock } from "lucide-react";
import { StatusBadge } from "@/components/StatusBadge";
import type { EvaluatedRequirementNode } from "@/lib/degree-engine/evaluator";
import { Badge } from "@/components/ui/badge";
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

const DEFAULT_INLINE_OPTIONS_LIMIT = 12;

function NodeCoursesAndOptions({ node }: { node: EvaluatedRequirementNode }) {
  const [showAllOptions, setShowAllOptions] = useState(false);

  const hasChildren = Boolean(node.children && node.children.length > 0);
  const showOptions =
    !hasChildren && node.status !== "complete" && node.eligibleOptions.length > 0;
  const visibleOptions = showAllOptions
    ? node.eligibleOptions
    : node.eligibleOptions.slice(0, DEFAULT_INLINE_OPTIONS_LIMIT);
  const hiddenCount = Math.max(0, node.eligibleOptions.length - visibleOptions.length);

  if (node.satisfiedBy.length === 0 && !showOptions) return null;

  return (
    <div className="space-y-2">
      {node.satisfiedBy.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {node.satisfiedBy.map((item) => (
            <span
              key={`${node.id}-${item.course_code}`}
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

      {showOptions ? (
        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
          <span className="text-[11px] font-medium text-zinc-500 me-0.5">
            {node.satisfiedBy.length > 0 ? "Remaining options:" : "Available options:"}
          </span>
          {visibleOptions.map((code) => (
            <span
              key={`${node.id}-opt-${code}`}
              className="inline-flex items-center rounded-md border border-zinc-200 bg-zinc-50 px-2 py-0.5 font-code text-[11px] font-medium text-zinc-700"
            >
              {code}
            </span>
          ))}
          {node.eligibleOptions.length > DEFAULT_INLINE_OPTIONS_LIMIT ? (
            <button
              type="button"
              onClick={() => setShowAllOptions((prev) => !prev)}
              className="inline-flex items-center rounded-md border border-[#6d001f]/25 bg-[#6d001f]/5 px-2 py-0.5 text-[11px] font-medium text-[#6d001f] hover:bg-[#6d001f]/10 transition-colors cursor-pointer"
            >
              {showAllOptions ? "Show fewer" : `+${hiddenCount} more`}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function RequirementSubnode({
  node,
  depth = 0,
}: {
  node: EvaluatedRequirementNode;
  depth?: number;
}) {
  const subHasPlanned = nodeHasPlannedItems(node);
  const subHasApasIp = nodeHasApasInProgressItems(node);
  const subBadgeStatus =
    node.status === "in_progress" && subHasPlanned && !subHasApasIp
      ? "locked"
      : node.status;
  const subBadgeLabel =
    node.status === "in_progress" && subHasPlanned
      ? subHasApasIp
        ? "In Progress / Locked"
        : "Covered / Locked"
      : undefined;

  return (
    <div
      className={
        depth === 0
          ? "py-3.5 first:pt-0 last:pb-0 space-y-2.5"
          : "py-2.5 first:pt-1 last:pb-0 space-y-2"
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          {depth === 0 ? (
            <h3 className="text-sm font-semibold text-zinc-950">{node.title}</h3>
          ) : (
            <h4 className="text-xs sm:text-sm font-medium text-zinc-900">{node.title}</h4>
          )}
          {node.notes.length > 0 ? (
            <InfoTip label={`Notes for ${node.title}`} title={node.title}>
              <p>{node.notes.join(" ")}</p>
            </InfoTip>
          ) : null}
        </div>
        <div className="flex items-center gap-2.5">
          {node.requiredCredits != null ? (
            <span className="font-code text-xs text-zinc-500">
              {node.earnedCredits} + {node.inProgressCredits}{" "}
              {subHasPlanned ? "IP/Locked" : "IP"} / {node.requiredCredits} cr
            </span>
          ) : node.requiredCount != null ? (
            <span className="font-code text-xs text-zinc-500">
              {node.earnedCount} + {node.inProgressCount}{" "}
              {subHasPlanned ? "IP/Locked" : "IP"} / {node.requiredCount} courses
            </span>
          ) : null}
          {node.isOptional && node.satisfiedBy.length === 0 ? (
            <Badge variant="outline" className="bg-white text-zinc-600">
              Optional
            </Badge>
          ) : (
            <StatusBadge status={subBadgeStatus} customLabel={subBadgeLabel} />
          )}
        </div>
      </div>

      <NodeCoursesAndOptions node={node} />

      {node.children && node.children.length > 0 ? (
        <div className="ms-1 border-s-2 border-zinc-200/80 ps-3.5 divide-y divide-zinc-200/60">
          {node.children.map((child) => (
            <RequirementSubnode key={child.id} node={child} depth={depth + 1} />
          ))}
        </div>
      ) : null}
    </div>
  );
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
      <div className="flex justify-end">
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
          const hasChildren = Boolean(cat.children && cat.children.length > 0);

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
                      <ChevronDown className="h-4 w-4 shrink-0 text-[#6d001f]" aria-hidden="true" />
                    ) : (
                      <ChevronRight className="h-4 w-4 shrink-0 text-[#6d001f]" aria-hidden="true" />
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
                    {cat.isOptional && cat.satisfiedBy.length === 0 ? (
                      <Badge variant="outline" className="bg-white text-zinc-600">
                        Optional
                      </Badge>
                    ) : (
                      <StatusBadge status={catBadgeStatus} customLabel={catBadgeLabel} />
                    )}
                  </span>
                </button>
              </h2>

              <div id={panelId} hidden={!isOpen} className="border-t border-zinc-200 p-5 space-y-4">
                {hasChildren ? (
                  <div className="divide-y divide-zinc-200/70">
                    {cat.children!.map((sub) => (
                      <RequirementSubnode key={sub.id} node={sub} depth={0} />
                    ))}
                  </div>
                ) : (
                  <NodeCoursesAndOptions node={cat} />
                )}

                {cat.notes.length > 0 ? (
                  <div className="border-t border-zinc-100 pt-3 flex items-center gap-1 text-xs text-zinc-500">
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
            </Card>
          );
        })}
      </div>
    </div>
  );
}
