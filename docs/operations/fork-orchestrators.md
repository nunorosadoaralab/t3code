# Orchestrators fork

An unofficial fork of the T3 Code source code. It is not affiliated with, endorsed by or maintained by T3 Tools, Inc. No builds are published here: build it yourself from this branch.

In the boring sidebar, a thread that launched others with `t3_thread_launch` becomes a folder in an **Orchestrators** group above the project folders. Its active children leave their project folders, show their project icon, and a summary row (`need you · working · done · failed · idle`) stays visible while the folder is closed. Upstream discussion: [#31157](https://github.com/pingdotgg/t3code/discussions/31157).

How it works: the server stores `launchedByThreadId` on a thread when it is created, from the first message's `senderThreadId`. Shells carry it to the client, and `apps/web/src/components/sidebar/orchestratorGroups.ts` groups the active threads before the project folders are built.

## Branches

- `main` mirrors upstream and is never changed here. Keep it current with GitHub's **Sync fork**.
- `orchestrators-vX.Y.Z` holds the fork's commits on top of the upstream stable tag `vX.Y.Z`. The newest one is the default branch. Older ones stay as they are, so nothing is force-pushed.
- Changes to the fork go as pull requests into the newest `orchestrators-vX.Y.Z`. Keep them small: every commit is carried to each new release by hand.

## Build

```bash
# with GITHUB_REPOSITORY and T3CODE_DESKTOP_UPDATE_REPOSITORY unset
export PATH="$HOME/.local/share/vite-plus/bin:$HOME/.local/share/vite-plus/fallback-bin:$PATH"  # Node 26 via Vite+
vp i
# the tag's package.json files keep the previous version; releases set it at build time
T3CODE_DESKTOP_VERSION=<tag version> T3CODE_DESKTOP_OUTPUT_DIR=<dir> pnpm dist:desktop:linux
```

Prerequisites: Rust from rustup (`~/.cargo/bin` first in `PATH`; Ubuntu's rustc is too old) and the libsecret headers. Without sudo, unpack them locally: `apt-get download libsecret-1-dev` and `dpkg-deb -x` it into a folder. In its `libsecret-1.pc`, set `prefix` to that folder's `usr` and drop the `Requires.private` line. Point `libsecret-1.so` at `/usr/lib/x86_64-linux-gnu/libsecret-1.so.0`, then export `PKG_CONFIG_PATH` to its `pkgconfig` folder.

With no repository configured, the build has no update feed (`publish = null`), so the AppImage cannot update itself. Check: `<AppImage> --appimage-extract resources/app-update.yml` extracts nothing.

## Install

Launch the AppImage with `env T3CODE_DISABLE_AUTO_UPDATE=1 <AppImage> %U` in its `.desktop` file, as a second guard against updates.

The fork and the official app share the data folder `$T3CODE_HOME/userdata` (default `~/.t3/userdata`) and the Electron profile `~/.config/t3code-v2`, so **only one runs at a time**. If the server runs as a separate service with its own `T3CODE_HOME` (for example `t3code.service` with a drop-in), that service's folder holds the threads, and the desktop app is only a client: back up and backfill that folder, not `~/.t3`. Prefer using the fork alone. Running both brings two traps:

- The official app drops `launchedByThreadId` from every thread it saves (a visit, a rename, a settle), so those threads leave their Orchestrators folder.
- The official app updates itself. If it updates and is opened, it may migrate the database, and then the older fork can no longer open it. When a new release comes out, rebuild the fork on it **before** opening the updated official app.

## Switch from the official app

1. Quit the official app, and stop the server service if there is one (`systemctl --user stop t3code.service`). Agents running in it stop.
2. **Every time**, back up, then fill in launchers the fork could not record: threads launched before the fork, or while the official app ran, or rewritten by it. The script is safe to rerun:
   ```bash
   home=${T3CODE_HOME:-$HOME/.t3}
   mkdir -p "$home/backup-orchestrators" && cp "$home"/userdata/statev2.sqlite* "$home/backup-orchestrators/"
   node scripts/fork/backfill-launched-by.ts "$home/userdata/statev2.sqlite"           # dry run
   node scripts/fork/backfill-launched-by.ts "$home/userdata/statev2.sqlite" --apply
   ```
3. Start the server service again (it runs the build `artifacts/current` points to), then open the fork. The first start after an upgrade runs database migrations and answers 503 until they finish.

To roll back, quit the fork and open the official app. The fork is built on the official app's own tag, so the database migrations are the same.

## Bring in a new release

```bash
# once per clone: git remote add upstream https://github.com/pingdotgg/t3code.git
git fetch upstream --tags
git switch -c orchestrators-vX.Y.Z vX.Y.Z
git cherry-pick <previous tag>..origin/orchestrators-v<previous version>
# Catalog conflicts (apps/web/src/i18n/translations/*.json): take upstream's file and re-add the
# fork's 5 keys ("Orchestrators", "{count} need you", "Threads launched by {title}:", "Launched {count} thread(s)",
# "{count} orchestrator(s)");
# `vp run i18n:check` must pass. Avoid `vp run i18n:generate`: it rewrites thousands of lines.
vp i
vp test run packages/contracts/src/orchestrationV2.test.ts \
  apps/server/src/orchestration-v2/ThreadForkService.test.ts \
  apps/server/src/orchestration-v2/ThreadLaunchService.test.ts \
  apps/server/src/orchestration-v2/ProjectionStore.test.ts \
  apps/web/src/components/sidebar/orchestratorGroups.test.ts \
  apps/web/src/components/Sidebar.browser.test.tsx
vp run typecheck
git push origin orchestrators-vX.Y.Z
```

Then make it the default branch on GitHub, build and install as above.
