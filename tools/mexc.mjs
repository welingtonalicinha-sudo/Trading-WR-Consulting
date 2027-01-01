// Busca os dados públicos da MEXC e grava out/mexc.json.
// Roda no GitHub Actions, porque a MEXC não deixa páginas de outros sites lerem a API dela.
// Só dados públicos de mercado: não usa login nem chave de API.
import { mkdirSync, writeFileSync } from 'node:fs';

const get = async (url) => {
  const r = await fetch(url, { headers: { 'user-agent': 'painel-trading' } });
  if (!r.ok) throw new Error(url + ' HTTP ' + r.status);
  return r.json();
};
const n = (v) => { const x = parseFloat(v); return Number.isFinite(x) ? x : null; };
const out = { at: Date.now(), spot: {}, perp: {}, errors: [] };

try {
  const all = await get('https://api.mexc.com/api/v3/ticker/24hr');
  for (const t of all) {
    if (!/USDT$/.test(t.symbol)) continue;
    out.spot[t.symbol.replace(/USDT$/, '')] = { p: n(t.lastPrice), o: n(t.openPrice), v: n(t.quoteVolume), b: n(t.bidPrice), a: n(t.askPrice), h: n(t.highPrice), l: n(t.lowPrice) };
  }
} catch (e) { out.errors.push('spot: ' + e.message); }

try {
  const [tk, det] = await Promise.all([
    get('https://contract.mexc.com/api/v1/contract/ticker'),
    get('https://contract.mexc.com/api/v1/contract/detail').catch(() => ({ data: [] }))]);
  const size = new Map((det.data || []).map((d) => [d.symbol, n(d.contractSize)]));
  for (const t of tk.data || []) {
    if (!/_USDT$/.test(t.symbol)) continue;
    const mark = n(t.fairPrice) ?? n(t.lastPrice), s = size.get(t.symbol) ?? 1;
    out.perp[t.symbol.replace(/_USDT$/, '')] = { p: n(t.lastPrice), chg: n(t.riseFallRate), v: n(t.amount24),
      oi: n(t.holdVol) != null && mark ? n(t.holdVol) * s * mark : null, f: n(t.fundingRate), b: n(t.bid1), a: n(t.ask1), h: n(t.high24Price), l: n(t.lower24Price), hrs: null, next: null };
  }
  // intervalo e próxima cobrança só para quem tem funding alto (radar)
  const hot = Object.entries(out.perp).filter(([, x]) => x.f != null && Math.abs(x.f) >= 0.003).slice(0, 60);
  for (const [b, x] of hot) {
    try { const j = await get(`https://contract.mexc.com/api/v1/contract/funding_rate/${b}_USDT`); x.hrs = n(j.data && j.data.collectCycle); x.next = n(j.data && j.data.nextSettleTime); }
    catch (e) { /* segue sem o intervalo */ }
  }
} catch (e) { out.errors.push('perp: ' + e.message); }

mkdirSync('out', { recursive: true });
writeFileSync('out/mexc.json', JSON.stringify(out));
console.log('spot', Object.keys(out.spot).length, 'perp', Object.keys(out.perp).length, 'erros', out.errors);
if (!Object.keys(out.spot).length && !Object.keys(out.perp).length) process.exit(1);
