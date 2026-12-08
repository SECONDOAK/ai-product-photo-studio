import React from 'react';

interface BackgroundSelectorProps {
  transparent: boolean;
  onChange: (transparent: boolean) => void;
  /** False when the selected model can't render transparency. */
  supported: boolean;
}

const OPTIONS = [
  { transparent: false, label: 'Scene', tagline: 'Backdrop & surface' },
  { transparent: true, label: 'Transparent', tagline: 'PNG cut-out' },
];

export const BackgroundSelector: React.FC<BackgroundSelectorProps> = ({ transparent, onChange, supported }) => {
  const active = transparent && supported;
  return (
    <div className="mt-6">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-gray-400 mb-2.5">
        Background
        {!supported && <span className="normal-case tracking-normal text-gray-600"> · transparent needs the Fast model</span>}
      </h3>
      <div className="grid grid-cols-2 gap-3">
        {OPTIONS.map(opt => {
          const isSelected = active === opt.transparent;
          const disabled = opt.transparent && !supported;
          return (
            <button
              key={opt.label}
              onClick={() => !disabled && onChange(opt.transparent)}
              disabled={disabled}
              className={`flex items-center gap-3 px-4 py-2.5 rounded-xl border transition-all duration-200 active:scale-[0.98] ${
                disabled
                  ? 'border-gray-800 bg-gray-900/50 opacity-40 cursor-not-allowed'
                  : isSelected
                  ? 'border-white bg-white shadow-lg'
                  : 'border-gray-800 bg-gray-900 hover:border-gray-600'
              }`}
            >
              <span
                aria-hidden="true"
                className={`w-6 h-6 rounded-md flex-shrink-0 border ${isSelected ? 'border-black/20' : 'border-gray-700'} ${
                  opt.transparent ? 'bg-checker' : 'bg-gradient-to-b from-gray-500 to-gray-700'
                }`}
              />
              <span className="flex flex-col items-start min-w-0">
                <span className={`text-sm font-bold ${isSelected ? 'text-black' : 'text-gray-200'}`}>{opt.label}</span>
                <span className="text-xs truncate text-gray-500">{opt.tagline}</span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
