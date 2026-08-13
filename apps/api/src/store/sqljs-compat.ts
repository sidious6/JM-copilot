/**
 * SQLite wrapper on sql.js (WASM). Same prepare/exec surface as better-sqlite3,
 * so Windows / macOS / Linux can install without a C++ toolchain.
 */
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
// sql.js ships as JS; local types below
// @ts-expect-error -- no bundled types for sql.js in this install
import initSqlJs from 'sql.js';

const require = createRequire(import.meta.url);

type SqlValue = number | string | Uint8Array | null | boolean;

interface SqlJsStatement {
  bind(values?: SqlValue[]): boolean;
  step(): boolean;
  getAsObject(): Record<string, SqlValue>;
  free(): boolean;
}

interface SqlJsDatabase {
  run(sql: string, params?: SqlValue[]): this;
  exec(sql: string): unknown[];
  prepare(sql: string): SqlJsStatement;
  export(): Uint8Array;
  getRowsModified(): number;
}

interface SqlJsStatic {
  Database: new (data?: ArrayLike<number> | null) => SqlJsDatabase;
}

export interface RunResult {
  changes: number;
}

export interface CompatStatement {
  all(...params: unknown[]): any[];
  get(...params: unknown[]): any;
  run(...params: unknown[]): RunResult;
}

export interface CompatDatabase {
  pragma(source: string): void;
  exec(sql: string): void;
  prepare(sql: string): CompatStatement;
}

function asSqlValues(params: unknown[]): SqlValue[] {
  return params.map((p) => {
    if (p === undefined) return null;
    if (p === null || typeof p === 'number' || typeof p === 'string' || typeof p === 'boolean') {
      return p;
    }
    if (p instanceof Uint8Array) return p;
    return String(p);
  });
}

function rows(db: SqlJsDatabase, sql: string, params: unknown[]): any[] {
  const stmt = db.prepare(sql);
  try {
    if (params.length > 0) stmt.bind(asSqlValues(params));
    const out: any[] = [];
    while (stmt.step()) {
      out.push(stmt.getAsObject());
    }
    return out;
  } finally {
    stmt.free();
  }
}

function persist(db: SqlJsDatabase, filePath: string): void {
  mkdirSync(dirname(filePath), { recursive: true });
  writeFileSync(filePath, Buffer.from(db.export()));
}

export async function openDatabase(filePath: string): Promise<CompatDatabase> {
  const SQL = (await initSqlJs({
    locateFile: (file: string) => {
      try {
        return require.resolve(`sql.js/dist/${file}`);
      } catch {
        return join(dirname(require.resolve('sql.js')), file);
      }
    },
  })) as SqlJsStatic;

  mkdirSync(dirname(filePath), { recursive: true });
  const db: SqlJsDatabase = existsSync(filePath)
    ? new SQL.Database(new Uint8Array(readFileSync(filePath)))
    : new SQL.Database();

  const save = () => persist(db, filePath);

  return {
    pragma(source: string) {
      const sql = /^\s*PRAGMA/i.test(source) ? source : `PRAGMA ${source}`;
      try {
        db.run(sql);
      } catch {
        // WAL etc. are no-ops for in-memory sql.js
      }
    },
    exec(sql: string) {
      db.exec(sql);
      save();
    },
    prepare(sql: string): CompatStatement {
      return {
        all(...params: unknown[]) {
          return rows(db, sql, params);
        },
        get(...params: unknown[]) {
          return rows(db, sql, params)[0];
        },
        run(...params: unknown[]) {
          if (params.length > 0) db.run(sql, asSqlValues(params));
          else db.run(sql);
          const changes = db.getRowsModified();
          save();
          return { changes };
        },
      };
    },
  };
}
