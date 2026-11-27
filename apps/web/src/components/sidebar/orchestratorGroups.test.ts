import { EnvironmentId, ProjectId, ProviderInstanceId, ThreadId } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { makeThreadFixture } from "../../test-fixtures";
import { groupSidebarThreadsByLauncher, summarizeOrchestratorChildren } from "./orchestratorGroups";

const local = EnvironmentId.make("local");

function thread(id: string, launchedBy?: string, environmentId = local, createdAt?: string) {
  return makeThreadFixture({
    environmentId,
    id: ThreadId.make(id),
    projectId: ProjectId.make(launchedBy === undefined ? "phc-code" : "zoho"),
    title: id,
    ...(launchedBy === undefined ? {} : { launchedByThreadId: ThreadId.make(launchedBy) }),
    ...(createdAt === undefined ? {} : { createdAt }),
  });
}

const at = (minute: number) => `2026-11-27T10:${String(minute).padStart(2, "0")}:00.000Z`;

const key = (value: { readonly environmentId: string; readonly id: string }) =>
  `${value.environmentId}:${value.id}`;

describe("groupSidebarThreadsByLauncher", () => {
  it("groups a child from another project under its launcher", () => {
    const launcher = thread("launcher");
    const child = thread("child", "launcher");
    const other = thread("other");
    const result = groupSidebarThreadsByLauncher(
      [launcher, child, other],
      [launcher, child, other],
    );
    expect(result.groups).toEqual([{ launcher, children: [child] }]);
    expect([...result.groupedKeys].toSorted()).toEqual([key(child), key(launcher)].toSorted());
  });

  it("leaves a child whose launcher is not listed", () => {
    const child = thread("child", "gone");
    const result = groupSidebarThreadsByLauncher([child], [child]);
    expect(result.groups).toEqual([]);
    expect(result.groupedKeys.size).toBe(0);
  });

  it("flattens a grandchild into the root group and counts it on its parent", () => {
    const root = thread("root");
    const middle = thread("middle", "root");
    const leaf = thread("leaf", "middle");
    const result = groupSidebarThreadsByLauncher([root, middle, leaf], [root, middle, leaf]);
    expect(result.groups).toEqual([{ launcher: root, children: [middle, leaf] }]);
    expect(result.launchedCountByKey.get(key(middle))).toBe(1);
    expect(result.launchedCountByKey.has(key(root))).toBe(false);
  });

  it("keeps a settled launcher's group while a child is active", () => {
    const launcher = thread("launcher");
    const child = thread("child", "launcher");
    const result = groupSidebarThreadsByLauncher([launcher, child], [child]);
    expect(result.groups).toEqual([{ launcher, children: [child] }]);
    expect(result.groupedKeys.has(key(launcher))).toBe(true);
  });

  it("forms no group when every child is settled", () => {
    const launcher = thread("launcher");
    const child = thread("child", "launcher");
    const result = groupSidebarThreadsByLauncher([launcher, child], [launcher]);
    expect(result.groups).toEqual([]);
    expect(result.groupedKeys.size).toBe(0);
  });

  it("does not group across environments", () => {
    const launcher = thread("launcher");
    const child = thread("child", "launcher", EnvironmentId.make("remote"));
    const result = groupSidebarThreadsByLauncher([launcher, child], [launcher, child]);
    expect(result.groups).toEqual([]);
  });

  it("leaves threads in a launcher cycle ungrouped", () => {
    const a = thread("a", "b");
    const b = thread("b", "a");
    const c = thread("c", "a");
    const result = groupSidebarThreadsByLauncher([a, b, c], [a, b, c]);
    expect(result.groups).toEqual([]);
    expect(result.groupedKeys.size).toBe(0);
  });

  // regression: groups followed their most recently messaged child and jumped under the pointer
  it("orders groups newest launcher first and children by launch, each after its parent", () => {
    const older = thread("older", undefined, local, at(1));
    const newer = thread("newer", undefined, local, at(2));
    const first = thread("first", "older", local, at(3));
    const second = thread("second", "older", local, at(4));
    const nested = thread("nested", "first", local, at(5));
    const newerChild = thread("newer-child", "newer", local, at(6));
    const active = [second, newerChild, nested, first, older, newer];
    const result = groupSidebarThreadsByLauncher(active, active);
    expect(result.groups.map((group) => group.launcher.id)).toEqual(["newer", "older"]);
    expect(result.groups[1]!.children.map((child) => child.id)).toEqual([
      "first",
      "nested",
      "second",
    ]);
  });
});

describe("summarizeOrchestratorChildren", () => {
  it("counts children the way folder dots read them", () => {
    const latestRun = {
      runId: "turn-1" as never,
      status: "completed" as const,
      assistantMessageId: null,
      requestedAt: "2026-03-09T10:00:00.000Z",
      startedAt: "2026-03-09T10:00:00.000Z",
      completedAt: "2026-03-09T10:05:00.000Z",
    };
    const runtime = {
      status: "running" as const,
      activeRunId: null,
      providerInstanceId: ProviderInstanceId.make("codex"),
      providerName: "Codex",
      lastError: null,
      updatedAt: "2026-03-09T10:00:00.000Z",
    };
    const seen = {
      hasActionableProposedPlan: false,
      hasPendingApprovals: false,
      hasPendingUserInput: false,
      interactionMode: "default" as const,
      latestRun,
      lastVisitedAt: "2026-03-09T10:06:00.000Z",
      runtime: null,
    };
    expect(
      summarizeOrchestratorChildren([
        { ...seen, hasPendingUserInput: true },
        { ...seen, runtime },
        {
          ...seen,
          runtime: { ...runtime, status: "failed" as const },
          latestRun: { ...latestRun, status: "failed" as const },
          lastVisitedAt: "2026-03-09T10:04:00.000Z",
        },
        { ...seen, lastVisitedAt: "2026-03-09T10:04:00.000Z" },
        seen,
      ]),
    ).toEqual({ attention: 1, working: 1, failed: 1, done: 1, idle: 1 });
    // A child mid-turn but waiting on threads it launched is still working.
    expect(
      summarizeOrchestratorChildren([{ ...seen, runtime, blockedOnThreadWait: true }]),
    ).toEqual({ attention: 0, working: 1, failed: 0, done: 0, idle: 0 });
  });
});
