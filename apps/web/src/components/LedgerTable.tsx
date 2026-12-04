import React from 'react';
import { AlertTriangle, CheckCircle, Info } from 'lucide-react';

interface BreakdownItem {
  risk_score: number;
  weight: number;
  penalty: number;
}

interface LedgerTableProps {
  breakdown: Record<string, BreakdownItem>;
}

const LedgerTable = ({ breakdown }: LedgerTableProps) => {
  const categories: Record<string, string> = {
    sender: 'Sender Authenticity',
    links: 'URL & Link Safety',
    payment: 'Payment Requests',
    urgency: 'Threat Language',
    markers: 'Official Markers',
    legal: 'Legal Citations'
  };

  return (
    <div className="w-full border border-muted rounded-xl overflow-hidden bg-white">
      <table className="w-full text-sm text-left">
        <thead className="bg-muted/50 border-b border-muted">
          <tr>
            <th className="px-6 py-4 font-semibold text-primary">Factor</th>
            <th className="px-6 py-4 font-semibold text-primary">Weight</th>
            <th className="px-6 py-4 font-semibold text-primary">Risk Signal</th>
            <th className="px-6 py-4 font-semibold text-primary text-right">Penalty</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-muted">
          {Object.entries(breakdown).map(([key, item]) => (
            <tr key={key} className="hover:bg-muted/20 transition-colors">
              <td className="px-6 py-4">
                <div className="font-medium text-primary">{categories[key] || key}</div>
              </td>
              <td className="px-6 py-4 text-muted-foreground">
                {(item.weight * 100).toFixed(0)}%
              </td>
              <td className="px-6 py-4">
                <div className="flex items-center gap-2">
                  {item.risk_score > 0.5 ? (
                    <AlertTriangle className="w-4 h-4 text-risk-fraud" />
                  ) : item.risk_score > 0.1 ? (
                    <Info className="w-4 h-4 text-risk-caution" />
                  ) : (
                    <CheckCircle className="w-4 h-4 text-risk-safe" />
                  )}
                  <div className="h-1.5 w-24 bg-muted rounded-full overflow-hidden">
                    <div
                      className={`h-full transition-all duration-1000 ${
                        item.risk_score > 0.5 ? 'bg-risk-fraud' : item.risk_score > 0.1 ? 'bg-risk-caution' : 'bg-risk-safe'
                      }`}
                      style={{ width: `${item.risk_score * 100}%` }}
                    />
                  </div>
                </div>
              </td>
              <td className="px-6 py-4 text-right font-mono font-medium text-risk-fraud">
                {item.penalty > 0 ? `-${item.penalty.toFixed(1)}` : '0.0'}
              </td>
            </tr>
          ))}
          <tr className="bg-muted/30 font-bold">
            <td colSpan={3} className="px-6 py-4 text-primary uppercase tracking-wider text-xs">Total Penalty points</td>
            <td className="px-6 py-4 text-right font-mono text-risk-fraud">
              -{Object.values(breakdown).reduce((sum, item) => sum + item.penalty, 0).toFixed(1)}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
};

export default LedgerTable;
