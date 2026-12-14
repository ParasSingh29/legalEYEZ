import React from 'react';
import { cn } from '@/lib/utils';

interface RiskGaugeProps {
  score: number;
  label: 'Safe' | 'Suspicious' | 'Unsafe' | string;
  className?: string;
}

/**
 * Displays the Safety Score S (0-100) and the paper's three-tier alert gate
 * (Section 3.7): Safe (S >= 75), Suspicious (50 <= S < 75 or confidence < 0.50),
 * Unsafe (S < 50 or is_hard_block = 1).
 */
const RiskGauge = ({ score, label, className }: RiskGaugeProps) => {
  const radius = 80;
  const circumference = Math.PI * radius;
  const clampedScore = Math.max(0, Math.min(100, score));
  const strokeDashoffset = circumference - (clampedScore / 100) * circumference;

  const getTierColor = (tier: string) => {
    if (tier === 'Safe') return 'text-risk-safe stroke-risk-safe';
    if (tier === 'Suspicious') return 'text-risk-caution stroke-risk-caution';
    return 'text-risk-fraud stroke-risk-fraud';
  };

  const getTierBadge = (tier: string) => {
    if (tier === 'Safe') return 'bg-risk-safe/10 text-risk-safe border border-risk-safe/30';
    if (tier === 'Suspicious') return 'bg-risk-caution/10 text-risk-caution border border-risk-caution/30';
    return 'bg-risk-fraud/10 text-risk-fraud border border-risk-fraud/30';
  };

  return (
    <div className={cn('relative flex flex-col items-center', className)}>
      <svg width="200" height="120" viewBox="0 0 200 120">
        <path
          d="M 20 100 A 80 80 0 0 1 180 100"
          fill="none"
          stroke="currentColor"
          strokeWidth="12"
          className="text-muted"
          strokeLinecap="round"
        />
        <path
          d="M 20 100 A 80 80 0 0 1 180 100"
          fill="none"
          stroke="currentColor"
          strokeWidth="12"
          strokeDasharray={circumference}
          strokeDashoffset={strokeDashoffset}
          strokeLinecap="round"
          className={cn('transition-all duration-1000 ease-out', getTierColor(label))}
        />
      </svg>

      <div className="absolute top-[52%] flex flex-col items-center">
        <span className={cn('text-4xl font-bold font-serif', getTierColor(label))}>
          {score}
        </span>
        <span className="text-[11px] uppercase tracking-widest font-bold text-muted-foreground">
          Safety Score (0–100)
        </span>
      </div>

      <div className={cn('mt-4 px-5 py-1.5 rounded-full text-sm font-bold uppercase tracking-widest', getTierBadge(label))}>
        {label}
      </div>
    </div>
  );
};

export default RiskGauge;
