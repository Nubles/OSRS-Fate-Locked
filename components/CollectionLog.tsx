
import { confirmThen } from '../utils/spendConfirm';
import React, { useState, useMemo, useEffect, useLayoutEffect, useRef, Suspense } from 'react';
import { lazyWithRetry } from '../utils/lazyRetry';
import { useIsOsrsUi } from '../utils/uiStyle';
import { useGame } from '../context/GameContext';
import { COLLECTION_LOG_DATA } from '../data/collectionLogData';
import { Search, CheckCircle2, Lock, ListFilter, TrendingUp } from 'lucide-react';
import { Coins } from './OsrsIcon';
import { WikiIcon } from './WikiIcon';
import { DropSource } from '../types';
import { DROP_RATES } from '../constants';
import { failureFateForSource } from '../config/economy';
import { FixedSizeGrid as Grid } from 'react-window';
import { wikiService } from '../services/WikiService';
import { priceService } from '../services/PriceService';
import { collectionLogSync, collectionIdentityReview } from '../services/CollectionLogSyncService';
import { sharedSlotIds, withSharedSlots } from '../data/collectionLogSlots';
import { WikiLink } from './WikiLink';
import { collogReachability } from '../utils/collogReach';
import { collectionGridColumns } from '../utils/collectionGrid';
import { foldedIncludes } from './osrs/OsrsJournalSearch';

interface CollectionLogProps {
  searchTerm?: string;
}

// Separate component to handle async image fetching
const LogItemImage = ({ name }: { name: string }) => {
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    wikiService.fetchImage(name).then((url) => {
      if (mounted && url) setSrc(url);
    });
    return () => { mounted = false; };
  }, [name]);

  if (!src) {
      return (
          <div className="w-8 h-8 rounded-full bg-white/5 flex items-center justify-center">
              <span className="text-[8px] text-gray-600">?</span>
          </div>
      );
  }

  return (
    <img 
        src={src} 
        alt={name}
        loading="lazy"
        className="max-w-full max-h-full object-contain drop-shadow-md"
        onError={(e) => { (e.target as HTMLImageElement).style.opacity = '0.3'; }}
    />
  );
};

const Cell = ({ columnIndex, rowIndex, style, data }: any) => {
  const { items, unlocks, searchTerm, handleItemClick, blockedIds, cols = 4 } = data;
  const index = rowIndex * cols + columnIndex;
  if (index >= items.length) return null;
  
  const item = items[index];
  const needsReview = blockedIds.has(item.id);
  const count = needsReview ? 0 : unlocks.collectionLog[item.id] || 0;
  const isUnlocked = count > 0;
  const isHighlighted = searchTerm && foldedIncludes(item.name, searchTerm);

  return (
    <div style={style} className="p-1">
       <div 
         className={`
           group relative flex flex-col items-center justify-center p-1 rounded transition-all duration-200 cursor-pointer h-full border border-transparent
           ${isHighlighted ? 'bg-white/10 ring-1 ring-[#ff981f]' : 'hover:bg-white/5 hover:border-[#ff981f]/30'}
         `}
         title={`${item.name} ${needsReview ? '(Saved identity needs review)' : isUnlocked ? `(x${count})` : '(Locked)'}`}
       >
         <button type="button" disabled={needsReview} aria-label={`Log ${item.name}${count ? ` (owned ${count})` : ''}`} onClick={(e) => handleItemClick(e, item.id, item.name)} className="absolute inset-0 z-10 rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-400" />
         <div className="relative w-10 h-10 flex items-center justify-center">
           <div className={`transition-all duration-300 w-full h-full flex items-center justify-center ${isUnlocked ? 'opacity-100' : 'opacity-30 grayscale blur-[1px] group-hover:blur-0'}`}>
               <LogItemImage name={item.name} />
           </div>
           
           {isUnlocked && count > 1 && (
             <div className="absolute -top-1 -right-1 text-[8px] font-bold text-black bg-[#ff981f] px-1 rounded-full border border-black shadow-sm leading-tight z-10">
               {count}
             </div>
           )}
           {!isUnlocked && (
             <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-40">
               <Lock size={12} className="text-[#887]" />
             </div>
           )}
         </div>
         <span className={`text-[8px] mt-1 text-center leading-tight line-clamp-2 break-words w-full ${isUnlocked ? 'text-green-400' : 'text-[#887]'} ${isHighlighted ? 'text-white font-bold' : ''}`}>
           <WikiLink name={item.name} className="relative z-20 hover:underline decoration-dotted underline-offset-2" />
         </span>
         {item.sourcePage && (
             <span className="text-[7px] text-[#ff981f]/60 mt-0.5 text-center leading-none w-full truncate px-1">
                 {item.sourcePage}
             </span>
         )}
       </div>
    </div>
  );
};

