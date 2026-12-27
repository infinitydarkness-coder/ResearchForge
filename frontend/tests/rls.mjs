import { PGlite } from "@electric-sql/pglite";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
test("workspace migration, concurrency, ownership and cascading deletion", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated;create schema auth;create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$select current_setting('request.jwt.claim.sub',true)::uuid$$;
grant usage on schema auth to authenticated;`);
    await db.exec(
      await readFile(
        new URL(
          "../../supabase/migrations/202612260001_workspace.sql",
          import.meta.url,
        ),
        "utf8",
      ),
    );
    await db.exec(
      await readFile(
        new URL(
          "../../supabase/migrations/202612260002_durable.sql",
          import.meta.url,
        ),
        "utf8",
      ),
    );
    await db.exec(
      "insert into rf_private.worker(digest) values(encode(sha256(convert_to('test','UTF8')),'hex'))",
    );
    const a = "11111111-1111-4111-8111-111111111111",
      b = "22222222-2222-4222-8222-222222222222";
    await db.exec(
      `insert into auth.users values ('${a}'),('${b}');set role anon;`,
    );
    await assert.rejects(
      db.query("select public.rf_read()"),
      /permission denied/,
    );
    const login = (id) =>
      db.exec(`set role authenticated;set request.jwt.claim.sub='${id}'`);
    const read = async () =>
      (await db.query("select public.rf_read() w")).rows[0].w;
    const save = (n, j) =>
      db.query("select public.rf_save($1,$2,'{}')", [n, JSON.stringify(j)]);
    await login(a);
    await save(0, [{ id: a }]);
    await assert.rejects(save(0, []), /stale_workspace/);
    await assert.rejects(save(1, [{ id: "bad" }]), /uuid/);
    assert.equal((await read()).revision, 1);
    await db.exec(
      `insert into public.sources values ('${a}','${a}','source','{}')`,
    );
    await login(b);
    assert.deepEqual((await read()).sessions, []);
    assert.equal(
      (await db.query("select * from public.sources")).rows.length,
      0,
    );
    await assert.rejects(
      db.exec(
        `insert into public.sources values ('${a}','${a}','attack','{}')`,
      ),
      /row-level/,
    );
    await assert.rejects(
      db.exec(
        `insert into public.sources values ('${b}','${a}','attack','{}')`,
      ),
      /foreign key/,
    );
    await save(0, [{ id: a, name: "other" }]);
    await login(a);
    assert.deepEqual((await read()).sessions, [{ id: a }]);
    await save(1, []);
    assert.equal(
      (await db.query("select * from public.sources")).rows.length,
      0,
    );
    await login(b);
    assert.equal((await read()).sessions[0].name, "other");
    const write = (event, item, key = "test") =>
      db
        .query("select public.rf_event($1,$2,$3,$4) as result", [
          key,
          b,
          event,
          JSON.stringify(item),
        ])
        .then((r) => r.rows[0].result);
    await assert.rejects(
      write("job", { id: b, stage: "queued" }, "bad"),
      /denied/,
    );
    await write("job", { id: b, stage: "queued" });
    const sample = {
      id: b,
      stage: "completed",
      result: {
        sources: [{ id: 7, passages: [{ text: "Synthetic" }] }],
        findings: [{ text: "Test", source_ids: [7] }],
        candidate_gaps: [{ text: "Test" }],
        conflicts: [{ text: "Test" }],
      },
    };
    await write("job", sample);
    assert.deepEqual(await write("job", { id: b, stage: "failed" }), sample);
    for (const table of [
      "evidence",
      "claims",
      "citations",
      "research_gaps",
      "contradictions",
      "sources",
      "research_jobs",
    ]) {
      assert.equal(
        (await db.query("select * from public." + table)).rows.length,
        1,
      );
    }
    await db.query("select public.rf_graph($1,$2)", [
      b,
      JSON.stringify({ nodes: [{ id: "topic" }], edges: [] }),
    ]);
    assert.equal(
      (await db.query("select * from public.graph_nodes")).rows.length,
      1,
    );
    const event = { mills: 5, budget: 5, rpm: 5 };
    assert.equal(await write("reserve", event), "ok");
    assert.equal(await write("reserve", event), "budget_exceeded");
    await login(a);
    assert.equal(
      (await db.query("select public.rf_stats() stats")).rows[0].stats.mills,
      0,
    );
    await assert.rejects(
      db.exec("delete from public.usage_logs"),
      /permission denied/,
    );
  } finally {
    await db.close();
  }
});
