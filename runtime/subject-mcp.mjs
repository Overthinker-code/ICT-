import { pathToFileURL } from "node:url";
import express from "express";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { registerMathTools } from "../math-mcp/service.mjs";
import { registerPhysicsTools } from "../physics-mcp/service.mjs";

export function subjectRuntime() {
  const app = express();
  app.disable("x-powered-by");
  app.get("/ping", (_req, res) => res.json({ status: "healthy" }));
  app.post("/mcp", express.json({ limit: "128kb" }), async (req, res) => {
    const server = new McpServer({ name: "huiyu-subject-labs", title: "绘语学科实验", version: "0.1.0" });
    registerMathTools(server);
    registerPhysicsTools(server);

    // AgentArts owns the session header. The tools do not need per-session state.
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    res.once("close", () => void server.close().catch(() => {}));
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  });
  app.all("/mcp", (_req, res) => {
    res.set("Allow", "POST").status(405).json({
      jsonrpc: "2.0",
      id: null,
      error: { code: -32000, message: "Use POST in stateless mode." },
    });
  });
  return app;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  subjectRuntime().listen(8000, "0.0.0.0");
}
