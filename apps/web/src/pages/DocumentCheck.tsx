import React, { useState } from 'react';
import axios from 'axios';
import { Upload, FileText, AlertCircle, ShieldCheck, ArrowRight } from 'lucide-react';
import RiskGauge from '@/components/RiskGauge';
import LedgerTable from '@/components/LedgerTable';

interface Result {
  filename: string;
  safety_score: number;
  verdict_band: string;
  score_breakdown: any;
  highlights: any[];
  actions: any[];
}

const DocumentCheck = () => {
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState('');

  const handleCheck = async () => {
    if (!text.trim()) return;
    setLoading(true);
    setError('');
    try {
      const response = await axios.post('/api/v1/documents/check', {
        document_text: text,
        filename: 'manual_input.txt'
      });
      setResult(response.data);
    } catch (err) {
      setError('Failed to analyze document. Please try again.');
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col gap-8 max-w-5xl mx-auto">
      <div className="flex flex-col gap-2">
        <h1 className="font-serif text-4xl font-semibold text-primary">Document Check</h1>
        <p className="text-muted-foreground">Verify the authenticity of notices, summons, and formal documents.</p>
      </div>

      {!result ? (
        <div className="grid md:grid-cols-3 gap-8">
          <div className="md:col-span-2 flex flex-col gap-4">
            <div className="relative group">
              <textarea
                className="w-full h-80 p-6 rounded-3xl border border-muted-foreground/20 bg-white focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-all resize-none font-sans leading-relaxed"
                placeholder="Paste the content of the document or email here..."
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
              <div className="absolute bottom-4 right-4 flex gap-2">
                <button
                  onClick={handleCheck}
                  disabled={loading || !text.trim()}
                  className="flex items-center gap-2 px-6 py-2 bg-primary text-white rounded-xl font-semibold disabled:opacity-50 hover:bg-primary/90 transition-all"
                >
                  {loading ? 'Analyzing...' : 'Analyze Text'}
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="flex items-center gap-2 text-sm text-muted-foreground bg-muted/50 p-4 rounded-2xl border border-muted">
              <AlertCircle className="w-4 h-4" />
              <span>We never store your document content permanently. Data is encrypted and analyzed in-memory.</span>
            </div>
          </div>

          <div className="flex flex-col gap-4">
            <div className="p-8 border-2 border-dashed border-muted-foreground/20 rounded-3xl flex flex-col items-center justify-center text-center gap-4 bg-white/50 group hover:border-primary/40 hover:bg-white transition-all cursor-pointer">
              <div className="w-12 h-12 rounded-full bg-muted flex items-center justify-center text-muted-foreground group-hover:bg-primary/10 group-hover:text-primary transition-all">
                <Upload className="w-6 h-6" />
              </div>
              <div className="flex flex-col gap-1">
                <span className="font-semibold text-primary">Upload PDF or Image</span>
                <span className="text-xs text-muted-foreground">Max 10MB (PDF, PNG, JPG)</span>
              </div>
            </div>

            <div className="p-6 bg-primary text-primary-foreground rounded-3xl flex flex-col gap-4">
              <div className="flex items-center gap-2 font-semibold">
                <ShieldCheck className="w-5 h-5" />
                <span>Deterministic Scoring</span>
              </div>
              <p className="text-sm text-primary-foreground/70 leading-relaxed">
                Our engine uses a rule-based formula to evaluate 6 critical risk markers, from domain age to threat language patterns.
              </p>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-12 animate-in fade-in slide-in-from-bottom-4 duration-500">
          <div className="grid md:grid-cols-3 gap-8 items-start">
            <div className="bg-white p-8 border border-muted rounded-3xl shadow-sm flex flex-col items-center gap-6">
              <RiskGauge score={result.safety_score} label={result.verdict_band} />
            </div>

            <div className="md:col-span-2 bg-white border border-muted rounded-3xl p-8 shadow-sm flex flex-col gap-6">
              <h3 className="font-serif text-2xl font-semibold text-primary">Analysis View</h3>
              <div className="p-6 bg-muted/20 rounded-2xl border border-muted font-sans leading-relaxed text-primary/80 whitespace-pre-wrap">
                {result.highlights.length > 0 ? (
                  <>
                    {text.slice(0, result.highlights[0].start)}
                    <span className="bg-risk-fraud/20 border-b-2 border-risk-fraud px-0.5 cursor-help group relative">
                      {text.slice(result.highlights[0].start, result.highlights[0].end)}
                      <span className="absolute bottom-full left-0 mb-2 w-48 p-2 bg-primary text-white text-[10px] rounded shadow-lg opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none">
                        {result.highlights[0].reason}
                      </span>
                    </span>
                    {text.slice(result.highlights[0].end)}
                  </>
                ) : text}
              </div>
              <h3 className="font-serif text-2xl font-semibold text-primary mt-4">Scoring Breakdown</h3>
              <LedgerTable breakdown={result.score_breakdown} />
            </div>
          </div>

          <div className="grid md:grid-cols-2 gap-8">
            <div className="bg-white border border-muted rounded-3xl p-8 shadow-sm flex flex-col gap-6">
              <h3 className="font-serif text-2xl font-semibold text-primary">Recommended Actions</h3>
              <div className="flex flex-col gap-4">
                {result.actions.map((action, idx) => (
                  <div key={idx} className="flex gap-4 p-4 rounded-2xl bg-muted/30 border border-muted items-start">
                    <div className="w-6 h-6 rounded-full bg-primary text-white flex items-center justify-center text-xs font-bold shrink-0">
                      {action.step}
                    </div>
                    <div className="flex flex-col gap-1">
                      <p className="text-primary font-medium">{action.action}</p>
                      <span className={`text-[10px] uppercase font-bold tracking-widest ${
                        action.urgency === 'High' ? 'text-risk-fraud' : 'text-risk-caution'
                      }`}>
                        Urgency: {action.urgency}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-primary text-primary-foreground rounded-3xl p-8 flex flex-col gap-6">
              <h3 className="font-serif text-2xl font-semibold">Document Integrity</h3>
              <div className="space-y-4">
                <p className="text-primary-foreground/80 leading-relaxed">
                  The analysis detected inconsistent official markers. In India, genuine court summons or tax notices always contain a unique reference ID (DIN, CNR, etc.) that can be verified on official e-Committee or Income Tax portals.
                </p>
                <div className="pt-4 border-t border-white/10 flex flex-col gap-2">
                  <span className="text-xs uppercase tracking-widest text-white/40 font-bold">Verification Links</span>
                  <div className="flex flex-wrap gap-3">
                    <a href="https://services.ecourts.gov.in" target="_blank" className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-medium transition-colors">e-Courts Portal</a>
                    <a href="https://eportal.incometax.gov.in" target="_blank" className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-medium transition-colors">IT Department</a>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <button
            onClick={() => setResult(null)}
            className="self-center px-8 py-3 text-muted-foreground hover:text-primary font-medium transition-colors"
          >
            Start New Check
          </button>
        </div>
      )}
    </div>
  );
};

export default DocumentCheck;
