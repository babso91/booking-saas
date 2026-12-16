"use client";

import { useRef, useState, type PointerEvent } from "react";

import { Button, type ButtonState } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";

export type SignatureReceipt = {
  signerName: string;
  signedAt: string;
  fingerprint: string;
  dataUrl: string;
};

async function computeFingerprint(input: string): Promise<string> {
  if (typeof window !== "undefined" && window.crypto?.subtle) {
    const bytes = new TextEncoder().encode(input);
    const hash = await window.crypto.subtle.digest("SHA-256", bytes);
    return Array.from(new Uint8Array(hash))
      .slice(0, 8)
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("")
      .toUpperCase();
  }
  let acc = 2166136261;
  for (let i = 0; i < input.length; i++) {
    acc ^= input.charCodeAt(i);
    acc = Math.imul(acc, 16777619);
  }
  return (acc >>> 0).toString(16).padStart(8, "0").toUpperCase();
}

/**
 * Tactile handwritten signature pad (touch, stylus, mouse) with timestamped
 * fingerprint for on-site consent and pre-visit waivers.
 */
export function SignaturePad({
  attestationText,
  onSigned,
}: {
  attestationText: string;
  onSigned?: (receipt: SignatureReceipt) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const [hasStroke, setHasStroke] = useState(false);
  const [signerName, setSignerName] = useState("");
  const [receipt, setReceipt] = useState<SignatureReceipt | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmState, setConfirmState] = useState<ButtonState>("idle");

  function pointOf(e: PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / Math.max(1, rect.width);
    const scaleY = canvas.height / Math.max(1, rect.height);
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  }

  function onPointerDown(e: PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    canvas.setPointerCapture?.(e.pointerId);
    drawing.current = true;
    const { x, y } = pointOf(e);
    ctx.strokeStyle = "#18181b";
    ctx.lineWidth = 2.6;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 0.5, y + 0.5);
    ctx.stroke();
    setHasStroke(true);
    setReceipt(null);
    setConfirmState("idle");
    setError(null);
  }

  function onPointerMove(e: PointerEvent<HTMLCanvasElement>) {
    if (!drawing.current) return;
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    const { x, y } = pointOf(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  }

  function onPointerUp() {
    drawing.current = false;
  }

  function handleClear() {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (canvas && ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    setHasStroke(false);
    setReceipt(null);
    setConfirmState("idle");
    setError(null);
  }

  async function handleConfirm() {
    setError(null);
    if (!signerName.trim()) {
      setError("Indiquez votre prénom et nom avant de valider.");
      return;
    }
    if (!hasStroke) {
      setError("Tracez votre signature dans le cadre ci-dessus.");
      return;
    }
    setConfirmState("loading");
    const canvas = canvasRef.current;
    let dataUrl = "";
    try {
      dataUrl = canvas?.toDataURL?.("image/png") ?? "";
    } catch {
      dataUrl = "";
    }
    const signedAt = new Date().toISOString();
    const fingerprint = await computeFingerprint(
      `${signerName.trim()}|${signedAt}|${attestationText}|${dataUrl.slice(0, 128)}`,
    );
    const next: SignatureReceipt = {
      signerName: signerName.trim(),
      signedAt,
      fingerprint,
      dataUrl,
    };
    setReceipt(next);
    setConfirmState("success");
    onSigned?.(next);
  }

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-line bg-paper p-4">
      <p className="text-[13px] leading-relaxed text-ink-soft">
        {attestationText}
      </p>

      <label className="flex flex-col gap-1 text-[12.5px] font-medium text-ink-soft">
        Prénom et nom du signataire
        <input
          type="text"
          placeholder="Ex. Sarah Benali"
          value={signerName}
          onChange={(e) => {
            setSignerName(e.target.value);
            setReceipt(null);
            setConfirmState("idle");
          }}
          className="h-10 rounded-xl border border-line bg-paper-raised px-3 text-[14px] text-ink"
        />
      </label>

      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between text-[12px] text-ink-muted">
          <span>Signez au doigt ou à la souris</span>
          <Button type="button" variant="ghost" size="md" onClick={handleClear}>
            Effacer
          </Button>
        </div>
        <canvas
          ref={canvasRef}
          width={560}
          height={150}
          aria-label="Zone de signature manuscrite"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerLeave={onPointerUp}
          className="h-32 w-full cursor-crosshair touch-none rounded-xl border border-dashed border-line-strong bg-white"
        />
      </div>

      {error ? <Notice tone="error">{error}</Notice> : null}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button
          type="button"
          variant="primary"
          size="md"
          state={confirmState}
          loadingLabel="Validation…"
          successLabel="Signé"
          onClick={() => void handleConfirm()}
        >
          Valider la signature horodatée
        </Button>
        {receipt ? (
          <Notice tone="success">
            Signé par {receipt.signerName} · Empreinte {receipt.fingerprint}
          </Notice>
        ) : null}
      </div>
    </div>
  );
}
