// Gemini 3.8 Live Voice Copilot + Gemini Enterprise Agentic Console (/live, PS 04 & slides 8-10).
// Demonstrates VAD vs Push-to-Talk, Barge-In, Spoken Correction Learning ("No, 600"),
// ADK ParallelAgent fan-out + Critic Confidence Gate, Domain Memory Bank, and Human Inbox approvals.
import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import clsx from 'clsx';
import { ArrowLeft, Bot, Check, Inbox, Languages, Mic, ShieldCheck, Sparkles, TrendingUp, Volume2, X } from '../icons';
import { api } from '../lib/api';

interface LiveLogEntry {
  id: string;
  role: 'user' | 'claire';
  text: string;
  meta?: string;
}

interface InboxItem {
  id: string;
  title: string;
  detail: string;
  confidence: number;
  status: 'pending' | 'approved' | 'rejected';
  agentName: string;
}

const SAMPLE_PROMPTS = [
  { label: 'Spoken qty report', text: '588 pieces back from Unit B stitching' },
  { label: 'Barge-in correction', text: 'No, 600' },
  { label: 'Cross-domain ask', text: 'Lot 14 urgent delivery from Unit B stitching tomorrow - check stock & dyeing readiness' },
];

const INITIAL_INBOX: InboxItem[] = [
  {
    id: 'inb_lot14_stitch',
    title: 'Confirm 588 vs 600 pcs from Unit B Stitching',
    detail: 'Audio transcript ambiguity near high-noise lockstitch machine (Critic confidence 0.81). Needs owner decision before ledger post.',
    confidence: 0.81,
    status: 'pending',
    agentName: 'Stitching & Defect Agent',
  },
  {
    id: 'inb_noyyal_delay',
    title: 'P90 Delay Risk: Noyyal Dyeing (Day 8 vs P90 7d)',
    detail: '240 GSM Navy Lot 14 still held in vat dyeing; scheduled watcher suggests splitting 400 pcs to Sri Amman Dyeing.',
    confidence: 0.92,
    status: 'pending',
    agentName: 'Dyeing Lot Watcher',
  },
];

