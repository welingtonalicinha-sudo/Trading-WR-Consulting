// Busca dados públicos do CoinMarketCap e grava out/cmc.json.
// Roda no GitHub Actions junto com o robô da MEXC. Só dados públicos: não usa login nem chave.
// Para não pesar no CoinMarketCap, refaz a busca no máximo a cada hora; no resto do tempo reaproveita o arquivo anterior.
import { mkdirSync, writeFileSync } from 'node:fs';

const RAW = 'https://raw.githubusercontent.com/' + (process.env.GITHUB_REPOSITORY || 'welingtonalicinha-sudo/Trading-WR-Consulting') + '/data/cmc.json';
const H = { 'user-agent': 'Mozilla/5.0 (painel-trading)', accept: 'application/json' };
const get = async (url) => {
  const r = await fetch(url, { headers: H });
  if (!r.ok) throw new Error(url.split('?')[0] + ' HTTP ' + r.status);
  return r.json();
};
const n = (v) => { const x = parseFloat(v); return Number.isFinite(x) ? x : null; };
mkdirSync('out', { recursive: true });

let prev = null;
try { const r = await fetch(RAW + '?t=' + Date.now()); if (r.ok) prev = await r.json(); } catch (e) {}
if (prev && prev.v === 4 && prev.coins && Object.keys(prev.coins).length && Date.now() - prev.at < 55 * 60e3) {
  writeFileSync('out/cmc.json', JSON.stringify(prev));
  console.log('cmc.json reaproveitado, de', new Date(prev.at).toISOString());
  process.exit(0);
}

const out = { v: 4, at: Date.now(), src: 'CoinMarketCap', debug: {}, fields: ['id', 'slug', 'name', 'rank', 'first', 'chain', 'addr', 'mcap', 'fdv', 'circ', 'total', 'max', 'vol', 'added', 'pairs'], coins: {}, errors: [] };
const byId = new Map();

try {
  const m = await get('https://api.coinmarketcap.com/data-api/v3/map/all?listing_status=active&start=1&limit=20000');
  const list = (m.data && (m.data.cryptoCurrencyMap || m.data.cryptoCurrencyList || m.data)) || [];
  out.debug.map = { keys: m.data ? Object.keys(m.data).slice(0, 8) : Object.keys(m).slice(0, 8), n: Array.isArray(list) ? list.length : -1, sample: Array.isArray(list) ? list[0] : null };
  for (const c of Array.isArray(list) ? list : []) {
    const p = c.platform || {};
    byId.set(c.id, { id: c.id, slug: c.slug, name: c.name, sym: String(c.symbol || '').toUpperCase(), rank: n(c.rank),
      first: c.firstHistoricalData || c.first_historical_data || null,
      chain: p.slug || p.name || null, addr: p.token_address || p.tokenAddress || null });
  }
  console.log('map/all:', byId.size);
} catch (e) { out.errors.push('map: ' + e.message); }

for (const start of [1, 5001]) {
  try {
    const l = await get(`https://api.coinmarketcap.com/data-api/v3/cryptocurrency/listing?start=${start}&limit=5000&sortBy=market_cap&sortType=desc&convert=USD&cryptoType=all&tagType=all&audited=false`);
    const list = (l.data && l.data.cryptoCurrencyList) || [];
    for (const c of list) {
      const q = (c.quotes || []).find((x) => x.name === 'USD') || (c.quotes || [])[0] || {};
      const o = byId.get(c.id) || { id: c.id, slug: c.slug, name: c.name, sym: String(c.symbol || '').toUpperCase() };
      if (start === 1 && !out.debug.listing) out.debug.listing = Object.keys(c);
      const pl = c.platform || {}; if (!o.addr && (pl.token_address || pl.tokenAddress)) { o.addr = pl.token_address || pl.tokenAddress; o.chain = pl.slug || pl.name || null; }
      Object.assign(o, { rank: n(c.cmcRank) ?? o.rank, mcap: n(q.marketCap) || n(q.selfReportedMarketCap), fdv: n(q.fullyDilluttedMarketCap) ?? n(q.fullyDilutedMarketCap),
        circ: n(c.circulatingSupply) || n(c.selfReportedCirculatingSupply), total: n(c.totalSupply), max: n(c.maxSupply), vol: n(q.volume24h), added: c.dateAdded || null, pairs: n(c.marketPairCount) });
      byId.set(c.id, o);
    }
    console.log('listing', start, list.length);
    if (list.length < 5000) break;
  } catch (e) { out.errors.push('listing ' + start + ': ' + e.message); break; }
}


/* diagnóstico: o que a página de um token do CMC traz de social */
out.debug.probe = {};
for (const [k, u] of [['detail', 'https://api.coinmarketcap.com/data-api/v3/cryptocurrency/detail?id=42642'],
  ['gv1', 'https://api.coinmarketcap.com/gravity/v4/gravity/vote/query-vote?cryptoId=42642&type=1'],
  ['gv2', 'https://api.coinmarketcap.com/gravity/v3/gravity/vote/query-vote?cryptoId=42642'],
  ['vs', 'https://api.coinmarketcap.com/data-api/v3/cryptocurrency/vote-stat?cryptoId=42642'],
  ['community', 'https://api.coinmarketcap.com/content/v3/news?coins=42642&page=1&size=3']]) {
  try { const r = await fetch(u, { headers: H }); const t = await r.text(); let body = t.slice(0, 1500); if (k === 'detail') { try { const j = JSON.parse(t).data; body = JSON.stringify({ keys: Object.keys(j), statistics: j.statistics, watch: j.watchCount, wr: j.watchListRanking, holders: j.holders, sentiment: j.sentiment || j.vote || null, social: j.urls }); } catch (e) {} } out.debug.probe[k] = { st: r.status, body }; }
  catch (e) { out.debug.probe[k] = { err: e.message }; }
}

for (const o of byId.values()) {
  if (!o.sym) continue;
  (out.coins[o.sym] = out.coins[o.sym] || []).push([o.id, o.slug, o.name, o.rank ?? null, o.first ?? null, o.chain ?? null, o.addr ?? null, o.mcap ?? null, o.fdv ?? null, o.circ ?? null, o.total ?? null, o.max ?? null, o.vol ?? null, o.added ?? null, o.pairs ?? null]);
}
for (const k of Object.keys(out.coins)) out.coins[k].sort((a, b) => (a[3] || 1e9) - (b[3] || 1e9));

if (!Object.keys(out.coins).length && prev && prev.coins) { prev.errors = out.errors; writeFileSync('out/cmc.json', JSON.stringify(prev)); console.log('CMC falhou; mantive o anterior', out.errors); process.exit(0); }
writeFileSync('out/cmc.json', JSON.stringify(out));
console.log('cmc.json:', Object.keys(out.coins).length, 'símbolos', out.errors);
