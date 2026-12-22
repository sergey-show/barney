/**
 * v1 mesh transport: shared folder append-bus (ADR-001 Option A).
 *
 * Layout:
 *   presence/{meshId}.json
 *   quests/{questId}.json
 *   arena/{questId}.jsonl
 *   capsules/{hash}.json
 *   commons/{hash}.json
 *   circle.json
 */

import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmdirSync, writeFileSync, appendFileSync } from "node:fs";
import { join } from "node:path";
import { parseMeshCard } from "../../application/mesh/presence.ts";
import type { ArenaMessage, CommonsEntry, MeshCard, MeshQuest } from "../../application/mesh/types.ts";
import type { ExternalCapsule } from "../../application/autonomy/capsuleGraft.ts";

export class FolderMeshBus {
  constructor(readonly root: string) {
    this.ensure();
  }

  ensure(): void {
    for (const dir of ["presence", "quests", "arena", "capsules", "commons"]) {
      mkdirSync(join(this.root, dir), { recursive: true });
    }
  }

  writeCard(card: MeshCard): void {
    atomicWrite(join(this.root, "presence", `${safeId(card.meshId)}.json`), `${JSON.stringify(card, null, 2)}\n`);
  }

  listCards(): MeshCard[] {
    return listJson(join(this.root, "presence")).map(parseMeshCard).filter((c): c is MeshCard => Boolean(c));
  }

  /** Atomic rename alone cannot prevent a stale bid or timeout overwriting a commit.
   * Hold only for synchronous local file operations, never across a solve or await. */
  withQuestLock<T>(id: string, update: () => T): T {
    const lock = join(this.root, "quests", `${safeId(id)}.lock`);
    for (let attempt = 0; ; attempt++) {
      try {
        mkdirSync(lock);
        break;
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== "EEXIST" || attempt >= 40) throw err;
        Bun.sleepSync(5);
      }
    }
    try {
      return update();
    } finally {
      rmdirSync(lock);
    }
  }

  writeQuest(quest: MeshQuest): void {
    atomicWrite(join(this.root, "quests", `${safeId(quest.id)}.json`), `${JSON.stringify(quest, null, 2)}\n`);
  }

  readQuest(id: string): MeshQuest | null {
    return readJson<MeshQuest>(join(this.root, "quests", `${safeId(id)}.json`));
  }

  listQuests(): MeshQuest[] {
    return listJson(join(this.root, "quests"))
      .map((row) => row as MeshQuest)
      .filter((q) => q && typeof q.id === "string" && typeof q.phase === "string");
  }

  appendArena(msg: ArenaMessage): void {
    const path = join(this.root, "arena", `${safeId(msg.questId)}.jsonl`);
    appendFileSync(path, `${JSON.stringify(msg)}\n`);
  }

  readArena(questId: string): ArenaMessage[] {
    const path = join(this.root, "arena", `${safeId(questId)}.jsonl`);
    if (!existsSync(path)) return [];
    const out: ArenaMessage[] = [];
    for (const line of readFileSync(path, "utf8").split("\n")) {
      if (!line.trim()) continue;
      try {
        const row = JSON.parse(line) as ArenaMessage;
        if (row?.id && row.kind) out.push(row);
      } catch {
        /* skip corrupt line */
      }
    }
    return out;
  }

  nextLamport(questId: string): number {
    const rows = this.readArena(questId);
    return rows.reduce((max, row) => Math.max(max, row.lamport || 0), 0) + 1;
  }

  writeCapsule(hash: string, capsule: ExternalCapsule): void {
    atomicWrite(join(this.root, "capsules", `${safeId(hash)}.json`), `${JSON.stringify(capsule, null, 2)}\n`);
  }

  readCapsule(hash: string): ExternalCapsule | null {
    return readJson<ExternalCapsule>(join(this.root, "capsules", `${safeId(hash)}.json`));
  }

  writeCommons(entry: CommonsEntry): void {
    atomicWrite(join(this.root, "commons", `${safeId(entry.hash)}.json`), `${JSON.stringify(entry, null, 2)}\n`);
  }

  listCommons(): CommonsEntry[] {
    return listJson(join(this.root, "commons"))
      .map((row) => row as CommonsEntry)
      .filter((e) => e && e.admitted === true && (e.kind === "failure_rule" || e.kind === "skill_meta"));
  }

  readCircle(): string[] {
    const row = readJson<{ members?: string[] }>(join(this.root, "circle.json"));
    return Array.isArray(row?.members) ? row!.members.map(String) : [];
  }

  writeCircle(members: string[]): void {
    atomicWrite(join(this.root, "circle.json"), `${JSON.stringify({ members: [...new Set(members)].sort() }, null, 2)}\n`);
  }
}

function safeId(id: string): string {
  const cleaned = id.replace(/[^a-zA-Z0-9._-]+/g, "_").slice(0, 80);
  if (!cleaned) throw new Error("mesh · empty id");
  return cleaned;
}

function atomicWrite(path: string, body: string): void {
  const tmp = `${path}.${process.pid}.tmp`;
  writeFileSync(tmp, body);
  renameSync(tmp, path);
}

function readJson<T>(path: string): T | null {
  if (!existsSync(path)) return null;
  try {
    return JSON.parse(readFileSync(path, "utf8")) as T;
  } catch {
    return null;
  }
}

function listJson(dir: string): unknown[] {
  if (!existsSync(dir)) return [];
  const out: unknown[] = [];
  for (const name of readdirSync(dir)) {
    if (!name.endsWith(".json")) continue;
    const row = readJson(join(dir, name));
    if (row) out.push(row);
  }
  return out;
}
