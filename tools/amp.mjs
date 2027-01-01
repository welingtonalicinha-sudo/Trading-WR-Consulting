// Calcula a amplitude de negociação (máxima x mínima) de 7 e 30 dias de todos os pares USDT
// de OKX, Bitget, Gate e MEXC (e da Binance e Bybit, quando respondem daqui) e grava out/amp.json.
// Só dados públicos de mercado, sem chave nem login. Refaz no máximo a cada 3 horas.
import { mkdirSync, writeFileSync } from 'node:fs';
const RAW = 'https://raw.githubusercontent.com/' + (process.env.GITHUB_REPOSITORY || 'welingtonalicinha-sudo/Trading-WR-Consulting') + '/data/amp.json';
const H = { 'user-agent': 'Mozilla/5.0 (painel-trading)', accept: 'application/json' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const get = async (u, tries = 2) => {
  for (let i = 0; ; i++) {
    const r = await fetch(u, { headers: H, signal: AbortSignal.timeout(15000) }).catch((e) => ({ ok: false, status: e.message }));
    if (r.ok) return r.json();
    if (i + 1 >= tries || (r.status !== 429 && r.status !== 418 && !(r.status >= 500))) throw new Error('HTTP ' + r.status);
    await sleep(1500 * (i + 1));
  }
};
const n = (v) => { const x = parseFloat(v); return Number.isFinite(x) ? x : null; };
const r4 = (x) => (x == null || !Number.isFinite(x) ? null : Math.round(x * 1e4) / 1e4);
const MINV = 100e3, TOP = 350, START = Date.now();
mkdirSync('out', { recursive: true });
let prev = null;
try { const r = await fetch(RAW + '?t=' + Date.now()); if (r.ok) prev = await r.json(); } catch (e) {}
if (prev && prev.v === 1 && Date.now() - prev.at < 3 * 3600e3) { writeFileSync('out/amp.json', JSON.stringify(prev)); console.log('amp.json reaproveitado'); process.exit(0); }
const SKIP = /(\d+[LS]|UP|DOWN|BULL|BEAR)$/;
const stats = (k) => { // k: [{h,l}] do mais antigo ao mais novo; o último é o dia de hoje, ainda aberto
  k = k.filter((x) => x.h > 0 && x.l > 0);
  const f = (d) => { const s = k.slice(-d); if (s.length < Math.min(d, 3)) return [null, null]; const hi = Math.max(...s.map((x) => x.h)), lo = Math.min(...s.map((x) => x.l)); return [hi / lo - 1, s.reduce((a, x) => a + (x.h / x.l - 1), 0) / s.length]; };
  const [r7, d7] = f(7), [r30, d30] = f(30); return { r7, d7, r30, d30, days: k.length };
};
// cada corretora: tickers() -> [{s, id, v, h, l}], kl(id) -> [{h,l}], gap entre chamadas e quantas ao mesmo tempo
const EX = {
  OKX: { conc: 2, gap: 120,
    spot: { t: async () => (await get('https://www.okx.com/api/v5/market/tickers?instType=SPOT')).data.filter((x) => /-USDT$/.test(x.instId)).map((x) => ({ s: x.instId.replace(/-USDT$/, ''), id: x.instId, v: n(x.volCcy24h), h: n(x.high24h), l: n(x.low24h) })) },
    perp: { t: async () => (await get('https://www.okx.com/api/v5/market/tickers?instType=SWAP')).data.filter((x) => /-USDT-SWAP$/.test(x.instId)).map((x) => ({ s: x.instId.replace(/-USDT-SWAP$/, ''), id: x.instId, v: n(x.volCcy24h) * n(x.last), h: n(x.high24h), l: n(x.low24h) })) },
    kl: async (id) => ((await get(`https://www.okx.com/api/v5/market/candles?instId=${id}&bar=1Dutc&limit=31`)).data || []).map((r) => ({ t: +r[0], h: n(r[2]), l: n(r[3]) })) },
  Bitget: { conc: 3, gap: 80,
    spot: { t: async () => (await get('https://api.bitget.com/api/v2/spot/market/tickers')).data.filter((x) => /USDT$/.test(x.symbol)).map((x) => ({ s: x.symbol.replace(/USDT$/, ''), id: x.symbol, v: n(x.quoteVolume) ?? n(x.usdtVolume), h: n(x.high24h), l: n(x.low24h) })),
      kl: async (id) => ((await get(`https://api.bitget.com/api/v2/spot/market/candles?symbol=${id}&granularity=1day&limit=31`)).data || []).map((r) => ({ t: +r[0], h: n(r[2]), l: n(r[3]) })) },
    perp: { t: async () => (await get('https://api.bitget.com/api/v2/mix/market/tickers?productType=USDT-FUTURES')).data.filter((x) => /USDT$/.test(x.symbol)).map((x) => ({ s: x.symbol.replace(/USDT$/, ''), id: x.symbol, v: n(x.quoteVolume) ?? n(x.usdtVolume), h: n(x.high24h), l: n(x.low24h) })),
      kl: async (id) => ((await get(`https://api.bitget.com/api/v2/mix/market/candles?symbol=${id}&productType=USDT-FUTURES&granularity=1D&limit=31`)).data || []).map((r) => ({ t: +r[0], h: n(r[2]), l: n(r[3]) })) } },
  Gate: { conc: 4, gap: 60,
    spot: { t: async () => (await get('https://api.gateio.ws/api/v4/spot/tickers')).filter((x) => /_USDT$/.test(x.currency_pair)).map((x) => ({ s: x.currency_pair.replace(/_USDT$/, ''), id: x.currency_pair, v: n(x.quote_volume), h: n(x.high_24h), l: n(x.low_24h) })),
      kl: async (id) => (await get(`https://api.gateio.ws/api/v4/spot/candlesticks?currency_pair=${id}&interval=1d&limit=31`)).map((r) => ({ t: +r[0] * 1000, h: n(r[3]), l: n(r[4]) })) },
    perp: { t: async () => (await get('https://api.gateio.ws/api/v4/futures/usdt/tickers')).filter((x) => /_USDT$/.test(x.contract)).map((x) => ({ s: x.contract.replace(/_USDT$/, ''), id: x.contract, v: n(x.volume_24h_quote), h: n(x.high_24h), l: n(x.low_24h) })),
      kl: async (id) => (await get(`https://api.gateio.ws/api/v4/futures/usdt/candlesticks?contract=${id}&interval=1d&limit=31`)).map((r) => ({ t: +r.t * 1000, h: n(r.h), l: n(r.l) })) } },
  MEXC: { conc: 3, gap: 120,
    spot: { t: async () => (await get('https://api.mexc.com/api/v3/ticker/24hr')).filter((x) => /USDT$/.test(x.symbol)).map((x) => ({ s: x.symbol.replace(/USDT$/, ''), id: x.symbol, v: n(x.quoteVolume), h: n(x.highPrice), l: n(x.lowPrice) })),
      kl: async (id) => (await get(`https://api.mexc.com/api/v3/klines?symbol=${id}&interval=1d&limit=31`)).map((r) => ({ t: +r[0], h: n(r[2]), l: n(r[3]) })) },
    perp: { t: async () => (await get('https://contract.mexc.com/api/v1/contract/ticker')).data.filter((x) => /_USDT$/.test(x.symbol)).map((x) => ({ s: x.symbol.replace(/_USDT$/, ''), id: x.symbol, v: n(x.amount24), h: n(x.high24Price), l: n(x.lower24Price) })),
      kl: async (id) => { const e = Math.floor(Date.now() / 1000), u = `https://contract.mexc.com/api/v1/contract/kline/${id}?interval=Day1&start=${e - 31 * 86400}&end=${e}`; let d = (await get(u)).data || {}; if (!(d.time || []).length) { await sleep(2000); d = (await get(u)).data || {}; } return (d.time || []).map((t, i) => ({ t: t * 1000, h: n(d.high[i]), l: n(d.low[i]) })); } } },
  Binance: { conc: 4, gap: 50,
    spot: { t: async () => (await get('https://api.binance.com/api/v3/ticker/24hr', 1)).filter((x) => /USDT$/.test(x.symbol) && n(x.count) > 0).map((x) => ({ s: x.symbol.replace(/USDT$/, ''), id: x.symbol, v: n(x.quoteVolume), h: n(x.highPrice), l: n(x.lowPrice) })),
      kl: async (id) => (await get(`https://api.binance.com/api/v3/klines?symbol=${id}&interval=1d&limit=31`)).map((r) => ({ t: +r[0], h: n(r[2]), l: n(r[3]) })) },
    perp: { t: async () => (await get('https://fapi.binance.com/fapi/v1/ticker/24hr', 1)).filter((x) => /USDT$/.test(x.symbol)).map((x) => ({ s: x.symbol.replace(/USDT$/, ''), id: x.symbol, v: n(x.quoteVolume), h: n(x.highPrice), l: n(x.lowPrice) })),
      kl: async (id) => (await get(`https://fapi.binance.com/fapi/v1/klines?symbol=${id}&interval=1d&limit=31`)).map((r) => ({ t: +r[0], h: n(r[2]), l: n(r[3]) })) } },
  Bybit: { conc: 3, gap: 80,
    spot: { t: async () => (await get('https://api.bybit.com/v5/market/tickers?category=spot', 1)).result.list.filter((x) => /USDT$/.test(x.symbol)).map((x) => ({ s: x.symbol.replace(/USDT$/, ''), id: x.symbol, v: n(x.turnover24h), h: n(x.highPrice24h), l: n(x.lowPrice24h) })),
      kl: async (id) => ((await get(`https://api.bybit.com/v5/market/kline?category=spot&symbol=${id}&interval=D&limit=31`)).result.list || []).map((r) => ({ t: +r[0], h: n(r[2]), l: n(r[3]) })) },
    perp: { t: async () => (await get('https://api.bybit.com/v5/market/tickers?category=linear', 1)).result.list.filter((x) => /USDT$/.test(x.symbol)).map((x) => ({ s: x.symbol.replace(/USDT$/, ''), id: x.symbol, v: n(x.turnover24h), h: n(x.highPrice24h), l: n(x.lowPrice24h) })),
      kl: async (id) => ((await get(`https://api.bybit.com/v5/market/kline?category=linear&symbol=${id}&interval=D&limit=31`)).result.list || []).map((r) => ({ t: +r[0], h: n(r[2]), l: n(r[3]) })) } },
};
const out = { v: 1, at: Date.now(), fields: ['r24h', 'faixa7d', 'media7d', 'faixa30d', 'media30d', 'vol24h', 'dias'], ex: {}, errors: [] };
async function runEx(name, E) {
  out.ex[name] = {};
  for (const m of ['spot', 'perp']) {
    const M = E[m]; let list;
    try { list = await M.t(); } catch (e) { out.errors.push(`${name} ${m}: ${e.message}`); continue; }
    list = list.filter((x) => x.v >= MINV && x.s && !SKIP.test(x.s)).sort((a, z) => z.v - a.v).slice(0, TOP);
    const res = {}, kl = M.kl || E.kl; let i = 0, fails = 0;
    const worker = async () => {
      while (i < list.length && Date.now() - START < 6 * 60e3) {
        const x = list[i++];
        try { const k = (await kl(x.id)).sort((a, z) => a.t - z.t); const S = stats(k); res[x.s] = [r4(x.h && x.l ? x.h / x.l - 1 : null), r4(S.r7), r4(S.d7), r4(S.r30), r4(S.d30), Math.round(x.v), S.days]; }
        catch (e) { fails++; res[x.s] = [r4(x.h && x.l ? x.h / x.l - 1 : null), null, null, null, null, Math.round(x.v), 0]; }
        await sleep(E.gap);
      }
    };
    await Promise.all(Array.from({ length: E.conc }, worker));
    out.ex[name][m] = res;
    console.log(name, m, Object.keys(res).length, 'pares', fails, 'falhas');
    if (fails > list.length / 2) out.errors.push(`${name} ${m}: ${fails} de ${list.length} gráficos falharam`);
  }
}
await Promise.all(Object.entries(EX).map(([k, E]) => runEx(k, E)));
const tot = Object.values(out.ex).reduce((a, e) => a + Object.values(e).reduce((b, m) => b + Object.keys(m).length, 0), 0);
if (!tot && prev) { prev.errors = out.errors; writeFileSync('out/amp.json', JSON.stringify(prev)); process.exit(0); }
writeFileSync('out/amp.json', JSON.stringify(out));
console.log('amp.json', tot, 'pares em', Math.round((Date.now() - START) / 1000), 's', out.errors);
