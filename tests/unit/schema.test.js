/**
 * The output contract. The model is untrusted, so the schema is the boundary
 * between "language we read" and "data we store".
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { DraftSchema } from '../../shared/ai/schema.js';
import { analyzeSchema } from '../../shared/schemas.js';
import { MAX_IMAGE_BASE64_CHARS, MAX_IMAGE_FILE_BYTES } from '../../shared/limits.js';

const minimal = {
  title: 'Discharge papers',
  intent: 'medication_safety',
  summary: 'A 78-year-old on warfarin who has been taking ibuprofen for knee pain.',
};

test('accepts a minimal valid draft and applies defaults', () => {
  const parsed = DraftSchema.parse(minimal);
  assert.equal(parsed.language, 'en');
  assert.equal(parsed.patient.sex, 'unknown');
  assert.deepEqual(parsed.symptoms, []);
  assert.deepEqual(parsed.medications, []);
});

test('rejects an unknown intent', () => {
  assert.throws(() => DraftSchema.parse({ ...minimal, intent: 'diagnose_and_prescribe' }), /intent/i);
});

test('rejects a summary that is too short to be meaningful', () => {
  assert.throws(() => DraftSchema.parse({ ...minimal, summary: 'ok' }));
});

test('requires a source quote on every extracted item', () => {
  const withoutEvidence = {
    ...minimal,
    medications: [{ name: 'Warfarin', confidence: 0.9 }],
  };
  assert.throws(() => DraftSchema.parse(withoutEvidence), /evidence/i);
});

test('rejects an implausible age and an out-of-range confidence', () => {
  assert.throws(() => DraftSchema.parse({ ...minimal, patient: { age: 400 } }));
  assert.throws(() =>
    DraftSchema.parse({
      ...minimal,
      symptoms: [{ name: 'Chest pain', evidence: 'tight chest', confidence: 2 }],
    }),
  );
});

test('strips unknown keys instead of persisting model chatter', () => {
  const parsed = DraftSchema.parse({ ...minimal, diagnosis: 'Angina', prescription: 'Aspirin 75mg' });
  assert.equal('diagnosis' in parsed, false);
  assert.equal('prescription' in parsed, false);
});

test('caps the number of items per group', () => {
  const tooMany = Array.from({ length: 30 }, (_, i) => ({ name: `Symptom ${i}`, evidence: 'evidence text' }));
  assert.throws(() => DraftSchema.parse({ ...minimal, symptoms: tooMany }));
});

test('accepts an image at the shared raw-file size limit', () => {
  const image = {
    mimeType: 'image/jpeg',
    data: Buffer.alloc(MAX_IMAGE_FILE_BYTES).toString('base64'),
  };
  assert.equal(image.data.length, MAX_IMAGE_BASE64_CHARS);
  assert.doesNotThrow(() => analyzeSchema.parse({ text: 'A sufficiently long intake note.', image }));
});

test('rejects image data beyond the shared base64 size limit', () => {
  const image = {
    mimeType: 'image/jpeg',
    data: Buffer.alloc(MAX_IMAGE_FILE_BYTES + 1).toString('base64'),
  };
  assert.throws(() => analyzeSchema.parse({ text: 'A sufficiently long intake note.', image }));
});
