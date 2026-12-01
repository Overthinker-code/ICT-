import React, { useEffect, useRef, useState } from "react";
import {
  PanelRightClose,
  RotateCcw,
  Maximize2,
  Minimize2,
  Box,
} from "lucide-react";
import { api } from "./api.js";

const policy =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src blob: data:; connect-src 'none'; form-action 'none'; base-uri 'none'";
export default function CanvasPane({ id, sample, auto, close }) {
  const [data, setData] = useState(null),
    [error, setError] = useState(""),
    [wide, setWide] = useState(false),
    [version, setVersion] = useState(0),
    [notice, setNotice] = useState("");
  const frame = useRef(null),
    values = useRef({}),
    pending = useRef(null);
  useEffect(() => {
    let active = true;
    (sample ? Promise.resolve(sample) : api("artifacts/" + id))
      .then((a) => {
        if (active) {
          values.current = a.defaults;
          setData(a);
        }
      })
      .catch((e) => active && setError(e.message));
    return () => {
      active = false;
    };
  }, [id, sample]);
  useEffect(() => {
    if (sample || !auto || !data) return;
    let timer,
      active = true;
    function save() {
      const v = pending.current;
      if (!v) return;
      pending.current = null;
      api("artifacts/" + id + "/config", "POST", { values: v })
        .then(() => {
          if (active) setNotice("设置已记住");
        })
        .catch(() => {
          if (active) setNotice("设置暂未保存");
        });
    }
    function receive(e) {
      if (
        !frame.current ||
        e.source !== frame.current.contentWindow ||
        e.data?.type !== "learning:config" ||
        !e.data.values ||
        typeof e.data.values !== "object"
      )
        return;
      const entries = Object.entries(e.data.values).filter(
        ([k, v]) =>
          data.preferenceKeys.includes(k) &&
          typeof data.defaults[k] === typeof v &&
          (typeof v !== "string" || v.length < 100),
      );
      if (!entries.length) return;
      values.current = { ...values.current, ...Object.fromEntries(entries) };
      pending.current = { ...values.current };
      setNotice("正在记住设置…");
      clearTimeout(timer);
      timer = setTimeout(save, 450);
    }
    window.addEventListener("message", receive);
    return () => {
      active = false;
      clearTimeout(timer);
      window.removeEventListener("message", receive);
      save();
    };
  }, [id, auto, data]);
  return (
    <aside className={"canvas" + (wide ? " wide" : "")} aria-label="互动面板">
      <header>
        <Box size={16} />
        <span>互动画布</span>
        <div className="flexspacer" />
        <button
          className="icon"
          onClick={() => setWide(!wide)}
          aria-label={wide ? "还原画布" : "展开画布"}
        >
          {wide ? <Minimize2 /> : <Maximize2 />}
        </button>
        <button className="icon" aria-label="关闭画布" onClick={close}>
          <PanelRightClose />
        </button>
      </header>
      {data ? (
        <>
          <div className="canvas-title">
            <div>
              <h2>{data.title}</h2>
              <small>
                {data.server} / {data.tool}
              </small>
            </div>
            <button
              title="重新载入"
              aria-label="重新载入"
              className="icon"
              onClick={() => setVersion((v) => v + 1)}
            >
              <RotateCcw />
            </button>
          </div>
          <iframe
            key={version}
            ref={frame}
            title={data.title}
            sandbox="allow-scripts"
            referrerPolicy="no-referrer"
            srcDoc={
              '<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="' +
              policy +
              '"><meta name="viewport" content="width=device-width,initial-scale=1">' +
              data.html
            }
            onLoad={() =>
              frame.current?.contentWindow?.postMessage(
                { type: "learning:init", values: values.current },
                "*",
              )
            }
          />
          {notice && (
            <small className="frame-status" role="status">
              {notice}
            </small>
          )}
        </>
      ) : (
        <p className="quiet">{error || "正在打开画布…"}</p>
      )}
    </aside>
  );
}
