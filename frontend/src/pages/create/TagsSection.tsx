import { TagPicker } from '../../components/markets/TagPicker';
import { FormSection } from './FormSection';
import type { MarketTag } from '../../api/types';

interface TagsSectionProps {
  tags: MarketTag[];
  selectedSlugs: string[];
  onToggle: (slug: string) => void;
}

export const TagsSection = ({ tags, selectedSlugs, onToggle }: TagsSectionProps) => (
  <FormSection
    title='Tags'
    description='Pick up to five so people can find this market.'
    aside={<span className='text-caption text-fg-muted tabular'>{selectedSlugs.length} of 5</span>}
  >
    <TagPicker tags={tags} selectedSlugs={selectedSlugs} onToggle={onToggle} />
  </FormSection>
);
