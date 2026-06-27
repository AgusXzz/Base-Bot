import Database from "./driver.js";
import { mkdirSync } from "fs";
import path from "path";

export function getEventDB() {
  const dbFile = path.resolve("./data/events.db");
  mkdirSync(path.dirname(dbFile), { recursive: true });

  const db = new Database(dbFile);

  db.table("lidMapping", {
    pn: "TEXT NOT NULL",
    lid: "TEXT NOT NULL",
    createdAt: "INTEGER",
  });

  db.table("contacts", {
    id: "TEXT NOT NULL",
    phoneNumber: "TEXT",
    name: "TEXT",
    notify: "TEXT NOT NULL",
    verifiedName: "TEXT",
    isContacts: "INTEGER DEFAULT 0",
  });

  /*
  db.table("contacts", {
    id: "TEXT",
    phoneNumber: "TEXT",
    name: "TEXT",
    notify: "TEXT",
    verifiedName: "TEXT",
    isContacts: "INTEGER DEFAULT 0",
  });
*/
  return db;
}
