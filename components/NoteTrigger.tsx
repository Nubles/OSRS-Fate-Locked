
import React, { useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useGame } from '../context/GameContext';
import { MAX_NOTE_CHARS, clampNoteText } from '../utils/saveSchema';
import { StickyNote, Save, X } from 'lucide-react';
import { useEscapeKey } from '../hooks/useEscapeKey';
import { useFocusTrap } from '../hooks/useFocusTrap';
import './osrs/osrs-windows-a.css';
import './osrs/osrs-windows-c.css';

interface NoteTriggerProps {
  id: string; // The ID of the skill/region/item
  title?: string;
  className?: string;
  suspendModals?: boolean;
}

export const NoteTrigger: React.FC<NoteTriggerProps> = ({ id, title, className, suspendModals = false }) => {
  const { userNotes, saveNote, retrySave } = useGame();
  const [isOpen, setIsOpen] = useState(false);
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);
  const saveInFlight = useRef(false);
  const [saveFailed, setSaveFailed] = useState(false);

  const hasNote = !!userNotes[id] && userNotes[id].trim().length > 0;
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const dialogOpen = isOpen && !suspendModals;
  useFocusTrap(dialogRef, dialogOpen, triggerRef.current);
  const dismiss = () => {
    if (!saveInFlight.current) setIsOpen(false);
  };
  useEscapeKey(dismiss, dialogOpen, true);

  const handleSave = async () => {
    if (saveInFlight.current) return;
    saveInFlight.current = true;
    setSaving(true);
    setSaveFailed(false);
    try {
      saveNote(id, clampNoteText(text));
      const result = await retrySave({ mirrorImmediately: true });
      if (result === true || (typeof result === 'object' && result.primary === 'saved')) setIsOpen(false);
      else setSaveFailed(true);
    } catch {
      setSaveFailed(true);
    } finally {
      saveInFlight.current = false;
      setSaving(false);
    }
  };

  // The draft always starts from the saved note of this entry when the editor
  // opens, so a new id, a replaced run or a cancelled draft never carries over.
  const openEditor = () => {
    setSaveFailed(false);
    setText(userNotes[id] || '');
    setIsOpen(true);
  };
  const nearLimit = text.length >= MAX_NOTE_CHARS * 0.9;

  return (
    <>
      <button 
        ref={triggerRef}
        disabled={saving}
        onClick={(e) => { e.stopPropagation(); openEditor(); }}
        className={`p-1.5 rounded transition-all z-20 ${hasNote ? 'text-yellow-400 bg-yellow-900/40 hover:bg-yellow-900/60 shadow-[0_0_5px_rgba(250,204,21,0.3)]' : 'text-gray-500 hover:text-gray-300 hover:bg-white/5'} ${className}`}
        title={hasNote ? "View Note" : "Add Note"}
        aria-label={`${hasNote ? 'View note' : 'Add note'}: ${title || id}`}
      >
        <StickyNote size={12} fill={hasNote ? "currentColor" : "none"} aria-hidden="true" />
      </button>

      {!suspendModals && isOpen && createPortal(
        <div className="osrs-wa-overlay fixed inset-0 z-[1500] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 animate-in fade-in duration-200" onClick={event => { event.stopPropagation(); dismiss(); }}>
          <div ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={titleId} data-osrs-win="note" className="osrs-wa-win bg-[#1e1e1e] border border-yellow-600/30 w-full max-w-md rounded-lg shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200" onClick={e => e.stopPropagation()}>
            <div className="osrs-wa-head bg-yellow-900/20 p-3 border-b border-yellow-600/20 flex justify-between items-center">
              <h3 id={titleId} className="osrs-wa-title text-yellow-500 font-bold text-sm flex items-center gap-2">
                <StickyNote size={16} className="osrs-wa-hicon" /> Note: {title || id}
              </h3>
              <button disabled={saving} onClick={dismiss} className="osrs-wa-close text-gray-500 hover:text-white" aria-label="Close note"><X size={16} aria-hidden="true" /></button>
            </div>
            
            <div className="p-4">
              <textarea 
                className="ocw-input w-full h-32 bg-[#121212] border border-[#333] rounded p-3 text-sm text-gray-200 focus:border-yellow-500/50 focus:outline-none resize-none font-mono"
                placeholder="Write your plans here... (e.g. 'Farm Blue Dragons after 70 Agility')"
                value={text}
                readOnly={saving}
                maxLength={MAX_NOTE_CHARS}
                onChange={(e) => setText(e.target.value)}
                autoFocus
              />
              {saveFailed && <p role="alert" className="mt-1 text-[12px] text-amber-300">The note could not be saved. You can copy the text or try saving again.</p>}
              {nearLimit && (
                <p className="mt-1 text-[11px] text-yellow-500/80" aria-live="polite">
                  {text.length.toLocaleString('en-GB')} / {MAX_NOTE_CHARS.toLocaleString('en-GB')} characters. Notes are capped at this length.
                </p>
              )}
            </div>

            <div className="ocw-foot p-3 border-t border-[#333] bg-[#151515] flex justify-end gap-2">
              <button disabled={saving} onClick={dismiss} className="osrs-wa-btn px-3 py-1.5 text-xs text-gray-400 hover:text-white transition-colors">Cancel</button>
              <button 
                onClick={handleSave}
                disabled={saving}
                className="osrs-wa-btn px-4 py-1.5 bg-yellow-600 hover:bg-yellow-500 text-black font-bold text-xs rounded flex items-center gap-1.5 transition-colors"
              >
                <Save size={14} /> {saving ? 'Saving…' : 'Save Note'}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
};
