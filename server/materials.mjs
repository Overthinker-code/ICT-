import express from "express";
import { randomUUID, createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, writeFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import { addQuestionRoutes, lastQuestions, questionEvidence, parseQuestion } from "./question-selections.mjs";
import { db, row, rows, run, prefs, atomic } from "./store.mjs";

const exec = promisify(execFile);
export const MiB = 1024 * 1024;
export const fail = (code, message) =>
  Object.assign(Error(message), { status: code });
async function command(bin, args) {
  try {
    return (
      await exec(bin, args, {
        timeout: 45000,
        maxBuffer: 16 * MiB,
        env: {
          ...process.env,
          PATH: (process.env.PATH || "") + ":/usr/local/bin:/opt/homebrew/bin",
        },
      })
    ).stdout;
  } catch (e) {
    throw fail(
      422,
      e.code === "ENOENT"
        ? "服务器缺少 " + bin + "，请安装后重试"
        : "文件无法处理，请检查是否损坏、加密或过于复杂",
    );
  }
}
async function withPdf(data, action) {
  const dir = await mkdtemp(path.join(tmpdir(), "huiyu-pdf-"));
  try {
    const file = path.join(dir, "source.pdf");
    await writeFile(file, data);
    return await action(file, dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
async function renderPDF(data, page) {
  return withPdf(data, async (file, dir) => {
    const dst = path.join(dir, "page");
    await command("pdftoppm", [
      "-f",
      String(page),
      "-l",
      String(page),
      "-scale-to",
      "1700",
      "-png",
      "-singlefile",
      file,
      dst,
    ]);
    return readFile(dst + ".png");
  });
}
async function readDocument(name, buffer) {
  const ext = path.extname(name).toLowerCase();
  if (ext === ".pdf" && buffer.subarray(0, 1024).includes("%PDF-")) {
    const pages = await withPdf(buffer, async (file) => {
      const info = await command("pdfinfo", [file]),
        n = Number(info.match(/^Pages:\s*(\d+)/m)?.[1]);
      if (!n || n > 2000)
        throw fail(422, "PDF 页数超出可解析范围（最多 2000 页）");
      const content = await command("pdftotext", [
        "-layout",
        "-enc",
        "UTF-8",
        file,
        "-",
      ]);
      const split = content.split("\f");
      return Array.from({ length: n }, (_, i) => (split[i] || "").trim());
    });
    return { mime: "application/pdf", pages };
  }
  if ([".txt", ".md", ".markdown"].includes(ext)) {
    let body;
    try {
      body = new TextDecoder("utf-8", { fatal: true }).decode(buffer);
    } catch {
      throw fail(422, "请将文本另存为 UTF-8 后重试");
    }
    if (body.includes("\0")) throw fail(422, "无效的文本文件");
    return {
      mime: ext === ".txt" ? "text/plain" : "text/markdown",
      pages: [body],
    };
  }
  const meta = await sharp(buffer, { limitInputPixels: 70e6 })
    .metadata()
    .catch(() => null);
  if (
    !meta ||
    !["jpeg", "png", "webp", "heif"].includes(meta.format) ||
    !meta.width ||
    !meta.height
  )
    throw fail(422, "支持 JPG、PNG、WebP、PDF、TXT 和 Markdown");
  try { await imagePreview(buffer); }
  catch(error) {
    if (meta.format === "heif") throw fail(422,"当前服务无法解码这张 HEIC/AVIF。可以使用「拍照选题」直接拍摄 JPEG，或上传 JPEG 原图。");
    throw error;
  }
  const subtype=meta.format==="heif" ? (meta.compression==="av1"?"avif":"heic") : meta.format;
  return {mime:"image/"+subtype,pages:[""]};
}
// Small, coloured symbols and open endpoints disappear with chroma
// subsampling. Keep the larger copy only within the model's packet budget.
async function questionPreview(data) {
  const jpeg = await sharp(Buffer.from(data), { limitInputPixels: 70e6 })
    .rotate()
    .resize({width:1600,height:1600,fit:"inside",withoutEnlargement:true})
    .flatten({background:"white"})
    .jpeg({quality:90,chromaSubsampling:"4:4:4"})
    .toBuffer();
  return jpeg.length <= 420000 ? jpeg : imagePreview(data);
}
function imagePreview(data) {
  return sharp(Buffer.from(data), { limitInputPixels: 70e6 })
    .rotate()
    .resize({
      width: 1400,
      height: 1400,
      fit: "inside",
      withoutEnlargement: true,
    })
    .flatten({ background: "white" })
    .jpeg({ quality: 78 })
    .toBuffer();
}
async function pageImage(m, page) {
  return m.mime === "application/pdf" ? renderPDF(m.original, page) : imagePreview(m.original);
}
async function sourceSize(m, page) {
  if (m.mime === "application/pdf") return sharp(await renderPDF(m.original, page)).metadata();
  const meta = await sharp(Buffer.from(m.original)).metadata();
  if (meta.autoOrient) return meta.autoOrient;
  return [5,6,7,8].includes(meta.orientation) ? {width:meta.height,height:meta.width} : meta;
}
async function recognizeText(image) {
  const dir=await mkdtemp(path.join(tmpdir(),"huiyu-ocr-"));
  try {
    const file=path.join(dir,"region.png");
    await sharp(image).flatten({background:"white"}).png().toFile(file);
    return (await command("tesseract",[file,"stdout","-l",process.env.OCR_LANGS || "chi_sim+eng"])).trim();
  } finally { await rm(dir,{recursive:true,force:true}); }
}
// Index Chinese character pairs and complete Latin words, keeping original passages for citation.
db.exec(`
  CREATE TABLE IF NOT EXISTS passages(id INTEGER PRIMARY KEY,material TEXT REFERENCES materials(id) ON DELETE CASCADE,page INTEGER,body TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS passage_page ON passages(material,page);
  CREATE VIRTUAL TABLE IF NOT EXISTS passage_search USING fts5(tokens);
  CREATE TRIGGER IF NOT EXISTS drop_passage AFTER DELETE ON passages BEGIN DELETE FROM passage_search WHERE rowid=old.id; END;
`);
function terms(text) {
  const words = text.toLowerCase().match(/[a-z0-9]+|[\u3400-\u9fff]+/gu) || [];
  return [
    ...new Set(
      words.flatMap((w) =>
        w.length > 1 && /[\u3400-\u9fff]/u.test(w)
          ? Array.from({ length: w.length - 1 }, (_, i) => w.slice(i, i + 2))
          : [w],
      ),
    ),
  ];
}
function indexPage(material, page, body) {
  run("DELETE FROM passages WHERE material=? AND page=?", material, page);
  for (let offset = 0; offset < body.length; offset += 810) {
    const chunk = body.slice(offset, offset + 900).trim();
    if (!chunk) continue;
    const id = run(
      "INSERT INTO passages(material,page,body) VALUES(?,?,?)",
      material,
      page,
      chunk,
    ).lastInsertRowid;
    run(
      "INSERT INTO passage_search(rowid,tokens) VALUES(?,?)",
      id,
      terms(chunk).join(" "),
    );
  }
}
const metadata =
  "id,name,mime,size,(SELECT count(*) FROM material_pages WHERE material=materials.id) AS pages";
function material(user, id, data = false) {
  const m = row(
    "SELECT " +
      metadata +
      (data ? ",original" : "") +
      " FROM materials WHERE user=? AND id=?",
    user,
    id,
  );
  if (!m) throw fail(404, "找不到这份资料");
  return m;
}
function ownedProject(user, id) {
  if (
    !row(
      "SELECT id FROM projects WHERE user=? AND id=? AND deleted=0",
      user,
      id,
    )
  )
    throw fail(404, "课题不存在");
}
export function projectBytes(project) {
  return row(
    "SELECT coalesce(sum(size),0) AS n FROM materials WHERE id IN (SELECT material FROM project_materials WHERE project=?)",
    project,
  ).n;
}
export function fileInProject(user, project, ids) {
  ownedProject(user, project);
  let used = projectBytes(project);
  for (const id of ids) {
    const m = material(user, id);
    if (
      !row(
        "SELECT 1 FROM project_materials WHERE project=? AND material=?",
        project,
        id,
      )
    )
      used += m.size;
  }
  if (used > 200 * MiB)
    throw fail(409, "课题空间已满。请选择「仅本对话」后重发，或清理课题资料");
}
export function collectOrphans(user, ids) {
  for (const id of new Set(ids))
    run(
      "DELETE FROM materials WHERE id=? AND user=? AND NOT EXISTS(SELECT 1 FROM project_materials WHERE material=?) AND NOT EXISTS(SELECT 1 FROM message_materials WHERE material=?)",
      id,
      user,
      id,
      id,
    );
}
export function materialRoutes(app) {
  addQuestionRoutes(app,{getMaterial:material,pageImage,sourceSize,recognizeText});
  app.post(
    "/api/materials",
    express.raw({ type: "application/octet-stream", limit: 20 * MiB }),
    async (req, res) => {
      const name = String(req.query.name || "")
        .split(/[\\/]/)
        .at(-1)
        ?.trim()
        .slice(0, 180);
      const data = req.body,
        user = req.user.id;
      if (
        !name ||
        !Buffer.isBuffer(data) ||
        !data.length ||
        data.length > 20 * MiB
      )
        throw fail(400, "请选择 20 MB 以内的非空文件");
      const hash = createHash("sha256").update(data).digest("hex");
      function existing() {
        return row(
          "SELECT id FROM materials WHERE user=? AND hash=?",
          user,
          hash,
        )?.id;
      }
      function capacity() {
        if (
          row(
            "SELECT coalesce(sum(size),0) n FROM materials WHERE user=?",
            user,
          ).n +
            data.length >
          prefs(user).quota * MiB
        )
          throw fail(409, "账号空间已满。草稿已保留，可在设置中清理后重试");
      }
      let id = existing();
      if (!id) {
        capacity();
        const parsed = await readDocument(name, data);
        id = atomic(() => {
          const prior = existing();
          if (prior) return prior;
          capacity();
          const id = randomUUID();
          run(
            "INSERT INTO materials VALUES(?,?,?,?,?,?,?,?)",
            id,
            user,
            hash,
            name,
            parsed.mime,
            data.length,
            data,
            Date.now(),
          );
          parsed.pages.forEach((body, i) => {
            run(
              "INSERT INTO material_pages(material,page,body) VALUES(?,?,?)",
              id,
              i + 1,
              body,
            );
            indexPage(id, i + 1, body);
          });
          return id;
        });
      }
      res.json(material(user, id));
    },
  );
  app.get("/api/materials/:id", (req, res) => {
    const m = material(req.user.id, req.params.id);
    res.json({
      ...m,
      index: rows(
        "SELECT page,length(trim(body)) AS chars,ocr FROM material_pages WHERE material=? ORDER BY page",
        m.id,
      ),
    });
  });
  app.get("/api/materials/:id/original", (req, res) => {
    const source = material(req.user.id, req.params.id, true);
    res
      .set("X-Content-Type-Options", "nosniff")
      .attachment(source.name)
      .type(source.mime)
      .send(Buffer.from(source.original));
  });
  app.get("/api/materials/:id/page/:page", async (req, res) => {
    const m = material(req.user.id, req.params.id, true),
      page = Number(req.params.page);
    if (!Number.isInteger(page) || page < 1 || page > m.pages)
      throw fail(404, "页码不存在");
    res.set("X-Content-Type-Options", "nosniff");
    if (m.mime === "application/pdf")
      return res.type("png").send(await renderPDF(m.original, page));
    if (m.mime.startsWith("image/"))
      return res.type("jpeg").send(await imagePreview(m.original));
    res.type("text/plain").send(Buffer.from(m.original).toString("utf8"));
  });
  app.get("/api/materials/:id/page/:page/text", (req, res) => {
    const m = material(req.user.id, req.params.id),
      page = Number(req.params.page);
    if (!Number.isSafeInteger(page) || page < 1 || page > m.pages)
      throw fail(404, "页码不存在");
    const item = row(
      "SELECT body FROM material_pages WHERE material=? AND page=?",
      m.id,
      page,
    );
    res.type("text/plain").send(item?.body ?? "");
  });
  app.post("/api/materials/:id/ocr", async (req, res) => {
    const m = material(req.user.id, req.params.id, true),
      page = req.body.page;
    if (
      (m.mime !== "application/pdf" && !m.mime.startsWith("image/")) ||
      !Number.isInteger(page) || page < 1 || page > m.pages
    ) throw fail(400, "请选择一页 PDF 或图片");
    const body=await recognizeText(await pageImage(m,page));
    if (!body) throw fail(422, "这页未识别出文字，请对照原图");
    atomic(() => {
      run("UPDATE material_pages SET body=?,ocr=1 WHERE material=? AND page=?",body,m.id,page);
      indexPage(m.id,page,body);
    });
    res.json({page,body});
  });
  app.get("/api/projects/:id/materials", (req, res) => {
    ownedProject(req.user.id, req.params.id);
    res.json(
      rows(
        "SELECT " +
          metadata +
          " FROM materials WHERE user=? AND id IN(SELECT material FROM project_materials WHERE project=?) ORDER BY created DESC",
        req.user.id,
        req.params.id,
      ),
    );
  });
  app.put("/api/projects/:id/materials/:file", (req, res) => {
    const { id, file } = req.params;
    atomic(() => {
      fileInProject(req.user.id, id, [file]);
      run("INSERT OR IGNORE INTO project_materials VALUES(?,?)", id, file);
    });
    res.sendStatus(204);
  });
  app.delete("/api/projects/:id/materials/:file", (req, res) => {
    ownedProject(req.user.id, req.params.id);
    atomic(() => {
      run(
        "DELETE FROM project_materials WHERE project=? AND material=?",
        req.params.id,
        req.params.file,
      );
      collectOrphans(req.user.id, [req.params.file]);
    });
    res.sendStatus(204);
  });
}
export function fileList(user, list) {
  if (
    !Array.isArray(list) ||
    list.length > 5 ||
    list.some((x) => typeof x !== "string")
  )
    throw fail(400, "每轮最多 5 个附件");
  return [...new Set(list)].map((id) => material(user, id));
}
function targetedPaperPages(m,query) {
  if(m.mime!=="application/pdf") return [];
  const namedPage=Number(query.match(/第\s*(\d+)\s*页/)?.[1]);
  if(namedPage>=1 && namedPage<=m.pages){
    const page=row("SELECT page,body FROM material_pages WHERE material=? AND page=?",m.id,namedPage);
    return page?[page]:[];
  }
  const question=Number(query.match(/第\s*(\d{1,3})\s*题/)?.[1]);
  if (question){
    const mark=new RegExp("(?:^|\\n)\\s*"+question+"\\s*[.．、](?!\\d)","u");
    const list=rows("SELECT page,body FROM material_pages WHERE material=? ORDER BY page",m.id);
    for(const [i,page] of list.entries()){
      const at=page.body.search(mark); if(at<0) continue;
      const text=page.body.slice(at).trim();
      const stop=text.search(/\n\s*\d{1,3}\s*[.．、](?!\d)/u);
      const answer=[{page:page.page,body:stop>0?text.slice(0,stop):text}];
      if(stop<0 && list[i+1]){
        const more=list[i+1], next=more.body.search(/(?:^|\n)\s*\d{1,3}\s*[.．、](?!\d)/u);
        if(next!==0)answer.push({page:more.page,body:next>0?more.body.slice(0,next):more.body});
      }
      return answer;
    }
  }
  if(m.pages===1) {
    const page=row("SELECT page,body FROM material_pages WHERE material=? AND page=1",m.id);
    if(page&&!page.body.trim())return [page];
  }
  return [];
}
export async function selectEvidence({
  user,
  project,
  chat,
  files,
  exclude,
  query,
  questionSelections = [],
  includeQuestionImages = true,
}) {
  if (!Array.isArray(exclude) || exclude.some((x) => typeof x !== "string"))
    throw fail(400, "无效的来源选择");
  const scope = rows(
    "SELECT " +
      metadata +
      " FROM materials WHERE user=? AND (id IN (SELECT material FROM project_materials WHERE project=?) OR id IN (SELECT material FROM message_materials mm JOIN messages m ON m.id=mm.message WHERE m.chat=? AND mm.kind='attachment'))",
    user,
    project,
    chat,
  );
  const keys = terms(query).slice(0, 64);
  const skip = [
    ...query.matchAll(
      /(?:别看|排除|不要(?:看|用|参考)|不参考|忽略)\s*[《「“]?([^，。；、》」”\n]{1,40})/g,
    ),
  ].map((m) => m[1].trim());
  const only = query
    .match(
      /(?:只看|仅参考|只参考|只用)\s*[《「“]?([^，。；》」”\n]{1,40})/u,
    )?.[1]
    ?.trim();
  const selected = [
    ...new Map([...files, ...scope].map((m) => [m.id, m])).values(),
  ].filter((m) => {
    const base = path.parse(m.name).name;
    const attachedOnly =
      only &&
      files.length &&
      /(?:这|本轮|刚|新|上传).*(?:题图|附件|图片|文件|截图)/u.test(only);
    return (
      !exclude.includes(m.id) &&
      !skip.some((k) => base.includes(k) || k.includes(base)) &&
      (!only ||
        (attachedOnly
          ? files.some((f) => f.id === m.id)
          : only.includes(base) || base.includes(only)))
    );
  });
  const remembered = !files.length && !questionSelections.length &&
    /这道|这题|原题|同类|变式|刚才|上一题|这张/.test(query)
    ? lastQuestions(user,chat,Number.MAX_SAFE_INTEGER) : [];
  const focused = new Map([...remembered,...questionSelections].map(s=>[s.material,s]));
  const overview = [];
  let headline = "";
  const reading =
    /深度阅读|通读|全文|整篇|这篇.{0,8}(文章|论文)|讲解.{0,8}(论文|文章)|summari[sz]e|review this paper/i.test(
      query,
    );
  const focus = reading
    ? (selected.find(
        (m) =>
          m.mime === "application/pdf" &&
          m.pages > 2 &&
          files.some((f) => f.id === m.id),
      ) ?? selected.find((m) => m.mime === "application/pdf" && m.pages > 2))
    : null;
  if (focus) {
    const ordered = rows(
      "SELECT page,body,ocr FROM material_pages WHERE material=? AND length(trim(body))>0 ORDER BY page",
      focus.id,
    );
    if (ordered[0])
      headline = ordered[0].body
        .trim()
        .split(/\n\s*\n/u)[0]
        .replace(/\s+/g, " ")
        .slice(0, 180);
    const representative =
      ordered.length <= 34
        ? ordered
        : ordered.filter(
            (p, i) =>
              i === 0 ||
              i === ordered.length - 1 ||
              i % Math.ceil(ordered.length / 30) === 0,
          );
    for (const page of representative) {
      const lines = page.body
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => line.length > 1);
      const excerpt = lines.join("\n").slice(0, 760);
      overview.push({
        id: focus.id,
        name: focus.name,
        page: page.page,
        excerpt,
        ocr: !!page.ocr,
      });
    }
  }
  const candidates = [],
    images = [];
  for (const m of selected) {
    if (focused.has(m.id)) continue;
    const attached = files.some((x) => x.id === m.id),
      named = query.includes(path.parse(m.name).name);
    if (m.mime.startsWith("image/")) {
      if (attached || named || selected.length === 1)
        candidates.push({
          id: m.id,
          page: 1,
          name: m.name,
          excerpt: row("SELECT body FROM material_pages WHERE material=? AND page=1 AND ocr>0",m.id)?.body?.slice(0,1400) || "学习者提供的原图",
          visual: true,
          score: attached ? 100 : 3,
        });
      continue;
    }
    const targets=attached ? targetedPaperPages(m,query) : [];
    if(targets.length){
      for(const page of targets) candidates.push({id:m.id,page:page.page,name:m.name,
        excerpt:page.body.trim().slice(0,1800) || "扫描试卷原页，请以图中可见条件为准。",
        pageImage:true,score:140+(targets.length-page.page/Math.max(1,m.pages))});
      continue;
    }
    const hits = passagesFor(m.id, keys);
    if (!hits.length && (attached || named || only || selected.length === 1))
      hits.push(
        ...rows(
          "SELECT p.page,p.body,mp.ocr,0 weight FROM passages p JOIN material_pages mp ON mp.material=p.material AND mp.page=p.page WHERE p.material=? ORDER BY p.id LIMIT 2",
          m.id,
        ),
      );
    for (const hit of hits)
      candidates.push({
        id: m.id,
        page: hit.page,
        name: m.name,
        excerpt: hit.body,
        ocr: !!hit.ocr,
        score: (named ? 4 : 0) + (attached ? 2 : 0) + hit.weight,
      });
  }
  candidates.sort((a, b) => b.score - a.score);
  // Give each relevant source a first passage before filling the remaining evidence budget.
  const first = new Map();
  for (const c of candidates) if (!first.has(c.id)) first.set(c.id, c);
  const ranked = [...new Set([...first.values(), ...candidates])].slice(0, 8);
  const refs = [],
    visualPages = new Set();
  for (const m of selected) {
    const selection=focused.get(m.id);
    if(!selection) continue;
    const result=await questionEvidence(material(user,m.id,true),selection,pageImage,includeQuestionImages ? 5-images.length : 0);
    const first=images.length;
    images.push(...result.images);
    result.refs.forEach((ref,i)=>refs.push({...ref,...(ref.visual && {imageIndex:first+i+1}), key:"S"+(refs.length+1)}));
  }
  for (const { score, ...c } of ranked) {
    if (c.visual) {
      if (images.length >= 5) continue;
      const jpeg = await (selected.length===1 ? questionPreview : imagePreview)(material(user, c.id, true).original);
      images.push("data:image/jpeg;base64," + jpeg.toString("base64"));
      c.imageIndex = images.length;
    }
    if ((c.ocr || c.pageImage) && includeQuestionImages && images.length < 5 && !visualPages.has(c.id + ":" + c.page)) {
      visualPages.add(c.id + ":" + c.page);
      const png = await renderPDF(material(user, c.id, true).original, c.page);
      images.push(
        "data:image/jpeg;base64," +
          (await imagePreview(png)).toString("base64"),
      );
      c.originalIncluded = true;
      c.imageIndex = images.length;
    }
    refs.push({ ...c, key: "S" + (refs.length + 1) });
  }
  for (const page of overview) {
    refs.push({ ...page, overview: true, key: "S" + (refs.length + 1) });
  }
  let clarification = questionSelections.find(s=>s.uncertainty && selected.some(m=>m.id===s.material))?.uncertainty || "";
  const attached=selected.filter(m=>files.some(f=>f.id===m.id));
  if (!clarification && !focused.size && attached.length===1 && attached[0].mime==="application/pdf" &&
      /题|附件讲解/.test(query) && !/第\s*[一二三四五六七八九十零〇\d]+\s*[题问页]|整[份套]|全[卷部]|每[道题]|任选|随机|挑一|整篇|全文|论文/.test(query)) {
    const m=attached[0];
    const extracts=rows("SELECT substr(body,1,8500) body FROM material_pages WHERE material=? ORDER BY page LIMIT 12",m.id);
    const numbering=new Set(extracts.flatMap(p=>[...p.body.matchAll(/(?:^|\n)\s*(\d{1,2})\s*[.．、]\s*/gu)].map(x=>x[1])));
    if (numbering.size>=2 && /试卷|高考|考试|选择题|解答题/.test(m.name+extracts[0]?.body)) {
      clarification="这份试卷里有多道题。你想看哪一题？可以点附件旁的「选题」，把题干和附图圈在一起。";
    } else if (m.pages>1 && extracts.every(p=>!p.body.trim())) {
      clarification="这份扫描件有 "+m.pages+" 页。你想看哪一页的哪道题？打开附件后可以圈选题干和附图。";
    }
  }
  return {
    clarification, headline,
    overview: focus
      ? { name: focus.name, total: focus.pages, covered: overview.length }
      : null,
    selected,
    refs,
    images,
    restricted: !!(skip.length || only || exclude.length),
    scoped: !!(scope.length || files.length || exclude.length),
  };
}
export function bindFiles(message, ids, kind) {
  for (const id of new Set(ids))
    run(
      "INSERT OR IGNORE INTO message_materials VALUES(?,?,?)",
      message,
      id,
      kind,
    );
}
// One selection per attachment per message. The same file may have a
// different exercise selected in another turn of the same conversation.
export function attachmentsByMessage(chat) {
  const selections = new Map();
  for (const rec of rows(
    `SELECT mq.message,q.id,q.material,q.payload
       FROM messages m JOIN message_questions mq ON mq.message=m.id
       JOIN material_questions q ON q.id=mq.question WHERE m.chat=?`,
    chat,
  )) {
    if (!selections.has(rec.message)) selections.set(rec.message, new Map());
    selections.get(rec.message).set(rec.material, parseQuestion(rec));
  }
  const attachments = new Map();
  for (const { message, ...file } of rows(
    `SELECT mm.message,materials.id,materials.name,materials.mime,materials.size,
            (SELECT count(*) FROM material_pages WHERE material=materials.id) AS pages
       FROM messages m JOIN message_materials mm ON mm.message=m.id
       JOIN materials ON materials.id=mm.material
       WHERE m.chat=? AND mm.kind='attachment' ORDER BY mm.rowid`,
    chat,
  )) {
    const selection = selections.get(message)?.get(file.id);
    if (selection) file.selection = selection;
    if (!attachments.has(message)) attachments.set(message, []);
    attachments.get(message).push(file);
  }
  return attachments;
}

function passagesFor(id, keys) {
  if (!keys.length) return [];
  const match = keys.map((k) => '"' + k + '"').join(" OR ");
  return rows(
    "SELECT p.page,p.body,mp.ocr,-rank AS weight FROM passage_search JOIN passages p ON p.id=passage_search.rowid JOIN material_pages mp ON mp.material=p.material AND mp.page=p.page WHERE passage_search MATCH ? AND p.material=? ORDER BY rank LIMIT 8",
    match,
    id,
  );
}
export const libraryTools = [
  {
    server: "whatif.library",
    name: "search_passages",
    description:
      "在本轮允许的讲义和试卷中检索关键词。可用于寻找具体公式、定义或比较来源。",
    inputSchema: {
      type: "object",
      properties: { query: { type: "string" } },
      required: ["query"],
    },
  },
  {
    server: "whatif.library",
    name: "open_page",
    description:
      "按来源 ID 打开原页。优先用 pages 一次读最多六个关键页，或用 page/offset 精读单页。",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string" },
        page: { type: "integer" },
        pages: { type: "array", items: { type: "integer" }, maxItems: 6 },
        offset: { type: "integer" },
      },
      required: ["id"],
    },
  },
];
export function libraryCall(call, evidence) {
  const args = call.arguments || {},
    hits = [];
  if (call.name === "search_passages") {
    const keys = terms(String(args.query || "").slice(0, 300)).slice(0, 50);
    for (const m of evidence.selected)
      for (const h of passagesFor(m.id, keys).slice(0, 3))
        hits.push({
          id: m.id,
          name: m.name,
          page: h.page,
          excerpt: h.body,
          ocr: !!h.ocr,
          weight: h.weight,
        });
    hits.sort((a, b) => b.weight - a.weight);
  } else if (call.name === "open_page") {
    const m = evidence.selected.find((m) => m.id === args.id);
    const pages = Array.isArray(args.pages)
      ? [...new Set(args.pages.slice(0, 6))]
      : [args.page];
    for (const page of pages) {
      if (!m || !Number.isInteger(page) || page < 1 || page > m.pages) continue;
      const p = row(
        "SELECT body,ocr FROM material_pages WHERE material=? AND page=?",
        m.id,
        page,
      );
      const offset =
        pages.length === 1 &&
        Number.isSafeInteger(args.offset) &&
        args.offset > 0
          ? args.offset
          : 0;
      const excerpt = p.body
        .slice(offset, offset + (pages.length === 1 ? 3600 : 2200))
        .trim();
      if (excerpt)
        hits.push({ id: m.id, name: m.name, page, excerpt, ocr: !!p.ocr });
    }
  }
  const passages = hits
    .slice(0, call.name === "open_page" ? 6 : 5)
    .map(({ weight, ...hit }) => {
      const existing = evidence.refs.find(
        (r) =>
          r.id === hit.id && r.page === hit.page && r.excerpt === hit.excerpt,
      );
      if (existing) return existing;
      const ref = { ...hit, key: "S" + (evidence.refs.length + 1) };
      evidence.refs.push(ref);
      return ref;
    });
  return {
    server: "whatif.library",
    tool: call.name,
    summary: JSON.stringify(
      passages.length ? passages : "在选定范围内未找到可读文字",
    ),
  };
}