/**
 * Everything the Collection Log shows and does, shared by the classic log and
 * the OSRS layout so both read the same items, counts and click handler.
 */
export const useCollectionLogModel = (searchTerm: string, opts?: { showReachDefault?: boolean }) => {
  const { unlocks: savedUnlocks, collectionLogIdentity, logCollectionItem, rollForKey } = useGame();
  const identityReview = useMemo(() => collectionIdentityReview(savedUnlocks.collectionLog, collectionLogIdentity ? [] : collectionLogSync.legacyMappings(), COLLECTION_LOG_DATA, collectionLogIdentity), [savedUnlocks.collectionLog, collectionLogIdentity]);
  // One item fills every page that lists it, so both layouts read the log through its shared slots.
  const unlocks = useMemo(() => ({ ...savedUnlocks, collectionLog: withSharedSlots(Object.fromEntries(Object.entries(savedUnlocks.collectionLog).filter(([id]) => !identityReview.blockedIds.has(Number(id)))), identityReview.blockedIds) }), [savedUnlocks, identityReview]);
  const [activeTab, setActiveTab] = useState(Object.keys(COLLECTION_LOG_DATA)[0]);
  const [activePage, setActivePage] = useState<string>('');
  const [viewMode, setViewMode] = useState<'PAGE' | 'SEARCH_ALL'>('PAGE');
  
  // Pricing State
  const [vaultValue, setVaultValue] = useState(0);
  const [mostValuable, setMostValuable] = useState<{name: string, value: number} | null>(null);
  
  // Check for new Wiki entries without minting save identities at runtime.
  const [syncVersion, setSyncVersion] = useState(0);
  useEffect(() => {
    const unsub = collectionLogSync.subscribe(() => setSyncVersion(v => v + 1));
    collectionLogSync.init();
    return unsub;
  }, []);

  // Init Prices and Calculate Wealth
  useEffect(() => {
    const calcWealth = async () => {
        await priceService.init();
        let total = 0;
        let maxItem = { name: '', value: 0 };
        const valued = new Set<number>();

        // Iterate all known collection log items, each item once however many pages list it
        Object.values(COLLECTION_LOG_DATA).forEach(tab => {
            Object.values(tab.pages).forEach(page => {
                page.items.forEach(item => {
                    const count = unlocks.collectionLog[item.id] || 0;
                    const slot = sharedSlotIds(item.id)[0];
                    if (count > 0 && !valued.has(slot)) {
                        valued.add(slot);
                        const price = priceService.getPrice(item.name);
                        const stackValue = price * count;
                        if (price > 0) {
                            total += stackValue;
                            if (price > maxItem.value) {
                                maxItem = { name: item.name, value: price };
                            }
                        }
                    }
                });
            });
        });
        setVaultValue(total);
        setMostValuable(maxItem.value > 0 ? maxItem : null);
    };
    calcWealth();
  }, [unlocks.collectionLog]);

  const formatNumber = (num: number) => {
      if (num >= 1e9) return (num / 1e9).toFixed(2) + 'B';
      if (num >= 1e6) return (num / 1e6).toFixed(1) + 'M';
      if (num >= 1e3) return (num / 1e3).toFixed(1) + 'K';
      return num.toLocaleString();
  };

  const currentTabContent = COLLECTION_LOG_DATA[activeTab];
  
  // Reset to default page on tab switch if not searching or if invalid page
  useEffect(() => {
    if (viewMode === 'PAGE' && currentTabContent && !currentTabContent.pages[activePage]) {
      const firstPage = Object.keys(currentTabContent.pages)[0];
      setActivePage(firstPage);
    }
  }, [activeTab, currentTabContent, activePage, viewMode]);

  // Switch to search mode on search term change
  useEffect(() => {
      if (searchTerm) {
          setViewMode('SEARCH_ALL');
      } else {
          setViewMode('PAGE');
      }
  }, [searchTerm]);

  const handleItemClick = (e: React.MouseEvent, itemId: number, itemName: string) => {
    if (identityReview.blockedIds.has(itemId)) return;
    const isNewUnlock = !unlocks.collectionLog[itemId];
    if (!isNewUnlock) { logCollectionItem(itemId); return; }
    const { clientX, clientY } = e;
    confirmThen(`Log ${itemName} and roll for a Key?`, () => {
      logCollectionItem(itemId);
      rollForKey(`Col. Log: ${itemName}`, DROP_RATES[DropSource.COLLECTION_LOG], failureFateForSource(DropSource.COLLECTION_LOG), clientX, clientY);
    });
  };

  // 1. Gather all matching pages for the Sidebar
  const filteredPages = useMemo(() => {
    if (searchTerm) {
        const results: { tab: string; key: string; data: any }[] = [];
        Object.entries(COLLECTION_LOG_DATA).forEach(([tabName, tabData]) => {
            Object.entries(tabData.pages).forEach(([pageKey, pageData]) => {
                const nameMatch = foldedIncludes(pageData.name, searchTerm);
                const itemMatch = pageData.items.some(item => foldedIncludes(item.name, searchTerm));
                if (nameMatch || itemMatch) results.push({ tab: tabName, key: pageKey, data: pageData });
            });
        });
        return results;
    }
    if (!currentTabContent) return [];
    return Object.entries(currentTabContent.pages).map(([key, data]) => ({ tab: activeTab, key, data }));
  }, [activeTab, currentTabContent, searchTerm, syncVersion]);

  // 2. Gather ALL matching items for "All Results" view
  const allSearchItems = useMemo(() => {
      if (!searchTerm) return [];
      const results: any[] = [];
      
      Object.entries(COLLECTION_LOG_DATA).forEach(([tabName, tabData]) => {
        Object.entries(tabData.pages).forEach(([pageKey, pageData]) => {
          const pageNameMatch = foldedIncludes(pageData.name, searchTerm);
          if (pageNameMatch) {
             // If page matches, include all items
             pageData.items.forEach(item => results.push({ ...item, sourcePage: pageData.name, sourceTab: tabName }));
          } else {
             // Otherwise include only matching items
             pageData.items.forEach(item => {
                if (foldedIncludes(item.name, searchTerm)) {
                   results.push({ ...item, sourcePage: pageData.name, sourceTab: tabName });
                }
             });
          }
        });
      });
      return results;
  }, [searchTerm, syncVersion]);

  // 3. Determine which items to show in the Grid
  const activeItems = useMemo(() => {
      if (searchTerm && viewMode === 'SEARCH_ALL') {
          return allSearchItems;
      }
      return currentTabContent?.pages[activePage]?.items || [];
  }, [viewMode, searchTerm, allSearchItems, currentTabContent, activePage, syncVersion]);

  const itemData = useMemo(() => ({
    items: activeItems,
    unlocks,
    searchTerm,
    handleItemClick,
    blockedIds: identityReview.blockedIds
  }), [activeItems, unlocks, searchTerm]);

  const globalStats = useMemo(() => {
    // The game's total counts an item once, however many pages list it.
    const counted = new Set<number>();
    let obtained = 0;
    Object.values(COLLECTION_LOG_DATA).forEach(tab => Object.values(tab.pages).forEach(page => page.items.forEach(item => {
        const slot = sharedSlotIds(item.id);
        if (counted.has(slot[0])) return;
        counted.add(slot[0]);
        if (slot.some(id => unlocks.collectionLog[id])) obtained++;
    })));
    return { obtained, total: counted.size };
  }, [unlocks.collectionLog, syncVersion]);

  // Reachable %: how much of the log is even obtainable given current unlocks
  // (boss/minigame sources), and which unlocks would open the most new slots.
  const reach = useMemo(() => collogReachability(unlocks), [unlocks, syncVersion]);
  const [showReach, setShowReach] = useState(opts?.showReachDefault ?? false);

  const pendingReviewCount = collectionLogSync.pendingAdditions.length;

  return {
    unlocks, identityReview, activeTab, setActiveTab, activePage, setActivePage, viewMode, setViewMode,
    vaultValue, mostValuable, formatNumber, currentTabContent, handleItemClick, filteredPages, allSearchItems,
    activeItems, itemData, globalStats, reach, showReach, setShowReach, pendingReviewCount,
  };
};

