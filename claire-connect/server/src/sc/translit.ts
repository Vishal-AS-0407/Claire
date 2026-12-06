// Best-effort phonetic transliteration of party names via Google Gemini (en / ta / hi).
// Matching stays fuzzy across scripts (04 §9.2); never blocks a write when Gemini is unavailable.
import { z } from 'zod';
import { geminiEnabled, geminiObject } from '../gemini.js';

const LANG: Record<string, string> = { en: 'English (Latin script)', ta: 'Tamil script', hi: 'Hindi (Devanagari script)' };
const TranslitSchema = z.object({ text: z.string() });

export async function transliterate(text: string, from: 'en' | 'ta' | 'hi', to: 'en' | 'ta' | 'hi'): Promise<string | null> {
  if (!geminiEnabled() || from === to || !text.trim()) return null;
  try {
    const out = await geminiObject({
      schema: TranslitSchema,
      name: 'transliterate_name',
      role: 'fast',
      system: `Transliterate the Indian garment-business name phonetically from ${LANG[from]} to ${LANG[to]}. Keep the sound, not a literal meaning translation.`,
      user: text.slice(0, 120),
      temperature: 0,
      maxTokens: 120,
    });
    return out?.text?.trim() || null;
  } catch {
    return null;
  }
}

/** Detects the script of a name: Tamil, Devanagari or Latin. */
export function scriptOf(text: string): 'ta' | 'hi' | 'en' {
  if (/[஀-௿]/.test(text)) return 'ta';
  if (/[ऀ-ॿ]/.test(text)) return 'hi';
  return 'en';
}

/** All three forms of a name (the typed one kept as is). */
export async function nameForms(name: string): Promise<{ en?: string; ta?: string; hi?: string }> {
  const src = scriptOf(name);
  const forms: { en?: string; ta?: string; hi?: string } = { [src]: name.trim() };
  const targets = (['en', 'ta', 'hi'] as const).filter((l) => l !== src);
  const out = await Promise.all(targets.map((t) => transliterate(name, src, t)));
  targets.forEach((t, i) => {
    if (out[i]) forms[t] = out[i]!;
  });
  return forms;
}
