import React, { useMemo, useRef, useState } from 'react';
import { X, Lock, CheckCircle2 } from 'lucide-react';
import { Trophy } from './OsrsIcon';
import { ACHIEVEMENT_ICON } from './achievementIcons';
import { useGame } from '../context/GameContext';
import {
  evaluateAchievements, EvaluatedAchievement, AchievementCategory, fateDue, rewardLabel, ritualName,
} from '../utils/achievements';
import { useEscapeKey } from '../hooks/useEscapeKey';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { SectionGuide } from './SectionGuide';
import './osrs/osrs-windows-a.css';
import { activeBoosts } from '../utils/achievementBoosts';

interface Props {
  onClose: () => void;
}

const CATEGORY_ORDER: AchievementCategory[] = [
  'Quests', 'Skills', 'Areas', 'Equipment', 'Diaries', 'Combat', 'Activities', 'Collection',
  'Fate', 'Void Altar', 'Unlocks', 'Pets', 'Mastery',
];

const formatDate = (timestamp: number) =>
  new Date(timestamp).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

export const AchievementsModal: React.FC<Props> = ({ onClose }) => {
  const {
    unlocks, collectionLogIdentity, gameModeId, customMode, history, petsClaimed, achievementTitle, setAchievementTitle, freeRituals, achievementsClaimed, runId,
  } = useGame();
  useEscapeKey(onClose, true);
  const dialogRef = useRef<HTMLDivElement>(null);
  useFocusTrap(dialogRef);

  const all = useMemo(
    () => evaluateAchievements({ unlocks, collectionLogIdentity, gameModeId, customMode, history, petsClaimed, claimed: achievementsClaimed }),
    [unlocks, collectionLogIdentity, gameModeId, customMode, history, petsClaimed, achievementsClaimed],
  );
  // When each was earned, from the run's log (achievements earned before rewards have no date).
  const earnedAt = useMemo(() => {
    const at = new Map<string, number>();
    for (const e of history) {
      const id = e.type === 'ACHIEVEMENT' ? e.meta?.achievementId : undefined;
      if (typeof id === 'string' && !at.has(id)) at.set(id, e.timestamp);
    }
    return at;
  }, [history]);
  const title = all.find((a) => a.id === achievementTitle && a.earned);
  const boosts = activeBoosts(achievementsClaimed, gameModeId);
  const earnedCount = all.filter((a) => a.earned).length;
  const pct = all.length > 0 ? Math.round((earnedCount / all.length) * 100) : 0;

  const [filter, setFilter] = useState<AchievementCategory | 'ALL'>('ALL');

  const shown = useMemo(() => {
    const list = filter === 'ALL' ? all : all.filter((a) => a.category === filter);
    // Earned first, then closest-to-earned (by pct desc).
    return [...list].sort(
      (a, b) => Number(b.earned) - Number(a.earned) || b.pct - a.pct,
    );
  }, [all, filter]);

  const categories: Array<AchievementCategory | 'ALL'> = ['ALL', ...CATEGORY_ORDER];

  return (
    <div
      className="osrs-wa-overlay fixed inset-0 z-[60] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 animate-in fade-in duration-200"
      onClick={onClose}
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label="Achievements"
    >
      <div
        data-osrs-win="achievements"
        className="osrs-wa-win bg-[#161616] border border-white/10 rounded-xl shadow-2xl w-full max-w-3xl h-[80vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="osrs-wa-head flex items-center gap-3 p-4 border-b border-white/10 bg-[#1b1b1b] shrink-0">
          <div className="osrs-wa-hicon p-2 bg-amber-900/20 rounded-lg border border-amber-500/30 text-amber-400">
            <Trophy size={18} />
          </div>
          <div className="osrs-wa-htext flex-1 min-w-0">
            <h2 className="osrs-wa-title text-base font-bold text-white leading-none flex items-center gap-1.5">Achievements <SectionGuide id="ACHIEVEMENTS" /></h2>
            <p className="osrs-wa-sub text-[11px] text-gray-500 mt-1">
              {earnedCount} of {all.length} earned · {pct}% complete
            </p>
            <p className="osrs-wa-sub osrs-wa-sub-full text-[11px] text-gray-400 mt-1">
              {title ? (
                <>Your title: <span className="text-[#ff981f] font-bold">{title.title}</span>{' '}
                  <button onClick={() => setAchievementTitle(null)} className="underline text-gray-500 hover:text-gray-300">Take off</button></>
              ) : 'Pick any earned achievement to wear as your title.'}
              {(freeRituals?.length ?? 0) > 0 && (
                <span className="text-cyan-300"> · Free at the Void Altar: {freeRituals!.map(ritualName).join(', ')}</span>
              )}
            </p>
            {boosts.length > 0 && (
              <p className="osrs-wa-sub osrs-wa-sub-full text-[11px] text-cyan-300 mt-1">
                Key chance boosts: {boosts.map((b) => `+${b.percent}% ${b.label}`).join(', ')}
              </p>
            )}
          </div>
          <button
            onClick={onClose}
            className="osrs-wa-close p-1.5 rounded hover:bg-white/10 text-gray-400 hover:text-white transition-colors"
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        {/* Overall progress */}
        <div className="osrs-wa-ach-progress px-4 pt-3 shrink-0">
          <div className="osrs-wa-pbar h-1.5 bg-black/50 rounded-full overflow-hidden border border-white/5">
            <div
              className="h-full bg-gradient-to-r from-amber-500 to-yellow-400 rounded-full transition-all duration-500"
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>

        {/* Category filter */}
        <div className="osrs-wa-chips px-4 py-3 flex flex-wrap gap-1.5 shrink-0">
          {categories.map((c) => {
            const isActive = filter === c;
            const count = c === 'ALL' ? all.length : all.filter((a) => a.category === c).length;
            if (count === 0) return null;
            return (
              <button
                key={c}
                onClick={() => setFilter(c)}
                aria-pressed={isActive}
                data-osrs-on={isActive ? 'true' : undefined}
                className={`osrs-wa-btn osrs-wa-chip px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wide border transition-colors ${
                  isActive
                    ? 'bg-amber-900/30 border-amber-500/40 text-amber-300'
                    : 'bg-[#1a1a1a] border-white/10 text-gray-500 hover:text-gray-300'
                }`}
              >
                {c === 'ALL' ? 'All' : c}
              </button>
            );
          })}
        </div>

        {/* Badge grid */}
        <div className="osrs-wa-ach-list flex-1 overflow-y-auto custom-scrollbar px-4 pb-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {shown.map((a) => (
              <AchievementCard
                key={a.id}
                a={a}
                earnedAt={earnedAt.get(a.id)}
                runId={runId}
                gameModeId={gameModeId}
                worn={a.id === achievementTitle}
                onWear={() => setAchievementTitle(a.id)}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

const AchievementCard: React.FC<{
  a: EvaluatedAchievement;
  earnedAt?: number;
  worn: boolean;
  onWear: () => void;
  runId?: string;
  gameModeId?: string;
}> = ({ a, earnedAt, worn, onWear, runId, gameModeId }) => {
  const Icon = ACHIEVEMENT_ICON[a.icon] ?? Trophy;
  // A hidden achievement stays a mystery until it is earned, like an unseen log slot.
  const secret = a.hidden && !a.earned;
  // An achievement with no set Fate shows what it pays on this run.
  const reward = rewardLabel({ ...a, fate: fateDue(a, runId) }, gameModeId);
  return (
    <div
      data-osrs-earned={a.earned ? 'true' : 'false'}
      className={`osrs-wa-ach relative flex items-center gap-3 rounded-lg border px-3 py-2.5 transition-colors ${
        a.earned
          ? 'bg-gradient-to-r from-amber-900/20 to-transparent border-amber-500/30'
          : 'bg-[#1a1a1a] border-white/5'
      }`}
    >
      <div
        className={`osrs-wa-ico w-10 h-10 rounded-lg flex items-center justify-center shrink-0 border ${
          a.earned
            ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
            : 'bg-black/30 border-white/5 text-gray-600'
        }`}
      >
        <Icon size={18} />
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5">
          <span className={`osrs-wa-ach-title text-[12px] font-bold truncate ${a.earned ? 'text-amber-200' : 'text-gray-400'}`}>
            {secret ? '???' : a.title}
          </span>
          {a.earned ? (
            <CheckCircle2 size={12} className="text-amber-400 shrink-0" aria-hidden />
          ) : (
            <Lock size={10} className="text-gray-600 shrink-0" aria-hidden />
          )}
        </div>
        {/* Both lines wrap. Cut to one line, a phone hid the end of what to do and of the
            reward, and with it the Wear title link. */}
        <p className="osrs-wa-ach-desc text-[10px] text-gray-500 break-words">{secret ? 'A hidden achievement' : a.description}</p>
        <p className="text-[10px] text-gray-500 break-words">
          <span className={a.earned ? 'text-cyan-300/80' : 'text-gray-600'}>{reward ? `${reward} · title` : 'Title'}</span>
          {a.earned && earnedAt !== undefined && <span className="text-gray-600"> · earned {formatDate(earnedAt)}</span>}
          {a.earned && (worn
            ? <span className="text-[#ff981f]"> · worn</span>
            : <> · <button onClick={onWear} className="underline text-gray-400 hover:text-white">Wear title</button></>)}
        </p>
        {!a.earned && !secret && (
          <div className="mt-1.5 flex items-center gap-2">
            <div className="osrs-wa-pbar flex-1 h-[3px] bg-black/50 rounded-full overflow-hidden">
              <div
                className="h-full bg-amber-500/60 rounded-full transition-all duration-500"
                style={{ width: `${a.pct}%` }}
              />
            </div>
            <span className="osrs-wa-ach-count text-[9px] text-gray-600 font-mono shrink-0">
              {a.current}/{a.target}
            </span>
          </div>
        )}
      </div>
    </div>
  );
};
