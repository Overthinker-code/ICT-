import { bad, str } from "./http-input.mjs";
import { dashboard, guest, loginCookie, matches, password, row, run } from "./store.mjs";
import { registry } from "./tools.mjs";

export function accountRoutes(app) {
  const throttles = new Map();
  app.post("/api/auth", async (req, res) => {
    const ip = req.ip,
      now = Date.now(),
      prior = throttles.get(ip);
    if (!prior || prior.until < now) {
      for (const [key, entry] of throttles)
        if (entry.until < now) throttles.delete(key);
      throttles.set(ip, { count: 0, until: now + 600000 });
    }
    if (throttles.get(ip).count >= 20) throw bad(429, "登录尝试过多，请稍后再试");
    const name = str(req.body.name, 40),
      pwd = req.body.password;
    if (typeof pwd !== "string" || pwd.length < 8 || pwd.length > 128)
      throw bad(400, "密码需要 8 至 128 个字符");
    let id;
    if (req.body.mode === "register") {
      if (req.user.name) throw bad(409, "请先退出当前账号");
      const encoded = await password(pwd);
      if (row("SELECT id FROM users WHERE name=?", name))
        throw bad(409, "此用户名已被使用");
      id = req.user.id;
      run("UPDATE users SET name=?,pass=? WHERE id=?", name, encoded, id);
    } else {
      const user = row("SELECT * FROM users WHERE name=?", name);
      if (!user || !(await matches(pwd, user.pass))) {
        throttles.get(ip).count++;
        throw bad(401, "账号或密码不正确");
      }
      id = user.id;
    }
    run("DELETE FROM sessions WHERE token=?", req.user.token);
    loginCookie(res, id);
    res.json(dashboard(id));
  });
  app.post("/api/logout", (req, res) => {
    run("DELETE FROM sessions WHERE token=?", req.user.token);
    res.json(dashboard(guest(res)));
  });
  app.put("/api/settings", (req, res) => {
    const {auto,trackTopics}=req.body??{};
    if((auto===undefined&&trackTopics===undefined)||[auto,trackTopics].some(value=>value!==undefined&&typeof value!=="boolean"))
      throw bad(400,"设置无效");
    run("UPDATE users SET auto=coalesce(?,auto),track_topics=coalesce(?,track_topics) WHERE id=?",
      auto===undefined?null:+auto,trackTopics===undefined?null:+trackTopics,req.user.id);
    res.json(dashboard(req.user.id));
  });
  app.put("/api/instructions", (req, res) => {
    const { text, accountKey } = req.body ?? {};
    if (accountKey !== undefined && accountKey !== req.user.id)
      throw bad(409, "账号已经切换，请回到原账号再保存学习指令。");
    if (typeof text !== "string" || text.length > 2000)
      throw bad(400, "学习指令最多 2000 字");
    run("UPDATE users SET instructions=? WHERE id=?", text.trim(), req.user.id);
    res.json(dashboard(req.user.id));
  });
  app.put("/api/tools/:id", (req, res) => {
    const id = req.params.id;
    if (
      !registry().some((s) => s.id === id) ||
      typeof req.body.enabled !== "boolean"
    )
      throw bad(400, "未知工具服务");
    if (req.body.enabled)
      run("INSERT OR IGNORE INTO installed VALUES(?,?)", req.user.id, id);
    else run("DELETE FROM installed WHERE user=? AND server=?", req.user.id, id);
    res.json(dashboard(req.user.id));
  });
}
