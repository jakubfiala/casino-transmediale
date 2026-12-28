import Icon from '../ui/Icon';

export const MAX_MARKET_TAGS = 5;

interface TagPickerProps {
  tags: Array<{ slug: string; displayName: string }>;
  selectedSlugs: string[];
  onToggle: (slug: string) => void;
}

export const TagPicker = ({ tags, selectedSlugs, onToggle }: TagPickerProps) => (
  <div className='flex flex-wrap gap-2' role='group' aria-label='Tags'>
    {tags.map((tag) => {
      const selected = selectedSlugs.includes(tag.slug);
      return (
        <button
          key={tag.slug}
          type='button'
          aria-pressed={selected}
          onClick={() => onToggle(tag.slug)}
          disabled={!selected && selectedSlugs.length >= MAX_MARKET_TAGS}
          className={`inline-flex h-8 max-w-full items-center gap-1.5 rounded-full border px-3 text-body-sm font-medium transition-colors duration-fast disabled:cursor-not-allowed disabled:opacity-40 ${
            selected ? 'border-fg bg-fg text-canvas' : 'border-border-subtle text-fg-secondary hover:border-border-strong hover:text-fg'
          }`}
        >
          {selected && <Icon name='check' size={14} className='shrink-0' />}
          <span className='truncate'>{tag.displayName || tag.slug}</span>
        </button>
      );
    })}
  </div>
);
