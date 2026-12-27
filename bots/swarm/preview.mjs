// Optional local play-money build. The shared Vite config and source tree stay untouched.
import { build } from '../../frontend/node_modules/vite/dist/node/index.js';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { writeFile } from 'node:fs/promises';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const root = path.join(repo, 'frontend');
const output = path.join(repo, '.codex-tmp/rehearsal/web');
process.chdir(root);

function replaceOnce(code, from, to) {
  if (code.split(from).length !== 2) throw new Error('Preview needs an updated trade form hook');
  return code.replace(from, to);
}

// This game event contains no player login, account ID, amount, or authentication token.
async function firstTurn(market, side) {
  if (location.origin !== 'http://127.0.0.1:5173' ||
      window.__ENV__?.API_URL !== 'http://127.0.0.1:18080') return null;
  try {
    const response = await fetch('http://127.0.0.1:18081/turn', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({market: Number(market), side}),
      credentials: 'omit',
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return null;
    const result = await response.json();
    if (!result.name || !Number.isFinite(result.before) || !Number.isFinite(result.after)) return null;
    const chance = value => ((side === 'YES' ? value : 1 - value) * 100).toFixed(2) + '%';
    return result.name + ' went first. Your side moved from ' + chance(result.before) +
      ' to ' + chance(result.after) + ' before your bet.';
  } catch {
    return null;
  }
}

await build({
  root,
  configFile: path.join(root, 'vite.config.mjs'),
  build: {outDir: output, emptyOutDir: false},
  plugins: [{
    name: 'local-festival-game',
    enforce: 'pre',
    transform(code, id) {
      if (id === path.join(root, 'src/api/queryClient.ts')) {
        return code + `
          queryClient.setQueryDefaults(['feed'], {refetchInterval: 2500});
          queryClient.setQueryDefaults(['market'], {refetchInterval: 2500});
        `;
      }
      if (id !== path.join(root, 'src/components/layouts/trade/BuySharesLayout.tsx')) return;
      code = replaceOnce(code, 'const handleSubmit = (event:', 'const handleSubmit = async (event:');
      code = replaceOnce(code, '    submitBet(', `    const receipt = await firstTurn(marketId, selectedOutcome);
    submitBet(`);
      code = replaceOnce(code, '        afterTrade();', `        if (receipt) toast(receipt, {tone: 'info'});
        afterTrade();`);
      code = replaceOnce(code, '      <OutcomePicker', `      <p className="text-caption text-fg-muted">
        Play credits only. A bot can sometimes take the first turn on your side.
      </p>
      <OutcomePicker`);
      return code + '\n' + firstTurn.toString();
    }
  }]
});
await writeFile(path.join(output, 'env-config.js'),
  'window.__ENV__ = {DOMAIN_URL: window.location.origin, API_URL:"http://127.0.0.1:18080"};\n');
