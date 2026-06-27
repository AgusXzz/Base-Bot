// https://github.com/DikaArdnt/readsw/blob/master/lib/serialize.js
// Copy Punya Dika Ardnt
import makeWASocket, {
  areJidsSameUser,
  getBinaryNodeChild,
  getBinaryNodeChildren,
  downloadMediaMessage,
  extractMessageContent,
  jidNormalizedUser,
  getDevice,
  generateMessageIDV2,
  isJidGroup,
  isPnUser,
  isLidUser,
  Browsers,
} from "baileys";

import { fileTypeFromBuffer } from "file-type";
import fs from "fs";
import path from "path";
import pino from "pino";

const messId = generateMessageIDV2().slice(0, 4);

export default async function (connectionOptions) {
  const conn = makeWASocket({
    logger: pino({ level: "silent" }),
    browser: Browsers.ubuntu("Edge"),
    ...connectionOptions,
  });

  const client = Object.defineProperties(conn, {
    getJid: {
      value(jid) {
        return jidNormalizedUser(jid);
      },
    },
    logger: {
      value: pino({
        transport: {
          target: "pino-pretty",
          options: {
            colorize: true,
          },
        },
      }),
    },
    fetchPrivacyStories: {
      async value() {
        const res = await conn.query({
          tag: "iq",
          attrs: {
            to: "@s.whatsapp.net",
            xmlns: "status",
            type: "get",
          },
          content: [
            {
              tag: "privacy",
              attrs: {},
            },
          ],
        });

        const privacy = getBinaryNodeChild(res, "privacy");

        if (!privacy) return null;

        const lists = getBinaryNodeChildren(privacy, "list");

        const parseUsers = (list) => {
          const users = getBinaryNodeChildren(list, "user");

          return users.map((v) => v.attrs.jid);
        };

        const blacklist = lists.find((v) => v.attrs.type === "blacklist");

        const whitelist = lists.find((v) => v.attrs.type === "whitelist");

        return {
          mode:
            lists.find((v) => v.attrs.default === "true")?.attrs?.type ||
            "contacts",
          blacklist: parseUsers(blacklist),
          whitelist: parseUsers(whitelist),
        };
      },
    },

    getName: {
      value(jid) {
        jid = conn.getJid(jid);
        if (jid.endsWith("@g.us")) {
          return conn.chats[jid]?.subject;
        } else {
          for (const msgs of conn.messages.values()) {
            const msg = msgs.find((m) => m.sender === jid);
            if (msg?.pushname) return msg.pushname;
          }
        }

        return jid.split("@")[0];
      },
    },

    parseMention: {
      value(text) {
        return (
          [...text.matchAll(/@([0-9]{5,16}|0)/g)].map(
            (v) => v[1] + "@s.whatsapp.net",
          ) || []
        );
      },
    },

    getFile: {
      async value(PATH, saveToFile = false) {
        let filename;
        const data = Buffer.isBuffer(PATH)
          ? PATH
          : PATH instanceof ArrayBuffer
            ? Buffer.from(PATH)
            : /^data:.*?\/.*?;base64,/i.test(PATH)
              ? Buffer.from(PATH.split(",")[1], "base64")
              : /^https?:\/\//.test(PATH)
                ? Buffer.from(await (await fetch(PATH)).arrayBuffer())
                : fs.existsSync(PATH)
                  ? ((filename = PATH), fs.readFileSync(PATH))
                  : typeof PATH === "string"
                    ? Buffer.from(PATH)
                    : Buffer.alloc(0);

        if (!Buffer.isBuffer(data))
          throw new TypeError("Result is not a buffer");

        const type = (await fileTypeFromBuffer(data)) || {
          mime: "application/octet-stream",
          ext: "bin",
        };

        if (data && saveToFile && !filename) {
          filename = path.join(process.cwd(), `tmp/${Date.now()}.${type.ext}`);
          await fs.promises.writeFile(filename, data);
        }

        return {
          filename,
          ...type,
          data,
          deleteFile() {
            return filename && fs.promises.unlink(filename);
          },
        };
      },
      enumerable: true,
    },

    downloadMediaMessage: {
      async value(message, filename) {
        const media = await downloadMediaMessage(
          message,
          "buffer",
          {},
          {
            logger: pino({
              timestamp: () => `,"time":"${new Date().toJSON()}"`,
              level: "fatal",
            }).child({ class: "hisoka" }),
            reuploadRequest: conn.updateMediaMessage,
          },
        );

        if (filename) {
          const mime = await fileTypeFromBuffer(media);
          const filePath = path.join(process.cwd(), `${filename}.${mime.ext}`);
          await fs.promises.writeFile(filePath, media);
          return filePath;
        }

        return media;
      },
      enumerable: true,
    },

    sendSticker: {
      async value(jid, filePath, m, options = {}) {
        const { data, mime } = await conn.getFile(filePath);
        if (data.length === 0) throw new TypeError("File tidak ditemukan");

        const exif = {
          packName: options.packname || global.stickpack,
          packPublish: options.packpublish || global.stickauth,
        };

        const sticker = await (
          await import("./exif.js")
        ).writeExif({ mimetype: mime, data }, exif);
        return conn.sendMessage(
          jid,
          { sticker },
          { quoted: m, ephemeralExpiration: m?.expiration },
        );
      },
    },
  });

  return client;
}
export async function serialize(conn, msg) {
  if (!msg) return;
  const m = {};
  m.message = parseMessage(msg.message);

  if (msg.key) {
    m.key = msg.key;
    m.id = m.key.id;
    m.device = getDevice(m.id);
    m.isBot = m.id.startsWith(messId);
    m.chat = m.key.remoteJid;
    m.isGroup = isJidGroup(m.chat);
    m.sender = conn.getJid(
      m.key.participantAlt ||
        m.key.participantPn ||
        m.key.participant ||
        m.chat,
    );
    m.fromMe =
      m.key.fromMe ||
      areJidsSameUser(m.sender, jidNormalizedUser(conn.user?.id));
  }

  m.pushname = msg.pushName;
  m.timesTamp = msg.messageTimestamp;

  if (m.message) {
    m.type = getContentType(m.message);
    m.msg = m.message[m.type] || m.message[m.type];
    m.isMedia = !!m.msg?.mimetype || !!m.msg?.thumbnailDirectPath;
    const mention = [
      ...(m.msg?.contextInfo?.mentionedJid || []),
      ...(m.msg?.contextInfo?.groupMentions?.map((v) => v.groupJid) || []),
    ];
    m.mentions = mention.map((jid) => conn.getJid(jid));
    m.body =
      m.msg?.text ||
      m.msg?.conversation ||
      m.msg?.caption ||
      m.message?.conversation ||
      m.msg?.selectedButtonId ||
      m.msg?.singleSelectReply?.selectedRowId ||
      m.msg?.selectedId ||
      m.msg?.contentText ||
      m.msg?.selectedDisplayText ||
      m.msg?.title ||
      m.msg?.name ||
      "";
    m.prefix = new RegExp(`^[°•π÷×¶∆£¢€¥®™+✓=|/~!?@#%^&.©^]`, "gi").test(m.body)
      ? m.body.match(new RegExp(`^[°•π÷×¶∆£¢€¥®™+✓=|/~!?@#%^&.©^]`, "gi"))[0]
      : "";
    m.command =
      m.body && m.body.trim().replace(m.prefix, "").trim().split(/ +/).shift();
    m.cmd = m.prefix + m.command;
    m.args = m.body.trim().split(/ +/).slice(1);
    m.text = m.args.join(" ");
    m.expiration = m.msg?.contextInfo?.expiration || 0;

    if (m.isMedia) {
      m.download = () => conn.downloadMediaMessage(m);
    }

    m.isQuoted = false;

    if (m.msg?.contextInfo?.quotedMessage) {
      m.isQuoted = true;
      m.quoted = {};
      m.quoted.message = parseMessage(m.msg?.contextInfo?.quotedMessage);

      if (m.quoted.message) {
        m.quoted.type =
          getContentType(m.quoted.message) || Object.keys(m.quoted.message)[0];
        m.quoted.msg =
          m.quoted.message[m.quoted.type] || m.quoted.message[m.quoted.type];
        m.quoted.isMedia =
          !!m.quoted.msg?.mimetype || !!m.quoted.msg?.thumbnailDirectPath;

        m.quoted.key = {
          remoteJid: m.msg?.contextInfo?.remoteJid || m.chat,
          participant: jidNormalizedUser(m.msg?.contextInfo?.participant),
          fromMe: areJidsSameUser(
            conn.getJid(m.msg?.contextInfo?.participant),
            jidNormalizedUser(conn.user?.id),
          ),
          id: m.msg?.contextInfo?.stanzaId,
        };

        m.quoted.id = m.msg?.contextInfo?.stanzaId;
        m.quoted.device = getDevice(m.quoted.id);
        m.quoted.chat = /g\.us|status/.test(m.msg?.contextInfo?.remoteJid)
          ? m.quoted.key.participant
          : m.quoted.key.remoteJid;
        m.quoted.fromMe = m.quoted.key.fromMe;
        m.quoted.sender = conn.getJid(
          m.msg?.contextInfo?.participant || m.quoted.chat,
        );

        const mentionQuoted = [
          ...(m.quoted.msg?.contextInfo?.mentionedJid || []),
          ...(m.quoted.msg?.contextInfo?.groupMentions?.map(
            (v) => v.groupJid,
          ) || []),
        ];
        m.quoted.mentions = mentionQuoted.map((jid) => conn.getJid(jid));
        m.quoted.body =
          m.quoted.msg?.text ||
          m.quoted.msg?.caption ||
          m.quoted?.message?.conversation ||
          m.quoted.msg?.selectedButtonId ||
          m.quoted.msg?.singleSelectReply?.selectedRowId ||
          m.quoted.msg?.selectedId ||
          m.quoted.msg?.contentText ||
          m.quoted.msg?.selectedDisplayText ||
          m.quoted.msg?.title ||
          m.quoted?.msg?.name ||
          "";
        m.quoted.args = m.quoted.body.trim().split(/ +/).slice(1);
        m.quoted.text = m.quoted.args.join(" ");

        if (m.quoted.isMedia) {
          m.quoted.download = () => conn.downloadMediaMessage(m.quoted);
        }
      }
    }
  }

  m.reply = async (text, options = {}) => {
    try {
      await conn.sendPresenceUpdate("available", m.chat);
      await conn.sendPresenceUpdate("composing", m.chat);
      //await delay(500)
      if (typeof text === "string") {
        return conn.sendMessage(
          m.chat,
          {
            text,
            contextInfo: {
              mentionedJid: [...conn.parseMention(text)],
              forwardingScore: 999,
              isForwarded: true,
            },
            ...options,
          },
          { quoted: m, ephemeralExpiration: m.expiration, ...options },
        );
      } else if (typeof text === "object") {
        return conn.sendMessage(
          m.chat,
          { ...text, ...options },
          { quoted: m, ephemeralExpiration: m.expiration, ...options },
        );
      }
    } catch (err) {
      global.logger.error("Reply error:", err);
    } finally {
      await conn.sendPresenceUpdate("unavailable", m.chat);
    }
  };

  return m;
}

function parseMessage(content) {
  content = extractMessageContent(content);

  if (content && content.viewOnceMessageV2Extension) {
    content = content.viewOnceMessageV2Extension.message;
  }
  if (
    content &&
    content.protocolMessage &&
    content.protocolMessage.type == 14
  ) {
    let type = getContentType(content.protocolMessage);
    content = content.protocolMessage[type];
  }
  if (content && content.message) {
    let type = getContentType(content.message);
    content = content.message[type];
  }

  return content;
}

const getContentType = (content) => {
  if (content) {
    const keys = Object.keys(content);
    const key = keys.find(
      (k) =>
        (k === "conversation" ||
          k.endsWith("Message") ||
          k.includes("V2") ||
          k.includes("V3")) &&
        k !== "senderKeyDistributionMessage",
    );
    return key;
  }
};
