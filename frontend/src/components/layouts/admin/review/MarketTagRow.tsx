import { useState } from 'react';
import MarketTagChips from '../../../markets/MarketTagChips';
import { ColorKeyPicker } from './ColorKeyPicker';
import type { FormEvent } from 'react';
import type { AdminMarketTag } from '../../../../api/types';

interface MarketTagRowProps {
  tag: AdminMarketTag;
  busy: boolean;
  onToggleActive: () => void;
  // Resolves to whether the new name was saved.
  onRename: (displayName: string) => Promise<boolean>;
  onRecolor: (colorKey: string) => void;
  onDelete: () => void;
}

export const MarketTagRow = ({ tag, busy, onToggleActive, onRename, onRecolor, onDelete }: MarketTagRowProps) => {
  // null while not renaming.
  const [draftName, setDraftName] = useState<string | null>(null);
  const newName = draftName?.trim();

  const rename = async (event: FormEvent) => {
    event.preventDefault();
    if (newName && (newName === tag.displayName || await onRename(newName))) setDraftName(null);
  };

  return (
    <div className="panel panel-pad grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 md:grid-cols-[minmax(0,1fr),auto] md:items-center">
      <div className="min-w-0">
        {draftName === null ? <MarketTagChips tags={[tag]} /> : (
          <form onSubmit={rename} className="flex flex-wrap items-center gap-2">
            <input
              className="input w-full max-w-xs"
              aria-label={`New name for ${tag.displayName}`}
              value={draftName}
              onChange={(event) => setDraftName(event.target.value)}
              maxLength={120}
              required
              autoFocus
            />
            <button type="submit" className="btn btn-sm btn-primary" disabled={busy || !newName}>Save</button>
            <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={() => setDraftName(null)}>Cancel</button>
          </form>
        )}
        <div className="mt-1 font-mono text-caption text-fg-muted wrap-anywhere">{tag.slug}</div>
        {tag.description && <p className="mt-1 text-body-sm text-fg-secondary wrap-anywhere">{tag.description}</p>}
        {!tag.isActive && <p className="mt-2 text-caption text-warning">Inactive tags stay visible on historical markets and layouts but cannot be newly assigned.</p>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div className="w-36">
          <ColorKeyPicker value={tag.colorKey || 'slate'} onChange={onRecolor} label={`Colour of ${tag.displayName}`} disabled={busy} />
        </div>
        {draftName === null && (
          <button type="button" disabled={busy} onClick={() => setDraftName(tag.displayName)} className="btn btn-sm btn-secondary">Rename</button>
        )}
        <button type="button" disabled={busy} onClick={onToggleActive} className="btn btn-sm btn-secondary">
          {tag.isActive ? 'Deactivate' : 'Reactivate'}
        </button>
        <button type="button" disabled={busy} onClick={onDelete} className="btn btn-sm btn-danger">Delete</button>
      </div>
    </div>
  );
};
