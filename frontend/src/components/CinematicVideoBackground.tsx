"use client";

import React, { useEffect, useRef, useState } from "react";

export interface BackgroundVideoSlide {
  id: string;
  label: string;
  videoUrl: string;
  mobileVideoUrl?: string;
  posterUrl: string;
}

interface CinematicVideoBackgroundProps {
  slides: BackgroundVideoSlide[];
  intervalMs?: number;
  muted?: boolean;
  overlayClassName?: string;
  className?: string;
  onActiveSlideChange?: (slide: BackgroundVideoSlide, index: number) => void;
}

export function CinematicVideoBackground({
  slides,
  intervalMs = 10000,
  muted = true,
  overlayClassName = "bg-gradient-to-b from-[#090D16]/75 via-[#090D16]/40 to-[#090D16]/85",
  className = "",
  onActiveSlideChange,
}: CinematicVideoBackgroundProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoARef = useRef<HTMLVideoElement>(null);
  const videoBRef = useRef<HTMLVideoElement>(null);

  const [activeLayer, setActiveLayer] = useState<"A" | "B">("A");
  const [layerAIndex, setLayerAIndex] = useState(0);
  const [layerBIndex, setLayerBIndex] = useState(slides.length > 1 ? 1 : 0);
  const [isInView, setIsInView] = useState(true);
  const [isMobile, setIsMobile] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const [failedUrls, setFailedUrls] = useState<Record<string, boolean>>({});

  const safeSlides = slides.length > 0 ? slides : [];
  const currentIndex = activeLayer === "A" ? layerAIndex : layerBIndex;
  const currentSlide = safeSlides[currentIndex] || safeSlides[0];

  // Detect mobile viewport & prefers-reduced-motion
  useEffect(() => {
    if (typeof window === "undefined") return;
    const mobileMq = window.matchMedia("(max-width: 767px)");
    const motionMq = window.matchMedia("(prefers-reduced-motion: reduce)");

    const update = () => {
      setIsMobile(mobileMq.matches);
      setPrefersReducedMotion(motionMq.matches);
    };
    update();
    mobileMq.addEventListener?.("change", update);
    motionMq.addEventListener?.("change", update);
    return () => {
      mobileMq.removeEventListener?.("change", update);
      motionMq.removeEventListener?.("change", update);
    };
  }, []);

  // Pause background videos when scrolled out of viewport to save CPU/battery
  useEffect(() => {
    const node = containerRef.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    const obs = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) setIsInView(entry.isIntersecting);
      },
      { threshold: 0.05 }
    );
    obs.observe(node);
    return () => obs.disconnect();
  }, []);

  // Sync mute & play/pause state with viewport visibility
  useEffect(() => {
    const activeEl = activeLayer === "A" ? videoARef.current : videoBRef.current;
    const inactiveEl = activeLayer === "A" ? videoBRef.current : videoARef.current;

    if (activeEl) {
      activeEl.muted = muted;
      if (isInView && !prefersReducedMotion) {
        activeEl.play().catch(() => {});
      } else {
        activeEl.pause();
      }
    }
    if (inactiveEl) {
      inactiveEl.muted = true;
      inactiveEl.pause();
    }
  }, [activeLayer, isInView, muted, prefersReducedMotion]);

  // Notify parent of active slide
  useEffect(() => {
    if (currentSlide && onActiveSlideChange) {
      onActiveSlideChange(currentSlide, currentIndex);
    }
  }, [currentIndex, currentSlide?.id]);

  // Intelligent 8-12s rotation with preloaded next-layer crossfade
  useEffect(() => {
    if (safeSlides.length <= 1 || prefersReducedMotion || !isInView) return;
    const timer = setInterval(() => {
      const nextIdx = (currentIndex + 1) % safeSlides.length;
      const upcomingIdx = (nextIdx + 1) % safeSlides.length;

      if (activeLayer === "A") {
        setLayerBIndex(nextIdx);
        setActiveLayer("B");
        setTimeout(() => setLayerAIndex(upcomingIdx), 1100);
      } else {
        setLayerAIndex(nextIdx);
        setActiveLayer("A");
        setTimeout(() => setLayerBIndex(upcomingIdx), 1100);
      }
    }, intervalMs);

    return () => clearInterval(timer);
  }, [safeSlides.length, currentIndex, activeLayer, intervalMs, prefersReducedMotion, isInView]);

  if (!currentSlide) return null;

  const resolveSrc = (slide: BackgroundVideoSlide) =>
    isMobile && slide.mobileVideoUrl ? slide.mobileVideoUrl : slide.videoUrl;

  const slideA = safeSlides[layerAIndex] || currentSlide;
  const slideB = safeSlides[layerBIndex] || currentSlide;
  const srcA = resolveSrc(slideA);
  const srcB = resolveSrc(slideB);

  return (
    <div ref={containerRef} className={`absolute inset-0 w-full h-full overflow-hidden pointer-events-none ${className}`}>
      {/* Always-present high-res poster fallback */}
      <img
        src={currentSlide.posterUrl}
        alt={currentSlide.label}
        className="absolute inset-0 w-full h-full object-cover transition-opacity duration-700"
      />

      {!prefersReducedMotion && !failedUrls[srcA] && (
        <video
          ref={videoARef}
          key={`layerA-${srcA}`}
          src={srcA}
          poster={slideA.posterUrl}
          autoPlay
          loop
          muted={activeLayer === "A" ? muted : true}
          playsInline
          preload="auto"
          onError={() => setFailedUrls((prev) => ({ ...prev, [srcA]: true }))}
          className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-1000 ease-in-out ${
            activeLayer === "A" ? "opacity-100" : "opacity-0"
          }`}
        />
      )}

      {safeSlides.length > 1 && !prefersReducedMotion && !failedUrls[srcB] && (
        <video
          ref={videoBRef}
          key={`layerB-${srcB}`}
          src={srcB}
          poster={slideB.posterUrl}
          autoPlay
          loop
          muted={activeLayer === "B" ? muted : true}
          playsInline
          preload="metadata"
          onError={() => setFailedUrls((prev) => ({ ...prev, [srcB]: true }))}
          className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-1000 ease-in-out ${
            activeLayer === "B" ? "opacity-100" : "opacity-0"
          }`}
        />
      )}

      {/* Editorial Luxury Scrim */}
      <div className={`absolute inset-0 pointer-events-none ${overlayClassName}`} />
    </div>
  );
}
