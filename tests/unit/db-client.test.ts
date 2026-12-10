import { afterEach, describe, expect, it } from "vitest";
import { rowsOf } from "@/lib/db/client";
import { getDbDriver } from "@/lib/config/env";

/**
 * The two supported Postgres drivers disagree on exactly one thing that app
 * code would otherwise have to know about: the shape `execute()` resolves to.
 * `rowsOf` is the single place that difference is handled
 * (specs/003-self-host-packaging/plan.md, D2), so it's tested against both
 * real shapes.
 */
describe("rowsOf", () => {
  it("returns the row array postgres.js resolves to", () => {
    const rows = [{ id: "1" }, { id: "2" }];
    expect(rowsOf<{ id: string }>(rows)).toEqual(rows);
  });

  it("returns `.rows` from the neon-http result object", () => {
    const rows = [{ id: "1" }];
    const neonResult = {
      rows,
      fields: [],
      rowCount: 1,
      rowAsArray: false,
    };
    expect(rowsOf<{ id: string }>(neonResult)).toEqual(rows);
  });

  it("fails loudly on a shape it doesn't recognise", () => {
    expect(() => rowsOf({ nope: true })).toThrow(/Unexpected result shape/);
  });
});

describe("getDbDriver", () => {
  const original = process.env.DB_DRIVER;

  afterEach(() => {
    if (original === undefined) delete process.env.DB_DRIVER;
    else process.env.DB_DRIVER = original;
  });

  it("defaults to the Neon serverless driver", () => {
    delete process.env.DB_DRIVER;
    expect(getDbDriver()).toBe("neon");
  });

  it("reads the self-host driver", () => {
    process.env.DB_DRIVER = "postgres";
    expect(getDbDriver()).toBe("postgres");
  });

  it("tolerates surrounding whitespace and case", () => {
    process.env.DB_DRIVER = "  Postgres ";
    expect(getDbDriver()).toBe("postgres");
  });

  it("rejects an unknown driver instead of silently falling back", () => {
    process.env.DB_DRIVER = "mysql";
    expect(() => getDbDriver()).toThrow(/DB_DRIVER/);
  });
});
