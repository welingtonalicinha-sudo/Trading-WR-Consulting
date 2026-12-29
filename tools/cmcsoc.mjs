// Social do CoinMarketCap (watchlists, carteiras, tags, notícias) para os tokens que o painel mais usa.
// Roda no GitHub Actions depois de cmc.mjs e mexc.mjs. Só dados públicos: não usa login nem chave.
// A cada rodada busca um lote e vai girando a lista, para não pesar no CoinMarketCap.
import { readFileSync, writeFileSync } from 'node:fs';

const REPO = process.env.GITHUB_REPOSITORY || 'welingtonalicinha-sudo/Trading-WR-Consulting';
const RAW = `https://raw.githubusercontent.com/${REPO}/data/cmcsoc.json`;
const H = { 'user-agent': 'Mozilla/5.0 (painel-trading)', accept: 'application/json' };
const BATCH = 90;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const n = (v) => { const x = parseFloat(v); return Number.isFinite(x) ? x : null; };
const get = async (url) => { const r = await fetch(url, { headers: H }); if (!r.ok) { const e = new Error('HTTP ' + r.status); e.st = r.status; throw e; } return r.json(); };

let cmc = null, mexc = null, prev = null;
try { cmc = JSON.parse(readFileSync('out/cmc.json', 'utf8')); } catch (e) {}
try { mexc = JSON.parse(readFileSync('out/mexc.json', 'utf8')); } catch (e) {}
try { const r = await fetch(RAW + '?t=' + Date.now()); if (r.ok) prev = await r.json(); } catch (e) {}
const out = prev && prev.v === 1 ? prev : { v: 1, at: 0, cursor: 0, data: {} };
out.errors = [];
if (!cmc || !cmc.coins) { out.errors.push('sem cmc.json'); writeFileSync('out/cmcsoc.json', JSON.stringify(out)); process.exit(0); }

// lista: 1.000 maiores, listados nos últimos 120 dias e os que têm perpétuo na MEXC
const now = Date.now(), want = new Map();
for (const [sym, list] of Object.entries(cmc.coins)) {
  const best = list[0]; if (!best) continue;
  const [id, , , rank, , , , , , , , , , added] = best;
  const recent = added && now - Date.parse(added) < 120 * 86400e3;
  if ((rank && rank <= 1000) || (recent && rank && rank <= 4000) || (mexc && mexc.perp && mexc.perp[sym])) want.set(id, { sym, rank: rank || 99999, recent });
}
const ids = [...want.entries()].sort((a, b) => (b[1].recent - a[1].recent) || (a[1].rank - b[1].rank)).map(([id]) => id);
let cur = out.cursor % Math.max(1, ids.length), done = 0;
for (let i = 0; i < Math.min(BATCH, ids.length); i++) {
  const id = ids[(cur + i) % ids.length];
  try {
    const d = (await get(`https://api.coinmarketcap.com/data-api/v3/cryptocurrency/detail?id=${id}`)).data || {};
    const hold = d.holders && typeof d.holders === 'object' ? d.holders : null;
    const rec = { at: now, w: n(d.watchCount), wr: n(d.watchListRanking), hc: hold ? n(hold.holderCount ?? hold.total ?? hold.count) : n(d.cdpTotalHolder),
      tags: (d.tags || []).filter((t) => t.status !== 0).slice(0, 4).map((t) => t.name), x: ((d.urls || {}).twitter || [])[0] || null,
      cex: n(d.cexVolume), dex: n(d.dexVolume), ath: n(d.statistics && d.statistics.highAllTime), athT: d.statistics && d.statistics.highAllTimeTimestamp || null,
      atl: n(d.statistics && d.statistics.lowAllTime), atlT: d.statistics && d.statistics.lowAllTimeTimestamp || null, launched: d.dateLaunched || null, news: [] };
    await sleep(250);
    try {
      const nw = await get(`https://api.coinmarketcap.com/content/v3/news?coins=${id}&page=1&size=4`);
      rec.news = (nw.data || []).slice(0, 4).map((a) => { const m = a.meta || {}; return [String(m.title || '').slice(0, 160), m.releasedAt || a.createdAt || null, String(m.sourceName || '').slice(0, 40), String(m.sourceUrl || '').startsWith('https://coinmarketcap.com/') ? m.sourceUrl : null]; });
    } catch (e) {}
    out.data[id] = rec; done++;
  } catch (e) { out.errors.push(id + ': ' + e.message); if (e.st === 429 || e.st === 403) break; }
  await sleep(350);
}
out.cursor = (cur + done) % Math.max(1, ids.length);
out.at = now; out.total = ids.length; out.covered = Object.keys(out.data).length;
for (const k of Object.keys(out.data)) if (now - out.data[k].at > 3 * 86400e3) delete out.data[k];
writeFileSync('out/cmcsoc.json', JSON.stringify(out));
console.log('cmcsoc:', done, 'novos;', out.covered, 'de', ids.length, out.errors.slice(0, 3));
