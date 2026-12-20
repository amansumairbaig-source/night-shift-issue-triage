import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FileMemoryStore } from "@future-agi/omega-memory";

test("repository memory survives a new store instance", async () => {
  const dir = mkdtempSync(join(tmpdir(), "night-shift-memory-"));
  try {
    const file = join(dir, "memory.json");
    const first = new FileMemoryStore(file, { lexical: true });
    await first.put({
      scope: "workspace",
      workspaceId: "example/project",
      content: "Reviewed history: bug labels are common in this repository.",
      tags: ["github-triage"],
      importance: 0.5
    });

    const restarted = new FileMemoryStore(file, { lexical: true });
    const hits = await restarted.search({
      text: "bug labels repository",
      scopes: ["workspace"],
      workspaceId: "example/project",
      limit: 3
    });
    assert.equal(hits.length, 1);
    assert.match(hits[0].record.content, /bug labels are common/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
