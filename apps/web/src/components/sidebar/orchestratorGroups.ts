import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts";

import {
  hasUnseenCompletion,
  resolveThreadListRowStatus,
} from "@t3tools/client-runtime/state/thread-status";

import { resolveSidebarFolderDot } from "../Sidebar.logic";

type LaunchedThread = Pick<
  EnvironmentThreadShell,
  "environmentId" | "id" | "launchedByThreadId" | "createdAt"
>;

export interface SidebarOrchestratorGroup<T> {
  readonly launcher: T;
  readonly children: readonly T[];
}

const keyOf = (environmentId: EnvironmentId, id: ThreadId) =>
  scopedThreadKey(scopeThreadRef(environmentId, id));

/**
 * Active threads under their listed root launcher, one level deep; a parent counts its own
 * in `launchedCountByKey`. Unlisted or looping launchers group nothing. Launch order keeps
 * rows still: newest launcher first, children oldest first, each after its launcher.
 */
export function groupSidebarThreadsByLauncher<T extends LaunchedThread>(
  listed: readonly T[],
  active: readonly T[],
): {
  readonly groups: SidebarOrchestratorGroup<T>[];
  readonly groupedKeys: ReadonlySet<string>;
  readonly launchedCountByKey: ReadonlyMap<string, number>;
} {
  const listedByKey = new Map(
    listed.map((thread) => [keyOf(thread.environmentId, thread.id), thread]),
  );
  const launcherOf = (thread: T) =>
    thread.launchedByThreadId == null
      ? undefined
      : listedByKey.get(keyOf(thread.environmentId, thread.launchedByThreadId));
  const rootOf = (thread: T): T | undefined => {
    const seen = new Set([keyOf(thread.environmentId, thread.id)]);
    let root: T | undefined;
    for (let next = launcherOf(thread); next !== undefined; next = launcherOf(next)) {
      const nextKey = keyOf(next.environmentId, next.id);
      // Launches cannot form a cycle; if stored data does, no group is safer than a wrong one.
      if (seen.has(nextKey)) return undefined;
      seen.add(nextKey);
      root = next;
    }
    return root;
  };

  const groupByRoot = new Map<string, { launcher: T; children: T[] }>();
  const launchedCountByKey = new Map<string, number>();
  for (const thread of active) {
    const root = rootOf(thread);
    if (root === undefined) continue;
    const rootKey = keyOf(root.environmentId, root.id);
    if (rootKey === keyOf(thread.environmentId, thread.id)) continue;
    let group = groupByRoot.get(rootKey);
    if (group === undefined) {
      group = { launcher: root, children: [] };
      groupByRoot.set(rootKey, group);
    }
    group.children.push(thread);
    const parent = launcherOf(thread);
    if (parent !== undefined && parent !== root) {
      const parentKey = keyOf(parent.environmentId, parent.id);
      launchedCountByKey.set(parentKey, (launchedCountByKey.get(parentKey) ?? 0) + 1);
    }
  }

  const byLaunch = (left: T, right: T) => left.createdAt.localeCompare(right.createdAt);
  const groups = [...groupByRoot.values()]
    .map((group) => ({ launcher: group.launcher, children: inLaunchOrder(group) }))
    .toSorted((left, right) => byLaunch(right.launcher, left.launcher));
  function inLaunchOrder(group: { launcher: T; children: T[] }): T[] {
    const rootKey = keyOf(group.launcher.environmentId, group.launcher.id);
    const shownKeys = new Set(group.children.map((child) => keyOf(child.environmentId, child.id)));
    // A child sits under its nearest shown ancestor; settled ones in between are skipped.
    const shownParentKey = (child: T) => {
      for (let next = launcherOf(child); next !== undefined; next = launcherOf(next)) {
        const nextKey = keyOf(next.environmentId, next.id);
        if (nextKey === rootKey || shownKeys.has(nextKey)) return nextKey;
      }
      return rootKey;
    };
    const childrenOf = new Map<string, T[]>();
    for (const child of group.children.toSorted(byLaunch)) {
      const parentKey = shownParentKey(child);
      childrenOf.set(parentKey, [...(childrenOf.get(parentKey) ?? []), child]);
    }
    const ordered: T[] = [];
    const visit = (key: string) => {
      for (const child of childrenOf.get(key) ?? []) {
        ordered.push(child);
        visit(keyOf(child.environmentId, child.id));
      }
    };
    visit(rootKey);
    return ordered;
  }
  const groupedKeys = new Set<string>();
  for (const group of groups) {
    groupedKeys.add(keyOf(group.launcher.environmentId, group.launcher.id));
    for (const child of group.children) groupedKeys.add(keyOf(child.environmentId, child.id));
  }
  return { groups, groupedKeys, launchedCountByKey };
}

type ChildStatusInput = Parameters<typeof resolveSidebarFolderDot>[0][number];

/** Counts an orchestrator's children in the buckets a closed folder's dot reads. */
export function summarizeOrchestratorChildren(children: ReadonlyArray<ChildStatusInput>): {
  attention: number;
  working: number;
  done: number;
  failed: number;
  idle: number;
} {
  const summary = { attention: 0, working: 0, done: 0, failed: 0, idle: 0 };
  for (const child of children) {
    const status = resolveThreadListRowStatus(child);
    if (status === "input" || status === "approval" || status === "request" || status === "limited")
      summary.attention += 1;
    else if (status === "failed") summary.failed += 1;
    else if (
      status === "working" ||
      status === "preparing" ||
      // Waiting on threads it launched is still this turn.
      (status === "waiting" && child.runtime?.status === "running")
    )
      summary.working += 1;
    else if (status === "ready" && hasUnseenCompletion(child)) summary.done += 1;
    else summary.idle += 1;
  }
  return summary;
}
