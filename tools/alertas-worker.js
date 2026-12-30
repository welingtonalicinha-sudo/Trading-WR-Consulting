// Servidor de alertas do Painel de trading (Cloudflare Workers, plano grátis).
// Precisa de: um KV ligado com o nome ALERTAS, um segredo chamado CHAVE e um gatilho Cron "* * * * *" (a cada minuto).
// Guarda só a lista de alertas que o painel manda (token, preço do alerta, texto) e o tópico do ntfy.
const CORS = {'Access-Control-Allow-Origin':'*', 'Access-Control-Allow-Methods':'GET,POST,OPTIONS', 'Access-Control-Allow-Headers':'content-type,x-key', 'Access-Control-Max-Age':'86400'};
const J = (o, s = 200) => new Response(JSON.stringify(o), {status:s, headers:{...CORS, 'content-type':'application/json'}});
const n = v => { const x = parseFloat(v); return isFinite(x) ? x : null; };
async function get(u) { const r = await fetch(u, {headers:{'user-agent':'alertas-painel'}, cf:{cacheTtl:0}}); if (!r.ok) throw new Error(r.status); return r.json(); }
async function preco(b) {
  const tries = [
    async () => n((await get(`https://contract.mexc.com/api/v1/contract/ticker?symbol=${b}_USDT`)).data?.lastPrice),
    async () => n((await get(`https://api.gateio.ws/api/v4/futures/usdt/tickers?contract=${b}_USDT`))[0]?.last),
    async () => n((await get(`https://api.bitget.com/api/v2/mix/market/ticker?symbol=${b}USDT&productType=USDT-FUTURES`)).data?.[0]?.lastPr),
    async () => n((await get(`https://www.okx.com/api/v5/market/ticker?instId=${b}-USDT-SWAP`)).data?.[0]?.last),
    async () => n((await get(`https://api.bybit.com/v5/market/tickers?category=linear&symbol=${b}USDT`)).result?.list?.[0]?.lastPrice),
    async () => n((await get(`https://fapi.binance.com/fapi/v1/ticker/price?symbol=${b}USDT`)).price),
    async () => n((await get(`https://api.mexc.com/api/v3/ticker/price?symbol=${b}USDT`)).price),
  ];
  for (const f of tries) { try { const v = await f(); if (v > 0) return v; } catch (e) {} }
  return null;
}
const fmt = v => v >= 100 ? v.toFixed(2) : v >= 1 ? v.toFixed(4) : v.toPrecision(4);
export default {
  async fetch(req, env) {
    if (req.method === 'OPTIONS') return new Response(null, {headers:CORS});
    const u = new URL(req.url);
    if (u.pathname !== '/alerts') return J({ok:true, app:'alertas-painel', chave:!!env.CHAVE, kv:!!env.ALERTAS});
    if (!env.CHAVE || !env.ALERTAS) return J({erro:'falta a variável CHAVE ou o KV ALERTAS'}, 500);
    if (req.headers.get('x-key') !== env.CHAVE) return J({erro:'chave'}, 401);
    if (req.method === 'GET') return J(JSON.parse(await env.ALERTAS.get('dados') || '{"alerts":[]}'));
    if (req.method !== 'POST') return J({erro:'método'}, 405);
    let b; try { b = await req.json(); } catch (e) { return J({erro:'json'}, 400); }
    const alerts = (Array.isArray(b.alerts) ? b.alerts : []).slice(0, 100).map(a => ({id:String(a.id || '').slice(0, 40), sym:String(a.sym || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20),
      dir:a.dir === 'up' ? 'up' : 'dn', thr:n(a.thr), txt:String(a.txt || '').slice(0, 160), at:n(a.at), on:!!a.on, hit:a.hit && n(a.hit.t) ? {t:n(a.hit.t), px:n(a.hit.px)} : null})).filter(a => a.id && a.sym && a.thr > 0);
    const old = JSON.parse(await env.ALERTAS.get('dados') || '{"alerts":[]}');
    // se o alerta já disparou aqui e o painel ainda não sabia (não foi reativado depois), mantém disparado
    alerts.forEach(a => { const o = (old.alerts || []).find(x => x.id === a.id); if (a.on && o && !o.on && o.hit && !(a.at > o.hit.t)) { a.on = false; a.hit = o.hit; } });
    const topic = String(b.topic || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64);
    await env.ALERTAS.put('dados', JSON.stringify({alerts, topic, at:Date.now()}));
    return J({ok:true, n:alerts.length, ativos:alerts.filter(a => a.on).length});
  },
  async scheduled(ev, env, ctx) {
    if (!env.ALERTAS) return;
    const d = JSON.parse(await env.ALERTAS.get('dados') || 'null'); if (!d || !Array.isArray(d.alerts)) return;
    const act = d.alerts.filter(a => a.on); if (!act.length) return;
    const px = {}; let mudou = false;
    for (const s of [...new Set(act.map(a => a.sym))].slice(0, 12)) px[s] = await preco(s);
    for (const a of act) {
      const p = px[a.sym]; if (!(p > 0)) continue;
      if (a.dir === 'up' ? p >= a.thr : p <= a.thr) {
        a.on = false; a.hit = {t:Date.now(), px:p}; mudou = true;
        if (d.topic) await fetch(`https://ntfy.sh/${d.topic}?title=${encodeURIComponent('Alerta ' + a.sym)}&priority=high&tags=bell`, {method:'POST', body:`${a.txt}. Agora ${fmt(p)}.`}).catch(() => {});
      }
    }
    if (mudou) await env.ALERTAS.put('dados', JSON.stringify(d));
  }
};
