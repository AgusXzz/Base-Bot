import { Database as BunDatabase } from "bun:sqlite";

class Database extends BunDatabase {
  constructor(file) {
    super(file);
    //PRAGMA journal_mode = WAL;
    //PRAGMA foreign_keys = ON;

    this.exec(`
      PRAGMA synchronous = NORMAL;
      PRAGMA busy_timeout = 5000;
    `);
  }

  table(name, schema) {
    if (typeof schema === "object") {
      schema = Object.entries(schema)
        .map(([k, v]) => `${k} ${v}`)
        .join(", ");
    }

    this.exec(`CREATE TABLE IF NOT EXISTS ${name} (${schema})`);
  }

  insert(table, data) {
    const keys = Object.keys(data);
    const values = Object.values(data).map((v) => {
      if (typeof v === "object" && v !== null) return JSON.stringify(v);
      return v;
    });

    return this.prepare(
      `INSERT INTO ${table} (${keys.join(", ")}) VALUES (${keys.map(() => "?").join(", ")})`,
    ).run(...values);
  }

  update(table, data, where, ...params) {
    const keys = Object.keys(data);
    const values = Object.values(data);

    return this.prepare(
      `UPDATE ${table} SET ${keys.map((k) => `${k} = ?`).join(", ")} WHERE ${where}`,
    ).run(...values, ...params);
  }

  query(sql) {
    return this.prepare(sql);
  }
}

export default Database;
