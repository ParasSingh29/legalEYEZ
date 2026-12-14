import React, { useRef, useState } from 'react';
import axios from 'axios';
import { Upload, AlertCircle, ShieldCheck, ArrowRight, Lock, AlertTriangle } from 'lucide-react';
import RiskGauge from '@/components/RiskGauge';
import LedgerTable, { ScoringVariables } from '@/components/LedgerTable';
import { runLocalDocumentCheck } from '@/lib/localScoring';

const IS_STATIC_PAGES = import.meta.env.BASE_URL !== '/';

interface HighlightSpan {
  start: number;
  end: number;
  risk: string;
  reason: string;
}

interface Result {
  filename: string;
  extracted_text: string;
  safety_score: number;
  verdict_band: 'Safe' | 'Suspicious' | 'Unsafe' | string;
  is_hard_block: number;
  precheck_reasons: string[];
  text_extraction_confidence: number;
  variables: ScoringVariables;
  highlights: HighlightSpan[];
  actions: Array<{ step: number; action: string; urgency: string }>;
  preprocessing?: {
    histogram_equalized: boolean;
    deskew_angle_deg: number;
    dimensions: number[];
  };
  file_type?: string;
  retention_policy?: string;
  safe_notice?: string | null;
}

const APPENDIX_CASE1_TEXT =
  'Authentication-Results: mx.tax.gov.in; dkim=pass; s/mime=valid\n' +
  'From: assessments@incometax.gov.in\n' +
  'OFFICIAL TAX ASSESSMENT NOTICE (Ref No: DIN/2026/IT/88412)\n' +
  'Official Seal Verified — Income Tax Department, Government of India.\n' +
  'Your annual municipal/income tax assessment statement is available on https://incometax.gov.in. No immediate payment is demanded via external links.';

const APPENDIX_CASE2_TEXT =
  'Authentication-Results: mx.mail; dkim=fail\n' +
  'From: enforcement@cyber-police-gov.com\n' +
  'URGENT FINE NOTICE — Official Police Seal Attached.\n' +
  'Arrest warrant will be executed within 2 hours unless you pay INR 50,000 fine amount immediately via wire transfer or UPI ID: fine-desk@upi. Send Aadhaar number and OTP now — last warning. Verify at http://bit.ly/pay-fine-now';

