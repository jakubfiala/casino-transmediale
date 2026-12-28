import { expect, test } from 'vitest';
import { marketTagTextClassFor } from '../../components/markets/MarketTagChips';
import { topicLinks } from './discovery';
import type { DiscoveryPin, MarketTag } from '../../api/types';

test('pinned topics lead the nav, then topics in view, then the current one, without repeats', () => {
  const music = { slug: 'music', displayName: 'Music', colorKey: 'rose' } as MarketTag;
  const pins = [
    { pinType: 'discovery_page', targetPageSlug: 'music', tag: music },
    { pinType: 'discovery_page', targetPageSlug: 'late-night' },
  ] as Array<DiscoveryPin & { tag?: MarketTag }>;
  const inView = [{ slug: 'food', label: 'Food' }, { slug: 'music', label: 'Music' }, { slug: '', label: 'General' }];

  const links = topicLinks(pins, inView, 'art', {});
  expect(links.map((l) => [l.label, Boolean(l.pinned)])).toEqual([['Music', true], ['Late Night', true], ['Food', false], ['Art', false]]);
  expect(links[0].tag).toBe(music);
  expect(marketTagTextClassFor(music)).toBe('text-rose-700 dark:text-rose-300');
});
