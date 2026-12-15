import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useProfiles } from '../context/ProfileContext';
import { useGame } from '../context/GameContext';
import {
  readDiscordConfig, writeDiscordConfig, writeCursor, cursorAtNewest, isValidWebhookUrl,
  testEmbed, postEmbeds,
} from '../utils/discordWebhook';
import { useEscapeKey } from '../hooks/useEscapeKey';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { showToast } from '../utils/toast';
import { buildProgressSnapshot } from '../utils/progressSnapshot';
import { X, Webhook, Send, Link2, BookOpen, Copy } from 'lucide-react';
import { relaySync } from '../services/relaySync';
import {
  formatLinkCode, newProgressShareRecord, privateProgressSummary, publishProgress,
  finishPrivateShare, readProgressShare, replaceRefusedShare, requestLinkCode, writeProgressShare, type PublishResult,
} from '../utils/progressShare';
import {
  mayPublishProgress, queueProgressRevocation, subscribeProgressShare, type ProgressShareRecord,
} from '../utils/progressShareRecord';

/** The public Adventurer's Log page for a shared run (index.tsx, #/log/<id>). */
export const adventurersLogUrl = (id: string): string =>
  `${window.location.origin}${window.location.pathname}#/log/${id}`;

/**
 * Settings for Discord unlock announcements. The URL is stored per profile in
 * localStorage only — it never travels with exports or sync codes (a leaked
 * webhook lets anyone post to the channel; keep it on this device).
 */
export const DiscordSettingsModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { storageKeyForActiveProfile: storageKey } = useProfiles();
  const { history } = useGame();
  const [cfg, setCfg] = useState(() => readDiscordConfig(storageKey));
  const [showLink, setShowLink] = useState(() => readProgressShare(storageKey)?.enabled === true);
  const [testing, setTesting] = useState(false);
  useEscapeKey(onClose, true);
  const dialogRef = useRef<HTMLDivElement>(null);
  useFocusTrap(dialogRef);

  const urlOk = isValidWebhookUrl(cfg.url);
  const urlEmpty = cfg.url.trim() === '';

  const save = useCallback((next: { url: string; enabled: boolean }) => {
    setCfg(next);
    writeDiscordConfig(storageKey, next);
    // (Re-)enabling starts announcing from *now* — never the back-catalogue.
    if (next.enabled) writeCursor(storageKey, cursorAtNewest(history));
  }, [storageKey, history]);

  const handleTest = useCallback(async () => {
    setTesting(true);
    const ok = await postEmbeds(cfg.url, [testEmbed()]);
    setTesting(false);
    showToast(ok ? 'Test message sent — check your channel' : 'Test failed — check the webhook URL');
  }, [cfg.url]);

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm" onClick={onClose}>
      <div
        className="w-full max-w-md bg-[#1c1c1c] border border-white/15 rounded-xl shadow-2xl p-5"
        onClick={(e) => e.stopPropagation()}
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label="Discord notifications"
      >
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-black uppercase tracking-wider text-gray-100 flex items-center gap-2">
            <Webhook size={15} className="text-indigo-400" /> Discord notifications
          </h2>
          <button onClick={onClose} className="text-gray-500 hover:text-white" aria-label="Close"><X size={16} /></button>
        </div>

        <p className="text-[12px] text-gray-400 mb-3">
          Announce every unlock in a Discord channel. In Discord: channel settings →
          Integrations → Webhooks → New Webhook → Copy URL.
        </p>

        <label className="block text-[10px] font-bold uppercase tracking-wider text-gray-500 mb-1" htmlFor="discord-url">
          Webhook URL
        </label>
        <input
          id="discord-url"
          type="password"
          value={cfg.url}
          onChange={(e) => save({ ...cfg, url: e.target.value, enabled: cfg.enabled && isValidWebhookUrl(e.target.value) })}
          placeholder="https://discord.com/api/webhooks/…"
          autoComplete="off"
          className={`w-full bg-black/40 border rounded-lg px-3 py-2 text-[12px] text-gray-200 placeholder-gray-600 focus:outline-none ${urlEmpty ? 'border-white/15' : urlOk ? 'border-emerald-500/50' : 'border-red-500/50'}`}
        />
        {!urlEmpty && !urlOk && (
          <p className="text-[11px] text-red-400 mt-1">That doesn't look like a Discord webhook URL.</p>
        )}
        <p className="text-[10px] text-gray-600 mt-1.5">
          Stays on this device — never included in save exports or sync codes.
        </p>

        <div className="flex items-center justify-between mt-4 pt-3 border-t border-white/10">
          <button
            onClick={() => save({ ...cfg, enabled: !cfg.enabled })}
            disabled={!urlOk}
            className={`px-3 py-1.5 rounded-lg text-[11px] font-bold uppercase tracking-wider border transition-colors ${cfg.enabled ? 'bg-emerald-900/40 border-emerald-500/50 text-emerald-300' : 'bg-[#252525] border-white/15 text-gray-400 hover:text-white disabled:opacity-40'}`}
            aria-pressed={cfg.enabled}
          >
            {cfg.enabled ? 'Announcements: on' : 'Announcements: off'}
          </button>
          <button
            onClick={handleTest}
            disabled={!urlOk || testing}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white transition-colors"
          >
            <Send size={12} /> {testing ? 'Sending…' : 'Send test'}
          </button>
        </div>

        <ProgressLinkSection storageKey={storageKey} expanded={showLink} onExpand={() => setShowLink(true)} />
      </div>
    </div>
  );
};

