declare module "sql.js" {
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
  export interface SqlJsConfig {
    locateFile?: (filename: string, prefix: string) => string;
    wasmBinary?: ArrayBuffer | Uint8Array;
  }
  const initSqlJs: (config?: SqlJsConfig) => Promise<SqlJsStatic>;
  export default initSqlJs;
}

declare module "sql.js/dist/sql-wasm.wasm" {
  const wasmUrl: string;
  export default wasmUrl;
}
