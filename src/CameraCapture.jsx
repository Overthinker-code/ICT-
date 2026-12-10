import React, { useEffect, useRef, useState } from "react";
import { Camera } from "lucide-react";
import { Sheet } from "./Materials.jsx";

export default function CameraCapture({ close, onImage, systemPicker }) {
  const video = useRef(null);
  const [ready, setReady] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    let active = true,
      stream;
    const stop = () => stream?.getTracks().forEach((track) => track.stop());
    async function connect() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: "environment" },
            width: { ideal: 1920 },
            height: { ideal: 1440 },
          },
          audio: false,
        });
        if (!active) {
          stop();
          return;
        }
        video.current.srcObject = stream;
        await video.current.play();
        if (active) setReady(true);
      } catch (e) {
        if (active)
          setError(
            e.name === "NotAllowedError"
              ? "浏览器未获得摄像头权限。可使用系统相机或选择已有题图。"
              : "暂时无法打开摄像头。可使用系统相机或选择已有题图。",
          );
        stop();
      }
    }
    void connect();
    return () => {
      active = false;
      stop();
    };
  }, []);
  function capture() {
    const current = video.current;
    if (!ready || !current.videoWidth) return;
    setReady(false);
    const canvas = document.createElement("canvas");
    const scale = Math.min(
      1,
      2400 / Math.max(current.videoWidth, current.videoHeight),
    );
    canvas.width = Math.round(scale * current.videoWidth);
    canvas.height = Math.round(scale * current.videoHeight);
    canvas
      .getContext("2d")
      .drawImage(current, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!video.current) return;
        if (!blob) {
          setError("拍摄失败，可以重试或选择已有图片。");
          setReady(true);
          return;
        }
        onImage(
          new File([blob], "拍照题图-" + Date.now() + ".jpg", {
            type: "image/jpeg",
          }),
        );
        close();
      },
      "image/jpeg",
      0.94,
    );
  }
  return (
    <Sheet title="拍照选题" close={close} wide>
      {error ? (
        <p role="status" className="picker-note">
          {error}
        </p>
      ) : (
        <video
          className="question-camera"
          aria-label="题图取景"
          ref={video}
          autoPlay
          muted
          playsInline
        />
      )}
      <div className="picker-actions">
        <button type="button" disabled={!ready} onClick={capture}>
          <Camera size={16} /> 拍下题目
        </button>
        <button type="button" onClick={systemPicker}>
          使用系统相机或照片
        </button>
      </div>
    </Sheet>
  );
}