type LinkState =
  | { kind: 'idle' }
  | { kind: 'working' }
  | { kind: 'code'; code: string; expiresAt: number }
  | { kind: 'error'; message: string };

/**
 * Link the run to the Fate Locked Discord: turning it on publishes a progress
 * summary to the relay (ProgressShareDriver keeps it current), and a one-time
 * code ties it to the player's Discord account through the bot's /link.
 */
const ProgressLinkSection: React.FC<{ storageKey: string; expanded: boolean; onExpand: () => void }> = ({
  storageKey, expanded, onExpand,
}) => {
  const game = useGame();
  const [stored, setRecord] = useState(() => readProgressShare(storageKey));
  const record = !stored?.runId || stored.runId === game.runId ? stored : null;
  const needsConsent = !!record?.enabled && !record.runId;
  const activeRun = useRef(game.runId);
  activeRun.current = game.runId;
  const [link, setLink] = useState<LinkState>({ kind: 'idle' });
  const [now, setNow] = useState(() => Date.now());
  const ownership = useRef(game.saveOwnershipStatus);
  ownership.current = game.saveOwnershipStatus;

  // A move to a new id (replaceRefusedShare) while the window is open shows its new Log link.
  useEffect(() => {
    const onChange = () => {
      const current = readProgressShare(storageKey);
      setRecord(current);
      if (!current?.enabled) setLink({ kind: 'idle' });
    };
    return subscribeProgressShare(storageKey, onChange);
  }, [storageKey]);

  useEffect(() => {
    if (link.kind !== 'code') return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [link.kind]);

  /**
   * Publish the run's summary now, as `next` says (public or not), instead of
   * waiting for the driver. A tab that does not own the save holds older
   * progress, so it only saves the record: the owner tab's driver publishes it.
   */
  const snapshotFor = useCallback((publicLog: boolean) => buildProgressSnapshot({
    unlocks: game.unlocks, history: game.history, gameModeId: game.gameModeId,
    customMode: game.customMode, linkedAccount: game.linkedAccount, publicLog,
  }), [game.unlocks, game.history, game.gameModeId, game.customMode, game.linkedAccount]);
  const publishNow = useCallback(async (next: ProgressShareRecord): Promise<PublishResult | { ok: false; held: true }> => {
    const current = () => ownership.current === 'owner' && mayPublishProgress(storageKey, next, activeRun.current);
    if (!current()) return { ok: false, held: true };
    return publishProgress(relaySync.base(), next, snapshotFor(next.publicLog === true), fetch, current);
  }, [storageKey, snapshotFor]);

  /**
   * Publish `next`; when the relay refuses this run's id because another token
   * holds it, move the run to a new id (which tells the player) and publish that.
   */
  const publishOrMove = useCallback(async (next: ProgressShareRecord) => {
    const published = await publishNow(next);
    if (published.ok || !('error' in published) || published.error !== 'forbidden') return { published, record: next };
    const moved = replaceRefusedShare(storageKey, next);
    if (!moved || moved.id === next.id) return { published, record: next };
    setRecord(moved);
    return { published: await publishNow(moved), record: moved, moved: true };
  }, [storageKey, publishNow]);

  const shareForRun = useCallback((): ProgressShareRecord | null => {
    const run = activeRun.current;
    if (!run) return null;
    const current = readProgressShare(storageKey);
    if (current?.runId === run) return current.stopPending ? null : current;
    if (current && !current.runId) {
      if (current.stopPending || ownership.current !== 'owner') return null;
      return { ...current, runId: run };
    }
    if (current && (ownership.current !== 'owner' || ((current.enabled || current.stopPending) && !queueProgressRevocation(storageKey, current)))) return null;
    return newProgressShareRecord(run);
  }, [storageKey]);

  const getCode = useCallback(async () => {
    const current = shareForRun();
    if (!current) return;
    setLink({ kind: 'working' });
    const next = { ...current, enabled: true };
    if (!writeProgressShare(storageKey, next)) {
      setLink({ kind: 'error', message: 'This browser could not save the sharing settings. Check available storage and try again.' });
      return;
    }
    const base = relaySync.base();
    // A code needs a published run, so publish now. A refusal within a minute means one is already there.
    const { published, record: shared } = await publishOrMove(next);
    if (!mayPublishProgress(storageKey, shared, activeRun.current)) {
      setLink({ kind: 'idle' });
      return;
    }
    if (!published.ok && 'error' in published) {
      setLink({ kind: 'error', message: published.error === 'network'
        ? 'Could not reach the relay. Check your connection and try again.'
        : 'The relay refused this run\'s progress. Try again later.' });
      return;
    }
    const issued = await requestLinkCode(base, shared);
    if (!mayPublishProgress(storageKey, shared, activeRun.current)) {
      setLink({ kind: 'idle' });
      return;
    }
    setNow(Date.now());
    setLink(issued.ok
      ? { kind: 'code', code: issued.code, expiresAt: issued.expiresAt }
      : { kind: 'error', message: 'Could not get a link code. Try again in a minute.' });
  }, [storageKey, publishOrMove, shareForRun]);

  const [logBusy, setLogBusy] = useState(false);
  /**
   * Make the run's Adventurer's Log public (sharing turns on with it) or
   * private again. The change is published straight away; if the relay asks
   * to wait, ProgressShareDriver sends it within a few minutes, and the toast
   * says so rather than claiming it is done.
   */
  const setPublicLog = useCallback(async (on: boolean) => {
    const current = shareForRun();
    if (!current) return;
    setLogBusy(true);
    const privateBody = on ? null : privateProgressSummary(snapshotFor(false));
    if (!on && !privateBody) {
      setLogBusy(false);
      showToast('This browser could not prepare the private summary. Try again.');
      return;
    }
    const base = { ...current, enabled: on || current.enabled };
    const next: ProgressShareRecord = { runId: base.runId, id: base.id, token: base.token, enabled: base.enabled,
      ...(privateBody ? { privatePending: JSON.stringify(privateBody) } : { publicLog: true }) };
    if (!writeProgressShare(storageKey, next)) {
      setLogBusy(false);
      showToast('This browser could not save the sharing settings');
      return;
    }
    if (!on) {
      const confirmed = await finishPrivateShare(storageKey, next, relaySync.base());
      setLogBusy(false);
      const current = readProgressShare(storageKey);
      if (current?.id === next.id && current.enabled && !current.publicLog) {
        showToast(confirmed && !current.privatePending ? "Your Adventurer's Log is private again"
          : "Your Adventurer's Log goes private when the relay confirms the change");
      }
      return;
    }
    const { published, moved } = next.enabled ? await publishOrMove(next) : { published: { ok: true }, moved: false };
    setLogBusy(false);
    if (!moved && !mayPublishProgress(storageKey, next, activeRun.current)) return;
    if (moved) {
      // replaceRefusedShare has told the player the link changed.
    } else if (!published.ok && 'held' in published) {
      showToast('Saved. It goes to the relay from the tab that is saving your progress.');
    } else if (!published.ok && 'error' in published) {
      showToast(published.error === 'network' ? 'Could not reach the relay. It will try again shortly.' : 'The relay refused the visibility change.');
    } else if (!published.ok) {
      showToast('Your Adventurer\'s Log goes public within a few minutes');
    } else {
      showToast('Your Adventurer\'s Log is public');
    }
  }, [storageKey, publishOrMove, shareForRun, snapshotFor]);

  const copyLogLink = useCallback(async () => {
    if (!record) return;
    try {
      await navigator.clipboard.writeText(adventurersLogUrl(record.id));
      showToast('Link copied');
    } catch {
      showToast('Could not copy. Select the link and copy it yourself.');
    }
  }, [record]);

  const stop = useCallback(() => {
    const current = readProgressShare(storageKey);
    if (!current || (current.runId && current.runId !== activeRun.current)) return;
    const stopped = { runId: current.runId, id: current.id, token: current.token, enabled: false, stopPending: true };
    if (!queueProgressRevocation(storageKey, stopped) || !writeProgressShare(storageKey, stopped)) {
      showToast('This browser could not turn off sharing. Check available storage and try again.');
      return;
    }
    setLink({ kind: 'idle' });
  }, [storageKey]);

  const sharing = record?.enabled === true;
  const publicLog = sharing && record?.publicLog === true;
  const secondsLeft = link.kind === 'code' ? Math.max(0, Math.ceil((link.expiresAt - now) / 1000)) : 0;

  return (
    <div className="mt-4 pt-3 border-t border-white/10">
      <h3 className="text-[11px] font-black uppercase tracking-wider text-gray-200 flex items-center gap-2 mb-1.5">
        <Link2 size={13} className="text-indigo-400" /> Fate Locked Discord
      </h3>
      {record?.stopPending && (
        <p role="status" className="text-xs text-amber-300 mb-2">
          Uploads are off. Waiting for the relay to remove your summary. This browser will retry when the tracker is online, even if you switch or delete the profile.
        </p>
      )}
      {record && !record.enabled && !record.stopPending && record.reservedUntil !== undefined && (
        <p role="status" className="text-xs text-gray-300 mb-2">
          {record.reservedUntil === null
            ? 'Sharing is off. This browser has no confirmed reservation for this link.'
            : <>The relay removed your summary. Your run link was reserved until {new Date(record.reservedUntil).toLocaleString()}. Other locations may briefly show an older copy.</>}
        </p>
      )}
      {!expanded && !sharing && !record?.stopPending ? (
        <button onClick={onExpand} className="text-[11px] text-indigo-300 hover:text-indigo-200 underline">
          Show your progress in the Fate Locked Discord
        </button>
      ) : (
        <>
          <p className="text-[12px] text-gray-400 mb-2">
            Share a summary of this run (your linked account name, mode, start date, areas, quests,
            diaries, Combat Achievements and your last few unlocks) so <span className="text-gray-200">/progress</span> in the Fate Locked
            Discord can show it. Your save never leaves this device.
          </p>
          <p className="text-[12px] text-gray-400 mb-2">
            Once you <span className="text-gray-200">/link</span>, new unlocks post in #live-unlocks with your Discord server name,
            and the tracker&apos;s Clan chat shows those posts to everyone who opens the tracker.
            {' '}<span className="text-gray-200">/unlink</span> stops new posts but does not remove ones already posted.
          </p>
          {link.kind === 'code' && secondsLeft > 0 ? (
            <div className="bg-black/40 border border-indigo-500/40 rounded-lg p-3 mb-2 text-center">
              <div className="text-[10px] uppercase tracking-wider text-gray-500 mb-1">In the Discord, type</div>
              <div className="font-mono text-lg text-indigo-200 select-all">/link {formatLinkCode(link.code)}</div>
              <div className="text-[10px] text-gray-500 mt-1">
                Works once, for the next {Math.floor(secondsLeft / 60)}:{String(secondsLeft % 60).padStart(2, '0')}
              </div>
            </div>
          ) : link.kind === 'error' ? (
            <p className="text-[11px] text-red-400 mb-2">{link.message}</p>
          ) : null}
          {needsConsent && (
            <p role="status" className="mb-2 text-xs text-amber-300">
              Updates are paused because this link predates run tracking. Your last summary
              {publicLog ? ' may still be public.' : ' may still be on Discord.'}
              {' '}Resume only if the link belongs to this run, or stop sharing to remove the summary.
              {game.saveOwnershipStatus !== 'owner' && ' Resume in the tab saving your progress.'}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            {needsConsent ? (
              <button
                onClick={() => setPublicLog(publicLog)}
                disabled={logBusy || game.saveOwnershipStatus !== 'owner'}
                className="px-3 py-1.5 rounded-lg text-[11px] font-bold bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white"
              >
                {publicLog ? 'Resume public updates' : 'Resume Discord updates'}
              </button>
            ) : (
              <button
                onClick={getCode}
                disabled={link.kind === 'working' || record?.stopPending || !!record?.privatePending}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white transition-colors"
              >
                <Link2 size={12} /> {link.kind === 'working' ? 'Getting code…' : sharing ? 'Get a link code' : 'Share and get a link code'}
              </button>
            )}
            {(sharing || (record && !record.stopPending && record.reservedUntil === undefined)) && (
              <button
                onClick={stop}
                className="px-3 py-1.5 rounded-lg text-[11px] font-bold border bg-[#252525] border-white/15 text-gray-400 hover:text-white transition-colors"
              >
                {sharing ? 'Stop sharing' : 'Confirm removal'}
              </button>
            )}
          </div>
          {sharing && !needsConsent && (
            <p className="text-[10px] text-gray-600 mt-1.5">
              Sharing is on. It updates about a minute after your progress changes.
            </p>
          )}
        </>
      )}
      <div className="mt-3 pt-3 border-t border-white/5">
        <h3 className="text-[11px] font-black uppercase tracking-wider text-gray-200 flex items-center gap-2 mb-1.5">
          <BookOpen size={13} className="text-amber-400" /> Adventurer&apos;s Log
        </h3>
        <p className="text-[12px] text-gray-400 mb-2">
          A read-only page anyone with the link can open: your linked account name and this run&apos;s mode,
          start date, counts, last few unlocks and a map of the chunks you own. Off unless you turn it on; your save never leaves this device.
        </p>
        {publicLog && record && (
          <div className="flex items-center gap-2 mb-2">
            <input
              readOnly
              value={adventurersLogUrl(record.id)}
              onFocus={e => e.currentTarget.select()}
              aria-label="Adventurer's Log link"
              className="flex-1 min-w-0 bg-black/40 border border-white/15 rounded-lg px-2 py-1.5 text-[11px] text-gray-300 font-mono"
            />
            <button
              onClick={copyLogLink}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-[#252525] border border-white/15 text-gray-300 hover:text-white"
            >
              <Copy size={12} /> Copy
            </button>
          </div>
        )}
        {needsConsent && publicLog && (
          <button
            onClick={() => setPublicLog(false)}
            disabled={logBusy || game.saveOwnershipStatus !== 'owner'}
            className="px-3 py-1.5 rounded-lg text-[11px] font-bold border bg-[#252525] border-white/15 text-gray-200 disabled:opacity-40"
          >
            Resume with Discord only
          </button>
        )}
        {!needsConsent && <button
          onClick={() => setPublicLog(!publicLog)}
          disabled={logBusy || record?.stopPending}
          aria-pressed={publicLog}
          className={`px-3 py-1.5 rounded-lg text-[11px] font-bold uppercase tracking-wider border transition-colors disabled:opacity-40 ${publicLog ? 'bg-amber-900/30 border-amber-500/50 text-amber-200' : 'bg-[#252525] border-white/15 text-gray-400 hover:text-white'}`}
        >
          {publicLog ? 'Public: on' : record?.privatePending ? 'Make public again' : 'Public: off'}
        </button>}
        {record?.privatePending && <p role="status" className="mt-2 text-xs text-amber-300">The public link may still work. This browser will retry making it private. Discord sharing stays on.</p>}
        {publicLog && !needsConsent && (
          <p className="text-[10px] text-gray-600 mt-1.5">
            Anyone with the link can see it. Turning it off takes the page down within a few minutes.
          </p>
        )}
      </div>
    </div>
  );
};

export default DiscordSettingsModal;
