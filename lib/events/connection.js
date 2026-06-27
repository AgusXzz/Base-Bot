import { Boom } from "@hapi/boom";
import { startBot } from "../../index.js";
export default function (conn) {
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
}
