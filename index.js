import "./config";
import makeWASocket, {
  useMultiFileAuthState,
  makeCacheableSignalKeyStore,
  fetchLatestBaileysVersion,
  Browsers,
} from "baileys";
import { Boom } from "@hapi/boom";
import pino from "pino";
import NodeCache from "@cacheable/node-cache";

import serialize, { Client } from "#lib/serialize.js";
import { getEventDB } from "#db/events.js";
import { getMessageDB } from "#db/message.js";

const logger = pino({ level: "silent" });
const msgRetryCounterCache = new NodeCache();
const evDB = getEventDB();
const msgDB = getMessageDB();

async function startBot() {
  const { state, saveCreds } = await useMultiFileAuthState("sessions");
  const { version } = await fetchLatestBaileysVersion();

  const conn = makeWASocket({
    version,
    logger,
    auth: {
      creds: state.creds,
      keys: makeCacheableSignalKeyStore(state.keys, logger),
    },
    browser: Browsers.ubuntu("Edge"),
    msgRetryCounterCache,
  });

  await Client(conn);

  conn.logger = pino({
    transport: {
      target: "pino-pretty",
      options: {
        colorize: true,
      },
    },
  });

  if (!conn.authState.creds.registered) {
    setTimeout(async () => {
      try {
        const code = await conn.requestPairingCode(PAIRING_NUMBER);
        conn.logger.info(`Pairing Code: ${code}\n`);
      } catch (err) {
        conn.logger.error(err, "Gagal membuat pairing code:");
      }
    }, 3000);
  }

  conn.ev.on("lid-mapping.update", ({ pn, lid }) => {
    evDB.insert("lidMapping", {
      pn,
      lid,
      createdAt: Date.now(),
    });
  });

  conn.ev.on("contacts.upsert", (contacts) => {
    for (let c of contacts) {
      evDB.insert("contacts", {
        id: c.id,
        phoneNumber: c.phoneNumber,
        name: c.name,
        notify: c.notify,
        verifiedName: c.verifiedName,
        isContacts: 1,
      });
    }
  });

  conn.ev.on("contacts.update", (contacts) => {
    for (let c of contacts) {
      const contact = evDB
        .query("SELECT * FROM contacts WHERE id = ?")
        .get(c.id);

      if (!contact) {
        evDB.insert("contacts", {
          id: c.id,
          phoneNumber: c.phoneNumber,
          name: c.name,
          notify: c.notify,
          verifiedName: c.verifiedName,
          isContacts: 0,
        });
      } else {
        evDB.update(
          "contacts",
          {
            notify: c.notify,
            verifiedName: c.verifiedName,
          },
          "id= ?",
          c.id,
        );
      }
    }
  });

  conn.ev.on("connection.update", async (update) => {
    const { connection, lastDisconnect } = update;

    if (connection === "close") {
      const output = new Boom(lastDisconnect?.error)?.output;
      const outMsg = output.payload.message;
      const statusCode = output.statusCode;
      if (output.payload) {
        if ([428, 408, 440, 500, 515].includes(statusCode)) {
          conn.logger.debug(outMsg);
          conn.logger.info("Restarting...");
          await startBot();
        }
        if ([401, 411, 403, 503].includes(statusCode)) {
          conn.logger.fatal(outMsg);
          process.exit(1);
        }
      }
    } else if (connection === "open") {
      conn.logger.info("✅ Bot berhasil terhubung ke WhatsApp!");
    }
  });

  conn.ev.on("creds.update", saveCreds);

  let additionalNodes;
  conn.ws.on("frame", async (node) => {
    const ignoreTag = new Set([
      "message",
      "enc",
      "hsm",
      "verified_name",
      "device-identity",
      "quality_control",
      "multicast",
      "reporting",
    ]);
    additionalNodes = node?.content?.filter(
      (v) => !ignoreTag.has(v?.tag) && v?.attrs?.type !== "skmsg",
    );
  });

  conn.ev.on("messages.upsert", async ({ messages }) => {
    const m = await serialize(conn, messages[0]);
    m.additionalNodes = additionalNodes;
    const ignoreType = new Set([
      "secretEncryptedMessage",
      "protocolMessage",
      "call",
      "senderKeyDistributionMessage",
      "callLogMesssage",
      "encCommentMessage",
      "encEventResponseMessage",
      "commentMessage",
      "eventMessage",
    ]);

    if (ignoreType.has(m.type)) return;

    msgDB.insert("upsert", {
      id: m.id,
      jid: m.sender,
      message: m,
    });
    //console.log(m);
  });
}

startBot();
