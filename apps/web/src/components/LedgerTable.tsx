import React from 'react';
import { AlertTriangle, CheckCircle, Info } from 'lucide-react';

export interface ScoringVariables {
  s_dkim: number;
  s_dom: number;
  s_seal: number;
  seal_present: boolean;
  brand_match: number;
  c_raw: number;
  c_auth: number;
  layout_discrepancy: number;
  c_layout: number;
  base_score: number;
  urgency_score: number;
  h_max: number;
  excess_hazard: number;
  action_hazard: number;
  c_int: number;
  r_raw: number;
  attenuation: number;
  r_ling: number;
  p_ling: number;
  r_int: number;
  p_int: number;
}

interface LedgerTableProps {
  variables: ScoringVariables;
  safetyScore: number;
  isHardBlock: number;
  textConfidence: number;
}

/**
 * Mobile-first stacked variable trace for Equations (1)-(12):
 * S = 100 * (C_auth^0.75 * C_layout^0.25) * P_ling * P_int
 */
const LedgerTable = ({ variables, safetyScore, isHardBlock, textConfidence }: LedgerTableProps) => {
  const rows = [
    {
      factor: 'Pre-Check Gate (is_hard_block)',
      detail: isHardBlock === 1 ? 'Blocked (threat hash / active payload / DMARC reject)' : 'Passed (0)',
      value: isHardBlock === 1 ? 'BLOCKED' : 'Clear',
      status: isHardBlock === 1 ? 'bad' : 'good',
    },
    {
      factor: 'Sender Authority (C_auth, w1=0.75)',
      detail: `DKIM ${variables.s_dkim.toFixed(2)} · Dom ${variables.s_dom.toFixed(2)} · Seal ${variables.seal_present ? `${variables.s_seal.toFixed(2)} (M=${variables.brand_match.toFixed(2)})` : 'none'}`,
      value: variables.c_auth.toFixed(4),
      status: variables.c_auth >= 0.7 ? 'good' : variables.c_auth >= 0.4 ? 'warn' : 'bad',
    },
    {
      factor: 'Layout Consistency (C_layout, w2=0.25)',
      detail: `Discrepancy D = ${variables.layout_discrepancy.toFixed(2)} · OCR Conf = ${textConfidence.toFixed(2)}`,
      value: variables.c_layout.toFixed(3),
      status: variables.c_layout >= 0.85 && textConfidence >= 0.5 ? 'good' : variables.c_layout >= 0.65 && textConfidence >= 0.5 ? 'warn' : 'bad',
    },
    {
      factor: 'Base Score (C_auth^0.75 · C_layout^0.25)',
      detail: 'Weighted geometric combination prior to penalties',
      value: variables.base_score.toFixed(3),
      status: variables.base_score >= 0.75 ? 'good' : variables.base_score >= 0.5 ? 'warn' : 'bad',
    },
    {
      factor: 'Linguistic Coercion (P_ling)',
      detail: `U = ${variables.urgency_score.toFixed(2)} · A = ${variables.attenuation.toFixed(3)} · R_ling = ${variables.r_ling.toFixed(3)}`,
      value: variables.p_ling.toFixed(3),
      status: variables.p_ling >= 0.85 ? 'good' : variables.p_ling >= 0.5 ? 'warn' : 'bad',
    },
    {
      factor: 'Action Hazard Penalty (P_int)',
      detail: `H = ${variables.action_hazard.toFixed(2)} (h_max = ${variables.h_max.toFixed(2)}) · R_int = ${variables.r_int.toFixed(3)}`,
      value: variables.p_int.toFixed(4),
      status: variables.p_int >= 0.85 ? 'good' : variables.p_int >= 0.5 ? 'warn' : 'bad',
    },
  ];

  const StatusIcon = ({ status }: { status: string }) => {
    if (status === 'good') return <CheckCircle className="w-4 h-4 text-risk-safe shrink-0" />;
    if (status === 'warn') return <Info className="w-4 h-4 text-risk-caution shrink-0" />;
    return <AlertTriangle className="w-4 h-4 text-risk-fraud shrink-0" />;
  };

  return (
    <div className="w-full border border-muted rounded-2xl overflow-hidden bg-white divide-y divide-muted">
      {rows.map((row) => (
        <div key={row.factor} className="p-3.5 flex flex-col gap-1">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2 font-medium text-xs text-primary">
              <span className="mt-0.5"><StatusIcon status={row.status} /></span>
              <span>{row.factor}</span>
            </div>
            <span className="font-mono font-bold text-xs text-primary shrink-0">{row.value}</span>
          </div>
          <p className="text-[11px] text-muted-foreground font-mono break-words pl-6">{row.detail}</p>
        </div>
      ))}
      <div className="p-3.5 bg-muted/30 flex items-center justify-between gap-2">
        <span className="text-[11px] font-bold uppercase tracking-wider text-primary">
          Final Score S = 100 · (C<sub>auth</sub><sup>0.75</sup> · C<sub>layout</sub><sup>0.25</sup>) · P<sub>ling</sub> · P<sub>int</sub>
        </span>
        <span className="font-mono font-bold text-sm text-primary shrink-0">{safetyScore}</span>
      </div>
    </div>
  );
};

export default LedgerTable;
