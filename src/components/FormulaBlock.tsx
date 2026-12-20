import React from 'react';

interface FormulaBlockProps {
  label: string;
  stage: string;
  children: React.ReactNode;
  note?: string;
}

export const FormulaBlock: React.FC<FormulaBlockProps> = ({ label, stage, children, note }) => {
  return (
    <div className="bg-[#f9f8f4] dark:bg-[#161616] border border-[#cfc8be] dark:border-[#2a2a2a] rounded-md px-5 py-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2 text-xs text-[#57534e] dark:text-[#a8a29e]">
        <span className="font-semibold text-[#18181b] dark:text-[#f3f1ed]">{label}</span>
        <span className="font-mono text-[#9a7332] dark:text-[#d6a95c]">{stage}</span>
      </div>
      <div className="font-serif-math text-[15px] leading-relaxed text-[#0f172a] dark:text-[#f3f1ed] overflow-x-auto py-0.5">
        {children}
      </div>
      {note && (
        <p className="mt-2 text-xs text-[#57534e] dark:text-[#a8a29e] leading-relaxed">{note}</p>
      )}
    </div>
  );
};
