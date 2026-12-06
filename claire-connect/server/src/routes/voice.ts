// Speech-to-text, text-to-speech (Gemini 3.8 Flash TTS / Live), Live Voice turns, and server-side translation.
import { Router } from 'express';
import { transcribe, speak, saveUpload } from '../voice.js';
import { translate } from '../ai.js';
import { getUser } from '../biz.js';
import {
  buildLiveConnectConfig,
  buildLiveTranslateConfig,
  getOrCreateLiveSession,
  type LiveTurnMode,
} from '../geminiLive.js';
import { getUnitMemory } from '../agents/memoryBank.js';
import { h, HttpError, requireAuth, upload, type AuthedRequest } from '../util.js';
import { LANGS } from '../../../shared/taxonomy.js';

const router = Router();
const isLang = (l: unknown): l is string => LANGS.some((x) => x.code === l);

const EXT: Record<string, string> = { 'audio/webm': 'webm', 'audio/ogg': 'ogg', 'audio/mp4': 'm4a', 'audio/mpeg': 'mp3', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/aac': 'aac' };

router.post(
  '/voice/stt',
  requireAuth,
  upload.single('audio'),
  h(async (req: AuthedRequest, res) => {
    if (!req.file?.buffer?.length) throw new HttpError(400, 'No audio received.');
    const hint = isLang(req.body?.lang) ? req.body.lang : (await getUser(req.uid)).language;
    const mime = req.file.mimetype.split(';')[0];
    const audioUrl = saveUpload(req.file.buffer, 'voice', EXT[mime] ?? (mime.split('/')[1] || 'webm'));
    const stt = await transcribe(req.file, hint);
    const durationMs = Number(req.body?.durationMs) > 0 ? Math.round(Number(req.body.durationMs)) : 0;
    res.json({ text: stt?.text ?? '', lang: stt?.lang ?? hint, audioUrl, durationMs, ok: !!stt });
  }),
);

router.post(
  '/voice/tts',
  requireAuth,
  h(async (req: AuthedRequest, res) => {
    const text = String(req.body?.text ?? '').trim();
    if (!text) throw new HttpError(400, 'Nothing to read out.');
    const lang = isLang(req.body?.lang) ? req.body.lang : (await getUser(req.uid)).language;
    res.json({ url: await speak(text, lang) });
  }),
);

router.post(
  '/translate',
  requireAuth,
  h(async (req, res) => {
    const texts: string[] = Array.isArray(req.body?.texts) ? req.body.texts.map((x: unknown) => String(x ?? '')).slice(0, 50) : [];
    const to = String(req.body?.to ?? '');
    if (!isLang(to)) throw new HttpError(400, 'Unsupported target language.');
    if (!texts.length) return res.json({ translations: [] });
    const from = typeof req.body?.from === 'string' && req.body.from ? req.body.from : 'auto';
    if (from === to) return res.json({ translations: texts });
    res.json({ translations: await translate(texts, to, from) });
  }),
);

router.get(
  '/voice/live/config',
  requireAuth,
  h(async (req: AuthedRequest, res) => {
    const u = await getUser(req.uid);
    const bizId = u.business_id || `demo_${req.uid}`;
    const mem = await getUnitMemory(bizId);
    const lang = isLang(req.query.lang) ? String(req.query.lang) : u.language || 'ta';
    const turnMode: LiveTurnMode = req.query.mode === 'push_to_talk' ? 'push_to_talk' : 'vad';
    res.json({
      live: buildLiveConnectConfig({
        language: lang,
        turnMode,
        customVocab: mem.customVocab,
      }),
      translate: buildLiveTranslateConfig(lang, req.query.targetLang ? String(req.query.targetLang) : 'hi'),
    });
  }),
);

router.post(
  '/voice/live/turn',
  requireAuth,
  h(async (req: AuthedRequest, res) => {
    const u = await getUser(req.uid);
    const ctx = {
      businessId: u.business_id || `demo_${req.uid}`,
      userId: req.uid,
      role: (u.role === 'staff' ? 'staff' : 'owner') as 'owner' | 'staff',
      language: isLang(req.body?.lang) ? String(req.body.lang) : u.language || 'ta',
    };
    const session = getOrCreateLiveSession(ctx, typeof req.body?.sessionId === 'string' ? req.body.sessionId : undefined);
    const out = await session.processTurn({
      text: typeof req.body?.text === 'string' ? req.body.text : undefined,
      audioBase64: typeof req.body?.audioBase64 === 'string' ? req.body.audioBase64 : undefined,
      mimeType: typeof req.body?.mimeType === 'string' ? req.body.mimeType : undefined,
      bargeIn: Boolean(req.body?.bargeIn),
      speakAudio: Boolean(req.body?.speakAudio),
    });
    res.json(out);
  }),
);

export default router;
