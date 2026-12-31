// Busca o TVL público do DefiLlama (protocolos e redes) e grava out/llama.json, indexado pelo id do CoinGecko.
// Só dados públicos, sem chave. Refaz no máximo a cada 6 horas; no resto do tempo reaproveita o arquivo anterior.
import { mkdirSync, writeFileSync } from 'node:fs';
const RAW = 'https://raw.githubusercontent.com/' + (process.env.GITHUB_REPOSITORY || 'welingtonalicinha-sudo/Trading-WR-Consulting') + '/data/llama.json';
const H = { 'user-agent': 'Mozilla/5.0 (painel-trading)', accept: 'application/json' };
const get = async (u) => { const r = await fetch(u, { headers: H }); if (!r.ok) throw new Error(u + ' HTTP ' + r.status); return r.json(); };
const n = (v) => { const x = parseFloat(v); return Number.isFinite(x) ? x : null; };
mkdirSync('out', { recursive: true });
let prev = null;
try { const r = await fetch(RAW + '?t=' + Date.now()); if (r.ok) prev = await r.json(); } catch (e) {}
if (prev && prev.v === 1 && Date.now() - prev.at < 6 * 3600e3) { writeFileSync('out/llama.json', JSON.stringify(prev)); console.log('llama.json reaproveitado'); process.exit(0); }
const out = { v: 1, at: Date.now(), src: 'DefiLlama', fields: { p: ['nome', 'slug', 'tvl', 'var1d', 'var7d', 'categoria', 'redes'], c: ['nome', 'tvl'] }, p: {}, c: {}, errors: [] };
try {
  const P = await get('https://api.llama.fi/protocols');
  for (const x of P) {
    const g = x.gecko_id; if (!g || !(n(x.tvl) > 0)) continue;
    const row = [x.name, x.slug, Math.round(n(x.tvl)), n(x.change_1d), n(x.change_7d), x.category || '', (x.chains || []).slice(0, 6).join(', ')];
    if (!out.p[g] || out.p[g][2] < row[2]) out.p[g] = row;
  }
} catch (e) { out.errors.push('protocols: ' + e.message); }
try {
  const C = await get('https://api.llama.fi/v2/chains');
  for (const x of C) { const g = x.gecko_id; if (!g || !(n(x.tvl) > 0)) continue; out.c[g] = [x.name, Math.round(n(x.tvl))]; }
} catch (e) { out.errors.push('chains: ' + e.message); }
if (!Object.keys(out.p).length && !Object.keys(out.c).length && prev) { prev.errors = out.errors; writeFileSync('out/llama.json', JSON.stringify(prev)); process.exit(0); }
writeFileSync('out/llama.json', JSON.stringify(out));
console.log('llama.json', Object.keys(out.p).length, 'protocolos,', Object.keys(out.c).length, 'redes', out.errors);
