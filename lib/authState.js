import { makeCacheableSignalKeyStore, useMultiFileAuthState } from "baileys";
import { join } from "path";
export default async function () {
  const { state, saveCreds } = await useMultiFileAuthState(
    join(process.cwd(), "sessions"),
  );
  return {
    saveCreds,
    auth: {
      creds: state.creds,
      keys: makeCacheableSignalKeyStore(state.keys),
    },
  };
}
