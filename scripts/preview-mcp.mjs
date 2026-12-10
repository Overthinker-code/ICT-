import express from "express";
import { pathToFileURL } from "node:url";
import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";

function makeView(label) {
  const safe = label
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
  return {
    title: "文字画布",
    summary: label,
    defaults: { size: 18 },
    preferenceKeys: ["size"],
    html: `<style>
      :root{color-scheme:light;font:15px system-ui,sans-serif;color:#28483c}
      body{margin:0;padding:20px}label{display:flex;align-items:center;gap:12px}
      input{accent-color:#387456;flex:1}output{font-variant-numeric:tabular-nums}
      p{font-size:18px;line-height:1.7;overflow-wrap:anywhere;padding:22px;background:#f2f6f2;border-radius:12px}
    </style><label>字号<input type="range" min="12" max="36" value="18"><output>18</output></label>
    <p>${safe}</p><script>
      const slider = document.querySelector('input');
      function display(value) {
        slider.value = value;
        document.querySelector('output').value = slider.value;
        document.querySelector('p').style.fontSize = slider.value + 'px';
      }
      slider.oninput = () => {
        display(slider.value);
        parent.postMessage({type:'learning:config',values:{size:Number(slider.value)}}, '*');
      };
      onmessage = event => {
        if (event.source === parent && event.data?.type === 'learning:init' && Number.isFinite(event.data.values?.size))
          display(event.data.values.size);
      };
    </script>`,
  };
}

export function previewToolApp({ onView = () => {} } = {}) {
  const app = express();
  app.use(express.json({ limit: "64kb" }));
  app.post("/mcp", async (req, res) => {
    const mcp = new McpServer({ name: "huiyu-canvas-preview", title: "绘语画布预览", version: "1.0.0" });
    mcp.registerTool(
      "make_view",
      {
        description:
          "在右侧互动画布上显示指定文字，学习者可拖动滑块调整字号。仅用于文字显示和平台联调。",
        inputSchema: {
          label: z.string().min(1).max(200).describe("画布上需要显示的文字"),
        },
      },
      ({ label }) => {
        const view = makeView(label);
        onView(view);
        return {
          content: [{ type: "text", text: "文字画布已生成" }],
          structuredContent: view,
        };
      },
    );
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
    });
    res.on("close", () => {
      void mcp.close().catch(() => {});
    });
    await mcp.connect(transport);
    await transport.handleRequest(req, res, req.body);
  });
  return app;
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  previewToolApp().listen(4420, "127.0.0.1", () =>
    console.log("画布联调 MCP 已启动 http://127.0.0.1:4420/mcp"),
  );
}
