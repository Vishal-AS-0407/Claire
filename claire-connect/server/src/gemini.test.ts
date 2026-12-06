import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { z } from 'zod';
import {
  clearGeminiCacheForTest,
  cosineSimilarity,
  geminiEditImage,
  geminiEmbed,
  geminiEnabled,
  geminiFunctionCall,
  geminiObject,
  modelFor,
  setGeminiClientForTest,
} from './gemini.js';
import { pcmToWav, speak, transcribe } from './voice.js';

afterEach(() => {
  setGeminiClientForTest(null);
  clearGeminiCacheForTest();
});

test('modelFor resolves configured Gemini models', () => {
  assert.equal(modelFor('fast'), 'gemini-4-hydrogen');
  assert.equal(modelFor('reasoning'), 'gemini-4-carbon');
  assert.equal(modelFor('tts'), 'gemini-3.8-flash-tts');
  assert.equal(modelFor('embedding'), 'gemini-embedding-2');
  assert.equal(modelFor('image'), 'gemini-nano-banana-2.1');
});

test('geminiObject extracts JSON, caches deterministic calls, and handles Zod mismatch', async () => {
  let calls = 0;
  setGeminiClientForTest({
    models: {
      async generateContent() {
        calls += 1;
        return {
          candidates: [
            {
              finishReason: 'STOP',
              content: { parts: [{ text: '```json\n{"colour":"Navy","gsm":240}\n```' }] },
            },
          ],
        };
      },
      async embedContent() {
        return {};
      },
    },
  });
  assert.equal(geminiEnabled(), true);

  const schema = z.object({ colour: z.string(), gsm: z.number() });
  const a = await geminiObject({ schema, name: 'garment_spec', system: 'Extract', user: '240 GSM Navy polo' });
  const b = await geminiObject({ schema, name: 'garment_spec', system: 'Extract', user: '240 GSM Navy polo' });
  assert.deepEqual(a, { colour: 'Navy', gsm: 240 });
  assert.deepEqual(b, { colour: 'Navy', gsm: 240 });
  assert.equal(calls, 1, 'second identical call should hit memory cache');

  const wrongSchema = z.object({ price: z.number().min(1) });
  const bad = await geminiObject({ schema: wrongSchema, name: 'wrong', system: 'Extract', user: '240 GSM', cache: false });
  assert.equal(bad, null);
});

test('geminiObject returns null on safety finishReason', async () => {
  setGeminiClientForTest({
    models: {
      async generateContent() {
        return {
          candidates: [{ finishReason: 'SAFETY', content: { parts: [] } }],
        };
      },
      async embedContent() {
        return {};
      },
    },
  });
  const res = await geminiObject({
    schema: z.object({ a: z.string() }),
    name: 'safety_test',
    system: 'test',
    user: 'hello',
    cache: false,
  });
  assert.equal(res, null);
});

test('geminiFunctionCall and geminiEmbed work with mocked Gemini client', async () => {
  setGeminiClientForTest({
    models: {
      async generateContent() {
        return {
          candidates: [{ finishReason: 'STOP', content: { parts: [] } }],
          functionCalls: [{ name: 'query_holdings', args: { party: 'Noyyal Dyeing', scope: 'out_with_others' } }],
        };
      },
      async embedContent({ contents }) {
        const isPolo = String(contents).toLowerCase().includes('polo');
        return { embeddings: [{ values: isPolo ? [0.9, 0.1, 0] : [0, 0.1, 0.9] }] };
      },
    },
  });

  const fc = await geminiFunctionCall({
    system: 'Pick tool',
    user: 'How much with Noyyal?',
    tools: [{ name: 'query_holdings', description: 'Check stock' }],
  });
  assert.equal(fc.outcome, 'ok');
  assert.equal(fc.name, 'query_holdings');
  assert.equal(fc.args.party, 'Noyyal Dyeing');

  const v1 = await geminiEmbed('240 GSM navy polo T-shirt');
  const v2 = await geminiEmbed('Combed cotton polo tee');
  const v3 = await geminiEmbed('Brass zipper spool');
  assert.ok(v1 && v2 && v3);
  assert.ok(cosineSimilarity(v1, v2) > cosineSimilarity(v1, v3));
});

test('geminiEditImage enhances photo via Nano Banana 2.1', async () => {
  const sampleB64 = Buffer.from('fake-png-bytes').toString('base64');
  setGeminiClientForTest({
    models: {
      async generateContent(params) {
        assert.equal(params.model, 'gemini-nano-banana-2.1');
        return {
          candidates: [
            {
              content: {
                parts: [{ inlineData: { mimeType: 'image/png', data: sampleB64 } }],
              },
            },
          ],
        };
      },
      async embedContent() {
        return {};
      },
    },
  });

  const edited = await geminiEditImage({
    mediaType: 'image/jpeg',
    base64: Buffer.from('raw-photo').toString('base64'),
    prompt: 'Clean background for Tiruppur garment catalogue',
  });
  assert.deepEqual(edited, { mimeType: 'image/png', base64: sampleB64 });
});

test('pcmToWav wraps PCM with valid 44-byte RIFF WAVE header and voice speak/transcribe work offline-mocked', async () => {
  const pcm = Buffer.alloc(1600, 1);
  const wav = pcmToWav(pcm, 24000, 1, 16);
  assert.equal(wav.length, 44 + pcm.length);
  assert.equal(wav.subarray(0, 4).toString('ascii'), 'RIFF');
  assert.equal(wav.subarray(8, 12).toString('ascii'), 'WAVE');
  assert.equal(wav.readUInt32LE(40), pcm.length);

  const fakePcmB64 = Buffer.from('abcd').toString('base64');
  setGeminiClientForTest({
    models: {
      async generateContent(params) {
        if (params.model === 'gemini-3.8-flash-tts') {
          return {
            candidates: [{ content: { parts: [{ inlineData: { mimeType: 'audio/pcm', data: fakePcmB64 } }] } }],
          };
        }
        return {
          candidates: [
            {
              finishReason: 'STOP',
              content: { parts: [{ text: JSON.stringify({ text: '600 pieces ready', lang: 'ta' }) }] },
            },
          ],
        };
      },
      async embedContent() {
        return {};
      },
    },
  });

  const stt = await transcribe({ buffer: Buffer.from('audio'), mimetype: 'audio/webm' }, 'ta');
  assert.deepEqual(stt, { text: '600 pieces ready', lang: 'ta' });

  const url = await speak('Unique test phrase for gemini tts check', 'ta');
  assert.ok(url && url.endsWith('.wav'));
  const rel = url.split('/uploads/')[1];
  const filePath = `${process.cwd()}/uploads/${rel}`;
  assert.ok(fs.existsSync(filePath));
  fs.unlinkSync(filePath);
});
