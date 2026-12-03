'use client';

import type { LucideIcon } from 'lucide-react';

type Variant = 'neutral' | 'primary' | 'success' | 'warning' | 'danger';

const variants: Record<Variant, string> = {
  neutral: 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50',
  primary: 'border-blue-100 bg-blue-50 text-blue-700 hover:bg-blue-100',
  success: 'border-emerald-100 bg-emerald-50 text-emerald-700 hover:bg-emerald-100',
  warning: 'border-amber-100 bg-amber-50 text-amber-700 hover:bg-amber-100',
  danger: 'border-red-100 bg-red-50 text-red-700 hover:bg-red-100',
};

export function TableAction({
  icon: Icon,
  label,
  ariaLabel,
  variant = 'neutral',
  disabled = false,
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  ariaLabel?: string;
  variant?: Variant;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={ariaLabel ?? label}
      title={ariaLabel ?? label}
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border px-2.5 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50 ${variants[variant]}`}
    >
      <Icon size={14} aria-hidden="true" focusable="false" />
      <span>{label}</span>
    </button>
  );
}
