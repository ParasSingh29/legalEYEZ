import React, { useMemo, useRef, useState } from 'react';
import axios from 'axios';
import {
  Mic,
  Square,
  Upload,
  Send,
  MapPin,
  Phone,
  Navigation,
  AlertCircle,
  Lock,
  Clock,
} from 'lucide-react';
import EmergencyBanner from '@/components/EmergencyBanner';
import VerticalTimeline from '@/components/VerticalTimeline';
import { sanitizePIILocally } from '@/lib/pii';
import { startWavRecording, WavRecorderSession } from '@/lib/audio';
import { runLocalTriage } from '@/lib/localRag';
import { TriageServiceError, getStoredApiKey, setStoredApiKey } from '@/lib/llm';

const IS_STATIC_PAGES = import.meta.env.BASE_URL !== '/';

interface Result {
  summary: string;
  applicable_laws: Array<{
    act: string;
    section: string;
    title: string;
    excerpt: string;
    guidance?: string;
    similarity?: number;
  }>;
  assessment: {
    lawful_status: string;
    confidence: string;
    key_facts: string[];
  };
  roadmap: Array<{
    step: number;
    timing: string;
    action: string;
    urgency: string;
  }>;
  authorities: Array<{
    name: string;
    type?: string;
    distance: string;
    address: string;
    phone: string;
    directions_url: string;
  }>;
  emergency_flags: {
    is_emergency: boolean;
    banner: string | null;
  };
  privacy?: {
    sanitized_query: string;
    redacted_types: string[];
    retention_policy: string;
    hosted_llm_used: boolean;
  };
  transcription?: {
    transcript: string;
    detected_language: string;
    language_probability: number;
  };
  latency_seconds?: number;
  disclaimer?: string;
}

