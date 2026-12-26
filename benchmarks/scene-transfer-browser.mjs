// Optional companion for scene-transfer.mjs --browser. One new context for
// each prompt; sessions and rendered pages never leave the isolated server.
import { createRequire } from "node:module";
import { access } from "node:fs/promises";
const require=createRequire(import.meta.url);

async function preview(browser,url,row,width,height) {
  const page=await browser.newPage({viewport:{width,height},locale:"zh-CN",reducedMotion:"reduce"});
  page.setDefaultTimeout(6500);
  const errors=[];
  page.on("pageerror",error=>errors.push(error.message.slice(0,160)));
  // Isolated guest. Do not load remote embeds, service logs, or external links.
  await page.route("**/*", route => {
    if(new URL(route.request().url()).origin===url) return route.continue();
    return route.abort();
  });
  const modes=[];
  try {
    await page.goto(url);
    const editor=page.locator("textarea:visible").last();
    await editor.fill(row.prompt);
    await editor.press("Enter");
    const frame=page.frameLocator(".experiment-stage iframe");
    const body=frame.locator("body");
    await body.waitFor();
    await page.waitForTimeout(400);
    const title=await page.locator(".experiment-stage iframe").getAttribute("title");
    if(!row.scenes.some(s=>s.title===title)) errors.push("Canvas changed on replay");
    const picker=page.getByLabel("画布风格",{exact:true});
    await body.evaluate(e=>{ e.dataset.probeToken="same"; });
    for(const name of ["classic","mist"]){
      await picker.selectOption(name);
      await frame.locator(name==="classic"?"html:not([data-look])":"html[data-look=mist]").waitFor();
      await page.waitForTimeout(220);
      const mode=await body.evaluate(e=>{
        const visible=el=>{
          const r=el.getBoundingClientRect();
          return r.width>0 && r.height>0 && getComputedStyle(el).visibility!=="hidden";
        };
        const count=q=>Array.from(e.querySelectorAll(q)).filter(visible).length;
        const renders=count("canvas,svg,.stage,table,img");
        const controls=count("button:enabled,input:not([type=hidden]):enabled,select:enabled,[role=slider],[role=button],canvas[tabindex]");
        const overflow=Math.max(0,document.documentElement.scrollWidth-innerWidth);
        const same=e.dataset.probeToken==="same";
        return {renders,controls,overflow,same};
      });
      modes.push({name,...mode});
    }
    return {title,modes,errors,ok:!errors.length &&
      modes.every(m=>m.same && m.renders>0 && m.controls>0 && m.overflow<=1)};
  }catch(e){
    return {ok:false,modes,errors:[...errors,e.message.slice(0,170)]};
  }finally{
    await page.close();
  }
}
export async function inspectPages(url,rows) {
  await access(new URL("../dist/index.html",import.meta.url));
  const { chromium,webkit }=require("playwright");
  const browser=process.env.WEBKIT?await webkit.launch():await chromium.launch({channel:"chrome"});
  const width=Number(process.env.WIDTH??1440),height=Number(process.env.HEIGHT??900);
  const selected=rows.filter(row=>row.expected && row.scenes.length);
  try{
    for(let i=0;i<selected.length;i+=2){
      await Promise.all(selected.slice(i,i+2).map(async row=>{
        row.page=await preview(browser,url,row,width,height);
      }));
    }
    return {name:browser.browserType().name(),version:browser.version(),width,height,
      attempted:selected.length,ok:selected.filter(row=>row.page.ok).length,
      failures:selected.filter(row=>!row.page.ok).map(row=>row.id)};
  }finally{
    await browser.close();
  }
}
