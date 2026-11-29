// Sends the What's New entries between two deployed commits. The delivery
// branch keeps the same pair for a retry if the bot's reply is lost.
import { createHmac } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { deliverDeployment } from './discord-delivery.mjs';
import { whatsNewEvent } from './whats-new-event.mjs';

const record = (value) => value && typeof value === 'object' && !Array.isArray(value) ? value : null;

const log = (status, response = {}) => {
  console.log(JSON.stringify({ type: 'whats_new', status, ...response }));
};

const safeResponse = (value) => {
  const response = record(value);
  return {
    ...(typeof response?.ok === 'boolean' ? { ok: response.ok } : {}),
    ...(typeof response?.duplicate === 'boolean' ? { duplicate: response.duplicate } : {}),
    ...(Number.isSafeInteger(response?.posted) ? { posted: response.posted } : {}),
  };
};

const required = (name) => process.env[name]?.trim() || null;

const releasesAt = async (sha) => {
  const path = join(process.env.RUNNER_TEMP, `changelog-${sha}.ts`);
  const source = execFileSync('git', ['show', `${sha}:data/changelog.ts`], { maxBuffer: 16 * 1024 * 1024 });
  await writeFile(path, source);
  return (await import(pathToFileURL(path).href)).CHANGELOG_RELEASES;
};

const send = async (previous, deployed) => {
  const [announced, releases] = await Promise.all([releasesAt(previous), releasesAt(deployed)]);
  const event = whatsNewEvent(releases, undefined, new Set(announced.map(release => release.id)));
  if (event.releases.length === 0) {
    log(0, { skipped: 'no entries to announce' });
    return;
  }

  const endpoint = required('DISCORD_AUTOMATION_ENDPOINT');
  const hmac = required('DISCORD_AUTOMATION_HMAC');
  if (!endpoint || !hmac) {
    throw new Error('Discord delivery credentials are unavailable.');
  }

  const body = JSON.stringify(event);
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = `v1=${createHmac('sha256', hmac).update(`${timestamp}.${body}`).digest('hex')}`;

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-fate-timestamp': timestamp,
      'x-fate-signature': signature,
    },
    body,
  }).catch(() => { throw new Error('The Discord automation endpoint could not be reached.'); });
  const responseBody = await response.json().catch(() => null);
  log(response.status, safeResponse(responseBody));
  const confirmed = responseBody?.ok === true && responseBody.type === 'whats_new' && (
    (responseBody.posted === 1 && responseBody.duplicate === false) ||
    (responseBody.posted === 0 && responseBody.duplicate === true)
  );
  if (!response.ok || !confirmed) throw new Error('Discord did not confirm delivery.');
};

await deliverDeployment(required('DEPLOYED_SHA'), send);
