// Guard dos heróis. A lista vem com o app (js/core/heroes-data.js) e o Worker nunca devolve lista vazia:
// sem o OpenDota, responde a lista do repositório. Roda com `node test/heroes-empty-guard.mjs`.
import { readFileSync, existsSync } from 'node:fs';
import { handleHeroesRequests } from '../worker/src/routes/heroes.js';
const root = new URL('../', import.meta.url).pathname;
const read = f => readFileSync(root + f, 'utf8');

let fails = 0;
const check = (n, ok, d = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  — ' + d : ''}`); if (!ok) fails++; };

const list = new Function(read('js/core/heroes-data.js') + ';return HERO_LIST')();
check('lista local tem mais de 100 heróis', list.length > 100, String(list.length));
check('todo herói da lista tem retrato em img/heroes', list.every(([, slug]) => existsSync(`${root}img/heroes/${slug}.jpg`)));
check('lista do Worker igual à do navegador', read('worker/src/lib/hero-list.js').replace('export const HERO_LIST = [', 'const HERO_LIST=[') === read('js/core/heroes-data.js'));

globalThis.fetch = async () => new Response('', { status: 429 });
const url = new URL('https://w/heroes');
const res = await handleHeroesRequests(new Request(url), {}, url, {});
const body = await res.json();
check('Worker com OpenDota em 429: 200 com a lista do repositório', res.status === 200 && body.length === list.length &&
  body[0].name.startsWith('npc_dota_hero_'), `${res.status} ${body.length}`);

const app = read('js/app.js') + read('js/core/model.js');
check('o app não pede /heroes ao abrir nem direto ao OpenDota', !/api\('\/heroes'\)/.test(app) && !/workerGet\('\/heroes'\)/.test(read('js/app.js')));

console.log(`\nHeroes guard: ${fails === 0 ? 'ALL PASSED' : fails + ' FAILED'}`);
if (fails) process.exit(1);
