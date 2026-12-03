"use client";

import { useEffect, useRef, useState, type ImgHTMLAttributes } from "react";
import { useAuth } from "@/context/AuthContext";
import { fetchPhotoBlob, isProtectedPhoto } from "@/lib/photo-access";

export function PhotoImage({ src = "", alt, className, onError, onLoad, ...props }: ImgHTMLAttributes<HTMLImageElement> & { src: string }) {
  const { token, isLoading } = useAuth();
  const protectedPhoto = isProtectedPhoto(src);
  const sourceKey = `${src}\u0000${token || ""}`;
  const [retryKey, setRetryKey] = useState<string | null>(null);
  const [fallback, setFallback] = useState<{ key: string; url: string } | null>(null);
  const [failureKey, setFailureKey] = useState<string | null>(null);
  const fallbackUrl = useRef<string | null>(null);

  // Prefer a normal authenticated image request so the browser can load many
  // photos concurrently and reuse its private HTTP cache. Use Bearer fetch only
  // as a fallback for embedded browsers that do not send the session cookie.
  useEffect(() => {
    if (!protectedPhoto || !token || retryKey !== sourceKey) return;
    const controller = new AbortController();
    let objectUrl: string | null = null;
    void fetchPhotoBlob(src, token, AbortSignal.any([controller.signal, AbortSignal.timeout(30_000)]))
      .then(blob => {
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(blob);
        fallbackUrl.current = objectUrl;
        setFallback({ key: sourceKey, url: objectUrl });
        setFailureKey(null);
      })
      .catch(() => { if (!controller.signal.aborted) setFailureKey(sourceKey); });
    return () => {
      controller.abort();
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
        if (fallbackUrl.current === objectUrl) fallbackUrl.current = null;
      }
    };
  }, [protectedPhoto, retryKey, sourceKey, src, token]);

  const handleError: ImgHTMLAttributes<HTMLImageElement>["onError"] = event => {
    onError?.(event);
    if (!protectedPhoto || !token || fallback?.key === sourceKey) setFailureKey(sourceKey);
    else setRetryKey(sourceKey);
  };
  const handleLoad: ImgHTMLAttributes<HTMLImageElement>["onLoad"] = event => {
    setFailureKey(null);
    onLoad?.(event);
  };

  if (protectedPhoto && (isLoading || !token)) {
    return <span className={`${className || ""} inline-flex min-h-16 items-center justify-center bg-slate-100 p-2 text-center text-xs text-slate-500`} role="status">
      {isLoading ? "로그인 확인 중…" : "로그인이 필요합니다."}
    </span>;
  }
  if (protectedPhoto && failureKey === sourceKey) {
    return <span className={`${className || ""} inline-flex min-h-16 items-center justify-center bg-slate-100 p-2 text-center text-xs text-slate-500`} role="status">사진을 불러오지 못했습니다.</span>;
  }

  // eslint-disable-next-line @next/next/no-img-element
  return <img {...props} key={sourceKey} src={fallback?.key === sourceKey ? fallback.url : src} alt={alt} className={className} onError={handleError} onLoad={handleLoad} />;
}
