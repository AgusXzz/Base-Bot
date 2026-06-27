import { getMessageDB } from "#db/message.js";
import { serialize } from "#lib/serialize.js";

const msgDB = getMessageDB();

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

export default function (conn) {
  let additionalNodes;
  conn.ws.on("frame", async (node) => {
    additionalNodes = node?.content?.filter(
      (v) => !ignoreTag.has(v?.tag) && v?.attrs?.type !== "skmsg",
    );
  });

  conn.ev.on("messages.upsert", async ({ messages }) => {
    const m = await serialize(conn, messages[0]);

    m.additionalNodes = additionalNodes;

    if (ignoreType.has(m.type)) return;

    msgDB.insert("upsert", {
      id: m.id,
      jid: m.sender,
      message: m,
    });
    //console.log(m);
  });
}
