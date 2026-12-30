"use client";

import { Camera, CameraOff, CheckCircle2, ImageUp, Loader2, QrCode, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

interface BarcodeDetectorResult {
  rawValue?: string;
}

interface BarcodeDetectorLike {
  detect(source: ImageBitmapSource): Promise<BarcodeDetectorResult[]>;
}

interface QrPaymentScannerProps {
  autoStart?: boolean;
  onDetected: (value: string) => void;
  onClose?: () => void;
  label?: string;
}

function extractPaymentReference(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  try {
    if (trimmed.toLowerCase().startsWith("upi://")) {
      const url = new URL(trimmed);
      const tr = url.searchParams.get("tr") ?? url.searchParams.get("txn") ?? url.searchParams.get("tn");
      const pa = url.searchParams.get("pa");
      if (tr) return tr.slice(0, 64);
      if (pa) return `UPI:${pa}`.slice(0, 64);
    }
  } catch {
    // Fall back to trimmed raw value.
  }
  return trimmed.slice(0, 64);
}

/**
 * Reusable camera + photo QR scanner for UPI / QR payment workflows.
 * - Opens the rear camera automatically when `autoStart` is true (on HTTPS or localhost).
 * - Cleans up all MediaStream tracks automatically on stop/unmount.
 * - Falls back honestly to photo capture (`capture="environment"`) or manual reference
 *   when live camera access is blocked (e.g., plain HTTP LAN) or BarcodeDetector is unavailable.
 */
export function QrPaymentScanner({
  autoStart = true,
  onDetected,
  onClose,
  label = "UPI / QR Scanner",
}: QrPaymentScannerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const mountedRef = useRef(true);

  const [status, setStatus] = useState<"idle" | "starting" | "scanning" | "detected" | "error">("idle");
  const [message, setMessage] = useState<string | null>(null);
  const [detectedRef, setDetectedRef] = useState<string | null>(null);
  const [supportsDetector, setSupportsDetector] = useState(true);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const handleMatch = useCallback(
    (rawValue: string) => {
      const parsed = extractPaymentReference(rawValue);
      if (!parsed) return;
      stopCamera();
      setDetectedRef(parsed);
      setStatus("detected");
      setMessage(`QR read: ${parsed}. Please confirm the payment was actually received.`);
      onDetected(parsed);
    },
    [onDetected, stopCamera],
  );

  const startCamera = useCallback(async () => {
    stopCamera();
    setMessage(null);
    setDetectedRef(null);

    if (typeof window === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setStatus("error");
      setMessage(
        "Live camera requires HTTPS or localhost. Use 'Capture / Upload QR Photo' or enter the UPI reference below.",
      );
      return;
    }

    setStatus("starting");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      });
      if (!mountedRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      streamRef.current = stream;
      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        await video.play();
      }
      setStatus("scanning");

      const Ctor = (window as unknown as {
        BarcodeDetector?: new (opts: { formats: string[] }) => BarcodeDetectorLike;
      }).BarcodeDetector;

      if (!Ctor) {
        setSupportsDetector(false);
        setMessage(
          "Camera is open. Your browser does not support automatic QR decoding — capture a QR photo or enter the UPI reference below.",
        );
        return;
      }

      const detector = new Ctor({ formats: ["qr_code"] });
      setSupportsDetector(true);

      const scanFrame = async () => {
        if (!mountedRef.current || !videoRef.current || !streamRef.current) return;
        try {
          if (videoRef.current.readyState >= 2) {
            const barcodes = await detector.detect(videoRef.current);
            const match = barcodes.find((b) => typeof b.rawValue === "string" && b.rawValue.trim().length > 0);
            if (match?.rawValue) {
              handleMatch(match.rawValue);
              return;
            }
          }
        } catch {
          // Ignore transient frame decode errors.
        }
        rafRef.current = window.requestAnimationFrame(() => void scanFrame());
      };

      rafRef.current = window.requestAnimationFrame(() => void scanFrame());
    } catch (err) {
      if (!mountedRef.current) return;
      setStatus("error");
      const name = err instanceof Error ? err.name : "";
      if (name === "NotAllowedError") {
        setMessage("Camera permission was denied. Allow camera access or use 'Capture / Upload QR Photo' below.");
      } else if (name === "NotFoundError") {
        setMessage("No camera was detected on this device. Upload a QR photo or enter the reference manually.");
      } else {
        setMessage(
          "Live camera could not start on this browser/connection (mobile browsers require HTTPS). Use 'Capture / Upload QR Photo' or enter the UPI reference manually.",
        );
      }
    }
  }, [handleMatch, stopCamera]);

  useEffect(() => {
    mountedRef.current = true;
    if (autoStart) {
      void startCamera();
    }
    return () => {
      mountedRef.current = false;
      stopCamera();
    };
  }, [autoStart, startCamera, stopCamera]);

  async function onFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setMessage(null);
    const Ctor = (window as unknown as {
      BarcodeDetector?: new (opts: { formats: string[] }) => BarcodeDetectorLike;
    }).BarcodeDetector;
    if (!Ctor) {
      setMessage(
        `Photo selected (${file.name}). Automatic decoding isn't available in this browser — enter the UPI reference printed on the receipt below.`,
      );
      return;
    }
    try {
      const bitmap = await createImageBitmap(file);
      const detector = new Ctor({ formats: ["qr_code"] });
      const results = await detector.detect(bitmap);
      bitmap.close?.();
      const first = results.find((r) => r.rawValue?.trim());
      if (first?.rawValue) {
        handleMatch(first.rawValue);
      } else {
        setMessage("No QR code found in that image. Try a clearer photo or enter the reference manually.");
      }
    } catch {
      setMessage("Could not decode that image. Enter the UPI reference manually.");
    } finally {
      event.target.value = "";
    }
  }

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border bg-muted/40 p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-sm font-medium text-foreground">
          <QrCode className="size-4 text-cocoa" aria-hidden />
          {label}
        </span>
        <div className="flex items-center gap-1.5">
          {status === "scanning" || status === "starting" ? (
            <button
              type="button"
              onClick={() => {
                stopCamera();
                setStatus("idle");
              }}
              className="inline-flex items-center gap-1 rounded-full bg-card px-2.5 py-1 text-xs font-medium ring-1 ring-border hover:bg-muted"
            >
              <CameraOff className="size-3.5" aria-hidden /> Stop
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void startCamera()}
              className="inline-flex items-center gap-1 rounded-full bg-cocoa px-2.5 py-1 text-xs font-medium text-soft-white hover:bg-cocoa/90"
            >
              <Camera className="size-3.5" aria-hidden /> {status === "detected" ? "Rescan" : "Open camera"}
            </button>
          )}
          {onClose ? (
            <button
              type="button"
              onClick={() => {
                stopCamera();
                onClose();
              }}
              aria-label="Close scanner"
              className="flex size-7 items-center justify-center rounded-full hover:bg-muted"
            >
              <X className="size-4" aria-hidden />
            </button>
          ) : null}
        </div>
      </div>

      <div className={status === "starting" || status === "scanning" ? "relative overflow-hidden rounded-lg bg-ink" : "hidden"}>
        <video
          ref={videoRef}
          playsInline
          muted
          className="aspect-video w-full object-cover"
          aria-label="QR code camera preview"
        />
        {status === "scanning" && supportsDetector ? (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="size-36 rounded-2xl border-2 border-honey shadow-[0_0_0_999px_rgba(39,35,31,0.35)]" />
          </div>
        ) : null}
        {status === "starting" ? (
          <div className="absolute inset-0 flex items-center justify-center gap-2 bg-ink/80 text-xs text-soft-white">
            <Loader2 className="size-4 animate-spin" aria-hidden /> Opening camera…
          </div>
        ) : null}
      </div>

      {status === "detected" && detectedRef ? (
        <p className="flex items-start gap-2 rounded-lg bg-sage/20 px-3 py-2 text-xs text-foreground">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-sage-ink" aria-hidden />
          <span>{message}</span>
        </p>
      ) : message ? (
        <p className="rounded-lg bg-card px-3 py-2 text-xs leading-relaxed text-muted-foreground ring-1 ring-border">
          {message}
        </p>
      ) : null}

      <label className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg bg-card px-3 py-2 text-xs font-medium text-foreground ring-1 ring-border transition hover:bg-muted">
        <ImageUp className="size-4 text-cocoa" aria-hidden />
        Capture / Upload QR Photo
        <input
          type="file"
          accept="image/*"
          capture="environment"
          className="sr-only"
          onChange={(e) => void onFileChange(e)}
        />
      </label>
    </div>
  );
}
