import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import test from 'node:test';
import dotenv from 'dotenv';

dotenv.config({ path: resolve(process.cwd(), '.env.local') });

import { classifyWithRules } from '../lib/ai';
import { decrypt, encrypt } from '../lib/crypto';
import { getPool, queryOne } from '../lib/db';
import {
  computePostFingerprint,
  validatePostInput,
} from '../lib/instagram-publisher';
import { checkActionGate, getSafetySettings } from '../lib/safety';

test('AES-256-GCM encryption roundtrips access tokens securely', () => {
  const sample = 'IGAA_sample_access_token_123456';
  const encrypted = encrypt(sample);
  assert.notEqual(encrypted, sample);
  assert.equal(encrypted.split(':').length, 3);
  assert.equal(decrypt(encrypted), sample);
});

test('Rule-based comment intent classifier handles all core creator intents', () => {
  assert.equal(classifyWithRules('Comment GOOGLE for registration link').intent, 'LINK');
  assert.equal(classifyWithRules('How much is the price?').intent, 'PRICE');
  assert.equal(classifyWithRules('Can you explain more details?').intent, 'DETAILS');
  assert.equal(classifyWithRules('Hi bro!').intent, 'GREETING');
  assert.equal(classifyWithRules('DM me for promo earn $500 daily').intent, 'SPAM');
});

test('Scheduler post validation rejects story captions and invalid media URLs', () => {
  assert.throws(
    () =>
      validatePostInput({
        postType: 'story',
        mediaUrls: ['https://example.com/story.mp4'],
        caption: 'Not allowed on IG Stories API',
      }),
    /does not support captions/i
  );

  assert.throws(
    () =>
      validatePostInput({
        postType: 'reel',
        mediaUrls: ['http://insecure.example.com/reel.mp4'],
        caption: 'Hello',
      }),
    /public https:\/\//i
  );

  assert.doesNotThrow(() =>
    validatePostInput({
      postType: 'story',
      mediaUrls: ['https://example.com/story.mp4'],
      caption: null,
    })
  );

  const fp1 = computePostFingerprint('story', ['https://example.com/a.mp4']);
  const fp2 = computePostFingerprint('story', ['https://example.com/a.mp4']);
  assert.equal(fp1, fp2);
});

test(
  'Neon Postgres connection, schema tables, and safety gate work',
  { skip: !process.env.DATABASE_URL && !process.env.POSTGRES_URL },
  async () => {
  const row = await queryOne<{ ok: number }>('SELECT 1 AS ok');
  assert.equal(row?.ok, 1);

  const settings = await getSafetySettings();
  assert.equal(typeof settings.max_dms_per_hour, 'number');
  assert.ok(settings.max_dms_per_hour >= 10 && settings.max_dms_per_hour <= 200);

  const gate = await checkActionGate('dm');
  assert.equal(typeof gate.allowed, 'boolean');
  assert.equal(typeof gate.dryRun, 'boolean');

  await getPool().end();
});