const OsrsCollection = lazyWithRetry(() => import('./osrs/OsrsCollection'));

/** The Collection Log: the classic grid, or the OSRS collection log interface when that layout is on. */
export const CollectionLog: React.FC<CollectionLogProps> = (props) => (
  useIsOsrsUi()
    ? <Suspense fallback={null}><OsrsCollection {...props} /></Suspense>
    : <ClassicCollectionLog {...props} />
);

const ClassicCollectionLog: React.FC<CollectionLogProps> = ({ searchTerm = '' }) => {
  const {
    unlocks, activeTab, setActiveTab, activePage, setActivePage, viewMode, setViewMode,
    vaultValue, mostValuable, formatNumber, currentTabContent, filteredPages, allSearchItems,
    activeItems, itemData, globalStats, reach, showReach, setShowReach, pendingReviewCount, identityReview,
  } = useCollectionLogModel(searchTerm);
  const containerRef = useRef<HTMLDivElement>(null);
  const [containerSize, setContainerSize] = useState({ width: 0, height: 0 });
  const gridCols = collectionGridColumns(containerSize.width);
  const gridData = useMemo(() => ({ ...itemData, cols: gridCols }), [itemData, gridCols]);
  const gridRows = Math.ceil(activeItems.length / gridCols);
  // The room the grid's own scrollbar takes on a page long enough to scroll (none on a
  // phone, or when the page fits). The columns share what is left: sized to the full
  // width, a long page also scrolled sideways by the width of its scrollbar.
  const gridOuterRef = useRef<HTMLDivElement>(null);
  const [gridBarWidth, setGridBarWidth] = useState(0);
  useLayoutEffect(() => {
    const outer = gridOuterRef.current;
    setGridBarWidth(outer ? outer.offsetWidth - outer.clientWidth : 0);
  }, [gridRows, containerSize.width, containerSize.height]);

  useEffect(() => {
    if (containerRef.current) {
      setContainerSize({
        width: containerRef.current.offsetWidth,
        height: containerRef.current.offsetHeight
      });
    }
    const observer = new ResizeObserver(entries => {
      if (entries[0]) {
        setContainerSize({
          width: entries[0].contentRect.width,
          height: entries[0].contentRect.height
        });
      }
    });
    if (containerRef.current) observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, []);

  return (
    <div className="flex flex-col h-full bg-[#3e3529] border-2 border-[#5a5245] rounded-lg overflow-hidden font-sans shadow-2xl relative text-[#ff981f]">
      {(pendingReviewCount > 0 || collectionLogSync.newSources.length > 0 || identityReview.savedRecords > 0) && (
        <div role="status" className="p-3 text-xs text-amber-200 bg-black/30 border-b border-amber-500/30">
          {pendingReviewCount > 0 || collectionLogSync.newSources.length > 0
            ? 'New Wiki collection entries are awaiting a reviewed app update before they can be logged. ' : ''}
          {identityReview.savedRecords > 0
            ? `${identityReview.savedRecords} earlier live-entry records are preserved in your save and need identity review. They have not been reassigned to new items.` : ''}
        </div>
      )}
      {/* Top Bar */}
      <div className="flex flex-wrap lg:flex-nowrap gap-2 lg:gap-0 justify-between items-center p-2 bg-[#3e3529] border-b-2 border-[#5a5245] shadow-md shrink-0">
        <h2 className="text-[#ff981f] text-shadow font-bold px-2 text-sm uppercase tracking-wider">Collection Log</h2>
        
        {/* Wealth Ticker */}
        <div className="flex items-center gap-4">
            {mostValuable && (
                <div className="hidden md:flex items-center gap-2 text-[10px] bg-[#2c241b] px-2 py-1 rounded border border-[#5a5245] shadow-inner text-[#d4c5b0]">
                    <span className="text-[#ff981f] font-bold flex items-center gap-1"><TrendingUp size={10} /> MVP:</span>
                    <span className="truncate max-w-[80px] text-white">{mostValuable.name}</span>
                    <span className="text-green-400 font-mono">({formatNumber(mostValuable.value)})</span>
                </div>
            )}
            <div className="flex items-center gap-2 text-xs font-mono bg-black/30 px-3 py-1 rounded border border-[#5a5245] text-osrs-gold shadow-inner">
                <Coins size={12} className="text-yellow-400" />
                <span>{formatNumber(vaultValue)} gp</span>
            </div>
            <div className="text-xs font-mono bg-black/30 px-2 py-1 rounded border border-[#5a5245]">
               <span className="text-white">{globalStats.obtained}</span> / {globalStats.total}
            </div>
            <button
              onClick={() => setShowReach(s => !s)}
              title="Collection Log source unlock coverage"
              className={`text-xs font-mono px-2 py-1 rounded border transition-colors ${showReach ? 'bg-emerald-900/40 border-emerald-500/50' : 'bg-black/30 border-[#5a5245] hover:border-emerald-500/40'}`}
            >
              <span className="text-emerald-300">{reach.pct}%</span> <span className="text-[#d4c5b0]">unlock coverage</span>
            </button>
        </div>
      </div>

      {/* Reachability strip — obtainable now + top unlocks to open more slots */}
      {showReach && (
        <div className="bg-[#2c241b] border-b-2 border-[#5a5245] px-3 py-2 shrink-0 text-[11px]">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mb-2">
            <span className="text-[#d4c5b0]">
              <span className="text-emerald-300 font-bold">{reach.obtainable}</span> / {reach.total} slots covered by source unlocks
            </span>
            <span className="text-[#d4c5b0]">
              Unlock-gated: <span className="text-white font-mono">{reach.gatedObtainable}/{reach.gatedTotal}</span>
            </span>
            {reach.tabs.filter(t => t.gated).map(t => (
              <span key={t.tab} className="text-[#9a8a73]">{t.tab}: <span className="text-[#d4c5b0] font-mono">{t.obtainable}/{t.total}</span></span>
            ))}
          </div>
          {reach.suggestions.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[#9a8a73] uppercase tracking-wide text-[9px]">Expand unlock coverage:</span>
              {reach.suggestions.slice(0, 6).map(s => (
                <span key={s.tab + s.page} className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-black/30 border border-[#5a5245] text-[#d4c5b0]">
                  <WikiIcon file={s.kind === 'boss' ? 'Slayer_icon.png' : 'Minigames.png'} alt="" Fallback={ListFilter} size={14} className="shrink-0" /> {s.unlock} <span className="text-emerald-300 font-mono">+{s.items}</span>
                </span>
              ))}
            </div>
          )}
          <div className="text-[9px] text-[#7a6f5e] mt-1.5 italic">
            Measures source ownership only. Check activity readiness for areas, quests, levels and entry conditions before attempting content. Clues &amp; Other are an approximate baseline, not guaranteed obtainable slots.
          </div>
        </div>
      )}

      {/* Tabs Row. On a phone each tab is as wide as its name needs, so all five fit from 320
          wide, as in the game. At a fixed 80px the fifth, Other, sat off the right edge with
          nothing to show it was there. Wider screens keep five equal tabs. */}
      <div className="flex bg-[#3e3529] border-b border-[#5a5245] overflow-x-auto no-scrollbar shrink-0">
        {Object.keys(COLLECTION_LOG_DATA).map(tab => (
          <button
            key={tab}
            onClick={() => { setActiveTab(tab); setViewMode('PAGE'); }}
            className={`flex-auto px-1 sm:px-0 sm:flex-1 sm:min-w-[80px] whitespace-nowrap py-1.5 text-center text-[10px] font-bold border-r border-[#5a5245] hover:bg-[#4b4236] transition-colors uppercase tracking-wide
              ${activeTab === tab && !searchTerm ? 'bg-[#4b4236] text-white shadow-[inset_0_0_5px_rgba(0,0,0,0.5)]' : 'text-[#ff981f] bg-[#3e3529]'}
              ${searchTerm ? 'opacity-50' : 'opacity-100'}
            `}
          >
            {tab}
          </button>
        ))}
      </div>

      <div className="flex flex-1 overflow-hidden">
        {/* Sidebar List */}
        <div className="w-1/3 min-w-[120px] bg-[#3e3529] border-r-2 border-[#5a5245] flex flex-col">
           <div className="overflow-y-auto custom-scrollbar flex-1 bg-[#3e3529]">
             {searchTerm && (
                 <button
                    onClick={() => setViewMode('SEARCH_ALL')}
                    className={`w-full text-left px-2 py-2 border-b border-[#463d32] hover:bg-[#4b4236] flex items-center gap-2 transition-colors ${viewMode === 'SEARCH_ALL' ? 'bg-[#52483a] text-white' : 'text-[#ff981f]'}`}
                 >
                    <ListFilter size={14} />
                    <span className="text-[10px] font-bold uppercase">All Results ({allSearchItems.length})</span>
                 </button>
             )}

             {filteredPages.map(({ tab, key, data }) => {
                const totalItems = data.items.length;
                const unlockedItems = data.items.filter(i => unlocks.collectionLog[i.id]).length;
                const isComplete = totalItems > 0 && totalItems === unlockedItems;
                const isActive = viewMode === 'PAGE' && activePage === key && (searchTerm ? true : activeTab === tab);
                
                return (
                  <button
                    key={`${tab}-${key}`}
                    onClick={() => { 
                        if(searchTerm) setActiveTab(tab); 
                        setActivePage(key); 
                        setViewMode('PAGE'); 
                    }}
                    className={`w-full text-left px-2 py-1.5 border-b border-[#463d32] hover:bg-[#4b4236] flex flex-col transition-colors ${isActive ? 'bg-[#52483a]' : ''}`}
                  >
                    <div className="flex justify-between items-center w-full">
                        <span className={`text-[10px] truncate pr-1 ${isActive ? 'text-white' : isComplete ? 'text-green-400' : 'text-[#ff981f]'}`}>{data.name}</span>
                        {isComplete && <CheckCircle2 size={8} className="text-green-500 shrink-0" />}
                    </div>
                    {searchTerm && <span className="text-[8px] text-[#887] uppercase tracking-wide leading-tight">{tab}</span>}
                  </button>
                );
             })}
             {filteredPages.length === 0 && !allSearchItems.length && <div className="p-4 text-center text-[10px] text-[#887] italic">No results found</div>}
           </div>
        </div>

        {/* Grid Area */}
        <div className="w-2/3 bg-[#1e1b16] flex flex-col relative">
           <div className="p-1.5 text-center border-b border-[#3e3529] bg-[#2c241b] shadow-md shrink-0">
             <h3 className="text-[#ff981f] text-sm font-bold text-shadow truncate px-2">
                {viewMode === 'SEARCH_ALL' ? `Search: "${searchTerm}"` : (currentTabContent?.pages[activePage]?.name || "Select a Category")}
             </h3>
             <div className="text-[9px] text-[#afa794] mt-0.5">
                  {viewMode === 'SEARCH_ALL' ? 
                    `${allSearchItems.filter(i => unlocks.collectionLog[i.id]).length} / ${allSearchItems.length} Found` :
                    currentTabContent?.pages[activePage] ? 
                    `${currentTabContent.pages[activePage].items.filter(i => unlocks.collectionLog[i.id]).length} / ${currentTabContent.pages[activePage].items.length} Obtained` : 
                    ''
                  }
             </div>
           </div>

           <div className="flex-1 bg-gradient-to-br from-[#25221d] to-[#191714]" ref={containerRef}>
             {activeItems.length > 0 && containerSize.width > 0 ? (
               <Grid
                 columnCount={gridCols}
                 columnWidth={(containerSize.width - gridBarWidth) / gridCols}
                 height={containerSize.height}
                 rowCount={gridRows}
                 rowHeight={90}
                 width={containerSize.width}
                 itemData={gridData}
                 outerRef={gridOuterRef}
               >
                 {Cell}
               </Grid>
             ) : (
               <div className="flex flex-col items-center justify-center h-full text-[#5a5245] italic text-xs gap-2">
                 <Search size={24} className="opacity-20" />
                 <span>{searchTerm && allSearchItems.length === 0 ? "No matches found" : "Select a category to view items"}</span>
               </div>
             )}
           </div>
        </div>
      </div>
    </div>
  );
};
