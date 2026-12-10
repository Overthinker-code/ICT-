const server = "whatif.literature";

export const literatureTool = {
  server,
  name: "search_papers",
  description:
    "检索 Crossref 的公开论文书目。使用简短公开英文主题词或已发表标题，不要发送原文片段。返回题名、年份、刊物与 DOI，不提供全文。",
  inputSchema: {
    type: "object",
    properties: { keywords: { type: "string", maxLength: 160 } },
    required: ["keywords"],
  },
};
export function wantsRelatedPapers(query) {
  return /(?:相关|类似|其他|拓展|后续|同期|近年|最新).{0,9}(?:论文|文章|文献|研究|工作)|related (?:papers|work|studies)|(?:找|检索|推荐|搜索).{0,12}(?:论文|文献)/iu.test(
    query,
  );
}
function normalizeTitle(title) {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}
export function titleQuery(title) {
  const subject = (title || "")
    .split(":")
    .at(-1)
    .trim()
    .replace(/[^a-z0-9 ,-]/gi, " ")
    .replace(/ +/g, " ");
  return subject.split(" ").length >= 5 ? subject.slice(0, 150) : null;
}
export async function searchPapers(
  args,
  records,
  signal,
  fetcher = fetch,
  sourceTitle = "",
) {
  const titleWords = String(args?.keywords || "")
    .trim()
    .slice(0, 160);
  if (!/^[a-z0-9][a-z0-9 ,:()-]{3,159}$/i.test(titleWords))
    return {
      summary: "请使用简短的公开英文论文标题或英文主题词。",
      error: true,
    };
  const url = new URL("https://api.crossref.org/works");
  url.searchParams.set("query.bibliographic", titleWords);
  url.searchParams.set("rows", "7");
  url.searchParams.set("select", "title,DOI,published,container-title,type");
  try {
    const res = await fetcher(url, {
      redirect: "error",
      signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
    });
    if (!res.ok) throw Error("Crossref");
    const packet = await res.json(),
      papers = [];
    for (const work of packet.message?.items || []) {
      const doi = work.DOI,
        title = work.title?.[0];
      if (
        typeof title !== "string" ||
        !/^10\.\d{4,9}\/[-a-z0-9._;()/:]+$/i.test(doi) ||
        work.type === "component"
      )
        continue;
      if (sourceTitle && normalizeTitle(title) === normalizeTitle(sourceTitle))
        continue;
      let paper = records.find((ref) => ref.doi === doi.toLowerCase());
      if (!paper) {
        paper = {
          key: "R" + (records.length + 1),
          doi: doi.toLowerCase(),
          url: "https://doi.org/" + doi,
          title: title.replace(/<[^>]*>/g, "").slice(0, 300),
          year: work.published?.["date-parts"]?.[0]?.[0],
          venue: work["container-title"]?.[0]?.slice(0, 120),
        };
        records.push(paper);
      }
      papers.push(paper);
      if (papers.length === 5) break;
    }
    return {
      server,
      tool: literatureTool.name,
      summary: JSON.stringify(papers),
    };
  } catch {
    signal.throwIfAborted();
    return {
      summary:
        "公开论文目录暂未返回结果。可以根据原文参考文献给出线索，并说明当前的核对状态。",
      error: true,
      failure: "network",
    };
  }
}

export function linkPaperMarkers(text, papers) {
  if (!papers.length) return text;
  const keys = new Set(papers.map((p) => p.key));
  // Some providers put bare R numbers in Markdown tables or bold spans.
  const sections = text.split(
    /(^[ \t]{0,3}(?:`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^[ \t]{0,3}(?:`{3,}|~{3,})[ \t]*$|(?![\s\S]))|`+[^\n]*?`+)/gm,
  );
  return sections
    .map((part, i) =>
      i % 2
        ? part
        : part.replace(/(?<![【\w])R\d+(?![】\w])/g, (key) =>
            keys.has(key) ? "【" + key + "】" : key,
          ),
    )
    .join("");
}
