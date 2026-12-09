"use client";

import React, { useState } from "react";
import {
  X,
  Download,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Minimize2,
  FileText,
  ExternalLink,
  RotateCcw,
} from "lucide-react";

interface MenuPdfModalProps {
  isOpen: boolean;
  onClose: () => void;
  menuType: "FOOD" | "BAR";
  pdfUrl?: string | null;
  downloadUrl?: string | null;
  filename?: string | null;
  pageCount?: number | null;
}

export default function MenuPdfModal({
  isOpen,
  onClose,
  menuType,
  pdfUrl,
  downloadUrl,
  filename,
  pageCount,
}: MenuPdfModalProps) {
  const [zoom, setZoom] = useState<number>(100);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);

  if (!isOpen) return null;

  const title = menuType === "FOOD" ? "Official PUBLIQ Food Menu" : "Official PUBLIQ Bar Menu";
  const subtitle =
    menuType === "FOOD"
      ? "Original Restaurant Food Menu PDF"
      : "Original Restaurant Bar & Beverage Menu PDF";

  const effectivePdfUrl = pdfUrl ? `${pdfUrl}#view=FitH&zoom=${zoom}` : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className={`flex flex-col bg-white text-slate-900 shadow-2xl border border-slate-200 overflow-hidden transition-all ${
          isFullscreen
            ? "w-full h-full rounded-none"
            : "w-full max-w-6xl h-[92vh] sm:h-[88vh] rounded-2xl"
        }`}
      >
        {/* Top Toolbar — Pure White with Gradient Accents */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-3.5 bg-white text-slate-900 border-b border-slate-200">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-600 to-purple-600 flex items-center justify-center shrink-0 shadow-sm">
              <FileText className="w-4 h-4 text-white" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold text-slate-900 truncate">
                {title}
              </h2>
              <p className="text-xs text-slate-500 truncate">
                {filename || subtitle}
                {pageCount ? ` • ${pageCount} ${pageCount === 1 ? "Page" : "Pages"}` : ""}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
            {effectivePdfUrl && (
              <>
                <div className="hidden sm:flex items-center bg-slate-100 rounded-xl border border-slate-200 px-1.5 py-1 gap-1">
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.max(50, z - 25))}
                    className="p-1.5 rounded-lg hover:bg-white text-slate-700"
                    title="Zoom Out"
                  >
                    <ZoomOut className="w-4 h-4" />
                  </button>
                  <span className="text-xs font-bold px-2 min-w-[46px] text-center text-blue-700">
                    {zoom}%
                  </span>
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.min(200, z + 25))}
                    className="p-1.5 rounded-lg hover:bg-white text-slate-700"
                    title="Zoom In"
                  >
                    <ZoomIn className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setZoom(100)}
                    className="p-1.5 rounded-lg hover:bg-white text-slate-600"
                    title="Reset Zoom"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                </div>

                <a
                  href={pdfUrl || "#"}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-xs font-bold text-slate-700 flex items-center gap-1.5"
                  title="Open in New Tab"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span className="hidden md:inline">New Tab</span>
                </a>

                <a
                  href={downloadUrl || pdfUrl || "#"}
                  download={filename || `PUBLIQ-${menuType}-Menu.pdf`}
                  className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 hover:opacity-95 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition-all"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download PDF</span>
                </a>

                <button
                  type="button"
                  onClick={() => setIsFullscreen((f) => !f)}
                  className="hidden sm:flex p-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-700"
                  title={isFullscreen ? "Exit Fullscreen" : "Fullscreen"}
                >
                  {isFullscreen ? (
                    <Minimize2 className="w-4 h-4" />
                  ) : (
                    <Maximize2 className="w-4 h-4" />
                  )}
                </button>
              </>
            )}

            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-slate-100 hover:bg-rose-500 hover:text-white border border-slate-200 text-slate-700 transition-colors"
              aria-label="Close PDF viewer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Viewer Body */}
        <div className="flex-1 bg-slate-100 overflow-auto relative">
          {effectivePdfUrl ? (
            <div className="w-full h-full flex flex-col">
              <iframe
                key={`${menuType}-${zoom}`}
                src={effectivePdfUrl}
                title={title}
                className="w-full h-full min-h-[500px] border-0 bg-white"
              />
              {/* Mobile helper footer */}
              <div className="sm:hidden flex items-center justify-between gap-2 px-4 py-2.5 bg-white border-t border-slate-200 text-xs">
                <span className="text-slate-600 font-medium">
                  Scroll or tap Open for full mobile PDF view
                </span>
                <a
                  href={pdfUrl || "#"}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1.5 rounded-lg bg-slate-900 text-white font-semibold shrink-0"
                >
                  Open PDF
                </a>
              </div>
            </div>
          ) : (
            <div className="h-full flex flex-col items-center justify-center p-8 text-center max-w-md mx-auto">
              <div className="w-16 h-16 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center mb-4">
                <FileText className="w-8 h-8 text-amber-600" />
              </div>
              <h3 className="font-serif text-xl font-bold text-slate-900 mb-2">
                {menuType === "FOOD" ? "Food Menu PDF Pending Upload" : "Bar Menu PDF Pending Upload"}
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                The restaurant has not uploaded the official {menuType === "FOOD" ? "Food" : "Bar"} Menu PDF yet.
                Once uploaded in the Admin Portal, the exact multi-page PDF will appear here.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
