"use client";

import { Eraser } from "lucide-react";
import { useEffect, useRef, useState } from "react";

/** Pointer-friendly PNG signature pad for written clinician consent. */
export function SignaturePad({
  onChange,
  disabled = false,
}: {
  onChange: (dataUrl: string | null) => void;
  disabled?: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const hasStrokeRef = useRef(false);
  const [hasStroke, setHasStroke] = useState(false);

  const resetCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    hasStrokeRef.current = false;
    setHasStroke(false);
    onChange(null);
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#3d2b25";
    ctx.lineWidth = 2.6;
  }, []);

  const coords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (disabled) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    canvas.setPointerCapture(e.pointerId);
    const { x, y } = coords(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
    drawingRef.current = true;
    hasStrokeRef.current = true;
    setHasStroke(true);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || disabled) return;
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    const { x, y } = coords(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const finishStroke = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    const canvas = canvasRef.current;
    if (canvas && hasStrokeRef.current) {
      onChange(canvas.toDataURL("image/png"));
    }
  };

  return (
    <div className="space-y-1.5">
      <div className="relative overflow-hidden rounded-[12px] border border-dashed border-cocoa-300 bg-white">
        <canvas
          ref={canvasRef}
          width={520}
          height={150}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={finishStroke}
          onPointerCancel={finishStroke}
          className="h-36 w-full touch-none cursor-crosshair"
          aria-label="Signature box — draw your signature here"
        />
        {!hasStroke && (
          <span className="pointer-events-none absolute inset-0 grid place-items-center text-xs font-semibold text-cocoa-400">
            Draw your signature here (mouse or finger)
          </span>
        )}
      </div>
      <div className="flex justify-end">
        <button
          type="button"
          onClick={resetCanvas}
          disabled={!hasStroke || disabled}
          className="inline-flex items-center gap-1 text-xs font-bold text-muted hover:text-cocoa disabled:opacity-40"
        >
          <Eraser className="size-3.5" aria-hidden /> Clear signature
        </button>
      </div>
    </div>
  );
}