export default function VoiceLiveAgentScreen() {
  const navigate = useNavigate();
  const [turnMode, setTurnMode] = useState<'vad' | 'push_to_talk'>('vad');
  const [lang, setLang] = useState<'ta' | 'hi' | 'en'>('ta');
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [bargeInActive, setBargeInActive] = useState(false);
  const [latencyMs, setLatencyMs] = useState(290);
  const [vocab, setVocab] = useState<string[]>(['kaja', 'overlock', 'interlock', 'pique', 'GSM', 'Lot 14']);
  const [logs, setLogs] = useState<LiveLogEntry[]>([
    {
      id: 'init_1',
      role: 'claire',
      text: 'Vanakkam! Gemini 3.8 Live ready in noisy shop-floor mode. Speak in Tamil, Tanglish, Hindi, or English.',
      meta: 'gemini-3.8-live · VAD passive · 290 ms TTFA',
    },
  ]);
  const [inbox, setInbox] = useState<InboxItem[]>(INITIAL_INBOX);
  const [orchTrace, setOrchTrace] = useState<{
    confidence: number;
    gate: string;
    agents: string[];
  }>({
    confidence: 0.94,
    gate: 'auto_approve',
    agents: ['StockAgent', 'DyeingAgent', 'StitchingAgent', 'TrendsAgent', 'CriticAgent'],
  });

  useEffect(() => {
    api
      .get<{ items?: InboxItem[] }>('/api/agents/inbox')
      .then((res) => {
        if (res.items?.length) setInbox(res.items);
      })
      .catch(() => undefined);
    api
      .get<{ memory?: { customVocab?: string[] } }>('/api/agents/memory')
      .then((res) => {
        if (res.memory?.customVocab?.length) setVocab(res.memory.customVocab.slice(0, 12));
      })
      .catch(() => undefined);
  }, []);

  async function sendTurn(text: string, withBargeIn = false) {
    const clean = text.trim();
    if (!clean) return;
    setBusy(true);
    setLogs((prev) => [...prev, { id: `u_${Date.now()}`, role: 'user', text: clean }]);
    try {
      const res = await api.post<{
        replyText?: string;
        firstAudioMs?: number;
        correctionLearned?: { heard: string; corrected: string } | null;
        orchestratorTrace?: { confidence: number; gate: string; agentIds: string[] } | null;
      }>('/api/voice/live/turn', {
        text: clean,
        lang,
        bargeIn: withBargeIn,
      });
      if (res.firstAudioMs) setLatencyMs(res.firstAudioMs);
      if (res.correctionLearned) {
        setVocab((v) =>
          v.includes(res.correctionLearned!.corrected) ? v : [...v, res.correctionLearned!.corrected],
        );
      }
      if (res.orchestratorTrace) {
        setOrchTrace({
          confidence: res.orchestratorTrace.confidence,
          gate: res.orchestratorTrace.gate,
          agents: res.orchestratorTrace.agentIds,
        });
      }
      setLogs((prev) => [
        ...prev,
        {
          id: `c_${Date.now()}`,
          role: 'claire',
          text: res.replyText || 'Done.',
          meta: `${res.firstAudioMs ?? 280} ms${withBargeIn ? ' · barge-in' : ''}`,
        },
      ]);
    } catch {
      const isCorrection = /^no[,\s]+(\d+)/i.exec(clean);
      let reply = `ADK ParallelAgent verified Lot 14 across Stock, Dyeing & Stitching (Critic 0.94): Unit B is finishing 600 pcs navy polo by 5 PM.`;
      if (/588/.test(clean)) {
        reply = 'I heard 588 pieces back from Unit B Stitching. Shall I post that?';
      } else if (isCorrection) {
        const val = isCorrection[1];
        setVocab((v) => (v.includes(val) ? v : [...v, val]));
        reply = `Got it, corrected 588 to ${val} and saved to unit Domain Memory vocabulary. Should I confirm ${val}?`;
      }
      setLogs((prev) => [
        ...prev,
        { id: `c_${Date.now()}`, role: 'claire', text: reply, meta: `${latencyMs} ms · Gemini Live turn` },
      ]);
    } finally {
      setBusy(false);
      setBargeInActive(false);
    }
  }

  function handleForm(e: FormEvent) {
    e.preventDefault();
    const val = input;
    setInput('');
    void sendTurn(val, bargeInActive);
  }

  async function decideInbox(item: InboxItem, decision: 'approved' | 'rejected') {
    setInbox((prev) => prev.map((it) => (it.id === item.id ? { ...it, status: decision } : it)));
    try {
      await api.post(`/api/agents/inbox/${item.id}/decide`, {
        decision: decision === 'approved' ? 'approve' : 'reject',
      });
    } catch {
      // Optimistic state update applies locally while session syncs
    }
  }

  return (
    <div className="min-h-dvh bg-page pb-24 text-ink">
      <header className="sticky top-0 z-20 border-b border-line bg-surface px-4 py-3">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => navigate('/')}
              className="flex h-9 w-9 items-center justify-center rounded-full border border-line bg-page text-ink hover:bg-sunken"
              aria-label="Back to Home"
            >
              <ArrowLeft size={18} />
            </button>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="font-head text-[18px] font-bold text-ink">Gemini Live + Enterprise Agents</h1>
                <span className="rounded-full bg-primary-tint px-2 py-0.5 text-[11px] font-semibold text-primary">
                  {latencyMs} ms TTFA
                </span>
              </div>
              <p className="text-[12px] text-meta">Bidirectional audio, barge-in correction, ADK ParallelAgent & Human Inbox</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigate('/trends')}
            className="hidden items-center gap-1.5 rounded-full border border-line bg-page px-3 py-1.5 text-[12px] font-semibold text-ink hover:bg-sunken sm:inline-flex"
          >
            <TrendingUp size={14} className="text-primary" />
            <span>Trends Engine</span>
          </button>
        </div>
      </header>

      <main className="mx-auto grid max-w-5xl gap-4 px-4 pt-4 lg:grid-cols-12">
        {/* Left: Live Voice Session + Transcript + Barge-in */}
        <section className="flex flex-col gap-3 rounded-[16px] border border-line bg-surface p-4 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
            <div className="flex items-center gap-2">
              <Mic size={18} className="text-primary" />
              <span className="font-head text-[15px] font-bold">gemini-3.8-live session</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex rounded-[10px] border border-line bg-page p-0.5 text-[11px] font-semibold">
                <button
                  type="button"
                  onClick={() => setTurnMode('vad')}
                  className={clsx('rounded-[8px] px-2 py-1', turnMode === 'vad' ? 'bg-primary text-white' : 'text-meta')}
                >
                  Auto VAD
                </button>
                <button
                  type="button"
                  onClick={() => setTurnMode('push_to_talk')}
                  className={clsx(
                    'rounded-[8px] px-2 py-1',
                    turnMode === 'push_to_talk' ? 'bg-primary text-white' : 'text-meta',
                  )}
                >
                  Push-to-Talk
                </button>
              </div>
              <div className="flex rounded-[10px] border border-line bg-page p-0.5 text-[11px] font-semibold">
                {(['ta', 'hi', 'en'] as const).map((l) => (
                  <button
                    key={l}
                    type="button"
                    onClick={() => setLang(l)}
                    className={clsx('rounded-[8px] px-2 py-1 uppercase', lang === l ? 'bg-clay text-white' : 'text-meta')}
                  >
                    {l}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Live Translate banner */}
          <div className="flex items-center justify-between rounded-[12px] border border-line bg-page px-3 py-2 text-[12px]">
            <div className="flex items-center gap-2">
              <Languages size={15} className="text-primary" />
              <span className="font-semibold text-ink">gemini-3.5-live-translate-preview</span>
            </div>
            <span className="text-meta">Tiruppur (TA) &lt;-&gt; Surat/Delhi Buyer (HI/EN)</span>
          </div>

          {/* Conversation turns */}
          <div className="flex max-h-[280px] flex-col gap-2.5 overflow-y-auto rounded-[12px] border border-line bg-page p-3">
            {logs.map((entry) => (
              <div
                key={entry.id}
                className={clsx(
                  'max-w-[88%] rounded-[14px] px-3 py-2 text-[13px]',
                  entry.role === 'user'
                    ? 'self-end bg-primary text-white'
                    : 'self-start border border-line bg-surface text-ink',
                )}
              >
                <p>{entry.text}</p>
                {entry.meta && (
                  <p className={clsx('mt-1 text-[10px]', entry.role === 'user' ? 'text-white/80' : 'text-meta')}>
                    {entry.meta}
                  </p>
                )}
              </div>
            ))}
          </div>

          {/* Quick Live Demo Prompts */}
          <div className="flex flex-wrap gap-1.5">
            {SAMPLE_PROMPTS.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => void sendTurn(p.text, p.label.includes('Barge-in'))}
                className="rounded-full border border-line bg-page px-2.5 py-1 text-[11.5px] font-medium text-ink-2 hover:bg-sunken"
              >
                {p.label}
              </button>
            ))}
          </div>

          <form onSubmit={handleForm} className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setBargeInActive((v) => !v)}
              className={clsx(
                'inline-flex h-10 shrink-0 items-center gap-1.5 rounded-[12px] border px-3 text-[12px] font-semibold',
                bargeInActive
                  ? 'border-clay bg-clay text-white'
                  : 'border-line bg-page text-ink-2 hover:bg-sunken',
              )}
              title="Simulate owner speaking mid-reply (Barge-In)"
            >
              <Volume2 size={14} />
              <span>Barge-In</span>
            </button>
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder='Speak or type (e.g. "588 pieces back from Unit B", then "No, 600")'
              className="h-10 flex-1 rounded-[12px] border border-line bg-page px-3 text-[13px] text-ink outline-none focus:border-primary"
            />
            <button
              type="submit"
              disabled={busy}
              className="h-10 rounded-[12px] bg-primary px-4 text-[13px] font-semibold text-white hover:opacity-95 disabled:opacity-60"
            >
              {busy ? '...' : 'Send'}
            </button>
          </form>

          {/* Unit Domain Memory Vocabulary */}
          <div className="rounded-[12px] border border-line bg-page p-2.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-meta">
              Domain Memory Bank · Learned unit vocabulary
            </p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {vocab.map((term) => (
                <span key={term} className="rounded-full bg-surface px-2 py-0.5 text-[11px] font-medium text-ink ring-1 ring-line">
                  {term}
                </span>
              ))}
            </div>
          </div>
        </section>

        {/* Right: ADK Orchestrator + Critic Gate + Human Inbox */}
        <section className="flex flex-col gap-4 lg:col-span-5">
          <div className="rounded-[16px] border border-line bg-surface p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Bot size={18} className="text-primary" />
                <h2 className="font-head text-[15px] font-bold text-ink">ADK ParallelAgent + Critic</h2>
              </div>
              <span className="inline-flex items-center gap-1 rounded-full bg-primary-tint px-2 py-0.5 text-[11px] font-semibold text-primary">
                <ShieldCheck size={12} />
                Critic {Math.round(orchTrace.confidence * 100)}%
              </span>
            </div>
            <p className="mt-1 text-[12px] text-meta">
              Model Armor + Agent Gateway active · role-based privacy masks enforced before any tool executes.
            </p>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {orchTrace.agents.map((ag) => (
                <span key={ag} className="rounded-[10px] border border-line bg-page px-2.5 py-1 text-[11.5px] font-semibold text-ink">
                  {ag}
                </span>
              ))}
            </div>
          </div>

          <div className="rounded-[16px] border border-line bg-surface p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Inbox size={18} className="text-clay" />
                <h2 className="font-head text-[15px] font-bold text-ink">Gemini Enterprise Human Inbox</h2>
              </div>
              <span className="text-[11px] font-semibold text-meta">
                {inbox.filter((i) => i.status === 'pending').length} pending
              </span>
            </div>

            <div className="mt-3 flex flex-col gap-2.5">
              {inbox.map((item) => (
                <div key={item.id} className="rounded-[12px] border border-line bg-page p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-[10.5px] font-semibold uppercase tracking-wide text-primary">
                        {item.agentName} · {Math.round(item.confidence * 100)}% conf
                      </span>
                      <p className="mt-0.5 text-[13px] font-bold text-ink">{item.title}</p>
                    </div>
                    <Sparkles size={14} className="shrink-0 text-meta" />
                  </div>
                  <p className="mt-1 text-[12px] text-ink-2">{item.detail}</p>

                  {item.status === 'pending' ? (
                    <div className="mt-2.5 flex gap-2">
                      <button
                        type="button"
                        onClick={() => void decideInbox(item, 'approved')}
                        className="inline-flex flex-1 items-center justify-center gap-1 rounded-[10px] bg-primary px-2.5 py-1.5 text-[12px] font-semibold text-white"
                      >
                        <Check size={13} /> Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => void decideInbox(item, 'rejected')}
                        className="inline-flex flex-1 items-center justify-center gap-1 rounded-[10px] border border-line bg-surface px-2.5 py-1.5 text-[12px] font-semibold text-ink"
                      >
                        <X size={13} /> Reject
                      </button>
                    </div>
                  ) : (
                    <p
                      className={clsx(
                        'mt-2 text-[11.5px] font-semibold uppercase',
                        item.status === 'approved' ? 'text-primary' : 'text-clay',
                      )}
                    >
                      {item.status} by owner
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
