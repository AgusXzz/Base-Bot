import Database from "./driver.js";
import { mkdirSync } from "fs";
import path from "path";

export function getMessageDB() {
  const dbFile = path.resolve("./data/message.db");
  mkdirSync(path.dirname(dbFile), { recursive: true });

  const db = new Database(dbFile);

  db.table("upsert", {
    id: "TEXT NOT NULL",
    jid: "TEXT NOT NULL",
    message: "TEXT",
  });

  return db;
}
