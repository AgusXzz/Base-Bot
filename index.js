import "./config";
import { fetchLatestBaileysVersion } from "baileys";
import NodeCache from "@cacheable/node-cache";

const msgRetryCounterCache = new NodeCache();
import makeWASocket from "#lib/serialize.js";
import authState from "#lib/authState.js";
import { getEventDB } from "#db/events.js";

import handleContact from "#events/contacts.js";
import handleConnection from "#events/connection.js";
import handleMessage from "#events/message.js";

const evDB = getEventDB();

export async function startBot() {
  const { auth, saveCreds } = await authState();
  const { version } = await fetchLatestBaileysVersion();

  const conn = await makeWASocket({
    auth,
    version,
    markOnlineOnConnect: true,
    syncFullHistory: true,
    retryRequestDelayMs: 250,
    maxMsgRetryCount: 5,
    emitOwnEvents: true,
    fireInitQueries: true,
    msgRetryCounterCache,
    enableAutoSessionRecreation: true,
    enableRecentMessageCache: true,
    appStateMacVerification: {
      patch: false,
      snapshot: false,
    },
    transactionOpts: { maxCommitRetries: 10, delayBetweenTriesMs: 3000 },
  });

  handleContact(conn, evDB);
  handleConnection(conn);
  handleMessage(conn);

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

  conn.ev.on("creds.update", saveCreds);
}

startBot();
