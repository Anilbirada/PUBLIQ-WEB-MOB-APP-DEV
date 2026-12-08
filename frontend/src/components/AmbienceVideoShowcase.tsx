"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Maximize2,
  Pause,
  Play,
  Volume2,
  VolumeX,
  Loader2,
  AlertCircle,
} from "lucide-react";

export interface AmbienceVideoItem {
  id: string;
  title: string;
  subtitle: string;
  videoUrl: string;
  posterUrl: string;
  durationLabel: string;
  isPortrait?: boolean;
}

export const AMBIENCE_PLAYLIST: AmbienceVideoItem[] = [
  {
    id: "amb-uploaded-1",
    title: "Evenings at PUBLIQ",
    subtitle: "Signature Live Ambience & Hospitality",
    videoUrl: "/videos/evenings-publiq-1.mp4",
    posterUrl: "/videos/evenings-publiq-1.jpg",
    durationLabel: "1:05",
    isPortrait: true,
  },
  {
    id: "amb-hall-2",
    title: "The Blossom Dining Hall",
    subtitle: "Illuminated Floral Dining & Velvet Booths",
    videoUrl: "/videos/ambience.mp4",
    posterUrl: "/videos/ambience.mp4.thumb.jpg",
    durationLabel: "0:10",
    isPortrait: false,
  },
  {
    id: "amb-bar-3",
    title: "Spirits Cellar & Single Malts",
    subtitle: "Curated Bar & Craft Cocktails",
    videoUrl: "/videos/bar.mp4",
    posterUrl: "/videos/bar.mp4.thumb.jpg",
    durationLabel: "0:10",
    isPortrait: false,
  },
  {
    id: "amb-cocktails-4",
    title: "Handcrafted Cocktails",
    subtitle: "Smoked Bourbon & Botanical Elixirs",
    videoUrl: "/videos/cocktails.mp4",
    posterUrl: "/images/publiq/drinks/publiq-gold-elixir.webp",
    durationLabel: "0:10",
    isPortrait: false,
  },
  {
    id: "amb-food-5",
    title: "Fresh Charcoal Tandoor",
    subtitle: "Live Open Kitchen & Awadhi Flavors",
    videoUrl: "/videos/food.mp4",
    posterUrl: "/images/publiq/food/tandoori-mixed-grill.webp",
    durationLabel: "0:10",
    isPortrait: false,
  },
  {
    id: "amb-party-6",
    title: "Weekend Live DJ & Nightlife",
    subtitle: "High-Energy Evenings Under the Lights",
    videoUrl: "/videos/party.mp4?v=3",
    posterUrl: "/videos/party.mp4.thumb.jpg",
    durationLabel: "0:10",
    isPortrait: false,
  },
];

