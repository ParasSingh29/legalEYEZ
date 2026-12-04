import React from 'react';
import { cn } from '@/lib/utils';

interface RiskGaugeProps {
  score: number;
  label: string;
  className?: string;
}

const RiskGauge = ({ score, label, className }: RiskGaugeProps) => {
  // score 0-100 (high = safe)
  // we want to display a semi-circular gauge
  const radius = 80;
  const circumference = Math.PI * radius;
  const strokeDashoffset = circumference - (score / 100) * circumference;

  const getColor = (s: number) => {
    if (s >= 85) return 'text-risk-safe stroke-risk-safe';
    if (s >= 60) return 'text-risk-caution stroke-risk-caution';
    if (s >= 30) return 'text-risk-suspicious stroke-risk-suspicious';
    return 'text-risk-fraud stroke-risk-fraud';
  };

  const getBGColor = (s: number) => {
    if (s >= 85) return 'bg-risk-safe/10 text-risk-safe';
    if (s >= 60) return 'bg-risk-caution/10 text-risk-caution';
    if (s >= 30) return 'bg-risk-suspicious/10 text-risk-suspicious';
    return 'bg-risk-fraud/10 text-risk-fraud';
  };

  return (
    <div className={cn("relative flex flex-col items-center", className)}>
      <svg width="200" height="120" viewBox="0 0 200 120" className="transform -rotate-0">
        {/* Background track */}
        <path
          d="M 20 100 A 80 80 0 0 1 180 100"
          fill="none"
          stroke="currentColor"
          strokeWidth="12"
          className="text-muted"
          strokeLinecap="round"
        />
        {/* Foreground progress */}
        <path
          d="M 20 100 A 80 80 0 0 1 180 100"
          fill="none"
          stroke="currentColor"
          strokeWidth="12"
          strokeDasharray={circumference}
          strokeDashoffset={strokeDashoffset}
          strokeLinecap="round"
          className={cn("transition-all duration-1000 ease-out", getColor(score))}
        />
      </svg>

      <div className="absolute top-[55%] flex flex-col items-center">
        <span className={cn("text-4xl font-bold font-serif", getColor(score))}>{score}</span>
        <span className="text-xs uppercase tracking-widest font-bold text-muted-foreground">Safety Score</span>
      </div>

      <div className={cn("mt-4 px-4 py-1.5 rounded-full text-sm font-bold uppercase tracking-widest", getBGColor(score))}>
        {label}
      </div>
    </div>
  );
};

export default RiskGauge;
