import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { ChevronDownIcon, NetworkIcon } from "lucide-react";
import { useGT } from "gt-react";
import { memo } from "react";

import { cn } from "~/lib/utils";
import { useUiStateStore } from "../../uiStateStore";
import { resolveThreadLastVisitedAt } from "../Sidebar.logic";
import { summarizeOrchestratorChildren } from "./orchestratorGroups";

/** The Orchestrators group's tree row; its launcher rows name it as their parent. */
export const ORCHESTRATORS_ROW_ID = "orchestrators";

/** An orchestrator's summary row; its children name it as their parent. */
export function sidebarOrchestratorRowId(launcherKey: string) {
  return `orchestrator:${launcherKey}`;
}

const CHEVRON_CLASS_NAME = "size-3 shrink-0 text-sidebar-muted-foreground transition-transform";

/** The boring sidebar's group of threads that launched others, above the project folders. */
export const SidebarOrchestratorsHeader = memo(function SidebarOrchestratorsHeader(props: {
  collapsed: boolean;
  count: number;
  onToggle: () => void;
}) {
  const gt = useGT();
  return (
    <li data-testid="sidebar-orchestrators" className="relative mt-2 list-none first:mt-0">
      <button
        type="button"
        data-sidebar-row={ORCHESTRATORS_ROW_ID}
        aria-expanded={!props.collapsed}
        onClick={props.onToggle}
        className="flex h-8 w-full cursor-pointer items-center gap-2.5 rounded-(--control-radius) px-(--sidebar-row-content-inset) text-left outline-none hover:bg-sidebar-row-hover focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <NetworkIcon aria-hidden className="size-4 shrink-0 text-sidebar-muted-foreground" />
        <span className="min-w-0 flex-1 truncate text-sm font-medium text-sidebar-foreground/90">
          {gt("Orchestrators", { $context: "sidebar section of threads that launched others" })}
        </span>
        {props.collapsed ? (
          <span className="text-xs tabular-nums text-sidebar-muted-foreground">{props.count}</span>
        ) : null}
        <ChevronDownIcon
          aria-hidden
          className={cn(CHEVRON_CLASS_NAME, props.collapsed && "-rotate-90")}
        />
      </button>
    </li>
  );
});

/**
 * Opens and closes one orchestrator's children. It stays while closed, so the
 * counts still say which of the hidden threads need you.
 */
export const SidebarOrchestratorSummary = memo(function SidebarOrchestratorSummary(props: {
  launcherKey: string;
  title: string;
  collapsed: boolean;
  childThreads: readonly EnvironmentThreadShell[];
  onToggle: (launcherKey: string) => void;
}) {
  const gt = useGT();
  const localLastVisitedAtById = useUiStateStore((state) => state.threadLastVisitedAtById);
  const summary = summarizeOrchestratorChildren(
    props.childThreads.map((thread) => ({
      ...thread,
      lastVisitedAt: resolveThreadLastVisitedAt(
        thread.lastVisitedAt,
        localLastVisitedAtById[scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id))],
      ),
    })),
  );
  const parts = [
    {
      count: summary.attention,
      className: "text-warning-foreground",
      label: gt("{count} need you", { count: summary.attention }),
    },
    {
      count: summary.working,
      className: "text-info-foreground",
      label: gt("{count} working", { count: summary.working }),
    },
    {
      count: summary.done,
      className: "text-success-foreground",
      label: gt("{count} done", { count: summary.done }),
    },
    {
      count: summary.failed,
      className: "text-error-foreground",
      label: gt("{count} failed", { count: summary.failed }),
    },
    {
      count: summary.idle,
      className: "text-sidebar-muted-foreground",
      label: gt("{count} idle", { count: summary.idle }),
    },
  ].filter((part) => part.count > 0);
  return (
    <li className="list-none">
      <button
        type="button"
        data-sidebar-row={sidebarOrchestratorRowId(props.launcherKey)}
        data-sidebar-parent={ORCHESTRATORS_ROW_ID}
        aria-expanded={!props.collapsed}
        onClick={() => props.onToggle(props.launcherKey)}
        className="flex h-6 w-full cursor-pointer items-center gap-1.5 rounded-(--control-radius) ps-9 pe-(--sidebar-row-content-inset) text-left text-xs outline-none hover:bg-sidebar-row-hover focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <span className="sr-only">
          {gt("Threads launched by {title}:", { title: props.title })}{" "}
        </span>
        <span className="flex min-w-0 flex-1 items-center gap-1.5 truncate">
          {parts.map((part, index) => (
            <span key={part.className} className="inline-flex items-center gap-1.5">
              {index > 0 ? (
                <span aria-hidden className="text-sidebar-muted-foreground">
                  ·
                </span>
              ) : null}
              <span className={cn("tabular-nums", part.className)}>{part.label}</span>
            </span>
          ))}
        </span>
        <ChevronDownIcon
          aria-hidden
          className={cn(CHEVRON_CLASS_NAME, props.collapsed && "-rotate-90")}
        />
      </button>
    </li>
  );
});