export function AmbienceVideoShowcase() {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  const [activeIndex, setActiveIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);
  const [isMuted, setIsMuted] = useState(true);
  const [isLoading, setIsLoading] = useState(true);
  const [hasError, setHasError] = useState(false);

  const activeVideo = AMBIENCE_PLAYLIST[activeIndex];

  const goToVideo = (index: number) => {
    const nextIdx = (index + AMBIENCE_PLAYLIST.length) % AMBIENCE_PLAYLIST.length;
    setHasError(false);
    setIsLoading(true);
    setActiveIndex(nextIdx);
    setIsPlaying(true);
  };

  const handleNext = () => goToVideo(activeIndex + 1);
  const handlePrev = () => goToVideo(activeIndex - 1);

  // Attempt graceful muted autoplay whenever the active video changes
  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    el.muted = isMuted;
    if (isPlaying) {
      const playPromise = el.play();
      if (playPromise && typeof playPromise.catch === "function") {
        playPromise.catch(() => {
          // Browser blocked unmuted or background autoplay; fall back cleanly to paused state
          setIsPlaying(false);
          setIsLoading(false);
        });
      }
    }
  }, [activeIndex]);

  const togglePlayPause = () => {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) {
      el.play()
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));
    } else {
      el.pause();
      setIsPlaying(false);
    }
  };

  const toggleMute = () => {
    const el = videoRef.current;
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    if (el) el.muted = nextMuted;
  };

  const handleFullscreen = () => {
    const container = containerRef.current;
    const vid = videoRef.current as any;
    if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
      return;
    }
    if (container?.requestFullscreen) {
      container.requestFullscreen().catch(() => {
        vid?.webkitEnterFullscreen?.();
      });
    } else if (vid?.webkitEnterFullscreen) {
      vid.webkitEnterFullscreen();
    }
  };

  return (
    <div className="space-y-3">
      <div
        ref={containerRef}
        className="relative rounded-3xl overflow-hidden border border-slate-200 shadow-xl bg-slate-950 group"
      >
        {/* Soft ambient poster backdrop for portrait videos so aspect ratio is preserved cleanly */}
        {activeVideo.isPortrait && (
          <img
            src={activeVideo.posterUrl}
            alt=""
            aria-hidden="true"
            className="absolute inset-0 w-full h-full object-cover blur-2xl opacity-35 scale-110 pointer-events-none"
          />
        )}

        {/* Single Active Video Player (preserves complete duration & original aspect ratio) */}
        <video
          ref={videoRef}
          key={activeVideo.id}
          src={activeVideo.videoUrl}
          poster={activeVideo.posterUrl}
          autoPlay
          muted={isMuted}
          playsInline
          preload="metadata"
          onLoadStart={() => {
            setIsLoading(true);
            setHasError(false);
          }}
          onWaiting={() => setIsLoading(true)}
          onCanPlay={() => setIsLoading(false)}
          onPlaying={() => {
            setIsLoading(false);
            setIsPlaying(true);
          }}
          onPause={() => setIsPlaying(false)}
          onEnded={handleNext}
          onError={() => {
            setIsLoading(false);
            setHasError(true);
          }}
          className={`relative z-10 w-full h-[400px] sm:h-[500px] transition-opacity duration-500 ${
            activeVideo.isPortrait ? "object-contain" : "object-cover"
          }`}
        />

        {/* Subtle gradient overlay for text & control readability */}
        <div className="absolute inset-0 z-20 bg-gradient-to-t from-slate-950/60 via-transparent to-slate-950/25 pointer-events-none" />

        {/* Loading Spinner */}
        {isLoading && !hasError && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-slate-950/30 pointer-events-none">
            <div className="flex items-center gap-2 px-4 py-2 rounded-full bg-white/90 text-slate-900 text-xs font-bold shadow-lg">
              <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
              <span>Loading video...</span>
            </div>
          </div>
        )}

        {/* Error Fallback */}
        {hasError && (
          <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-slate-950/80 text-white p-6 text-center gap-3">
            <AlertCircle className="w-8 h-8 text-amber-400" />
            <p className="text-sm font-semibold">Unable to load this ambience clip.</p>
            <button
              type="button"
              onClick={handleNext}
              className="px-4 py-2 rounded-full bg-white text-slate-900 text-xs font-bold cursor-pointer"
            >
              Play Next Video
            </button>
          </div>
        )}

        {/* Top Playback Controls Bar */}
        <div className="absolute top-4 left-4 right-4 z-30 flex items-center justify-between gap-2">
          <span className="px-3 py-1 rounded-full bg-white/90 backdrop-blur-xs text-slate-900 text-[11px] font-bold shadow-sm">
            Video {activeIndex + 1} / {AMBIENCE_PLAYLIST.length} · {activeVideo.durationLabel}
          </span>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={togglePlayPause}
              aria-label={isPlaying ? "Pause video" : "Play video"}
              className="p-2 rounded-full bg-white/90 hover:bg-white text-slate-900 shadow-sm transition cursor-pointer"
            >
              {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={toggleMute}
              aria-label={isMuted ? "Unmute video audio" : "Mute video audio"}
              className="p-2 rounded-full bg-white/90 hover:bg-white text-slate-900 shadow-sm transition cursor-pointer"
            >
              {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4 text-blue-600" />}
            </button>
            <button
              type="button"
              onClick={handleFullscreen}
              aria-label="Fullscreen video"
              className="p-2 rounded-full bg-white/90 hover:bg-white text-slate-900 shadow-sm transition cursor-pointer"
            >
              <Maximize2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Previous / Next Navigation Arrows */}
        <button
          type="button"
          onClick={handlePrev}
          aria-label="Previous ambience video"
          className="absolute left-3 top-1/2 -translate-y-1/2 z-30 p-2.5 rounded-full bg-white/90 hover:bg-white text-slate-900 shadow-md transition cursor-pointer"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>
        <button
          type="button"
          onClick={handleNext}
          aria-label="Next ambience video"
          className="absolute right-3 top-1/2 -translate-y-1/2 z-30 p-2.5 rounded-full bg-white/90 hover:bg-white text-slate-900 shadow-md transition cursor-pointer"
        >
          <ChevronRight className="w-5 h-5" />
        </button>

        {/* Preserved Luxury White Information Card */}
        <div className="absolute bottom-5 left-4 right-4 sm:left-6 sm:right-6 z-30 p-4 sm:p-5 rounded-2xl bg-white border border-[#D4AF37]/40 flex items-center justify-between gap-3 shadow-xl">
          <div className="min-w-0">
            <span className="text-[10px] font-cinzel uppercase tracking-widest text-[#B8860B] font-bold">
              LIVE AMBIENCE
            </span>
            <h4 className="font-serif text-base sm:text-lg font-bold text-slate-900 truncate">
              Evenings at PUBLIQ
            </h4>
            <p className="text-[11px] text-slate-500 truncate">{activeVideo.title} — {activeVideo.subtitle}</p>
          </div>
          <a
            href="/reservations"
            className="shrink-0 px-4 sm:px-5 py-2.5 rounded-full bg-gradient-to-r from-[#0B0F19] to-[#1E293B] border border-[#D4AF37]/70 text-[#F7E29C] font-cinzel font-bold text-xs uppercase shadow-md hover:from-[#D4AF37] hover:to-[#B8860B] hover:text-[#0B0F19] transition-all"
          >
            BOOK TABLE
          </a>
        </div>
      </div>

      {/* Indicator Dots + Thumbnail Preview Strip */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-center gap-1.5">
          {AMBIENCE_PLAYLIST.map((vid, idx) => (
            <button
              key={vid.id}
              type="button"
              onClick={() => goToVideo(idx)}
              aria-label={`Play ${vid.title}`}
              className={`h-2 rounded-full transition-all cursor-pointer ${
                idx === activeIndex ? "w-7 bg-[#D4AF37]" : "w-2 bg-slate-300 hover:bg-slate-400"
              }`}
            />
          ))}
        </div>

        <div className="flex gap-2 overflow-x-auto pb-1">
          {AMBIENCE_PLAYLIST.map((vid, idx) => {
            const active = idx === activeIndex;
            return (
              <button
                key={vid.id}
                type="button"
                onClick={() => goToVideo(idx)}
                className={`shrink-0 flex items-center gap-2 p-1.5 pr-3 rounded-xl border text-left transition cursor-pointer ${
                  active
                    ? "bg-[#0B0F19] text-white border-[#D4AF37] shadow-sm"
                    : "bg-white/80 border-slate-200 hover:border-[#D4AF37]/50"
                }`}
              >
                <img
                  src={vid.posterUrl}
                  alt={vid.title}
                  loading="lazy"
                  className="w-12 h-9 rounded-lg object-cover bg-slate-200"
                />
                <div>
                  <div className={`text-[11px] font-bold leading-tight max-w-[120px] truncate ${active ? "text-[#F7E29C]" : "text-slate-900"}`}>
                    {vid.title}
                  </div>
                  <div className={`text-[10px] ${active ? "text-slate-300" : "text-slate-500"}`}>{vid.durationLabel}</div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
