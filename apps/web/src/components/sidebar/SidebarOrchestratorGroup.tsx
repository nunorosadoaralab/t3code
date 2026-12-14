import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import {
  ChevronDownIcon,
  CircleAlertIcon,
  CircleCheckIcon,
  CircleDashedIcon,
  MessageCircleQuestionIcon,
  NetworkIcon,
} from "lucide-react";
import { msg, part, plural, useGT, useMessages } from "gt-react";
import { memo } from "react";

import { cn } from "~/lib/utils";
import { useUiStateStore } from "../../uiStateStore";
import { resolveSidebarFolderDot, resolveThreadLastVisitedAt } from "../Sidebar.logic";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { summarizeOrchestratorChildren } from "./orchestratorGroups";

/** The Orchestrators group's tree row; its launcher rows name it as their parent. */
export const ORCHESTRATORS_ROW_ID = "orchestrators";

/** An orchestrator's summary row; its children name it as their parent. */
export function sidebarOrchestratorRowId(launcherKey: string) {
  return `orchestrator:${launcherKey}`;
}

const CHEVRON_CLASS_NAME = "size-3 shrink-0 text-sidebar-muted-foreground transition-transform";

const DOT_CLASS_NAME = {
  attention: "bg-warning",
  failed: "bg-error",
  unread: "bg-success",
  working: "bg-info",
} as const;

// The same words a closed project folder reads after its name.
const DOT_LABEL = {
  attention: msg({ context: "project folder status, read after its name" })`, needs you`,
  failed: msg({ context: "project folder status, read after its name" })`, failed`,
  unread: msg({ context: "project folder status, read after its name" })`, done`,
  working: msg({ context: "project folder status, read after its name" })`, working`,
} as const;

function useWithLocalVisits(threads: readonly EnvironmentThreadShell[]) {
  const localLastVisitedAtById = useUiStateStore((state) => state.threadLastVisitedAtById);
  return threads.map((thread) => ({
    ...thread,
    lastVisitedAt: resolveThreadLastVisitedAt(
      thread.lastVisitedAt,
      localLastVisitedAtById[scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id))],
    ),
  }));
}

/**
 * The boring sidebar's group of threads that launched others, above the project folders.
 * Closed, it keeps a folder's status dot, since its threads have left their folders.
 */
export const SidebarOrchestratorsHeader = memo(function SidebarOrchestratorsHeader(props: {
  collapsed: boolean;
  count: number;
  hiddenThreads: readonly EnvironmentThreadShell[];
  onToggle: () => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const hiddenThreads = useWithLocalVisits(props.hiddenThreads);
  const dot = props.collapsed ? resolveSidebarFolderDot(hiddenThreads) : null;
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
          {gt({ context: "sidebar section of threads that launched others" })`Orchestrators`}
        </span>
        {props.collapsed ? (
          <>
            <span className="sr-only">
              {", "}
              {gt`${plural(
                { count: props.count },
                {
                  one: part`${{ count: props.count }} orchestrator`,
                  other: part`${{ count: props.count }} orchestrators`,
                },
              )}`}
            </span>
            {dot ? (
              <span className={cn("size-1.5 shrink-0 rounded-full", DOT_CLASS_NAME[dot])}>
                <span className="sr-only">{m(DOT_LABEL[dot])}</span>
              </span>
            ) : null}
            <span aria-hidden className="text-xs tabular-nums text-sidebar-muted-foreground">
              {props.count}
            </span>
          </>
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
 * Opens and closes one orchestrator's children. It stays while closed, so its counts
 * still say which hidden threads need you, most urgent first, as a folder dot ranks them.
 */
export const SidebarOrchestratorSummary = memo(function SidebarOrchestratorSummary(props: {
  launcherKey: string;
  title: string;
  collapsed: boolean;
  childThreads: readonly EnvironmentThreadShell[];
  onToggle: (launcherKey: string) => void;
}) {
  const gt = useGT();
  const summary = summarizeOrchestratorChildren(useWithLocalVisits(props.childThreads));
  const parts = [
    {
      count: summary.attention,
      Icon: MessageCircleQuestionIcon,
      className: "text-warning-foreground",
      label: gt`${{ count: summary.attention }} need you`,
    },
    {
      count: summary.failed,
      Icon: CircleAlertIcon,
      className: "text-error-foreground",
      label: gt`${{ count: summary.failed }} failed`,
    },
    {
      count: summary.done,
      Icon: CircleCheckIcon,
      className: "text-success-foreground",
      label: gt`${{ count: summary.done }} done`,
    },
    {
      count: summary.working,
      Icon: CircleDashedIcon,
      className: "text-info-foreground",
      label: gt`${{ count: summary.working }} working`,
    },
    {
      count: summary.idle,
      Icon: null,
      className: "text-sidebar-muted-foreground",
      label: gt`${{ count: summary.idle }} idle`,
    },
  ].filter((part) => part.count > 0);
  return (
    <li className="list-none">
      <button
        type="button"
        data-sidebar-row={sidebarOrchestratorRowId(props.launcherKey)}
        data-sidebar-parent={props.launcherKey}
        aria-expanded={!props.collapsed}
        onClick={() => props.onToggle(props.launcherKey)}
        className="flex h-6 w-full cursor-pointer items-center gap-1.5 rounded-(--control-radius) ps-9 pe-(--sidebar-row-content-inset) text-left text-xs outline-none hover:bg-sidebar-row-hover focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <span className="sr-only">
          {gt`Threads launched by ${{ title: props.title }}:`}{" "}
          {parts.map((part) => part.label).join(", ")}
        </span>
        <span aria-hidden className="flex min-w-0 flex-1 items-center gap-2.5 overflow-hidden">
          {parts.map((part) => (
            <SharedTooltipTrigger
              key={part.className}
              label={part.label}
              render={
                <span
                  className={cn(
                    "inline-flex shrink-0 items-center gap-1 tabular-nums",
                    part.className,
                  )}
                />
              }
            >
              {part.Icon ? (
                <>
                  <part.Icon className="size-3" />
                  {part.count}
                </>
              ) : (
                part.label
              )}
            </SharedTooltipTrigger>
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