const DocumentCheck = () => {
  const [text, setText] = useState('');
  const [presetMeta, setPresetMeta] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleCheck = async () => {
    if (!text.trim()) return;
    setLoading(true);
    setError('');
    try {
      if (IS_STATIC_PAGES) {
        setResult(runLocalDocumentCheck(text, 'manual_input.txt', presetMeta));
        return;
      }
      try {
        const response = await axios.post('/api/v1/documents/check', {
          document_text: text,
          filename: 'manual_input.txt',
          metadata: presetMeta,
        });
        setResult(response.data);
      } catch {
        setResult(runLocalDocumentCheck(text, 'manual_input.txt', presetMeta));
      }
    } catch (err: any) {
      const detail = err?.response?.data?.detail;
      setError(detail || 'Failed to analyze document. Please try again.');
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const lowerName = file.name.toLowerCase();
    const isPlainTextOrEmail = lowerName.endsWith('.txt') || lowerName.endsWith('.eml');

    setLoading(true);
    setError('');
    try {
      if (IS_STATIC_PAGES) {
        if (!isPlainTextOrEmail) {
          setError('File processing (OCR/PDF) is currently restricted to local .eml or .txt files on this version. Please paste the text below for full analysis.');
          return;
        }
        const content = await file.text();
        setText(content);
        setResult(runLocalDocumentCheck(content, file.name));
        return;
      }
      try {
        const formData = new FormData();
        formData.append('file', file);
        const response = await axios.post('/api/v1/documents/upload', formData, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
        setText(response.data.extracted_text || '');
        setResult(response.data);
      } catch (err: any) {
        if (isPlainTextOrEmail) {
          const content = await file.text();
          setText(content);
          setResult(runLocalDocumentCheck(content, file.name));
          return;
        }
        const detail = err?.response?.data?.detail;
        setError(detail || 'Could not process uploaded file. Supported: PNG, JPEG, PDF, EML, TXT (max 10 MB).');
      }
    } finally {
      setLoading(false);
    }
  };

  const loadAppendixCase = (which: 'case1' | 'case2') => {
    setError('');
    if (which === 'case1') {
      setText(APPENDIX_CASE1_TEXT);
      setPresetMeta({
        s_dkim: 1.0,
        s_dom: 0.95,
        s_seal: 0.95,
        seal_present: true,
        brand_match: 1.0,
        layout_discrepancy: 0.05,
        urgency_score: 0.05,
        h_max: 0.05,
        excess_hazard: 0.0,
        text_extraction_confidence: 0.98,
      });
    } else {
      setText(APPENDIX_CASE2_TEXT);
      setPresetMeta({
        s_dkim: 0.0,
        s_dom: 0.20,
        s_seal: 0.85,
        seal_present: true,
        brand_match: 0.10,
        layout_discrepancy: 0.15,
        urgency_score: 0.90,
        h_max: 0.95,
        excess_hazard: 0.0,
        text_extraction_confidence: 0.95,
      });
    }
  };

  const renderHighlightedText = (sourceText: string, highlights: HighlightSpan[], verdict: string) => {
    if (!highlights.length) return sourceText;

    const pieces: React.ReactNode[] = [];
    let cursor = 0;
    const badgeClass =
      verdict === 'Safe'
        ? 'bg-risk-safe/15 border-risk-safe'
        : verdict === 'Suspicious'
        ? 'bg-risk-caution/20 border-risk-caution'
        : 'bg-risk-fraud/20 border-risk-fraud';

    highlights.forEach((span, idx) => {
      const start = Math.max(cursor, Math.min(sourceText.length, span.start));
      const end = Math.max(start, Math.min(sourceText.length, span.end));
      if (start > cursor) {
        pieces.push(sourceText.slice(cursor, start));
      }
      if (end > start) {
        pieces.push(
          <span
            key={`${start}-${end}-${idx}`}
            tabIndex={0}
            className={`border-b-2 px-0.5 cursor-help group relative focus:outline-none ${badgeClass}`}
          >
            {sourceText.slice(start, end)}
            <span className="absolute bottom-full left-0 mb-2 w-48 p-2 bg-primary text-white text-[10px] rounded shadow-lg opacity-0 group-hover:opacity-100 group-focus:opacity-100 transition-opacity pointer-events-none z-20">
              {span.reason}
            </span>
          </span>
        );
      }
      cursor = end;
    });
    if (cursor < sourceText.length) {
      pieces.push(sourceText.slice(cursor));
    }
    return pieces;
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h1 className="font-serif text-2xl font-semibold text-primary">Verify Correspondence</h1>
        <p className="text-xs text-muted-foreground">
          Upload a scan (PNG/JPEG), PDF, or email—or paste text—for Eq. 1–12 scoring and red-flag inspection.
        </p>
      </div>

      {!result ? (
        <div className="flex flex-col gap-4">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={loading}
            className="p-5 border-2 border-dashed border-muted-foreground/25 rounded-3xl flex items-center gap-4 bg-white/70 active:bg-white transition-all text-left"
          >
            <div className="w-12 h-12 rounded-2xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <Upload className="w-5 h-5" />
            </div>
            <div className="flex flex-col gap-0.5">
              <span className="font-semibold text-sm text-primary">Tap to Scan / Upload Letter</span>
              <span className="text-[11px] text-muted-foreground">PNG, JPEG, PDF, EML, TXT · Deskewed in RAM</span>
            </div>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".png,.jpg,.jpeg,.pdf,.eml,.txt"
            className="hidden"
            onChange={handleFileUpload}
          />

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => loadAppendixCase('case1')}
              className="min-h-[40px] px-3 py-2 rounded-2xl bg-white border border-muted-foreground/20 text-[11px] font-semibold text-primary active:bg-muted text-center"
            >
              Appendix A.1 (96.4 Safe)
            </button>
            <button
              type="button"
              onClick={() => loadAppendixCase('case2')}
              className="min-h-[40px] px-3 py-2 rounded-2xl bg-white border border-muted-foreground/20 text-[11px] font-semibold text-primary active:bg-muted text-center"
            >
              Appendix A.2 (0.01 Unsafe)
            </button>
          </div>

          <div className="bg-white rounded-3xl border border-muted-foreground/20 focus-within:ring-2 focus-within:ring-primary/15 focus-within:border-primary transition-all shadow-sm overflow-hidden">
            <textarea
              className="w-full h-44 p-4 bg-transparent outline-none resize-none font-sans text-sm leading-relaxed"
              placeholder="Or paste the notice, summons, or email headers here..."
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                setPresetMeta(null);
              }}
            />
            <div className="border-t border-muted p-3 bg-muted/20">
              <button
                onClick={handleCheck}
                disabled={loading || !text.trim()}
                className="w-full min-h-[46px] flex items-center justify-center gap-2 px-6 py-2.5 bg-primary text-white rounded-2xl text-sm font-bold disabled:opacity-50 hover:bg-primary/90 transition-all"
              >
                {loading ? 'Auditing...' : 'Analyze Document'}
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {error && (
            <div className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-risk-fraud/10 border border-risk-fraud/30 text-risk-fraud text-xs font-medium">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex items-start gap-2 text-xs text-muted-foreground bg-white border border-muted p-3.5 rounded-2xl">
            <Lock className="w-4 h-4 text-risk-safe shrink-0 mt-0.5" />
            <span>Volatile RAM only—uploads and text are deleted immediately after scoring.</span>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-5 animate-in fade-in slide-in-from-bottom-4 duration-500">
          {result.is_hard_block === 1 && (
            <div className="p-4 rounded-3xl bg-risk-fraud text-white flex items-start gap-3 shadow-lg shadow-risk-fraud/20">
              <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
              <div className="flex flex-col gap-0.5">
                <span className="font-bold uppercase tracking-widest text-[10px]">Pre-Check Hard Block (1)</span>
                <p className="text-xs">{result.precheck_reasons.join('; ')}</p>
              </div>
            </div>
          )}

          {result.is_hard_block === 0 && result.text_extraction_confidence < 0.50 && (
            <div className="p-3.5 rounded-2xl bg-risk-caution/15 border border-risk-caution/40 text-primary flex items-start gap-2.5 text-xs">
              <AlertCircle className="w-4 h-4 text-risk-caution shrink-0 mt-0.5" />
              <span>
                <strong>Low OCR Confidence ({result.text_extraction_confidence.toFixed(2)} &lt; 0.50):</strong> Marked <strong>Suspicious</strong> under Section 3.7.
              </span>
            </div>
          )}

          {result.safe_notice && (
            <div className="p-3.5 rounded-2xl bg-risk-safe/10 border border-risk-safe/30 text-primary flex items-start gap-2.5 text-xs">
              <ShieldCheck className="w-4 h-4 text-risk-safe shrink-0 mt-0.5" />
              <span>{result.safe_notice}</span>
            </div>
          )}

          <div className="bg-white p-6 border border-muted rounded-3xl shadow-sm flex flex-col items-center gap-4">
            <RiskGauge score={result.safety_score} label={result.verdict_band} />
            <div className="text-[11px] text-center text-muted-foreground border-t border-muted pt-3 w-full">
              Safe ≥ 75 · Suspicious 50–74 (or OCR &lt; 0.50) · Unsafe &lt; 50
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-2xl bg-muted/40 border border-muted text-[11px] text-muted-foreground">
            <span><strong>{result.filename}</strong> · OCR {result.text_extraction_confidence.toFixed(2)}</span>
            {result.preprocessing && (
              <span>Deskew {result.preprocessing.deskew_angle_deg}° · Equalized</span>
            )}
            <span className="inline-flex items-center gap-1 text-risk-safe font-semibold">
              <Lock className="w-3 h-3" />
              RAM deleted
            </span>
          </div>

          <div className="bg-white border border-muted rounded-3xl p-4 flex flex-col gap-3">
            <h3 className="font-serif text-lg font-semibold text-primary">Analyzed Text</h3>
            <div className="p-3.5 bg-muted/20 rounded-2xl border border-muted font-sans text-xs leading-relaxed text-primary/85 whitespace-pre-wrap break-words">
              {renderHighlightedText(result.extracted_text || text, result.highlights, result.verdict_band)}
            </div>
            {result.highlights.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {result.highlights.map((h, i) => (
                  <span
                    key={i}
                    className="px-2.5 py-1 rounded-full bg-risk-fraud/10 border border-risk-fraud/20 text-[10px] font-medium text-primary"
                  >
                    {h.reason}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-col gap-2">
            <h3 className="font-serif text-lg font-semibold text-primary px-1">Variable Trace (Eq. 1–12)</h3>
            <LedgerTable
              variables={result.variables}
              safetyScore={result.safety_score}
              isHardBlock={result.is_hard_block}
              textConfidence={result.text_extraction_confidence}
            />
          </div>

          <div className="bg-white border border-muted rounded-3xl p-4 flex flex-col gap-3">
            <h3 className="font-serif text-lg font-semibold text-primary">Recommended Actions</h3>
            {result.actions.map((action, idx) => (
              <div key={idx} className="flex gap-3 p-3 rounded-2xl bg-muted/30 border border-muted items-start">
                <div className="w-6 h-6 rounded-full bg-primary text-white flex items-center justify-center text-xs font-bold shrink-0">
                  {action.step}
                </div>
                <div className="flex flex-col gap-0.5">
                  <p className="text-primary text-xs font-medium leading-relaxed">{action.action}</p>
                  <span
                    className={`text-[10px] uppercase font-bold tracking-wider ${
                      action.urgency === 'High'
                        ? 'text-risk-fraud'
                        : action.urgency === 'Medium'
                        ? 'text-risk-caution'
                        : 'text-risk-safe'
                    }`}
                  >
                    {action.urgency} Urgency
                  </span>
                </div>
              </div>
            ))}
          </div>

          <div className="bg-primary text-primary-foreground rounded-3xl p-5 flex flex-col gap-3">
            <h3 className="font-serif text-lg font-semibold">Independent Verification</h3>
            <p className="text-primary-foreground/80 text-xs leading-relaxed">
              Verify reference numbers directly on official portals—never via links or phone numbers inside a flagged letter.
            </p>
            <div className="grid grid-cols-3 gap-2">
              <a href="https://services.ecourts.gov.in" target="_blank" rel="noreferrer" className="min-h-[38px] flex items-center justify-center rounded-xl bg-white/10 text-[11px] font-semibold">
                e-Courts
              </a>
              <a href="https://eportal.incometax.gov.in" target="_blank" rel="noreferrer" className="min-h-[38px] flex items-center justify-center rounded-xl bg-white/10 text-[11px] font-semibold">
                Tax DIN
              </a>
              <a href="https://cybercrime.gov.in" target="_blank" rel="noreferrer" className="min-h-[38px] flex items-center justify-center rounded-xl bg-white/10 text-[11px] font-semibold">
                1930 Portal
              </a>
            </div>
          </div>

          <button
            onClick={() => {
              setResult(null);
              setPresetMeta(null);
            }}
            className="w-full min-h-[48px] rounded-2xl bg-muted text-primary font-semibold text-sm hover:bg-muted/80 transition-colors"
          >
            Start New Check
          </button>
        </div>
      )}
    </div>
  );
};

export default DocumentCheck;
