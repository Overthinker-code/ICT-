import { createHash, generateKeyPairSync, publicEncrypt, privateDecrypt } from "node:crypto";

// Bind each short-lived encrypted model credential to one exact request.
// The private key exists only for the lifetime of the running sandbox.
function digest(body) {
  return createHash("sha256").update(JSON.stringify(body)).digest("base64url");
}
export function sandboxKeys() {
  const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 3072 });
  return {
    publicKey: publicKey.export({type:"spki",format:"pem"}),
    open(envelope, body) {
      if (typeof envelope !== "string" || envelope.length !== 512) return null;
      try {
        const [key, expires, hash] = JSON.parse(privateDecrypt({key:privateKey,oaepHash:"sha256"},
          Buffer.from(envelope,"base64")).toString());
        if (typeof key === "string" && /^[\w.+/=-]{28,180}$/.test(key) &&
            Number.isSafeInteger(expires) && expires >= Date.now() && hash === digest(body)) return key;
      } catch { /* The session may have been recycled. */ }
      return null;
    },
  };
}
export function seal(publicKey, key, body) {
  return publicEncrypt({key:publicKey,oaepHash:"sha256"},
    Buffer.from(JSON.stringify([key, Date.now()+60000, digest(body)]))).toString("base64");
}
const keys = new Map();
export function protectedCall(send, key, session) {
  return async (url, init) => {
    const id = String(url) + "/" + session;
    const payload = JSON.parse(init.body);
    for (let attempt=0; attempt<2; attempt++) {
      let cached = session && keys.get(id);
      if (!cached || cached.until <= Date.now()) {
        const handshake = await send(url,{...init,body:JSON.stringify({operation:"public-key"})});
        if (!handshake.ok) return handshake;
        const {publicKey} = await handshake.json();
        cached = {publicKey, until:Date.now()+55000};
        if (keys.size >= 128) keys.delete(keys.keys().next().value);
        if (session) keys.set(id,cached);
      }
      const envelope = seal(cached.publicKey,key,payload);
      const result = await send(url,{...init,body:JSON.stringify({...payload,envelope})});
      if (result.status !== 409 || attempt) return result;
      await result.body?.cancel();
      keys.delete(id);
    }
  };
}
