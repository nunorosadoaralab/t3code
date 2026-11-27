import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts";

import {
  hasUnseenCompletion,
  resolveSidebarFolderDot,
  resolveSidebarRowStatus,
} from "../Sidebar.logic";

type LaunchedThread = Pick<EnvironmentThreadShell, "environmentId" | "id" | "launchedByThreadId">;

export interface SidebarOrchestratorGroup<T> {
  readonly launcher: T;
  readonly children: readonly T[];
}

const keyOf = (environmentId: EnvironmentId, id: ThreadId) =>
  scopedThreadKey(scopeThreadRef(environmentId, id));

/**
 * Active threads grouped under the listed thread that launched them, one level deep:
 * a grandchild joins its root's group, and its parent counts it in `launchedCountByKey`.
 * A thread whose launcher is not listed, or whose launchers loop, stays out of every group.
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

  const groups = [...groupByRoot.values()];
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
    const status = resolveSidebarRowStatus(child);
    if (status === "input" || status === "approval" || status === "request" || status === "limited")
      summary.attention += 1;
    else if (status === "failed") summary.failed += 1;
    else if (status === "working" || status === "preparing") summary.working += 1;
    else if (status === "ready" && hasUnseenCompletion(child)) summary.done += 1;
    else summary.idle += 1;
  }
  return summary;
}