const InstantHelp = () => {
  const [query, setQuery] = useState('');
  const [language, setLanguage] = useState('auto');
  const [consentHostedLlm, setConsentHostedLlm] = useState(true);
  const [useLocation, setUseLocation] = useState(false);
  const [coords, setCoords] = useState<{ lat: number; lon: number } | null>(null);
  const [recording, setRecording] = useState(false);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState('');
  const [geminiKey, setGeminiKey] = useState<string>(() => getStoredApiKey());

  const recorderRef = useRef<WavRecorderSession | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);

  const localPII = useMemo(() => sanitizePIILocally(query), [query]);

  const handleToggleLocation = () => {
    if (useLocation) {
      setUseLocation(false);
      setCoords(null);
      return;
    }
    if (!navigator.geolocation) {
      setError('Geolocation is not supported by your browser; using pan-India authorities.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({ lat: pos.coords.latitude, lon: pos.coords.longitude });
        setUseLocation(true);
      },
      () => {
        setError('Location permission denied; using default emergency & legal-aid routing.');
        setUseLocation(false);
      },
      { timeout: 4000 }
    );
  };

  const handleAnalyze = async () => {
    if (!query.trim()) return;
    setLoading(true);
    setError('');
    try {
      const scrubbed = sanitizePIILocally(query);
      if (IS_STATIC_PAGES) {
        const localRes = await runLocalTriage(query, language, coords?.lat ?? null, coords?.lon ?? null, consentHostedLlm);
        setResult(localRes);
        return;
      }
      try {
        const response = await axios.post('/api/v1/instant-help/analyze', {
          query_text: scrubbed.sanitizedText,
          language,
          consent_hosted_llm: consentHostedLlm,
          latitude: coords?.lat ?? null,
          longitude: coords?.lon ?? null,
        });
        setResult(response.data);
      } catch {
        const localRes = await runLocalTriage(query, language, coords?.lat ?? null, coords?.lon ?? null, consentHostedLlm);
        setResult(localRes);
      }
    } catch (err) {
      if (err instanceof TriageServiceError) {
        // AI was requested (consent on) but unavailable — do NOT silently
        // substitute the rule-based plan; surface the explicit message.
        setError(err.message);
      } else {
        setError('Could not complete emergency triage analysis. Please try again.');
        console.error(err);
      }
    } finally {
      setLoading(false);
    }
  };

  const submitAudioBlob = async (blob: Blob, filename: string) => {
    if (IS_STATIC_PAGES) {
      setError('Server-side Whisper audio transcription is unavailable on static GitHub Pages; please type your situation or use the Speak button for browser dictation.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const formData = new FormData();
      formData.append('audio', blob, filename);
      formData.append('language', language);
      formData.append('consent_hosted_llm', String(consentHostedLlm));
      if (coords) {
        formData.append('latitude', String(coords.lat));
        formData.append('longitude', String(coords.lon));
      }
      const response = await axios.post('/api/v1/instant-help/analyze-audio', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setResult(response.data);
    } catch (err: any) {
      const detail = err?.response?.data?.detail;
      setError(detail || 'Audio transcription failed. Make sure the backend is running or type your situation below.');
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleToggleMic = async () => {
    setError('');
    if (IS_STATIC_PAGES) {
      const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      if (!SpeechRec) {
        setError('Browser speech recognition is unavailable here; please type your situation below.');
        return;
      }
      const rec = new SpeechRec();
      rec.lang = language === 'hi' ? 'hi-IN' : language === 'bn' ? 'bn-IN' : language === 'ta' ? 'ta-IN' : 'en-IN';
      rec.interimResults = false;
      setRecording(true);
      rec.onresult = (evt: any) => {
        const spoken = evt.results?.[0]?.[0]?.transcript || '';
        setQuery((prev) => (prev ? `${prev} ${spoken}` : spoken));
      };
      rec.onerror = () => {
        setError('Microphone capture failed or permission was denied. Please type your situation below.');
        setRecording(false);
      };
      rec.onend = () => setRecording(false);
      rec.start();
      return;
    }
    if (!recording) {
      try {
        recorderRef.current = await startWavRecording();
        setRecording(true);
      } catch (err) {
        setError('Microphone access failed or was denied. Upload a WAV/FLAC file or type below.');
        console.error(err);
      }
      return;
    }

    if (recorderRef.current) {
      setRecording(false);
      const wavBlob = await recorderRef.current.stop();
      recorderRef.current = null;
      await submitAudioBlob(wavBlob, 'mic_recording.wav');
    }
  };

  const handleAudioFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await submitAudioBlob(file, file.name);
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h1 className="font-serif text-2xl font-semibold text-primary">Emergency Assistance</h1>
        <p className="text-xs text-muted-foreground">
          Speak in regional dialects (WAV/FLAC) or type for statutory triage and nearest-authority routes.
        </p>
      </div>

      {!result ? (
        <div className="flex flex-col gap-4">
          {/* Voice Capture Action Bar */}
          <div className="bg-white border border-muted rounded-3xl p-4 flex flex-col gap-3">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={handleToggleMic}
                disabled={loading}
                className={`flex-1 min-h-[48px] px-4 rounded-2xl flex items-center justify-center gap-2 text-xs font-bold transition-all shadow-sm ${
                  recording
                    ? 'bg-risk-fraud text-white animate-pulse'
                    : 'bg-primary text-white hover:bg-primary/90'
                }`}
              >
                {recording ? <Square className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                <span>{recording ? 'Stop & Transcribe' : 'Tap to Speak (WAV)'}</span>
              </button>

              <button
                type="button"
                onClick={() => audioInputRef.current?.click()}
                disabled={loading || recording}
                className="min-h-[48px] px-3.5 rounded-2xl bg-muted/60 border border-muted text-xs font-semibold text-primary flex items-center gap-1.5"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Audio</span>
              </button>
              <input
                ref={audioInputRef}
                type="file"
                accept=".wav,.flac,audio/wav,audio/flac"
                className="hidden"
                onChange={handleAudioFileChange}
              />
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-muted-foreground">Speech / Input Language</span>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="min-h-[36px] px-2.5 rounded-xl bg-muted/40 border border-muted text-xs font-semibold text-primary outline-none"
              >
                <option value="auto">Auto / Dialect</option>
                <option value="en">English</option>
                <option value="hi">Hindi / Hinglish</option>
                <option value="bn">Bengali</option>
                <option value="ta">Tamil</option>
              </select>
            </div>
          </div>

          {/* Text Composer */}
          <div className="bg-white rounded-3xl border border-muted-foreground/20 focus-within:ring-2 focus-within:ring-primary/15 focus-within:border-primary transition-all shadow-sm overflow-hidden">
            <textarea
              className="w-full h-36 p-4 bg-transparent outline-none resize-none text-sm leading-relaxed"
              placeholder="Or type what happened (e.g., landlord lockout, wage theft, cyber fraud threat)..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <div className="border-t border-muted p-3 bg-muted/20">
              <button
                onClick={handleAnalyze}
                disabled={loading || recording || !query.trim()}
                className="w-full min-h-[46px] flex items-center justify-center gap-2 px-6 py-2.5 bg-primary text-white rounded-2xl text-sm font-bold disabled:opacity-50 hover:bg-primary/90 transition-all"
              >
                {loading ? 'Processing...' : recording ? 'Recording...' : 'Get Action Plan'}
                <Send className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* PII & GIS Controls */}
          <div className="bg-white border border-muted rounded-2xl p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-primary">
                <Lock className="w-3.5 h-3.5 text-risk-safe shrink-0" />
                <span>On-Device PII Scrubber</span>
              </div>
              <button
                type="button"
                onClick={handleToggleLocation}
                className={`px-3 py-1.5 rounded-full text-[11px] font-semibold border transition-colors inline-flex items-center gap-1 ${
                  useLocation
                    ? 'bg-accent/10 text-accent border-accent/30'
                    : 'bg-muted/50 text-muted-foreground border-muted'
                }`}
              >
                <MapPin className="w-3 h-3" />
                <span>{useLocation ? 'GIS Active' : 'Add GIS Location'}</span>
              </button>
            </div>

            {localPII.redactedTypes.length > 0 && (
              <div className="p-2.5 rounded-xl bg-muted/40 border border-muted text-[11px] text-primary/85 break-words">
                <strong>Scrubbed locally ({localPII.redactedTypes.join(', ')}):</strong>{' '}
                <span className="font-mono">{localPII.sanitizedText}</span>
              </div>
            )}

            <label className="flex items-start gap-2 text-[11px] text-muted-foreground cursor-pointer leading-relaxed">
              <input
                type="checkbox"
                checked={consentHostedLlm}
                onChange={(e) => setConsentHostedLlm(e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-primary shrink-0"
              />
              <span>
                Consent to send locally anonymized text to Gemini after RAG retrieval (deleted from volatile RAM immediately). Uncheck for 100% local clause mode.
              </span>
            </label>

            {IS_STATIC_PAGES && (
              <div className="flex flex-col gap-2 pt-1 border-t border-muted/60">
                <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                  <Lock className="w-3.5 h-3.5 text-accent shrink-0" />
                  <span>
                    On GitHub Pages, Gemini runs in this browser. Built-in backup keys are used automatically —
                    optionally paste your own key (stored only in this browser, never sent to any server) to take priority.
                  </span>
                </div>
                <input
                  type="password"
                  value={geminiKey}
                  onChange={(e) => {
                    const v = e.target.value;
                    setGeminiKey(v);
                    setStoredApiKey(v);
                  }}
                  placeholder="Paste Gemini API key (optional — leave blank for rule-based mode)"
                  className="w-full min-h-[38px] px-3 rounded-xl bg-muted/40 border border-muted text-xs text-primary outline-none focus:ring-2 focus:ring-accent/40 placeholder:text-muted-foreground/60"
                />
                <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                  <span>
                    {geminiKey
                      ? 'Own key set — it will take priority'
                      : 'Using built-in backup keys (no own key set)'}
                  </span>
                  {geminiKey && (
                    <button
                      type="button"
                      onClick={() => {
                        setGeminiKey('');
                        setStoredApiKey('');
                      }}
                      className="text-risk-fraud font-semibold hover:underline"
                    >
                      Remove key
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          {error && (
            <div className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-risk-fraud/10 border border-risk-fraud/30 text-risk-fraud text-xs font-medium">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-5 animate-in fade-in slide-in-from-bottom-4 duration-500">
          {result.emergency_flags.is_emergency && result.emergency_flags.banner && (
            <EmergencyBanner message={result.emergency_flags.banner} />
          )}

          <div className="flex flex-col gap-1.5 px-4 py-3 rounded-2xl bg-muted/40 border border-muted text-[11px] text-muted-foreground">
            <div className="flex flex-wrap items-center gap-3">
              {typeof result.latency_seconds === 'number' && (
                <span className="inline-flex items-center gap-1 font-semibold text-primary">
                  <Clock className="w-3.5 h-3.5 text-accent" />
                  {result.latency_seconds} s
                </span>
              )}
              <span className="inline-flex items-center gap-1 font-semibold text-risk-safe">
                <Lock className="w-3.5 h-3.5" />
                Volatile RAM deleted
              </span>
              {result.privacy?.redacted_types && result.privacy.redacted_types.length > 0 && (
                <span>Redacted: {result.privacy.redacted_types.join(', ')}</span>
              )}
            </div>
            <span>{result.disclaimer}</span>
          </div>

          {result.transcription && (
            <div className="bg-white p-4 border border-muted rounded-2xl flex flex-col gap-1">
              <span className="text-[10px] font-bold uppercase tracking-widest text-accent">
                Whisper Transcript ({result.transcription.detected_language.toUpperCase()})
              </span>
              <p className="text-xs text-primary font-medium">"{result.transcription.transcript}"</p>
            </div>
          )}

          <div className="bg-white p-5 border border-muted rounded-3xl shadow-sm flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-serif text-lg font-semibold text-primary">Triage Assessment</h3>
              <div className="flex items-center gap-1.5">
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                    result.privacy?.hosted_llm_used
                      ? 'bg-accent/15 text-accent'
                      : 'bg-muted text-muted-foreground'
                  }`}
                >
                  {result.privacy?.hosted_llm_used ? 'AI-generated' : 'Rule-based'}
                </span>
                <span className="px-2.5 py-0.5 bg-risk-safe/10 text-risk-safe rounded-full text-[10px] font-bold uppercase tracking-wider">
                  {result.assessment.confidence}
                </span>
              </div>
            </div>
            <p className="text-sm text-primary/85 leading-relaxed italic border-l-2 border-muted pl-3">
              "{result.summary}"
            </p>
            <p className="text-xs text-muted-foreground leading-relaxed">{result.assessment.lawful_status}</p>
          </div>

          <div className="bg-white p-5 border border-muted rounded-3xl shadow-sm flex flex-col gap-4">
            <h3 className="font-serif text-lg font-semibold text-primary">Action Roadmap</h3>
            <VerticalTimeline items={result.roadmap} />
          </div>

          <div className="bg-white p-5 border border-muted rounded-3xl shadow-sm flex flex-col gap-3">
            <h3 className="font-serif text-lg font-semibold text-primary">Retrieved Indian Statutes</h3>
            {result.applicable_laws.map((law, idx) => (
              <div key={idx} className="p-3.5 bg-muted/20 border border-muted rounded-2xl flex flex-col gap-1.5">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="font-bold text-xs text-primary">{law.act}</span>
                  <span className="text-[10px] bg-primary text-white px-2 py-0.5 rounded uppercase">{law.section}</span>
                </div>
                <span className="text-xs font-semibold text-primary/75 italic">{law.title}</span>
                <p className="text-[11px] text-muted-foreground leading-relaxed">{law.excerpt}</p>
              </div>
            ))}
          </div>

          <div className="bg-primary text-primary-foreground p-5 rounded-3xl flex flex-col gap-3.5">
            <h3 className="font-serif text-lg font-semibold">Nearest Help (GIS)</h3>
            {result.authorities.map((auth, idx) => (
              <div key={idx} className="flex flex-col gap-2.5 p-3.5 bg-white/10 rounded-2xl border border-white/10">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-xs">{auth.name}</span>
                  <span className="text-[10px] text-white/60 shrink-0">{auth.distance}</span>
                </div>
                <div className="flex items-start gap-1.5 text-[11px] text-white/75">
                  <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{auth.address}</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <a href={`tel:${auth.phone}`} className="min-h-[40px] flex items-center justify-center gap-1.5 bg-white text-primary rounded-xl text-xs font-bold">
                    <Phone className="w-3.5 h-3.5" />
                    {auth.phone}
                  </a>
                  <a href={auth.directions_url} target="_blank" rel="noreferrer" className="min-h-[40px] flex items-center justify-center gap-1.5 bg-white/10 text-white rounded-xl text-xs font-bold">
                    <Navigation className="w-3.5 h-3.5" />
                    Route
                  </a>
                </div>
              </div>
            ))}
          </div>

          <button
            onClick={() => setResult(null)}
            className="w-full min-h-[48px] rounded-2xl bg-muted text-primary font-semibold text-sm hover:bg-muted/80 transition-colors"
          >
            Start New Triage
          </button>
        </div>
      )}
    </div>
  );
};

export default InstantHelp;
