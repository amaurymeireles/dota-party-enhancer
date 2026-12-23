// worker/scripts/update-heroes.mjs
// Atualiza os retratos de herói guardados no repositório (sem OpenDota, sem cota):
//   lista: datafeed oficial do dota2.com · imagens: CDN da Steam, reduzidas para 160x90 (JPEG).
// Gera img/heroes/<slug>.jpg, js/core/heroes-data.js e worker/src/lib/hero-list.js.
// Uso: node worker/scripts/update-heroes.mjs   (macOS: usa o `sips` para redimensionar)
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = new URL('../../', import.meta.url).pathname;
const LIST = 'https://www.dota2.com/datafeed/herolist?language=english';
const CDN = 'https://cdn.cloudflare.steamstatic.com/apps/dota2/images/dota_react/heroes/';

async function get(url) {
  const res = await fetch(url, { headers: { 'User-Agent': 'dota-tools-assets' } });
  if (!res.ok) throw new Error(`${url} respondeu ${res.status}`);
  return res;
}

const data = await (await get(LIST)).json();
const heroes = data.result.data.heroes
  .map(h => [h.id, h.name.replace('npc_dota_hero_', ''), h.name_english_loc || h.name_loc])
  .sort((a, b) => a[0] - b[0]);
if (heroes.length < 100 || heroes.some(([, slug]) => !/^[a-z0-9_]+$/.test(slug))) throw new Error('lista de heróis inesperada');

const tmp = mkdtempSync(join(tmpdir(), 'heroes-'));
mkdirSync(join(root, 'img/heroes'), { recursive: true });
for (const [, slug] of heroes) {
  const png = join(tmp, `${slug}.png`);
  writeFileSync(png, Buffer.from(await (await get(`${CDN}${slug}.png`)).arrayBuffer()));
  execFileSync('sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', '82', '-z', '90', '160', png, '--out', join(root, `img/heroes/${slug}.jpg`)], { stdio: 'ignore' });
}
rmSync(tmp, { recursive: true, force: true });

const header = '// Gerado por worker/scripts/update-heroes.mjs. Não editar à mão. [id, slug, nome]\n';
const rows = heroes.map(h => JSON.stringify(h)).join(',\n');
writeFileSync(join(root, 'js/core/heroes-data.js'), `${header}const HERO_LIST=[\n${rows}\n];\n`);
writeFileSync(join(root, 'worker/src/lib/hero-list.js'), `${header}export const HERO_LIST = [\n${rows}\n];\n`);
console.log(`${heroes.length} heróis atualizados.`);
