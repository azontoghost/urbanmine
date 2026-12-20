import React, { useRef, useState } from 'react';
import { Download, FileCode, Printer } from 'lucide-react';
import { EDITORIAL_PALETTE } from '../engine/editorialPalette';

interface EditorialFigurePlateProps {
  figureId: string;
  kicker: string;
  title: string;
  subtitle: string;
  sourceAttribution: string;
  methodologyNote: string;
  controls?: React.ReactNode;
  children: React.ReactNode;
}

/**
 * Publication Monograph Figure Plate (300 DPI PNG, Vector SVG, & Print PDF)
 * Renders pure #ffffff publication figures with antique-gold rule accents
 * regardless of the surrounding workspace theme (Dark Charcoal or Warm Parchment).
 */
export const EditorialFigurePlate: React.FC<EditorialFigurePlateProps> = ({
  figureId,
  kicker,
  title,
  subtitle,
  sourceAttribution,
  methodologyNote,
  controls,
  children,
}) => {
  const bodyRef = useRef<HTMLDivElement>(null);
  const [exporting, setExporting] = useState(false);

  const getSerializedSvg = (): { svgString: string; svgW: number; svgH: number } | null => {
    const container = bodyRef.current;
    if (!container) return null;
    const svgEl = container.querySelector('svg');
    if (!svgEl) return null;

    const vb = svgEl.viewBox.baseVal;
    const svgW = vb && vb.width > 0 ? vb.width : svgEl.clientWidth || 840;
    const svgH = vb && vb.height > 0 ? vb.height : svgEl.clientHeight || 360;

    const cloned = svgEl.cloneNode(true) as SVGSVGElement;
    cloned.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    cloned.setAttribute('width', String(svgW));
    cloned.setAttribute('height', String(svgH));
    return {
      svgString: new XMLSerializer().serializeToString(cloned),
      svgW,
      svgH,
    };
  };

  const handleExport300DpiPng = async () => {
    const serialized = getSerializedSvg();
    if (!serialized) return;
    const { svgString, svgW, svgH } = serialized;

    setExporting(true);
    try {
      const dpiScale = 3.125;
      const padX = 40;
      const headerH = 104;
      const footerH = 44;
      const totalW = Math.max(820, svgW + padX * 2);
      const totalH = headerH + svgH + footerH + 24;

      const canvas = document.createElement('canvas');
      canvas.width = Math.round(totalW * dpiScale);
      canvas.height = Math.round(totalH * dpiScale);
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.scale(dpiScale, dpiScale);
      ctx.fillStyle = EDITORIAL_PALETTE.canvasWhite;
      ctx.fillRect(0, 0, totalW, totalH);

      ctx.fillStyle = EDITORIAL_PALETTE.kickerGold;
      ctx.font = '700 10.5px "IBM Plex Sans", "Segoe UI", sans-serif';
      ctx.fillText(kicker.toUpperCase(), padX, 30);

      ctx.fillStyle = EDITORIAL_PALETTE.obsidian;
      ctx.font = '700 20px Georgia, "Source Serif 4", serif';
      ctx.fillText(title, padX, 56);

      ctx.save();
      ctx.strokeStyle = EDITORIAL_PALETTE.hairlineGold;
      ctx.globalAlpha = 0.65;
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(padX, 68);
      ctx.lineTo(totalW - padX, 68);
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = EDITORIAL_PALETTE.subtitleSlate;
      ctx.font = '400 11.5px "IBM Plex Sans", "Segoe UI", sans-serif';
      ctx.fillText(subtitle, padX, 88);

      const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
      const svgUrl = URL.createObjectURL(svgBlob);

      await new Promise<void>((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          const offsetX = (totalW - svgW) / 2;
          ctx.drawImage(img, offsetX, headerH + 6, svgW, svgH);
          URL.revokeObjectURL(svgUrl);
          resolve();
        };
        img.onerror = (err) => {
          URL.revokeObjectURL(svgUrl);
          reject(err);
        };
        img.src = svgUrl;
      });

      const footerTop = totalH - footerH + 10;
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 0.75;
      ctx.beginPath();
      ctx.moveTo(padX, footerTop);
      ctx.lineTo(totalW - padX, footerTop);
      ctx.stroke();

      ctx.fillStyle = EDITORIAL_PALETTE.footerSlate;
      ctx.font = '400 9.5px "IBM Plex Sans", "Segoe UI", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(sourceAttribution, padX, footerTop + 18);
      ctx.textAlign = 'right';
      ctx.fillText(methodologyNote, totalW - padX, footerTop + 18);

      const pngUrl = canvas.toDataURL('image/png');
      const link = document.createElement('a');
      link.href = pngUrl;
      link.download = `${figureId}.png`;
      link.click();
    } finally {
      setExporting(false);
    }
  };

  const handleExportSvg = () => {
    const serialized = getSerializedSvg();
    if (!serialized) return;
    const blob = new Blob([serialized.svgString], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${figureId}.svg`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handlePrintPdf = () => {
    window.print();
  };

  return (
    <figure
      data-figure-id={figureId}
      className="bg-white border border-[#d6d3cb] rounded-md overflow-hidden text-[#0f172a]"
    >
      {/* Top Header Band */}
      <div className="px-6 pt-5 pb-3.5 bg-white">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div
              className="text-[11px] font-bold tracking-[0.14em] uppercase leading-none"
              style={{ color: EDITORIAL_PALETTE.kickerGold }}
            >
              {kicker}
            </div>
            <h3
              className="mt-2 font-editorial-serif text-[19px] sm:text-[21px] font-bold tracking-tight leading-snug"
              style={{ color: EDITORIAL_PALETTE.obsidian }}
            >
              {title}
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0 print:hidden">
            {controls}
            <button
              type="button"
              onClick={handleExport300DpiPng}
              disabled={exporting}
              title="Download 300 DPI PNG"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-[#0f172a] bg-[#f9f8f4] border border-[#d6d3cb] rounded hover:bg-[#efeae0] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
            >
              <Download className="w-3.5 h-3.5 text-[#9a7332]" />
              {exporting ? 'Exporting…' : 'PNG'}
            </button>
            <button
              type="button"
              onClick={handleExportSvg}
              title="Download Lossless Vector SVG"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-[#0f172a] bg-[#f9f8f4] border border-[#d6d3cb] rounded hover:bg-[#efeae0] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileCode className="w-3.5 h-3.5 text-[#1d4e89]" />
              SVG
            </button>
            <button
              type="button"
              onClick={handlePrintPdf}
              title="Print / Save Figure as PDF"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-[#0f172a] bg-[#f9f8f4] border border-[#d6d3cb] rounded hover:bg-[#efeae0] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5 text-[#0f766e]" />
              PDF
            </button>
          </div>
        </div>

        <div
          className="w-full mt-3 mb-2.5"
          style={{
            height: '1px',
            backgroundColor: EDITORIAL_PALETTE.hairlineGold,
            opacity: 0.65,
          }}
        />

        <p className="text-[12.5px] leading-relaxed" style={{ color: EDITORIAL_PALETTE.subtitleSlate }}>
          {subtitle}
        </p>
      </div>

      {/* Pure White Figure Body */}
      <div ref={bodyRef} className="px-6 pb-4 bg-white">
        {children}
      </div>

      {/* Bottom Micro-Footer */}
      <figcaption
        className="px-6 py-2.5 bg-white border-t border-[#e2e8f0] flex flex-wrap items-center justify-between gap-2 text-[10.5px]"
        style={{ color: EDITORIAL_PALETTE.footerSlate }}
      >
        <span>{sourceAttribution}</span>
        <span className="font-mono">{methodologyNote}</span>
      </figcaption>
    </figure>
  );
};
