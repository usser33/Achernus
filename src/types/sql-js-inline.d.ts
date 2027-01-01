declare module "sql.js/dist/sql-wasm-inline.js" {
  export interface SqlJsResult {
    columns: string[];
    values: unknown[][];
  }
  export interface SqlJsDatabase {
    exec(sql: string): SqlJsResult[];
    run(sql: string): void;
    close(): void;
  }
  export interface SqlJsStatic {
    Database: new (data?: Uint8Array) => SqlJsDatabase;
  }
  const initSqlJs: () => Promise<SqlJsStatic>;
  export default initSqlJs;
}
