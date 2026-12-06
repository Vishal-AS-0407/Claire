// Speech-to-text and text-to-speech for Indian languages via Google Gemini
// (audio understanding on Gemini 4 Hydrogen + TTS on Gemini 3.8 Flash TTS).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { cfg, features } from './config.js';
import { geminiObject, getGeminiClient, modelFor } from './gemini.js';

export const uploadsDir = path.resolve(process.cwd(), 'uploads');
fs.mkdirSync(path.join(uploadsDir, 'voice'), { recursive: true });
fs.mkdirSync(path.join(uploadsDir, 'tts'), { recursive: true });
fs.mkdirSync(path.join(uploadsDir, 'img'), { recursive: true });

// Prebuilt voices supported across Gemini TTS / Live API (matching video narration voice Charon + warm Indian voices).
const VOICE_FOR_LANG: Record<string, string> = {
  en: 'Kore',
  ta: 'Kore',
  hi: 'Charon',
  te: 'Kore',
  kn: 'Kore',
  ml: 'Kore',
  bn: 'Kore',
  or: 'Kore',
  mr: 'Charon',
  gu: 'Kore',
  pa: 'Charon',
};

const LANG_NAME: Record<string, string> = {
  ta: 'Tamil', hi: 'Hindi', en: 'English', te: 'Telugu', kn: 'Kannada',
  ml: 'Malayalam', bn: 'Bengali', or: 'Odia', mr: 'Marathi', gu: 'Gujarati', pa: 'Punjabi',
};

const VALID_LANGS = ['en', 'ta', 'hi', 'te', 'kn', 'ml', 'bn', 'or', 'mr', 'gu', 'pa'] as const;

const SttSchema = z.object({
  text: z.string(),
  lang: z.enum(VALID_LANGS),
});

/** Wraps raw 24 kHz mono 16-bit PCM bytes from Gemini TTS into a standard RIFF WAVE buffer. */
export function pcmToWav(pcm: Buffer, sampleRate = 24000, channels = 1, bitsPerSample = 16): Buffer {
  const byteRate = (sampleRate * channels * bitsPerSample) / 8;
  const blockAlign = (channels * bitsPerSample) / 8;
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

export async function transcribe(
  file: { buffer: Buffer; mimetype: string; originalname?: string },
  hintLang?: string,
): Promise<{ text: string; lang: string } | null> {
  if (!features.gemini && !getGeminiClient()) return null;
  const mime = (file.mimetype || 'audio/webm').split(';')[0] || 'audio/webm';
  const hint = hintLang && LANG_NAME[hintLang] ? LANG_NAME[hintLang] : 'Indian language or English';
  const out = await geminiObject({
    schema: SttSchema,
    name: 'speech_transcribe',
    role: 'fast',
    cache: false,
    system: `Transcribe this garment-trade voice note verbatim. Speakers use ${hint} or code-switched speech (Tanglish, Hinglish). Preserve numbers, quantities, sizes (S, M, L, XL, XXL), GSM and ₹ amounts accurately. Return lang as one of: ${VALID_LANGS.join(', ')}.`,
    user: [
      { inlineData: { mimeType: mime, data: file.buffer.toString('base64') } },
      { text: 'Transcribe the audio and identify its primary language code.' },
    ],
    temperature: 0,
    maxTokens: 1024,
  });
  if (!out || !out.text.trim()) return null;
  return { text: out.text.trim(), lang: out.lang || hintLang || 'en' };
}

export async function speak(text: string, lang: string): Promise<string | null> {
  const client = getGeminiClient();
  if (!client || !text.trim()) return null;
  const clean = text.slice(0, 2400);
  const voiceName = VOICE_FOR_LANG[lang] || 'Kore';
  const hash = crypto.createHash('sha1').update(`${lang}|${voiceName}|${clean}`).digest('hex').slice(0, 20);
  const rel = `tts/${hash}.wav`;
  const abs = path.join(uploadsDir, rel);
  if (fs.existsSync(abs)) return `${cfg.serverUrl}/uploads/${rel}`;

  try {
    const res = await client.models.generateContent({
      model: modelFor('tts'),
      contents: [{ role: 'user', parts: [{ text: clean }] }],
      config: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName },
          },
        },
      },
    });
    const parts = res?.candidates?.[0]?.content?.parts ?? [];
    const audioPart = parts.find((p: any) => p?.inlineData?.data);
    if (!audioPart?.inlineData?.data) return null;
    const raw = Buffer.from(audioPart.inlineData.data, 'base64');
    const mime = String(audioPart.inlineData.mimeType || 'audio/pcm');
    const wav = mime.includes('wav') ? raw : pcmToWav(raw);
    fs.writeFileSync(abs, wav);
    return `${cfg.serverUrl}/uploads/${rel}`;
  } catch (err) {
    console.warn('[voice] Gemini TTS failed:', (err as Error).message);
    return null;
  }
}

export function saveUpload(buffer: Buffer, folder: 'voice' | 'img', ext: string) {
  const name = `${crypto.randomUUID()}.${ext.replace(/[^a-z0-9]/gi, '').slice(0, 5) || 'bin'}`;
  fs.writeFileSync(path.join(uploadsDir, folder, name), buffer);
  return `${cfg.serverUrl}/uploads/${folder}/${name}`;
}
