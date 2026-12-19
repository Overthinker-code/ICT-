// Kept local to the two algorithm views so that old diagrams are unchanged.
export const stepStyles = `
.stage[data-panel=algorithm]{display:grid;grid-template-columns:minmax(0,1fr);gap:0;background:#f7faf9;color:#223d4a;font-variant-numeric:tabular-nums}
.st-panel{display:grid;grid-template-columns:minmax(0,1fr);gap:11px}
.st-targets{display:flex;align-items:center;flex-wrap:wrap;gap:7px;color:#526b76;font-size:13px}
.st-targets span{margin-right:3px}
.st-targets .st-target{font:inherit;font-weight:600;color:#23545a;padding:6px 13px;border-radius:9px;border:1px solid #c9dddd;background:white;cursor:pointer;font-variant-numeric:tabular-nums}
.st-targets .st-target[aria-pressed=true]{background:#166c61;border-color:#166c61;color:white}
.st-targets .st-target:hover{border-color:#166c61}
.st-targets .st-target:focus-visible{outline:2px solid #217675;outline-offset:2px}
.st-bag-wrap{border-radius:10px;border:1px solid #d7e4e5;background:white}
.st-bag{display:grid;gap:3px;align-items:stretch;font-size:14px}
.st-bag>*{padding:4px 6px;overflow-wrap:anywhere;display:grid;align-content:center;text-align:center;min-width:0;border-radius:5px}
.st-bag .bag-head{font-weight:650;color:#5b7178;background:#eff5f5}
.st-bag .bag-name{position:sticky;left:0;z-index:1;text-align:left;justify-items:start;padding-left:10px;font-size:13px;background:#f5f9f9}
.st-bag .bag-name small{font-size:11px;color:#647985}
.st-bag .bag-correct{background:#e6f5ef;color:#106758}
.st-bag .bag-alt{background:#f5f4fc;color:#66548d}
.st-bag .bag-cell{font:inherit;font-weight:600;color:#2c5264;background:#f5f8fa;border:1px solid transparent}
.st-bag .bag-empty{font-size:12px;color:#748892}
.st-bag .bag-from{background:#fff2ce;color:#88540c;border-color:#e6c279}
.st-bag .bag-diff{color:#ad3e45;background:#fff0ef}
.st-bag .bag-diff.bag-from{background:#fff2ce}
.st-bag button[aria-pressed=true]{border-color:#1b7c70;box-shadow:inset 0 0 0 1px #1b7c70}
.st-bag button:focus-visible,.st-border button:focus-visible{outline:2px solid #2f7099;outline-offset:-3px}
.st-bag button:hover,.st-border button:hover{border-color:#3b9182;cursor:pointer}
.st-border{display:grid;gap:3px;margin:auto}
.st-border .border-cell{position:relative;aspect-ratio:1;display:grid;place-items:center;padding:0;border:1px solid #c8dadf;background:white;color:#657f89;font-size:13px;border-radius:5px}
.st-border .blue{background:#316cb0;border-color:#235a9a;color:white;font-weight:650}
.st-border .overlap:before{position:absolute;content:"";inset:3px;border:1px dashed #e0f4ff;border-radius:3px}
.st-border button[aria-pressed=true]{box-shadow:0 0 0 2px #db932d;z-index:1}
.st-flex,.st-head,.st-queue,.st-note,.st-key{display:flex;gap:7px;align-items:center;flex-wrap:wrap}
.st-head{justify-content:space-between}
.st-head strong{font-size:17px;line-height:1.32;letter-spacing:.1px}
.st-sub{color:#526b76;font-size:12px;font-weight:500}
.st-head .st-pill{color:#256446;background:#e1f1eb;padding:4px 10px;font-size:13px;font-weight:650;border-radius:8px}
.st-board,.st-sheet,.st-work{border:1px solid #dce6e5;border-radius:11px;background:white;overflow:hidden}
.st-board{padding:12px}
.st-work{padding:10px 12px;display:grid;gap:3px;line-height:1.55}
.st-work strong{color:#185d54;font-size:15px}
.st-work .st-sub{font-size:13px}
.st-ready{display:flex;align-items:center;flex-wrap:wrap;gap:5px;margin-top:4px;color:#506974;font-size:12px;max-height:116px;overflow:auto}
.st-ready>span:first-child{margin-right:3px}
.st-panel .st-ready button,.st-current-wait{background:#f4f8f7;border:1px solid #d9e6e3;color:#234f4b;border-radius:6px;font:inherit;padding:3px 7px;line-height:1.55}
.st-panel .st-ready button:hover,.st-panel .st-ready button[aria-pressed=true]{background:#d8eee8;border-color:#629d8f;color:#0c5446}
.st-current-wait{border-style:dashed}
.st-key{justify-content:space-between;margin-bottom:8px}
.st-key b{font-size:14px}
.st-scroll{overflow-x:auto;overflow-y:hidden;padding:3px 2px;scrollbar-width:thin}
.st-ruler{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);gap:6px}
.st-cell{position:relative;display:grid;gap:3px;justify-items:stretch;align-content:start;text-align:center;min-width:0}
.st-cell .st-bound{display:flex;flex-wrap:wrap;justify-content:center;align-items:end;gap:4px;min-height:24px}
.st-bound span{padding:0 6px;border-radius:5px;line-height:21px;font-weight:650;font-size:13px}
.st-bound .st-left{background:#e3edfb;color:#234f91}
.st-bound .st-right{background:#ede6f8;color:#6e4b93}
.st-card{display:grid;place-content:center;box-sizing:border-box;line-height:1.25;border:1px solid #c2d8ef;background:#f1f7fd;color:#264e76;min-height:68px;border-radius:8px;gap:6px;overflow-wrap:anywhere}
.st-card b{font-size:18px;font-weight:700}
.st-card small{font-size:12px}
.st-gap{color:#526671;border-color:#b2c3ca;border-style:dashed;background:transparent}
.st-gap b{font-size:13px;font-weight:600}
.st-card.st-mid{background:#fff2d8;color:#7c480b;border:2px solid #bc7a21}
.st-card.st-answer{background:#e1f4e9;color:#0b654f;border:2px solid #18806d}
.st-card.st-gone{background:#f0f3f4;border-color:#e4e9e9;color:#697d84}
.st-card.st-good{background:#eaf6ef;border-color:#d6eadd;color:#327567}
.st-midtext{font-size:13px;font-weight:650;color:#95550c;min-height:21px}
.st-midtext.st-result{color:#0d6e5e}
.st-note{justify-content:space-between;font-size:12px;color:#61737b;margin-top:7px}
.st-formula{letter-spacing:.15px;font-size:14px}
.st-headings,.st-panel button.st-line{display:grid;width:100%;border:none;border-radius:0;align-items:center;gap:4px;padding:7px 9px;line-height:1.35;text-align:center;overflow-wrap:anywhere;color:#273f4a;background:#fff}
.st-headings{background:#edf3f3;color:#506874;font-size:12px;font-weight:600}
.st-panel button.st-line{border-top:1px solid #e7eeed;min-height:35px;font-size:13px}
.st-panel button.st-line:hover{background:#f2f7f8}
.st-panel button.st-line[aria-pressed=true]{background:#e8f4f0;color:#0d6155;box-shadow:inset 3px 0 #167a6c}
.st-panel button.st-line:focus-visible{outline-offset:-3px}
.st-panel button.st-line.st-later{color:#829298;font-weight:500}
.st-panel button.st-line b{font-weight:700}
.st-search .st-line,.st-search .st-headings{grid-template-columns:.58fr 1.15fr .65fr 1.3fr 1.5fr 1.12fr}
.st-schedule .st-line,.st-schedule .st-headings{grid-template-columns:1fr repeat(6,1fr)}
.st-schedule .st-line span:first-child{color:var(--job);font-weight:700}
.st-schedule .st-line b{font-size:15px;color:#086b5b}
.st-scale{min-width:100%;position:relative;padding:0 1px 0 0}
.st-track{display:grid;grid-template-columns:68px minmax(0,1fr);align-items:center;gap:8px;margin:5px 0}
.st-track.st-axis{margin:0}
.st-panel .st-name{border:0;background:none;min-height:26px;padding:0 4px;line-height:1.2;text-align:right;overflow-wrap:anywhere;color:var(--job,#506773);font-size:13px;font-weight:650}
.st-panel button.st-name[aria-pressed=true]{background:#eaf4f1;color:var(--job)}
.st-scale .st-track .st-name{position:sticky;left:0;z-index:3;background:white;box-shadow:-4px 0 0 4px white}
.st-scale .st-track .st-name[aria-pressed=true]{background:#e9f3ef}
.st-strip{position:relative;height:25px;background:#f4f7f8;border-radius:5px;overflow:hidden}
.st-axis .st-strip{background:none;overflow:visible;height:20px}
.st-axis .st-name{font-size:12px;min-height:20px}
.st-tick{position:absolute;color:#485f6f;line-height:1.3;font-size:12px;transform:translateX(-50%);white-space:nowrap}
.st-now{position:absolute;top:23px;bottom:0;z-index:2;background:#1f3d4e;width:1.5px;pointer-events:none}
.st-tick.st-anchor{color:#005f57;font-weight:700}
.st-cpu .st-strip{height:39px;border-radius:7px;background:#e6ecef}
.st-cpu{margin-top:3px;margin-bottom:12px}
.st-running,.st-wait,.st-panel button.st-slice{position:absolute;inset-block:0;border-radius:0;padding:0;border:none;background:var(--job);box-shadow:inset 1.5px 0 white;overflow:hidden}
.st-panel button.st-slice{color:white;font-size:13px;font-weight:650;line-height:1.1;min-height:0;white-space:nowrap}
.st-panel button.st-slice[aria-pressed=true]{box-shadow:inset 0 0 0 2px #234650,inset 0 0 0 4px white}
.st-panel button.st-slice:hover,.st-panel button.st-slice:focus-visible{outline:2px solid white;outline-offset:-4px}
.st-wait{background:repeating-linear-gradient(130deg,#e1e9ed,#e1e9ed 3px,#c5d2da 3px,#c5d2da 5px);box-shadow:none}
.st-running.st-future,.st-panel button.st-slice.st-future,.st-wait.st-future{opacity:.33}
.st-panel button.st-future.st-slice:hover{opacity:.76}
.st-queue{min-height:28px;color:#415b67;margin-top:10px;font-size:13px}
.st-queue b{font-weight:650;color:var(--job);background:#eef4f5;border-radius:5px;padding:2px 7px;overflow-wrap:anywhere}
.st-ledger{display:flex;gap:6px;flex-wrap:wrap;margin-top:5px}
.st-ledger button{overflow-wrap:anywhere;min-height:27px;padding:3px 6px;font-size:12px}
.st-more{margin-top:6px;max-height:110px;overflow:auto}
.st-more summary{cursor:pointer;color:#245d88;font-size:12px}
@media(max-width:610px){
.stage[data-panel=algorithm]{padding:8px}
.st-panel{gap:8px}.st-head strong{font-size:15px}.st-head .st-pill{font-size:12px;padding:3px 6px}
.st-board,.st-work{padding:8px}
.st-key{gap:3px}.st-ruler{gap:3px}.st-card b{font-size:15px}.st-card{min-height:57px}.st-card.st-gap b{font-size:11px}
.st-bound span{font-size:11px;padding:0 3px}.st-cell .st-bound{gap:1px}
.st-card small,.st-midtext{font-size:11px}.st-sub,.st-work .st-sub,.st-note{font-size:12px}
.st-search .st-line,.st-search .st-headings{grid-template-columns:.5fr 1.1fr .52fr 1fr 1.1fr}
.st-search .st-line>:last-child,.st-search .st-headings>:last-child{display:none}
.st-panel button.st-line,.st-headings{font-size:12px;padding:6px 2px;gap:1px}
.st-track{grid-template-columns:45px minmax(0,1fr);gap:4px}
.st-panel .st-name,.st-panel button.st-slice,.st-tick{font-size:11px}
.st-schedule .st-line b{font-size:13px}.st-work strong{font-size:14px}
.st-name{padding-right:2px}.st-queue{gap:5px}.st-panel .st-formula{font-size:13px}
}
`;
