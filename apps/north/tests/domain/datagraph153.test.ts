import { describe, expect, it } from "vitest";
import { addAudit, buildGraph, parseAudit, type GraphInput } from "../../packages/domain/src/datagraph.ts";

const NOW = "2027-03-10T12:00:00.000Z";
const base: GraphInput = {
  now: NOW, deviceName: "iPhone", records: 42, bytes: 20_000, linked: true, hasKey: true, online: true,
  sync: { busy: false, at: "2027-03-10T11:59:00.000Z", error: null }, remote: { at: "2027-03-10T11:00:00.000Z", device: "Mac" },
  lastBackup: "2027-03-08T09:00:00.000Z",
};

describe("Feature: Data graph (slice 153)", () => {
  it("Scenario: every source is a node with its state", () => {
    const g = buildGraph(base);
    expect(g.nodes.map((n) => [n.id, n.edge, n.enabled])).toEqual([
      ["device", "synced", true], ["server", "synced", true], ["other", "synced", true], ["backup", "synced", true], ["shared", "off", false],
    ]);
    expect(g.nodes.find((n) => n.id === "other")!.sub).toBe("Mac");
    expect(g.stats).toMatchObject({ sources: 4, pending: 0, active: 4, conflicts: 0 });
    expect(g.statusLine).toBe("All copies up to date");
  });

  it("Scenario: a device that is not linked shows the server and other devices greyed out", () => {
    const g = buildGraph({ ...base, linked: false, hasKey: false, remote: null, lastBackup: null });
    const by = Object.fromEntries(g.nodes.map((n) => [n.id, n]));
    expect(by.server).toMatchObject({ edge: "off", enabled: false, sub: "Not set up" });
    expect(by.other).toMatchObject({ edge: "off", enabled: false, sub: "None linked" });
    expect(by.backup).toMatchObject({ edge: "off", sub: "No backup yet" });
    expect(g.stats.sources).toBe(1);
  });

  it("Scenario: Link states follow the server and the backup (offline, conflict, catching up, an old backup)", () => {
    const busy = buildGraph({ ...base, sync: { ...base.sync, busy: true } });
    expect(busy.nodes.find((n) => n.id === "server")!.edge).toBe("pending");
    expect(busy.statusLine).toBe("Catching up");
    const off = buildGraph({ ...base, online: false });
    expect(off.nodes.find((n) => n.id === "server")!.edge).toBe("offline");
    expect(off.status).toBe("attention");
    const c = buildGraph({ ...base, sync: { ...base.sync, error: "conflict" }, lastBackup: "2027-02-01T00:00:00.000Z" });
    expect(c.nodes.find((n) => n.id === "server")!.edge).toBe("conflict");
    expect(c.nodes.find((n) => n.id === "other")!.edge).toBe("conflict");
    expect(c.nodes.find((n) => n.id === "backup")!.edge).toBe("pending");
    expect(c.statusLine).toBe("A copy needs a decision");
  });

  it("Scenario: the last change from this same device is not shown as another device", () => {
    const g = buildGraph({ ...base, remote: { at: NOW, device: "iPhone" } });
    expect(g.nodes.find((n) => n.id === "other")!.enabled).toBe(false);
  });

  it("Scenario: The activity log keeps the newest 200 (and survives bad storage)", () => {
    let log = parseAudit("not json");
    expect(log).toEqual([]);
    for (let k = 0; k < 205; k++) log = addAudit(log, { at: NOW, action: `sync ${k}`, node: "server", ok: true });
    expect(log).toHaveLength(200);
    expect(log[0]!.action).toBe("sync 204");
    expect(parseAudit(JSON.stringify(log))).toHaveLength(200);
  });
});
