"use client";

import React from "react";
import Link from "next/link";

interface PubliqLogoProps {
  variant?: "full" | "emblem";
  size?: "sm" | "md" | "lg";
  href?: string;
  subtitle?: string;
  className?: string;
}

export function PubliqLogo({
  variant = "full",
  size = "md",
  href,
  subtitle,
  className = "",
}: PubliqLogoProps) {
  const heightClass =
    size === "sm"
      ? "h-8 sm:h-9"
      : size === "lg"
      ? "h-12 sm:h-14 md:h-16"
      : "h-10 sm:h-11 md:h-12";

  const src = variant === "emblem" ? "/logo-badge.png?v=7" : "/logo.png?v=7";

  const content = (
    <div className={`inline-flex items-center gap-2.5 shrink-0 ${className}`}>
      <img
        src={src}
        alt="PUBLIQ Bar & Restaurant"
        className={`${heightClass} w-auto object-contain select-none`}
      />
      {subtitle && (
        <div className="hidden sm:flex flex-col leading-tight">
          <span className="text-sm font-extrabold tracking-tight text-slate-900">
            PUBLIQ
          </span>
          <span className="text-[11px] font-bold uppercase tracking-wider bg-gradient-to-r from-blue-600 to-purple-600 bg-clip-text text-transparent">
            {subtitle}
          </span>
        </div>
      )}
    </div>
  );

  if (href) {
    return (
      <Link href={href} className="inline-flex items-center focus:outline-none">
        {content}
      </Link>
    );
  }
  return content;
}
