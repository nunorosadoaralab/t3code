// oxlint-disable effecttsgo/node-builtin-import, effecttsgo/global-console -- A one-off maintenance script run by hand with node.
// Orchestrators fork: fills launchedByThreadId on threads launched before the fork,
// from their first message's sender. Dry run by default; --apply only with the app closed.
// It writes the projection only, so a projection rebuild would drop these values again.
import * as NodeFS from "node:fs";
import * as NodeSqlite from "node:sqlite";

const [databasePath, flag] = process.argv.slice(2);
if (databasePath === undefined || (flag !== undefined && flag !== "--apply")) {
  console.error("usage: node scripts/fork/backfill-launched-by.ts <statev2.sqlite> [--apply]");
  process.exit(2);
}
const apply = flag === "--apply";
const walPath = `${databasePath}-wal`;
if (apply && NodeFS.existsSync(walPath) && NodeFS.statSync(walPath).size > 0) {
  console.error(`${walPath} is not empty: close T3 Code before applying.`);
  process.exit(1);
}

const db = new NodeSqlite.DatabaseSync(databasePath, { readOnly: !apply });
const candidates = db
  .prepare(
    `WITH first_messages AS (
       SELECT m.thread_id,
              json_extract(m.payload_json, '$.senderThreadId') AS sender,
              row_number() OVER (PARTITION BY m.thread_id ORDER BY m.created_at, m.message_id) AS position
       FROM orchestration_v2_projection_messages m
       WHERE m.role = 'user'
     )
     SELECT t.thread_id AS threadId, t.title AS title, f.sender AS sender,
            (SELECT s.title FROM orchestration_v2_projection_threads s WHERE s.thread_id = f.sender) AS senderTitle
     FROM orchestration_v2_projection_threads t
     JOIN first_messages f ON f.thread_id = t.thread_id AND f.position = 1
     WHERE t.deleted_at IS NULL
       AND f.sender IS NOT NULL
       AND f.sender <> t.thread_id
       AND json_extract(t.payload_json, '$.lineage.parentThreadId') IS NULL
       AND json_extract(t.payload_json, '$.workflowRun') IS NULL
       AND json_extract(t.payload_json, '$.launchedByThreadId') IS NULL`,
  )
  .all() as Array<{ threadId: string; title: string; sender: string; senderTitle: string | null }>;

for (const row of candidates) {
  console.log(`${row.title}  ←  ${row.senderTitle ?? "(launcher not found)"}  [${row.threadId}]`);
}
console.log(`${candidates.length} thread(s) ${apply ? "updated" : "to update (dry run)"}.`);

if (apply && candidates.length > 0) {
  const update = db.prepare(
    `UPDATE orchestration_v2_projection_threads
     SET payload_json = json_set(payload_json, '$.launchedByThreadId', ?)
     WHERE thread_id = ?`,
  );
  db.exec("BEGIN");
  for (const row of candidates) update.run(row.sender, row.threadId);
  db.exec("COMMIT");
}
db.close();
