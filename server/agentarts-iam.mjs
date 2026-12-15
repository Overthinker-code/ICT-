import { createHash, createHmac, hkdfSync, randomUUID } from "node:crypto";

// AgentArts data plane uses V11 (apic), not the control-plane request signer.
// Only sign the exact administrator-configured runtime. Never follow redirects.
export function agentArtsFetch(endpoint, {
  env = process.env, send = fetch, now = () => new Date(), session = randomUUID(),
} = {}) {
  const url = new URL(endpoint);
  const match = /^([a-z0-9-]+)\.([a-z0-9-]+)\.huaweicloud-agentarts\.com$/.exec(url.hostname);
  if (!match || url.protocol !== "https:" || url.port || url.username || url.password ||
      (url.search && !/^\?endpoint=[a-zA-Z0-9_-]{1,64}$/.test(url.search)) || url.hash || !/^\/runtimes\/[a-z][a-z0-9-]{0,46}[a-z0-9]\/invocations$/.test(url.pathname))
    throw Error("请使用 AgentArts 运行时的 HTTPS 调用地址");
  const { HUAWEICLOUD_SDK_AK: ak, HUAWEICLOUD_SDK_SK: sk, HUAWEICLOUD_SDK_SECURITY_TOKEN: token } = env;
  if (!ak || !sk) throw Error("缺少华为云 IAM 访问凭证");
  // The default gateway resolves Latest without a query. On the live gateway
  // explicitly signing ?endpoint=Latest returns 401. Preserve custom endpoints.
  const wire = new URL(url);
  if (wire.search === "?endpoint=Latest") wire.search = "";
  return async (input, init = {}) => {
    const target = new URL(input);
    // A stateless MCP endpoint has no optional server-initiated SSE stream.
    if (target.href === url.href && init.method === "GET") return new Response(null, { status: 405 });
    if (target.href !== url.href || init.method !== "POST") throw Error("拒绝向其他地址或方法发送 IAM 签名");
    const stamp = now().toISOString().replace(/[-:]|\.\d{3}/g, "");
    const scope = [stamp.slice(0, 8), match[2], "apic"].join("/");
    const headers = new Headers(init.headers);
    const signed = {
      "content-type": "application/json",
      host: url.host,
      "x-hw-agentarts-session-id": session,
      "x-sdk-content-sha256": "UNSIGNED-PAYLOAD",
      "x-sdk-date": stamp,
      ...(token && { "x-security-token": token }),
    };
    const names = Object.keys(signed).sort();
    for (const key of names) headers.set(key, signed[key]);
    const fields = names.map(key => key + ":" + signed[key] + "\n").join("");
    const canonical = ["POST", url.pathname + "/", wire.search.slice(1), fields, names.join(";"), "UNSIGNED-PAYLOAD"].join("\n");
    const hash = createHash("sha256").update(canonical).digest("hex");
    const algorithm = "V11-HMAC-SHA256";
    const key = Buffer.from(hkdfSync("sha256", sk, ak, scope, 32)).toString("hex");
    const signature = createHmac("sha256", key).update([algorithm, stamp, scope, hash].join("\n")).digest("hex");
    headers.set("authorization", algorithm + " Credential=" + ak + "/" + scope +
      ", SignedHeaders=" + names.join(";") + ", Signature=" + signature);
    const response = await send(wire, { ...init, headers, redirect: "error", credentials: "omit" });
    if (response.status === 401 || response.status === 403) {
      await response.body?.cancel().catch(() => {});
      throw Error("AgentArts 运行时鉴权失败，HTTP " + response.status);
    }
    return response;
  };
}
