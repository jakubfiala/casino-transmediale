import { lazy } from 'react';
import type { ComponentType, LazyExoticComponent } from 'react';
import type { GameManifest, GameProps } from './sdk';

// Every folder with a manifest.ts is a game; see GAMES.md.
const manifests = import.meta.glob<GameManifest>('./*/manifest.ts', { eager: true, import: 'default' });
const covers = import.meta.glob<string>('./*/cover.webp', { eager: true, query: '?url', import: 'default' });
const components = import.meta.glob<{ default: ComponentType<GameProps> }>('./*/index.tsx');

export interface GameEntry extends GameManifest {
  cover: string | undefined;
  Component: LazyExoticComponent<ComponentType<GameProps>>;
}

export const games: GameEntry[] = Object.entries(manifests)
  .map(([path, manifest]) => {
    const dir = path.slice(0, -'manifest.ts'.length);
    const load = components[`${dir}index.tsx`];
    if (!load) throw new Error(`Game ${dir} has a manifest but no index.tsx`);
    return { ...manifest, cover: covers[`${dir}cover.webp`], Component: lazy(load) };
  })
  .sort((a, b) => a.name.localeCompare(b.name));

export const findGame = (id: string | undefined) => games.find((game) => game.id === id);
