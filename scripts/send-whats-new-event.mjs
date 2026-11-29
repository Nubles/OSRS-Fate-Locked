// Sends one What's New summary to the Discord bot after a Pages deployment
// (.github/workflows/discord-whats-new.yml). Run with
// `node --experimental-strip-types`, so it can read data/changelog.ts.
// PREVIOUS_CHANGELOG is a copy of data/changelog.ts from the commit the last
// successful announcement ran on; entries already in it are not sent again.
import { createHmac } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { CHANGELOG_RELEASES } from '../data/changelog.ts';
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

/** A missing baseline must fail the run instead of replaying the changelog. */
const announcedIds = async () => {
  const path = required('PREVIOUS_CHANGELOG');
  if (!path) throw new Error('PREVIOUS_CHANGELOG is required to send a tracker summary.');
  const previous = await import(pathToFileURL(path).href);
  return new Set(previous.CHANGELOG_RELEASES.map((release) => release.id));
};

const main = async () => {
  const event = whatsNewEvent(CHANGELOG_RELEASES, undefined, await announcedIds());
  if (event.releases.length === 0) {
    log(0, { skipped: 'no entries to announce' });
    return;
  }

  const endpoint = required('DISCORD_AUTOMATION_ENDPOINT');
  const hmac = required('DISCORD_AUTOMATION_HMAC');
  if (!endpoint || !hmac) {
    log(0);
    process.exitCode = 1;
    return;
  }

  const body = JSON.stringify(event);
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = `v1=${createHmac('sha256', hmac).update(`${timestamp}.${body}`).digest('hex')}`;

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-fate-timestamp': timestamp,
        'x-fate-signature': signature,
      },
      body,
    });
    let responseBody = null;
    try { responseBody = JSON.parse(await response.text()); } catch { /* Do not log response bodies. */ }
    log(response.status, safeResponse(responseBody));
    const confirmed = responseBody?.ok === true && responseBody.type === 'whats_new' && (
      (responseBody.posted === 1 && responseBody.duplicate === false) ||
      (responseBody.posted === 0 && responseBody.duplicate === true)
    );
    if (!response.ok || !confirmed) process.exitCode = 1;
  } catch {
    log(0);
    process.exitCode = 1;
  }
};

await main();
