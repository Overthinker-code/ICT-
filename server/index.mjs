import express from "express";
import path from "node:path";
import { accountRoutes } from "./account-routes.mjs";
import { mountAdaptive } from "./adaptive-plan.mjs";
import { artifact, artifactRoutes } from "./artifacts.mjs";
import { chatRoutes } from "./chat-routes.mjs";
import { conversationRoutes } from "./conversation.mjs";
import { bad, ownedProject, str } from "./http-input.mjs";
import { experiments, mountEvidence } from "./lab-evidence.mjs";
import { mountLearningRecords } from "./learning-records.mjs";
import { materialRoutes } from "./materials.mjs";
import { practiceRoutes } from "./practice-routes.mjs";
import { reviewRoutes } from "./review-routes.mjs";
import { mountSidebarActivity } from "./sidebar-activity.mjs";
import { dashboard, guest, rows, session } from "./store.mjs";
import { workspaceRoutes } from "./workspace.mjs";

const app = express();
const staticFiles = path.resolve(process.env.HUIYU_DIST_DIR || process.env.WHATIF_DIST_DIR || "dist");
app.disable("x-powered-by");
app.use(express.json({ limit: "1mb" }));
app.use("/api", (req, res, next) => {
  if (req.method !== "GET" && req.headers.origin) {
    try {
      if (new URL(req.headers.origin).host !== req.headers.host) throw Error();
    } catch {
      return res.sendStatus(403);
    }
  }
  res.set("Cache-Control", "no-store");
  req.user = session(req);
  next();
});
app.get("/api/boot", (req, res) =>
  res.json(dashboard(req.user?.id || guest(res))),
);
app.use("/api", (req, res, next) =>
  req.user
    ? next()
    : res.status(401).json({ error: "请刷新页面，重新进入学习空间" }),
);
materialRoutes(app);
workspaceRoutes(app);
mountEvidence(app,{artifact});
mountAdaptive(app,experiments);
mountLearningRecords(app,{bad,str,ownedProject});
accountRoutes(app);
conversationRoutes(app);
artifactRoutes(app);
reviewRoutes(app);
mountSidebarActivity(app, rows);
practiceRoutes(app);
chatRoutes(app);

app.use("/api", (req, res) => res.status(404).json({ error: "接口不存在" }));
app.use("/assets", express.static(path.join(staticFiles, "assets"), { immutable: true, maxAge: "1y" }));
app.use(express.static(staticFiles));
app.get("/", (_, res) => res.sendFile(path.join(staticFiles, "index.html")));
app.use((e, req, res, next) => {
  if (res.destroyed) return;
  if (res.headersSent) {
    res.end(JSON.stringify({ type: "error", message: e.message }) + "\n");
    return;
  }
  res.status(e.status || 400).json({
    error:
      e.type === "entity.too.large"
        ? "每个文件最多 20 MB"
        : e.status >= 500
          ? "工作流或工具未能完成请求：" + e.message
          : e.message,
  });
});
app.listen(
  Number(process.env.PORT || 4419),
  process.env.HOST || "127.0.0.1",
  () => console.log("绘语学习空间已启动"),
);
