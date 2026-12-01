"use client";
/**
 * Prise de photo directe avec la caméra de l'ordinateur ou du téléphone (getUserMedia) : le navigateur demande
 * l'autorisation ; en cas de refus ou d'absence de caméra, un message clair est affiché et l'appareil photo du
 * système (sélecteur de fichier « capture ») reste proposé.
 */
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useT } from "@/components/providers";
import { Btn } from "@/components/ui";

export function CameraCapture({ onShot, onClose }: { onShot: (b: Blob) => void; onClose: () => void }) {
  const t = useT();
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const [facing, setFacing] = useState<"environment" | "user">("environment");
  const [err, setErr] = useState<"prod.cam.unsupported" | "prod.cam.denied" | "prod.cam.none" | "prod.cam.error" | null>(null);
  const [count, setCount] = useState(0);
  useEffect(() => {
    let stop = false;
    (async () => {
      setErr(null);
      if (!navigator.mediaDevices?.getUserMedia) { setErr("prod.cam.unsupported"); return; }
      try {
        const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
        if (stop) { s.getTracks().forEach((x) => x.stop()); return; }
        stream.current = s;
        if (video.current) { video.current.srcObject = s; await video.current.play().catch(() => undefined); }
      } catch (e) {
        const n = (e as DOMException)?.name;
        setErr(n === "NotAllowedError" || n === "SecurityError" ? "prod.cam.denied" : n === "NotFoundError" || n === "OverconstrainedError" ? "prod.cam.none" : "prod.cam.error");
      }
    })();
    return () => { stop = true; stream.current?.getTracks().forEach((x) => x.stop()); stream.current = null; };
  }, [facing]);
  const shoot = () => {
    const v = video.current; if (!v || !v.videoWidth) return;
    const c = document.createElement("canvas"); c.width = v.videoWidth; c.height = v.videoHeight;
    c.getContext("2d")!.drawImage(v, 0, 0);
    c.toBlob((b) => { if (b) { onShot(b); setCount((n) => n + 1); } }, "image/jpeg", 0.92);
  };
  // Portail vers <body> : la fenêtre plein écran n'est jamais rognée par un conteneur parent (liste, carte défilante).
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={t("prod.cam.title")} className="fixed inset-0 z-50 flex flex-col bg-black/90 p-3" data-testid="camera-dialog">
      <div className="flex items-center justify-between text-white"><strong>{t("prod.cam.title")}</strong><button className="rounded px-3 py-1 text-lg" aria-label={t("c.close")} onClick={onClose}>✕</button></div>
      <div className="relative my-2 flex min-h-0 flex-1 items-center justify-center">
        {err ? <p className="max-w-md rounded-lg bg-white p-4 text-sm text-[var(--danger)]" data-testid="camera-error">{t(err)}</p>
          : <video ref={video} playsInline muted className="max-h-full max-w-full rounded-lg" data-testid="camera-video" />}
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2">
        {!err && <Btn data-testid="camera-shoot" onClick={shoot} className="!px-6 !py-3 text-base">📷 {t("prod.cam.shoot")}</Btn>}
        {!err && <Btn kind="ghost" className="!text-white" onClick={() => setFacing(facing === "environment" ? "user" : "environment")}>{t("prod.cam.switch")}</Btn>}
        <Btn kind="ghost" className="!text-white" data-testid="camera-done" onClick={onClose}>{count ? t("prod.cam.done", { n: count }) : t("c.cancel")}</Btn>
      </div>
    </div>,
    document.body,
  );
}
