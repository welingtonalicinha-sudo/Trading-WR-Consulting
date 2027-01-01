/* Painel de trading - dados públicos de mercado. Não usa login, não envia ordens. */
window.onerror = function (m, s, l) {
  var e = document.getElementById('status');
  if (e) e.innerHTML = '<span class="err">Erro na página: ' + String(m).replace(/[<>&]/g, '') + ' (linha ' + l + '). Me mande um print desta mensagem.</span>';
};
{
const TABS = ['resumo','aval','mercado','volume','favs','spot','perp','funding','social','result','notas'];
const TFS = ['5m','15m','1h','2h','4h','1d','1w','1M'];
const EMAS = [{p:9,c:'#f0b90b'},{p:21,c:'#58a6ff'},{p:50,c:'#d2a8ff'},{p:200,c:'#ff7b72'}];
const EXS = ['Binance','OKX','Bybit','Bitget','Gate','MEXC'];
const st = {sym:'BTC', tf:'1h', ex:'Binance', tab:'resumo', emaOn:{9:true,21:true,50:true,200:false}};
try { Object.assign(st, JSON.parse(localStorage.getItem('painel3') || '{}')); } catch (e) {}
const save = () => { try { localStorage.setItem('painel3', JSON.stringify({sym:st.sym, tf:st.tf, ex:st.ex, tab:st.tab, emaOn:st.emaOn, wyk:st.wyk, wykN:st.wykN, wykMode:st.wykMode, inds:st.inds, mdl:st.mdl, msL:st.msL, dvP:st.dvP, avA:st.avA, avT:st.avT, fibN:st.fibN})); } catch (e) {} };
const D = {rows:{}, candles:[], extras:{}, fhist:[], social:null};

const $ = id => document.getElementById(id);
const num = v => { const n = parseFloat(v); return isFinite(n) ? n : null; };
const sum = a => a.reduce((x, y) => x + (y || 0), 0);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const br = s => String(s).replace('.', ',');
const usd = v => v == null ? '—' : br(v >= 1e12 ? '$' + (v/1e12).toFixed(2) + ' tri' : v >= 1e9 ? '$' + (v/1e9).toFixed(2) + ' bi' : v >= 1e6 ? '$' + (v/1e6).toFixed(2) + ' mi' : v >= 1e3 ? '$' + (v/1e3).toFixed(1) + ' mil' : '$' + v.toFixed(0));
const px = v => v == null ? '—' : v >= 100 ? v.toFixed(2) : v >= 1 ? v.toFixed(4) : v.toPrecision(4);
const pct = (v, d = 2) => v == null ? '—' : br((v > 0 ? '+' : '') + (v*100).toFixed(d) + '%');
const cls = v => v == null ? 'dim' : v > 0 ? 'pos' : v < 0 ? 'neg' : '';
const chgOf = (last, open) => last && open ? (last - open) / open : null;
const spreadOf = (b, a) => b && a ? (a - b) / ((a + b) / 2) : null;
const H = 3600e3;
const nextAligned = hrs => Math.ceil(Date.now() / (hrs*H)) * hrs*H;
const kpi = (label, value, sub, c) => `<div class="kpi"><span>${label}</span><b class="${c || ''}">${value}</b>${sub ? `<small>${sub}</small>` : ''}</div>`;

/* ---------- busca ---------- */
async function getJSON(url, ms = 10000) {
  const ac = new AbortController(); const t = setTimeout(() => ac.abort(), ms);
  let r;
  try { r = await fetch(url, {signal: ac.signal}); }
  catch (e) { const x = new Error(e.name === 'AbortError' ? 'sem resposta' : 'sem acesso'); x.kind = e.name === 'AbortError' ? 'timeout' : 'blocked'; throw x; }
  finally { clearTimeout(t); }
  if (!r.ok) { const x = new Error('HTTP ' + r.status); x.kind = r.status >= 400 && r.status < 500 ? 'missing' : 'server'; throw x; }
  return await r.json();
}
const miss = () => Object.assign(new Error('sem par'), {kind:'missing'});
const anyOf = async urls => { let err; for (const u of urls) { try { return await getJSON(u); } catch (e) { err = e; } } throw err; };
const WHY = {missing:'não listado', blocked:'sem acesso', timeout:'sem resposta', server:'erro na corretora'};

/* ---------- MEXC pelo robô do GitHub (a MEXC bloqueia leitura direta pelo navegador) ---------- */
const RELAY_URL = 'https://raw.githubusercontent.com/welingtonalicinha-sudo/Trading-WR-Consulting/data/mexc.json';
let relay = null, relayAt = 0;
async function mexcRelay() {
  if (relay && Date.now() - relayAt < 60e3) return relay;
  relay = await getJSON(RELAY_URL + '?t=' + Math.floor(Date.now()/60e3), 15000); relayAt = Date.now(); return relay;
}
const ageMin = at => Math.max(0, Math.round((Date.now() - at)/60e3));
async function viaRelay(direct, fromRelay) {
  try { return await direct(); }
  catch (e) {
    if (e.kind !== 'blocked' && e.kind !== 'timeout') throw e;
    let j; try { j = await mexcRelay(); } catch (e2) { throw e; }
    const r = fromRelay(j); if (!r) throw miss(); r.age = ageMin(j.at); return r;
  }
}

/* ---------- dados 24h por corretora ---------- */
let binFundInfo = null;
const ADP = {
  Binance: {
    async spot(b) { const j = await getJSON(`https://api.binance.com/api/v3/ticker/24hr?symbol=${b}USDT`);
      return {price:num(j.lastPrice), vol:num(j.quoteVolume), chg:chgOf(num(j.lastPrice), num(j.openPrice)), bid:num(j.bidPrice), ask:num(j.askPrice)}; },
    async perp(b) {
      const s = b + 'USDT';
      const [t, p, o, k] = await Promise.all([
        getJSON(`https://fapi.binance.com/fapi/v1/ticker/24hr?symbol=${s}`),
        getJSON(`https://fapi.binance.com/fapi/v1/premiumIndex?symbol=${s}`),
        getJSON(`https://fapi.binance.com/fapi/v1/openInterest?symbol=${s}`),
        getJSON(`https://fapi.binance.com/fapi/v1/ticker/bookTicker?symbol=${s}`).catch(() => ({}))]);
      if (!binFundInfo) binFundInfo = await getJSON('https://fapi.binance.com/fapi/v1/fundingInfo').catch(() => []);
      const fi = binFundInfo.find(x => x.symbol === s), mark = num(p.markPrice);
      return {price:num(t.lastPrice), vol:num(t.quoteVolume), chg:chgOf(num(t.lastPrice), num(t.openPrice)), oi:num(o.openInterest) * mark,
        funding:num(p.lastFundingRate), hrs:fi ? num(fi.fundingIntervalHours) : 8, next:num(p.nextFundingTime), bid:num(k.bidPrice), ask:num(k.askPrice), mark};
    }
  },
  OKX: {
    async spot(b) { const j = await getJSON(`https://www.okx.com/api/v5/market/ticker?instId=${b}-USDT`); const d = j.data && j.data[0]; if (!d) throw miss();
      return {price:num(d.last), vol:num(d.volCcy24h), chg:chgOf(num(d.last), num(d.open24h)), bid:num(d.bidPx), ask:num(d.askPx)}; },
    async perp(b) {
      const id = `${b}-USDT-SWAP`;
      const [t, o, f] = await Promise.all([
        getJSON(`https://www.okx.com/api/v5/market/ticker?instId=${id}`),
        getJSON(`https://www.okx.com/api/v5/public/open-interest?instType=SWAP&instId=${id}`),
        getJSON(`https://www.okx.com/api/v5/public/funding-rate?instId=${id}`)]);
      const d = t.data && t.data[0]; if (!d) throw miss();
      const last = num(d.last), oo = o.data && o.data[0], ff = (f.data && f.data[0]) || {};
      const ft = num(ff.fundingTime), nt = num(ff.nextFundingTime);
      return {price:last, vol:num(d.volCcy24h) * last, chg:chgOf(last, num(d.open24h)), oi:oo ? (num(oo.oiUsd) ?? num(oo.oiCcy) * last) : null,
        funding:num(ff.fundingRate), hrs:ft && nt && nt > ft ? Math.round((nt - ft) / H) : 8, next:ft, bid:num(d.bidPx), ask:num(d.askPx)};
    }
  },
  Bybit: {
    async spot(b) { const j = await getJSON(`https://api.bybit.com/v5/market/tickers?category=spot&symbol=${b}USDT`); const d = j.result && j.result.list && j.result.list[0]; if (!d) throw miss();
      return {price:num(d.lastPrice), vol:num(d.turnover24h), chg:num(d.price24hPcnt), bid:num(d.bid1Price), ask:num(d.ask1Price)}; },
    async perp(b) {
      const [j, ins] = await Promise.all([
        getJSON(`https://api.bybit.com/v5/market/tickers?category=linear&symbol=${b}USDT`),
        getJSON(`https://api.bybit.com/v5/market/instruments-info?category=linear&symbol=${b}USDT`).catch(() => null)]);
      const d = j.result && j.result.list && j.result.list[0]; if (!d) throw miss();
      const i = ins && ins.result && ins.result.list && ins.result.list[0];
      return {price:num(d.lastPrice), vol:num(d.turnover24h), chg:num(d.price24hPcnt), oi:num(d.openInterestValue), funding:num(d.fundingRate),
        hrs:i && num(i.fundingInterval) ? num(i.fundingInterval) / 60 : 8, next:num(d.nextFundingTime), bid:num(d.bid1Price), ask:num(d.ask1Price)};
    }
  },
  Bitget: {
    async spot(b) { const j = await getJSON(`https://api.bitget.com/api/v2/spot/market/tickers?symbol=${b}USDT`); const d = j.data && j.data[0]; if (!d) throw miss();
      return {price:num(d.lastPr), vol:num(d.quoteVolume), chg:num(d.change24h), bid:num(d.bidPr), ask:num(d.askPr)}; },
    async perp(b) {
      const [j, fr] = await Promise.all([
        getJSON(`https://api.bitget.com/api/v2/mix/market/ticker?symbol=${b}USDT&productType=USDT-FUTURES`),
        getJSON(`https://api.bitget.com/api/v2/mix/market/current-fund-rate?symbol=${b}USDT&productType=USDT-FUTURES`).catch(() => null)]);
      const d = j.data && j.data[0]; if (!d) throw miss();
      const f = (fr && fr.data && fr.data[0]) || {}, mark = num(d.markPrice) ?? num(d.lastPr), hrs = num(f.fundingRateInterval) || 8;
      return {price:num(d.lastPr), vol:num(d.usdtVolume) ?? num(d.quoteVolume), chg:num(d.change24h), oi:num(d.holdingAmount) != null ? num(d.holdingAmount) * mark : null,
        funding:num(d.fundingRate), hrs, next:num(f.nextUpdate) || nextAligned(hrs), bid:num(d.bidPr), ask:num(d.askPr)};
    }
  },
  Gate: {
    async spot(b) { const j = await getJSON(`https://api.gateio.ws/api/v4/spot/tickers?currency_pair=${b}_USDT`); const d = j[0]; if (!d) throw miss();
      return {price:num(d.last), vol:num(d.quote_volume), chg:num(d.change_percentage) != null ? num(d.change_percentage) / 100 : null, bid:num(d.highest_bid), ask:num(d.lowest_ask)}; },
    async perp(b) {
      const [t, c] = await Promise.all([
        getJSON(`https://api.gateio.ws/api/v4/futures/usdt/tickers?contract=${b}_USDT`),
        getJSON(`https://api.gateio.ws/api/v4/futures/usdt/contracts/${b}_USDT`)]);
      const d = t[0]; if (!d) throw miss();
      const mark = num(d.mark_price) ?? num(d.last), mult = num(c.quanto_multiplier) ?? 1;
      return {price:num(d.last), vol:num(d.volume_24h_quote), chg:num(d.change_percentage) != null ? num(d.change_percentage) / 100 : null,
        oi:num(d.total_size) != null ? num(d.total_size) * mult * mark : null, funding:num(d.funding_rate),
        hrs:num(c.funding_interval) ? num(c.funding_interval) / 3600 : 8, next:num(c.funding_next_apply) ? num(c.funding_next_apply) * 1000 : null, bid:num(d.highest_bid), ask:num(d.lowest_ask)};
    }
  },
  MEXC: {
    async spot(b) { return viaRelay(() => this.spotDirect(b), j => { const x = j.spot && j.spot[b]; return x && {price:x.p, vol:x.v, chg:chgOf(x.p, x.o), bid:x.b, ask:x.a}; }); },
    async perp(b) { return viaRelay(() => this.perpDirect(b), j => { const x = j.perp && j.perp[b]; return x && {price:x.p, vol:x.v, chg:x.chg, oi:x.oi, funding:x.f, hrs:x.hrs || 8, next:x.next, bid:x.b, ask:x.a}; }); },
    async spotDirect(b) { const j = await getJSON(`https://api.mexc.com/api/v3/ticker/24hr?symbol=${b}USDT`);
      return {price:num(j.lastPrice), vol:num(j.quoteVolume), chg:chgOf(num(j.lastPrice), num(j.openPrice)), bid:num(j.bidPrice), ask:num(j.askPrice)}; },
    async perpDirect(b) {
      const s = `${b}_USDT`;
      const t = await anyOf([`https://contract.mexc.com/api/v1/contract/ticker?symbol=${s}`, `https://futures.mexc.com/api/v1/contract/ticker?symbol=${s}`]);
      const d = t.data; if (!d || Array.isArray(d)) throw miss();
      const [c, f] = await Promise.all([
        anyOf([`https://contract.mexc.com/api/v1/contract/detail?symbol=${s}`, `https://futures.mexc.com/api/v1/contract/detail?symbol=${s}`]).catch(() => ({})),
        anyOf([`https://contract.mexc.com/api/v1/contract/funding_rate/${s}`, `https://futures.mexc.com/api/v1/contract/funding_rate/${s}`]).catch(() => ({}))]);
      const size = num(c.data && c.data.contractSize) ?? 1, mark = num(d.fairPrice) ?? num(d.lastPrice), fd = f.data || {};
      return {price:num(d.lastPrice), vol:num(d.amount24), chg:num(d.riseFallRate), oi:num(d.holdVol) != null ? num(d.holdVol) * size * mark : null,
        funding:num(d.fundingRate), hrs:num(fd.collectCycle) || 8, next:num(fd.nextSettleTime), bid:num(d.bid1), ask:num(d.ask1)};
    }
  }
};

/* contratos com prefixo 1000 (ex.: 1000PEPE) na Binance, Bybit e Bitget */
async function perpOf(ex, b) {
  try { return await ADP[ex].perp(b); }
  catch (e) {
    if (e.kind !== 'missing' || !['Binance','Bybit','Bitget'].includes(ex) || /^1000/.test(b)) throw e;
    let r; try { r = await ADP[ex].perp('1000' + b); } catch (e2) { throw e; }
    ['price','mark','bid','ask'].forEach(k => { if (r[k] != null) r[k] /= 1000; });
    r.alias = '1000' + b; return r;
  }
}

/* ---------- velas ---------- */
/* intervalo nativo de cada corretora; {base, agg} = montar a partir de um intervalo menor */
const A2H = {base:'1h'}, AW = {base:'1d'}, AM = {base:'1d'};
const TFMAP = {
  'Binance':{'5m':'5m','15m':'15m','1h':'1h','2h':'2h','4h':'4h','1d':'1d','1w':'1w','1M':'1M'},
  'OKX':{'5m':'5m','15m':'15m','1h':'1H','2h':'2H','4h':'4H','1d':'1Dutc','1w':'1Wutc','1M':'1Mutc'},
  'Bybit':{'5m':'5','15m':'15','1h':'60','2h':'120','4h':'240','1d':'D','1w':'W','1M':'M'},
  'Bitget|spot':{'5m':'5min','15m':'15min','1h':'1h','2h':A2H,'4h':'4h','1d':'1day','1w':'1week','1M':AM},
  'Bitget|perp':{'5m':'5m','15m':'15m','1h':'1H','2h':A2H,'4h':'4H','1d':'1D','1w':'1W','1M':AM},
  'Gate':{'5m':'5m','15m':'15m','1h':'1h','2h':A2H,'4h':'4h','1d':'1d','1w':AW,'1M':AM},
  'MEXC|spot':{'5m':'5m','15m':'15m','1h':'60m','2h':A2H,'4h':'4h','1d':'1d','1w':'1W','1M':'1M'},
  'MEXC|perp':{'5m':'Min5','15m':'Min15','1h':'Min60','2h':A2H,'4h':'Hour4','1d':'Day1','1w':'Week1','1M':'Month1'}
};
const TFSEC = {'5m':300,'15m':900,'1h':3600,'2h':7200,'4h':14400,'1d':86400,'1w':604800,'1M':2678400};
const tfFor = (ex, m, tf) => (TFMAP[ex + '|' + m] || TFMAP[ex])[tf];
/* junta velas menores em 2h, semana (segunda 00:00 UTC) ou mês do calendário */
function bucketOf(t, tf) {
  if (tf === '2h') return Math.floor(t/7200)*7200;
  const d = new Date(t*1000);
  if (tf === '1M') return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)/1000;
  if (tf === '1w') return Math.floor(t/86400)*86400 - ((d.getUTCDay() + 6) % 7)*86400;
  return t;
}
function aggregate(k, tf) {
  const out = [];
  for (const x of k) {
    const t = bucketOf(x.time, tf), y = out[out.length-1];
    if (y && y.time === t) { y.high = Math.max(y.high, x.high); y.low = Math.min(y.low, x.low); y.close = x.close; y.vol = (y.vol || 0) + (x.vol || 0); }
    else out.push({time:t, open:x.open, high:x.high, low:x.low, close:x.close, vol:x.vol});
  }
  return out;
}
const C = (t, o, h, l, c, v) => ({time:Math.floor(num(t)), open:num(o), high:num(h), low:num(l), close:num(c), vol:num(v)});
async function candles(ex, m, b, tf, limit = 500) {
  const i = tfFor(ex, m, tf);
  if (i && typeof i === 'object') {
    const k = (await candles(ex, m, b, i.base, 1000)).filter(x => x.close != null).sort((a, z) => a.time - z.time);
    return aggregate(k, tf);
  }
  if (ex === 'Binance') {
    const u = m === 'perp' ? `https://fapi.binance.com/fapi/v1/klines?symbol=${b}USDT&interval=${i}&limit=${limit}` : `https://api.binance.com/api/v3/klines?symbol=${b}USDT&interval=${i}&limit=${limit}`;
    return (await getJSON(u)).map(k => C(k[0]/1000, k[1], k[2], k[3], k[4], k[7]));
  }
  if (ex === 'OKX') {
    const j = await getJSON(`https://www.okx.com/api/v5/market/candles?instId=${b}-USDT${m === 'perp' ? '-SWAP' : ''}&bar=${i}&limit=${Math.min(limit, 300)}`);
    return (j.data || []).map(k => C(k[0]/1000, k[1], k[2], k[3], k[4], k[7] != null ? k[7] : k[6]));
  }
  if (ex === 'Bybit') {
    const j = await getJSON(`https://api.bybit.com/v5/market/kline?category=${m === 'perp' ? 'linear' : 'spot'}&symbol=${b}USDT&interval=${i}&limit=${limit}`);
    return ((j.result && j.result.list) || []).map(k => C(k[0]/1000, k[1], k[2], k[3], k[4], k[6]));
  }
  if (ex === 'Bitget') {
    const u = m === 'perp' ? `https://api.bitget.com/api/v2/mix/market/candles?symbol=${b}USDT&productType=USDT-FUTURES&granularity=${i}&limit=${limit}`
                           : `https://api.bitget.com/api/v2/spot/market/candles?symbol=${b}USDT&granularity=${i}&limit=${limit}`;
    return ((await getJSON(u)).data || []).map(k => C(k[0]/1000, k[1], k[2], k[3], k[4], k[6] != null ? k[6] : k[5]));
  }
  if (ex === 'Gate') {
    if (m === 'perp') return (await getJSON(`https://api.gateio.ws/api/v4/futures/usdt/candlesticks?contract=${b}_USDT&interval=${i}&limit=${limit}`)).map(k => C(k.t, k.o, k.h, k.l, k.c, k.sum));
    return (await getJSON(`https://api.gateio.ws/api/v4/spot/candlesticks?currency_pair=${b}_USDT&interval=${i}&limit=${limit}`)).map(k => C(k[0], k[5], k[3], k[4], k[2], k[1]));
  }
  if (ex === 'MEXC') {
    if (m === 'perp') {
      const end = Math.floor(Date.now()/1000), start = end - TFSEC[tf]*limit, q = `${b}_USDT?interval=${i}&start=${start}&end=${end}`;
      const j = await anyOf([`https://contract.mexc.com/api/v1/contract/kline/${q}`, `https://futures.mexc.com/api/v1/contract/kline/${q}`]);
      const d = j.data || {}; return (d.time || []).map((t, n) => C(t, d.open[n], d.high[n], d.low[n], d.close[n], d.amount[n]));
    }
    return (await getJSON(`https://api.mexc.com/api/v3/klines?symbol=${b}USDT&interval=${i}&limit=${limit}`)).map(k => C(k[0]/1000, k[1], k[2], k[3], k[4], k[7]));
  }
  return [];
}

/* ---------- indicadores ---------- */
function ema(v, p) { const out = []; const k = 2/(p+1); let e = null;
  v.forEach((x, i) => { if (i < p-1) { out.push(null); return; } e = e === null ? sum(v.slice(0, p))/p : x*k + e*(1-k); out.push(e); }); return out; }
function rsi(v, p = 14) { const out = [null]; let g = 0, l = 0;
  for (let i = 1; i < v.length; i++) { const d = v[i]-v[i-1], up = Math.max(d, 0), dn = Math.max(-d, 0);
    if (i <= p) { g += up; l += dn; if (i < p) { out.push(null); continue; } g /= p; l /= p; } else { g = (g*(p-1)+up)/p; l = (l*(p-1)+dn)/p; }
    out.push(l === 0 ? 100 : 100 - 100/(1+g/l)); }
  return out; }

/* ---------- gráficos ---------- */
const LW = window.LightweightCharts;
const tz = -new Date().getTimezoneOffset()*60;
const base = {autoSize:true, layout:{background:{type:'solid', color:'#0d1117'}, textColor:'#8b949e'},
  grid:{vertLines:{color:'#1c222b'}, horzLines:{color:'#1c222b'}}, rightPriceScale:{borderColor:'#2a313c', minimumWidth:72},
  timeScale:{borderColor:'#2a313c', timeVisible:true}, crosshair:{mode:0}};
let chart, fChart, cs, vs, fs;
function initCharts() {
  if (!LW) { $('chart').textContent = 'A biblioteca do gráfico não carregou. Recarregue a página.'; return; }
  chart = LW.createChart($('chart'), base);
  cs = chart.addCandlestickSeries({upColor:'#26a69a', downColor:'#ef5350', borderVisible:false, wickUpColor:'#26a69a', wickDownColor:'#ef5350'});
  vs = chart.addHistogramSeries({priceFormat:{type:'volume'}, priceScaleId:'', lastValueVisible:false, priceLineVisible:false});
  vs.priceScale().applyOptions({scaleMargins:{top:0.8, bottom:0}});
  chart.timeScale().subscribeVisibleLogicalRangeChange(r => { if (r) { panes.forEach(p => p.timeScale().setVisibleLogicalRange(r)); zoomSave(r); if (r.from < 15 && D.candles.length >= 50) loadOlder(); } });
  chart.subscribeClick(p => { if (st.mdl && st.mdl.av && st.avA === 'click' && p && p.time) { st.avT = p.time - tz; save(); drawModels(); } });
  chart.subscribeCrosshairMove(p => legend(p && p.seriesData && p.seriesData.get(cs)));
  fChart = LW.createChart($('fchart'), {...base, timeScale:{...base.timeScale, timeVisible:true}});
  fs = fChart.addHistogramSeries({priceFormat:{type:'custom', formatter:v => br((v*100).toFixed(4)) + '%'}, priceLineVisible:false});
}
const mkt = () => st.tab === 'spot' ? 'spot' : 'perp';
/* zoom confortável: abre nas últimas velas de cada tempo gráfico e lembra o zoom que você deixou em cada token e tempo */
const ZOOM_N = {'5m':150, '15m':150, '1h':150, '2h':130, '4h':120, '1d':110, '1w':80, '1M':60};
let ZM = {}; try { ZM = JSON.parse(localStorage.getItem('zoom') || '{}') || {}; } catch (e) { ZM = {}; }
let zoomQuiet = 0, zoomT = null;
const zoomKey = () => st.sym + '|' + st.tf + '|' + mkt();
function applyZoom(reset) {
  const n = D.candles.length; if (!n || !chart) return;
  if (reset) { delete ZM[zoomKey()]; try { localStorage.setItem('zoom', JSON.stringify(ZM)); } catch (e) {} }
  const z = ZM[zoomKey()], N = z && z.n >= 10 ? z.n : (ZOOM_N[st.tf] || 120), off = z && z.off != null ? z.off : 6;
  zoomQuiet = Date.now();
  try { chart.timeScale().setVisibleLogicalRange({from:Math.max(-3, n - 1 - N), to:n - 1 + off}); } catch (e) { chart.timeScale().fitContent(); }
}
function zoomSave(r) {
  if (!r || Date.now() - zoomQuiet < 800 || !D.candles.length) return;
  clearTimeout(zoomT); zoomT = setTimeout(() => {
    const last = D.candles.length - 1, off = Math.round(r.to - last), N = Math.round(last - r.from);
    if (off < -3 || off > 60 || N < 10) return;
    ZM[zoomKey()] = {n:N, off}; const ks = Object.keys(ZM); if (ks.length > 200) delete ZM[ks[0]];
    try { localStorage.setItem('zoom', JSON.stringify(ZM)); } catch (e) {}
  }, 700);
}
function legend(d) {
  let k = D.candles[D.candles.length-1];
  if (d && d.time != null) k = D.candles.find(x => x.time + tz === d.time) || {...d, time:d.time - tz};
  if (!k) { $('legend').textContent = ''; return; }
  const ch = chgOf(k.close, k.open), amp = k.low > 0 ? (k.high - k.low)/k.low : null, pos = k.high > k.low ? (k.close - k.low)/(k.high - k.low) : null;
  const dt = new Date(k.time*1000), intra = (TFSEC[st.tf] || 3600) < 86400;
  const when = dt.toLocaleDateString('pt-BR', {day:'2-digit', month:'2-digit', year:'2-digit'}) + (intra ? ' ' + dt.toLocaleTimeString('pt-BR', {hour:'2-digit', minute:'2-digit'}) : '');
  const it = (l, v, c) => `<span class="lg"><i>${l}</i> <b${c ? ' class="' + c + '"' : ''}>${v}</b></span>`;
  $('legend').innerHTML = `<div><b>${esc(st.sym)}/USDT</b> ${esc(D.chartEx || st.ex)} ${mkt() === 'perp' ? 'perpétuo' : 'spot'} · ${st.tf} · <span class="dim">${when}</span></div>` +
    `<div>${it('Abertura', px(k.open))}${it('Máxima', px(k.high))}${it('Mínima', px(k.low))}${it('Fechamento', px(k.close), cls(ch))}</div>` +
    `<div>${it('Variação', pct(ch), cls(ch))}${it('Amplitude', amp != null ? br((amp*100).toFixed(2)) + '%' : '—')}${it('Fechou em', pos != null ? br((pos*100).toFixed(0)) + '% do range' : '—')}${k.vol != null ? it('Volume', usd(k.vol)) : ''}</div>`;
}
function drawChart(keep) {
  if (!chart) return;
  const k = D.candles, c = k.map(x => x.close), t = x => x.time + tz;
  const last = c[c.length-1] || 1, dig = last >= 100 ? 2 : last >= 1 ? 4 : Math.min(8, Math.max(4, 4 - Math.floor(Math.log10(last))));
  cs.applyOptions({priceFormat:{type:'price', precision:dig, minMove:Math.pow(10, -dig)}});
  cs.setData(k.map(x => ({time:t(x), open:x.open, high:x.high, low:x.low, close:x.close})));
  drawInds(k, t);
  try { drawModels(); } catch (e) {}
  try { drawPositions(); } catch (e) {}
  if (!keep) applyZoom();
  legend();
}


/* candles mais antigos que endSec (para carregar o histórico ao dar zoom out ou arrastar para a esquerda) */
async function candlesOlder(ex, m, b, tf, endSec, n = 500) {
  const i = tfFor(ex, m, tf);
  if (i && typeof i === 'object') { const k = (await candlesOlder(ex, m, b, i.base, endSec, 1000)).filter(x => x.close != null).sort((a, z) => a.time - z.time); return aggregate(k, tf).filter(x => x.time < endSec); }
  const endMs = endSec*1000 - 1, sec = TFSEC[tf] || 3600;
  let k = [];
  if (ex === 'Binance') { const u = m === 'perp' ? `https://fapi.binance.com/fapi/v1/klines?symbol=${b}USDT&interval=${i}&endTime=${endMs}&limit=${Math.min(n, 1500)}` : `https://api.binance.com/api/v3/klines?symbol=${b}USDT&interval=${i}&endTime=${endMs}&limit=${Math.min(n, 1000)}`;
    k = (await getJSON(u)).map(r => C(r[0]/1000, r[1], r[2], r[3], r[4], r[7])); }
  else if (ex === 'OKX') { const j = await getJSON(`https://www.okx.com/api/v5/market/history-candles?instId=${b}-USDT${m === 'perp' ? '-SWAP' : ''}&bar=${i}&after=${endSec*1000}&limit=100`); k = (j.data || []).map(r => C(r[0]/1000, r[1], r[2], r[3], r[4], r[7] != null ? r[7] : r[6])); }
  else if (ex === 'Bybit') { const j = await getJSON(`https://api.bybit.com/v5/market/kline?category=${m === 'perp' ? 'linear' : 'spot'}&symbol=${b}USDT&interval=${i}&end=${endMs}&limit=${Math.min(n, 1000)}`); k = ((j.result && j.result.list) || []).map(r => C(r[0]/1000, r[1], r[2], r[3], r[4], r[6])); }
  else if (ex === 'Bitget') { const u = m === 'perp' ? `https://api.bitget.com/api/v2/mix/market/history-candles?symbol=${b}USDT&productType=USDT-FUTURES&granularity=${i}&endTime=${endMs}&limit=200` : `https://api.bitget.com/api/v2/spot/market/history-candles?symbol=${b}USDT&granularity=${i}&endTime=${endMs}&limit=200`;
    k = ((await getJSON(u)).data || []).map(r => C(r[0]/1000, r[1], r[2], r[3], r[4], r[6] != null ? r[6] : r[5])); }
  else if (ex === 'Gate') { const from = endSec - sec*Math.min(n, 900), to = endSec - 1;
    k = m === 'perp' ? (await getJSON(`https://api.gateio.ws/api/v4/futures/usdt/candlesticks?contract=${b}_USDT&interval=${i}&from=${from}&to=${to}`)).map(r => C(r.t, r.o, r.h, r.l, r.c, r.sum))
      : (await getJSON(`https://api.gateio.ws/api/v4/spot/candlesticks?currency_pair=${b}_USDT&interval=${i}&from=${from}&to=${to}`)).map(r => C(r[0], r[5], r[3], r[4], r[2], r[1])); }
  else if (ex === 'MEXC') {
    if (m === 'perp') { const start = endSec - sec*Math.min(n, 1000), q = `${b}_USDT?interval=${i}&start=${start}&end=${endSec - 1}`; const j = await anyOf([`https://contract.mexc.com/api/v1/contract/kline/${q}`, `https://futures.mexc.com/api/v1/contract/kline/${q}`]); const d = j.data || {}; k = (d.time || []).map((t, x) => C(t, d.open[x], d.high[x], d.low[x], d.close[x], d.amount[x])); }
    else k = (await getJSON(`https://api.mexc.com/api/v3/klines?symbol=${b}USDT&interval=${i}&endTime=${endMs}&limit=${Math.min(n, 1000)}`)).map(r => C(r[0]/1000, r[1], r[2], r[3], r[4], r[7]));
  }
  return k.filter(x => x.close != null && x.time < endSec);
}
let olderBusy = false;
const OLDER_END = {};
async function loadOlder() {
  const k = D.candles; if (olderBusy || !k.length || !D.chartEx) return;
  const m = mkt(), b = st.sym, tf = st.tf, ex = D.chartEx, key = [b, m, ex, tf].join('|'); if (OLDER_END[key]) return;
  const r = D.rows[ex], alias = m === 'perp' && r && r.perp && r.perp.alias, scale = alias ? 1/1000 : 1;
  olderBusy = true; $('chartNote').textContent = 'Carregando candles mais antigos…';
  try {
    let o = await candlesOlder(ex, m, alias || b, tf, k[0].time);
    if (b !== st.sym || m !== mkt() || tf !== st.tf || ex !== D.chartEx) return;
    if (scale !== 1) o = o.map(x => ({...x, open:x.open*scale, high:x.high*scale, low:x.low*scale, close:x.close*scale}));
    const first = D.candles[0].time, add = [...new Map(o.filter(x => x.time < first).map(x => [x.time, x])).values()].sort((a, z) => a.time - z.time);
    if (!add.length) { OLDER_END[key] = true; $('chartNote').textContent = candleErr || 'Esse é o começo do histórico nesta corretora.'; return; }
    const vr = chart.timeScale().getVisibleLogicalRange();
    D.candles = add.concat(D.candles); D.candlesKey = key;
    zoomQuiet = Date.now(); drawChart(true);
    if (vr) { zoomQuiet = Date.now(); chart.timeScale().setVisibleLogicalRange({from:vr.from + add.length, to:vr.to + add.length}); }
    $('chartNote').textContent = candleErr;
  } catch (e) { $('chartNote').textContent = 'Não consegui buscar candles mais antigos agora.'; setTimeout(() => { if ($('chartNote').textContent.startsWith('Não consegui buscar')) $('chartNote').textContent = candleErr; }, 4000); }
  finally { olderBusy = false; }
}

/* ---------- carregamento ---------- */
let candleErr = '', allFailed = false, loadingRows = false;
function chartOrder(m) {
  const vol = ex => { const r = D.rows[ex] || {}; const x = m === 'perp' ? r.perp : r.spot; return x ? x.vol || 0 : -1; };
  return [st.ex, ...EXS.filter(e => e !== st.ex).sort((a, z) => vol(z) - vol(a))];
}
async function loadCandles(keep) {
  const m = mkt(), b = st.sym, tf = st.tf, want = st.ex;
  let got = null, firstErr = null;
  for (const ex of chartOrder(m)) {
    const r = D.rows[ex];
    if (ex !== want && r && !r.pending && !(m === 'perp' ? r.perp : r.spot)) continue;
    const alias = m === 'perp' && r && r.perp && r.perp.alias, scale = alias ? 1/1000 : 1;
    try {
      let k = (await candles(ex, m, alias || b, tf)).filter(x => x.close != null).sort((a, z) => a.time - z.time);
      if (!k.length) throw miss();
      if (scale !== 1) k = k.map(x => ({...x, open:x.open*scale, high:x.high*scale, low:x.low*scale, close:x.close*scale}));
      got = {ex, k}; break;
    } catch (e) { if (ex === want) firstErr = e; }
  }
  if (b !== st.sym || m !== mkt() || want !== st.ex || tf !== st.tf) return;
  const lbl = `${want} ${m === 'perp' ? 'perpétuo' : 'spot'}`;
  if (got) {
    const key = [b, m, got.ex, tf].join('|');
    if (keep && D.candlesKey === key && D.candles.length && got.k.length) { const f0 = got.k[0].time; got.k = D.candles.filter(x => x.time < f0).concat(got.k); }
    D.candles = got.k; D.chartEx = got.ex; D.candlesKey = key;
    candleErr = got.ex !== want ? `${lbl} ${firstErr && firstErr.kind === 'missing' ? 'não tem ' + b : 'não respondeu'}; mostrando ${got.ex}.` : '';
    drawChart(keep);
  } else {
    candleErr = `Nenhuma corretora tem gráfico ${m === 'perp' ? 'de perpétuo' : 'spot'} de ${b}${m === 'spot' ? '. Veja a aba Perpétuo.' : '.'}`;
    if (!keep) { D.candles = []; drawChart(); }
  }
  $('chartNote').textContent = candleErr; render();
}
async function loadRows() {
  const b = st.sym; if (loadingRows) return; loadingRows = true;
  if (D.rowsSym !== b) { D.rows = {}; EXS.forEach(ex => D.rows[ex] = {pending:true}); D.rowsSym = b; render(); }
  await Promise.all(EXS.map(async ex => {
    const [s, p] = await Promise.allSettled([ADP[ex].spot(b), perpOf(ex, b)]);
    const kinds = [s, p].map(x => x.status === 'rejected' ? (x.reason && x.reason.kind) || 'blocked' : null);
    const row = {spot:s.status === 'fulfilled' ? s.value : null, perp:p.status === 'fulfilled' ? p.value : null, sWhy:WHY[kinds[0]] || 'ok', pWhy:WHY[kinds[1]] || 'ok'};
    if (D.rowsSym === b) { D.rows[ex] = row; render(); }
  }));
  loadingRows = false;
  if (D.rowsSym !== b) return;
  D.updated = new Date();
  allFailed = EXS.every(ex => /acesso|resposta/.test(D.rows[ex].sWhy) && /acesso|resposta/.test(D.rows[ex].pWhy));
  render();
  if (!D.candles.length || (D.chartEx && D.chartEx !== st.ex)) loadCandles();
}
async function loadExtras() {
  const b = st.sym, s = b + 'USDT', x = {};
  const take = async perp => { const k = await getJSON(`${perp ? 'https://fapi.binance.com/fapi/v1' : 'https://api.binance.com/api/v3'}/klines?symbol=${s}&interval=1h&limit=24`);
    const q = sum(k.map(r => num(r[7]))), buy = sum(k.map(r => num(r[10]))); return q ? buy/q : null; };
  const [ts, tp, ls, tl, oh] = await Promise.allSettled([take(false), take(true),
    getJSON(`https://fapi.binance.com/futures/data/globalLongShortAccountRatio?symbol=${s}&period=1h&limit=1`),
    getJSON(`https://fapi.binance.com/futures/data/topLongShortPositionRatio?symbol=${s}&period=1h&limit=1`),
    getJSON(`https://fapi.binance.com/futures/data/openInterestHist?symbol=${s}&period=1h&limit=25`)]);
  x.takerSpot = ts.value ?? null; x.takerPerp = tp.value ?? null;
  if (ls.value && ls.value[0]) { x.longAcc = num(ls.value[0].longAccount); x.lsSrc = 'Binance'; }
  if (tl.value && tl.value[0]) x.topLong = num(tl.value[0].longAccount);
  if (oh.value && oh.value.length > 1) { const a = num(oh.value[0].sumOpenInterestValue), z = num(oh.value[oh.value.length-1].sumOpenInterestValue); x.oiChg = chgOf(z, a); }
  if (x.longAcc == null) {
    try { const j = await getJSON(`https://api.bybit.com/v5/market/account-ratio?category=linear&symbol=${s}&period=1h&limit=1`); const d = j.result.list[0]; x.longAcc = num(d.buyRatio); x.lsSrc = 'Bybit'; } catch (e) {}
  }
  if (b === st.sym) { D.extras = x; render(); }
}
async function loadFundHist() {
  const b = st.sym, s = b + 'USDT'; let h = [], src = '';
  try { h = (await getJSON(`https://fapi.binance.com/fapi/v1/fundingRate?symbol=${s}&limit=100`)).map(x => ({t:num(x.fundingTime), f:num(x.fundingRate)})); src = 'Binance'; }
  catch (e) {
    try { const j = await getJSON(`https://api.bybit.com/v5/market/funding/history?category=linear&symbol=${s}&limit=100`);
      h = (j.result.list || []).map(x => ({t:num(x.fundingRateTimestamp), f:num(x.fundingRate)})); src = 'Bybit'; } catch (e2) {}
  }
  if (b !== st.sym) return;
  h.sort((a, z) => a.t - z.t); D.fhist = h; D.fsrc = src;
  if (fs) { fs.setData(h.map(x => ({time:Math.floor(x.t/1000) + tz, value:x.f, color:x.f >= 0 ? 'rgba(38,166,154,.8)' : 'rgba(239,83,80,.8)'}))); fChart.timeScale().fitContent(); }
  render();
}

/* ---------- social (CoinGecko e Reddit, sem chave) ---------- */
const SUBS = 'CryptoCurrency+CryptoMoonShots+altcoin+SatoshiStreetBets+CryptoMarkets+binance+memecoins';
async function redditPosts(sym, name) {
  const q = encodeURIComponent(`"${sym}" OR "$${sym}"` + (name && name.toUpperCase() !== sym ? ` OR "${name}"` : ''));
  const j = await getJSON(`https://www.reddit.com/r/${SUBS}/search.json?q=${q}&restrict_sr=1&sort=new&t=week&limit=100&raw_json=1`, 12000);
  const now = Date.now()/1000;
  const posts = ((j.data && j.data.children) || []).map(c => c.data).filter(p => p && p.title);
  return {week:posts.length, day:posts.filter(p => now - p.created_utc < 86400).length,
    top:posts.slice(0, 3).map(p => ({t:String(p.title).slice(0, 140), sub:p.subreddit, url:String(p.permalink || '').startsWith('/r/') ? 'https://www.reddit.com' + p.permalink : ''}))};
}
function socialText(S) {
  const out = [], R = S.reddit;
  out.push(S.trending >= 0 ? `Está em alta nas buscas do CoinGecko: ${S.trending + 1}º lugar no trending das últimas 24h.` : 'Não está entre os mais buscados do CoinGecko nas últimas 24h.');
  if (S.up != null) out.push(`${S.up.toFixed(0)}% dos votos de usuários do CoinGecko são otimistas${S.up >= 70 ? ', sentimento bem positivo' : S.up <= 40 ? ', sentimento negativo' : ''}.`);
  if (R) out.push(R.week ? `No Reddit, ${R.week} post${R.week > 1 ? 's' : ''} nos fóruns de cripto em 7 dias, ${R.day} nas últimas 24h${R.week >= 30 ? ': bastante conversa' : R.week >= 8 ? ': conversa moderada' : ': pouca conversa'}.` : 'No Reddit, nenhum post nos fóruns de cripto nos últimos 7 dias.');
  else out.push('O Reddit não respondeu agora.');
  const hot = (S.trending >= 0 ? 2 : 0) + (R && R.day >= 5 ? 2 : R && R.week >= 8 ? 1 : 0) + (S.up >= 70 ? 1 : 0);
  out.unshift(`<b>Movimento social ${hot >= 3 ? 'alto' : hot >= 1 ? 'moderado' : 'fraco'}</b>, pelo que dá para medir sem chave.`);
  return out.join(' ');
}
const redditList = R => R && R.top.length ? '<ul class="read">' + R.top.map(p => `<li>${p.url ? `<a href="${esc(p.url)}" target="_blank" rel="noopener" style="color:var(--blue)">${esc(p.t)}</a>` : esc(p.t)} <span class="dim">r/${esc(p.sub)}</span></li>`).join('') + '</ul>' : '';
const SOC_NOTE = '<div class="note">Fontes: CoinGecko (buscas, votos, seguidores), CoinMarketCap (watchlists e notícias, buscados pelo robô do repositório) e Reddit (posts nos fóruns de cripto). Os votos de alta e baixa do CoinMarketCap não entram: a consulta deles não respondeu ao robô. Menções no X e vídeos no YouTube precisam de chave paga.</div>';
/* CoinGecko com menos chamadas: guarda o id do token e reaproveita o detalhe por 10 min */
const CGC = {};
async function cgId(b) {
  try { const v = localStorage.getItem('cgid-' + b); if (v) return v; } catch (e) {}
  const s = await getJSON(`https://api.coingecko.com/api/v3/search?query=${encodeURIComponent(b)}`);
  const hits = (s.coins || []).filter(c => String(c.symbol).toUpperCase() === b).sort((x, y) => (x.market_cap_rank || 1e9) - (y.market_cap_rank || 1e9));
  if (!hits.length) throw miss();
  try { localStorage.setItem('cgid-' + b, hits[0].id); } catch (e) {}
  return hits[0].id;
}
function cgCoin(id) {
  const c = CGC[id]; if (c && Date.now() - c.at < 10*60e3) return c.p;
  const pr = getJSON(`https://api.coingecko.com/api/v3/coins/${id}?localization=false&tickers=false&market_data=true&community_data=true&developer_data=false&sparkline=false`);
  CGC[id] = {at:Date.now(), p:pr}; pr.catch(() => { delete CGC[id]; }); return pr;
}
async function cgTrending() {
  try { return await getJSON('https://api.coingecko.com/api/v3/search/trending'); }
  catch (e) { const j = await cmcData(); if (j.cg && j.cg.trend) return {coins:j.cg.trend.map(t => ({item:{symbol:t[0], name:t[1], market_cap_rank:t[2], data:{price_change_percentage_24h:{usd:t[3]}}}}))}; throw e; }
}
async function loadSocial(force) {
  const b = st.sym, key = 'cg2-' + b;
  try { const c = JSON.parse(localStorage.getItem(key) || 'null'); if (!force && c && Date.now() - c.at < 10*60e3) { D.social = c; render(); return; } } catch (e) {}
  D.social = {loading:true, sym:b}; render();
  try {
    const id0 = await cgId(b);
    const [coin, tr] = await Promise.all([cgCoin(id0), cgTrending().catch(() => null)]);
    const md = coin.market_data || {}, cd = coin.community_data || {}, ln = coin.links || {};
    const trend = tr ? (tr.coins || []).map(c => c.item) : [];
    const out = {sym:b, at:Date.now(), id:coin.id, name:coin.name, rank:coin.market_cap_rank, up:num(coin.sentiment_votes_up_percentage),
      watch:num(coin.watchlist_portfolio_users), tw:num(cd.twitter_followers), tg:num(cd.telegram_channel_user_count), rd:num(cd.reddit_subscribers),
      mcap:num(md.market_cap && md.market_cap.usd), fdv:num(md.fully_diluted_valuation && md.fully_diluted_valuation.usd),
      circ:num(md.circulating_supply), total:num(md.total_supply), max:num(md.max_supply), athChg:num(md.ath_change_percentage && md.ath_change_percentage.usd),
      twName:ln.twitter_screen_name || '', home:(ln.homepage || []).find(u => /^https:\/\//.test(u)) || '', cats:(coin.categories || []).filter(Boolean).slice(0, 4),
      trending:trend.findIndex(i => String(i.symbol).toUpperCase() === b), trend:trend.slice(0, 10).map(i => ({s:String(i.symbol).toUpperCase(), n:i.name}))};
    out.reddit = await redditPosts(b, coin.name).catch(() => null);
    try { localStorage.setItem(key, JSON.stringify(out)); } catch (e) {}
    if (b === st.sym) { D.social = out; render(); }
  } catch (e) {
    if (b === st.sym) { D.social = {sym:b, err:e.kind === 'missing' ? 'O CoinGecko não encontrou ' + b + '.' : 'O CoinGecko não respondeu (' + e.message + '). Ele limita buscas sem chave; tente de novo em 1 minuto.'}; render(); }
  }
}

/* ---------- radar de funding ---------- */
const RADAR = {
  async Binance() {
    const [pi, tk, bk, fi] = await Promise.all([getJSON('https://fapi.binance.com/fapi/v1/premiumIndex'), getJSON('https://fapi.binance.com/fapi/v1/ticker/24hr'),
      getJSON('https://fapi.binance.com/fapi/v1/ticker/bookTicker'), getJSON('https://fapi.binance.com/fapi/v1/fundingInfo').catch(() => [])]);
    binFundInfo = fi;
    const T = new Map(tk.map(x => [x.symbol, x])), B = new Map(bk.map(x => [x.symbol, x])), I = new Map(fi.map(x => [x.symbol, num(x.fundingIntervalHours)]));
    return pi.filter(x => /USDT$/.test(x.symbol)).map(x => { const t = T.get(x.symbol) || {}, b = B.get(x.symbol) || {};
      return {b:x.symbol.replace(/USDT$/, ''), f:num(x.lastFundingRate), hrs:I.get(x.symbol) || 8, next:num(x.nextFundingTime), chg:chgOf(num(t.lastPrice), num(t.openPrice)), vol:num(t.quoteVolume), bid:num(b.bidPrice), ask:num(b.askPrice)}; });
  },
  async Bybit() {
    const tk = await getJSON('https://api.bybit.com/v5/market/tickers?category=linear');
    const I = new Map(); let cur = '', n = 0;
    try { do { const j = await getJSON('https://api.bybit.com/v5/market/instruments-info?category=linear&limit=1000' + (cur ? '&cursor=' + encodeURIComponent(cur) : ''));
      (j.result.list || []).forEach(x => I.set(x.symbol, num(x.fundingInterval)/60)); cur = j.result.nextPageCursor; n++; } while (cur && n < 5); } catch (e) {}
    return (tk.result.list || []).filter(x => /USDT$/.test(x.symbol)).map(x => ({b:x.symbol.replace(/USDT$/, ''), f:num(x.fundingRate), hrs:I.get(x.symbol) || 8, next:num(x.nextFundingTime),
      chg:num(x.price24hPcnt), vol:num(x.turnover24h), bid:num(x.bid1Price), ask:num(x.ask1Price)}));
  },
  async OKX() {
    const [fr, tk] = await Promise.all([getJSON('https://www.okx.com/api/v5/public/funding-rate?instId=ANY'), getJSON('https://www.okx.com/api/v5/market/tickers?instType=SWAP')]);
    const T = new Map((tk.data || []).map(x => [x.instId, x]));
    return (fr.data || []).filter(x => /-USDT-SWAP$/.test(x.instId)).map(x => { const t = T.get(x.instId) || {}, last = num(t.last), ft = num(x.fundingTime), nt = num(x.nextFundingTime);
      return {b:x.instId.replace(/-USDT-SWAP$/, ''), f:num(x.fundingRate), hrs:ft && nt && nt > ft ? Math.round((nt - ft)/H) : 8, next:ft, chg:chgOf(last, num(t.open24h)),
        vol:num(t.volCcy24h) != null && last ? num(t.volCcy24h) * last : null, bid:num(t.bidPx), ask:num(t.askPx)}; });
  },
  async Bitget() {
    const j = await getJSON('https://api.bitget.com/api/v2/mix/market/tickers?productType=USDT-FUTURES');
    return (j.data || []).filter(x => /USDT$/.test(x.symbol)).map(x => ({b:x.symbol.replace(/USDT$/, ''), sym:x.symbol, f:num(x.fundingRate), hrs:null, next:null,
      chg:num(x.change24h), vol:num(x.usdtVolume) ?? num(x.quoteVolume), bid:num(x.bidPr), ask:num(x.askPr)}));
  },
  async Gate() {
    const [tk, ct] = await Promise.all([getJSON('https://api.gateio.ws/api/v4/futures/usdt/tickers'), getJSON('https://api.gateio.ws/api/v4/futures/usdt/contracts').catch(() => [])]);
    const Cm = new Map(ct.map(x => [x.name, x]));
    return tk.map(x => { const c = Cm.get(x.contract) || {};
      return {b:x.contract.replace(/_USDT$/, ''), f:num(x.funding_rate), hrs:num(c.funding_interval) ? num(c.funding_interval)/3600 : 8, next:num(c.funding_next_apply) ? num(c.funding_next_apply)*1000 : null,
        chg:num(x.change_percentage) != null ? num(x.change_percentage)/100 : null, vol:num(x.volume_24h_quote), bid:num(x.highest_bid), ask:num(x.lowest_ask)}; });
  },
  async MEXC() {
    let j;
    try { j = await anyOf(['https://contract.mexc.com/api/v1/contract/ticker', 'https://futures.mexc.com/api/v1/contract/ticker']); }
    catch (e) {
      if (e.kind !== 'blocked' && e.kind !== 'timeout') throw e;
      const rj = await mexcRelay().catch(() => { throw e; });
      return Object.entries(rj.perp || {}).map(([b, x]) => ({b, f:x.f, hrs:x.hrs, next:x.next, chg:x.chg, vol:x.v, bid:x.b, ask:x.a, fromRelay:true}));
    }
    return (j.data || []).filter(x => /_USDT$/.test(x.symbol)).map(x => ({b:x.symbol.replace(/_USDT$/, ''), sym:x.symbol, f:num(x.fundingRate), hrs:null, next:null,
      chg:num(x.riseFallRate), vol:num(x.amount24), bid:num(x.bid1), ask:num(x.ask1)}));
  }
};
const DETAIL = {
  async Bitget(r) { const j = await getJSON(`https://api.bitget.com/api/v2/mix/market/current-fund-rate?symbol=${r.sym}&productType=USDT-FUTURES`); const d = (j.data && j.data[0]) || {};
    r.hrs = num(d.fundingRateInterval) || 8; r.next = num(d.nextUpdate) || nextAligned(r.hrs); },
  async MEXC(r) { const j = await anyOf([`https://contract.mexc.com/api/v1/contract/funding_rate/${r.sym}`, `https://futures.mexc.com/api/v1/contract/funding_rate/${r.sym}`]); const d = j.data || {};
    r.hrs = num(d.collectCycle) || 8; r.next = num(d.nextSettleTime) || nextAligned(r.hrs); }
};
const eq8 = r => r.f != null && r.hrs ? r.f*8/r.hrs : null;
const R = {list:[], view:[], errs:{}, busy:false};
try { const s = JSON.parse(localStorage.getItem('radar-cfg') || '{}'); if (s.lim != null) $('rLim').value = s.lim; if (s.vol != null) $('rVol').value = s.vol; if (['both','neg','pos'].includes(s.dir)) $('rDir').value = s.dir; } catch (e) {}
async function loadRadar() {
  if (R.busy) { R.again = true; return; } R.busy = true;
  $('rStatus').textContent = 'Buscando os perpétuos de todas as corretoras…';
  const lim = (num($('rLim').value) ?? 1)/100, minVol = num($('rVol').value) || 0;
  const dir = $('rDir').value;
  try { localStorage.setItem('radar-cfg', JSON.stringify({lim:$('rLim').value, vol:$('rVol').value, dir})); } catch (e) {}
  const out = [], errs = {};
  await Promise.all(EXS.map(async ex => {
    try {
      const rows = (await RADAR[ex]()).filter(r => r.f != null && Math.abs(r.f) >= lim && (r.vol || 0) >= minVol);
      if (DETAIL[ex]) await Promise.all(rows.filter(r => !r.fromRelay).slice(0, 25).map(r => DETAIL[ex](r).catch(() => {})));
      rows.forEach(r => { r.ex = ex; r.hrs = r.hrs || 8; r.next = r.next || nextAligned(r.hrs); out.push(r); });
    } catch (e) { errs[ex] = WHY[e.kind] || 'erro'; }
  }));
  out.sort((a, z) => Math.abs(eq8(z)) - Math.abs(eq8(a)));
  R.list = out; R.errs = errs; R.at = new Date(); R.busy = false; drawRadar();
  if (R.again) { R.again = false; loadRadar(); }
}
function countdown(ms) { if (!ms) return '—'; let s = Math.max(0, Math.round((ms - Date.now())/1000)); const h = Math.floor(s/3600); s -= h*3600; const m = Math.floor(s/60); s -= m*60;
  return (h ? h + 'h ' : '') + String(m).padStart(2, '0') + 'm ' + String(s).padStart(2, '0') + 's'; }
function drawRadar() {
  const dir = $('rDir').value, lim = $('rLim').value;
  const L = R.view = R.list.filter(r => dir === 'pos' ? r.f > 0 : dir === 'neg' ? r.f < 0 : true);
  if (!R.at) return;
  $('radar').innerHTML = '<thead><tr><th class="name">Token</th><th>Corretora</th><th>Funding</th><th>Intervalo</th><th>Equiv. 8h</th><th>Próxima cobrança</th><th>Var. 24h</th><th>Volume 24h</th><th>Spread</th><th></th></tr></thead><tbody>' +
    (L.length ? L.map((r, i) => `<tr data-i="${i}"><td class="name"><b>${esc(r.b)}</b></td><td>${r.ex}</td><td class="${cls(r.f)}">${pct(r.f, 3)}</td><td>${r.hrs}h</td><td class="${cls(eq8(r))}">${pct(eq8(r))}</td>` +
      `<td data-next="${r.next || ''}">${countdown(r.next)}</td><td class="${cls(r.chg)}">${pct(r.chg, 1)}</td><td>${usd(r.vol)}</td><td>${pct(spreadOf(r.bid, r.ask))}</td><td>${starBtn(r.b)}</td></tr>`).join('')
      : `<tr><td class="name dim" colspan="10" style="text-align:left">Nenhum perpétuo nesse filtro agora.</td></tr>`) + '</tbody>';
  const e = Object.entries(R.errs);
  const dirTxt = {both:'', neg:' negativo', pos:' positivo'}[$('rDir').value] || '';
  $('rStatus').textContent = `Atualizado às ${R.at.toLocaleTimeString('pt-BR')} · ${L.length} contrato(s) com funding${dirTxt} a partir de ${lim}% · atualiza a cada 1 min.` + (e.length ? ' Sem dados de ' + e.map(([k, v]) => k + ' (' + v + ')').join(', ') + '.' : '');
}

/* ---------- desenho das abas ---------- */
function totals() {
  const L = EXS.map(ex => ({ex, ...(D.rows[ex] || {pending:true})}));
  const sv = sum(L.map(r => r.spot && r.spot.vol)), pv = sum(L.map(r => r.perp && r.perp.vol)), oi = sum(L.map(r => r.perp && r.perp.oi));
  const fw = L.filter(r => r.perp && r.perp.funding != null && r.perp.oi);
  const wf = fw.length ? sum(fw.map(r => r.perp.funding*r.perp.oi)) / sum(fw.map(r => r.perp.oi)) : null;
  const ref = (D.rows.Binance && (D.rows.Binance.perp || D.rows.Binance.spot)) || (L.find(r => r.perp || r.spot) || {});
  const p = ref.perp || ref.spot || ref, src = ref.ex || 'Binance';
  return {L, sv, pv, oi, wf, price:p && p.price, chg:p && p.chg, src:ref.ex ? src + (ref.perp ? ' perpétuo' : ' spot') : (D.rows.Binance && D.rows.Binance.perp ? 'Binance perpétuo' : 'Binance spot')};
}
const pend = L => L.some(r => r.pending);
const whyCell = w => `<td class="${/^ok/.test(w) ? 'pos' : /acesso|resposta/.test(w) ? 'neg' : 'dim'}">${w}</td>`;

function render() {
  const T = totals(), L = T.L, X = D.extras;
  try { if ($('evSym')) $('evSym').textContent = st.sym; drawEval(T); } catch (e) {}
  $('quote').innerHTML = T.price ? `<b>${px(T.price)}</b> <span class="${cls(T.chg)}">${pct(T.chg)}</span> <small class="dim">${esc(T.src)} · últimas 24h</small>` : '';

  // Resumo
  $('kpis').innerHTML = kpi('Preço', px(T.price), pct(T.chg) + ' em 24h', '') + kpi('Volume spot 24h', usd(T.sv)) + kpi('Volume futuros 24h', usd(T.pv),
    T.sv && T.pv ? br((T.pv/T.sv).toFixed(1)) + 'x o spot' : '') + kpi('Open interest', usd(T.oi), X.oiChg != null ? pct(X.oiChg, 1) + ' em 24h (Binance)' : '') +
    kpi('Funding médio', pct(T.wf, 4), 'pesado pelo open interest', cls(T.wf)) + kpi('Long/short contas', X.longAcc != null ? br((X.longAcc*100).toFixed(0)) + '% long' : '—', X.lsSrc || '');
  const tot = T.sv + T.pv;
  $('share').innerHTML = tot ? L.map(r => ({ex:r.ex, s:(r.spot && r.spot.vol) || 0, f:(r.perp && r.perp.vol) || 0})).sort((a, z) => (z.s + z.f) - (a.s + a.f)).map(r =>
    `<div class="brow ${r.ex === 'MEXC' ? 'mexc' : ''}"><span>${r.ex}</span><i><em class="s" style="width:${(r.s/tot*100).toFixed(2)}%"></em><em class="f" style="width:${(r.f/tot*100).toFixed(2)}%"></em></i><span>${br(((r.s + r.f)/tot*100).toFixed(1))}%</span></div>`).join('') +
    '<div class="note">Azul: spot. Verde: perpétuo.</div>' : '<div class="dim">Esperando as corretoras…</div>';
  $('read').innerHTML = readout(T).map(s => `<li>${s}</li>`).join('') || '<li class="dim">Esperando os dados…</li>';

  // Spot
  $('tSpot').innerHTML = '<thead><tr><th class="name">Corretora</th><th>Preço</th><th>Var. 24h</th><th>Volume 24h</th><th>Spread</th><th>Situação</th></tr></thead><tbody>' +
    L.map(r => r.pending ? `<tr><td class="name">${r.ex}</td><td colspan="5" class="dim" style="text-align:left">buscando…</td></tr>` : r.spot ?
      `<tr><td class="name">${r.ex}</td><td>${px(r.spot.price)}</td><td class="${cls(r.spot.chg)}">${pct(r.spot.chg)}</td><td>${usd(r.spot.vol)}</td><td>${pct(spreadOf(r.spot.bid, r.spot.ask))}</td>${whyCell(r.spot.age != null ? 'ok, há ' + r.spot.age + ' min' : 'ok')}</tr>` :
      `<tr><td class="name">${r.ex}</td><td>—</td><td>—</td><td>—</td><td>—</td>${whyCell(r.perp && r.sWhy === 'não listado' ? 'só perpétuo' : r.sWhy)}</tr>`).join('') +
    `<tr class="tot"><td class="name">Total</td><td></td><td></td><td>${usd(T.sv)}</td><td></td><td></td></tr></tbody>`;
  $('spotKpis').innerHTML = kpi('Compra a mercado 24h', X.takerSpot != null ? br((X.takerSpot*100).toFixed(0)) + '%' : '—', 'Binance spot; acima de 50% = compradores agressivos', X.takerSpot == null ? '' : X.takerSpot > .52 ? 'pos' : X.takerSpot < .48 ? 'neg' : '');

  // Perpétuo
  $('tPerp').innerHTML = '<thead><tr><th class="name">Corretora</th><th>Preço</th><th>Var. 24h</th><th>Volume 24h</th><th>Open interest</th><th>Perp x spot</th><th>Spread</th><th>Situação</th></tr></thead><tbody>' +
    L.map(r => { if (r.pending) return `<tr><td class="name">${r.ex}</td><td colspan="7" class="dim" style="text-align:left">buscando…</td></tr>`;
      if (!r.perp) return `<tr><td class="name">${r.ex}</td><td>—</td><td>—</td><td>—</td><td>—</td><td>—</td><td>—</td>${whyCell(r.spot && r.pWhy === 'não listado' ? 'só spot' : r.pWhy)}</tr>`;
      const prem = r.spot ? chgOf(r.perp.price, r.spot.price) : null;
      return `<tr><td class="name">${r.ex}${r.perp.alias ? ' <small class="dim">(' + esc(r.perp.alias) + ')</small>' : ''}</td><td>${px(r.perp.price)}</td><td class="${cls(r.perp.chg)}">${pct(r.perp.chg)}</td><td>${usd(r.perp.vol)}</td><td>${usd(r.perp.oi)}</td><td class="${cls(prem)}">${pct(prem)}</td><td>${pct(spreadOf(r.perp.bid, r.perp.ask))}</td>${whyCell(r.perp.age != null ? 'ok, há ' + r.perp.age + ' min' : 'ok')}</tr>`; }).join('') +
    `<tr class="tot"><td class="name">Total</td><td></td><td></td><td>${usd(T.pv)}</td><td>${usd(T.oi)}</td><td></td><td></td><td></td></tr></tbody>`;
  $('perpKpis').innerHTML = kpi('Contas long', X.longAcc != null ? br((X.longAcc*100).toFixed(0)) + '%' : '—', X.lsSrc ? 'todas as contas · ' + X.lsSrc : '') +
    kpi('Top traders long', X.topLong != null ? br((X.topLong*100).toFixed(0)) + '%' : '—', 'maiores contas · Binance') +
    kpi('Open interest 24h', pct(X.oiChg, 1), 'Binance', cls(X.oiChg)) +
    kpi('Compra a mercado 24h', X.takerPerp != null ? br((X.takerPerp*100).toFixed(0)) + '%' : '—', 'Binance perpétuo', X.takerPerp == null ? '' : X.takerPerp > .52 ? 'pos' : X.takerPerp < .48 ? 'neg' : '');

  // Funding
  $('tFund').innerHTML = '<thead><tr><th class="name">Corretora</th><th>Funding</th><th>Intervalo</th><th>Equiv. 8h</th><th>Por dia</th><th>Próxima cobrança</th></tr></thead><tbody>' +
    L.map(r => { if (r.pending) return `<tr><td class="name">${r.ex}</td><td colspan="5" class="dim" style="text-align:left">buscando…</td></tr>`;
      const p = r.perp; if (!p || p.funding == null) return `<tr><td class="name">${r.ex}</td><td colspan="5" class="dim" style="text-align:left">${r.pWhy === 'ok' ? 'sem funding' : r.spot && r.pWhy === 'não listado' ? 'só spot' : r.pWhy}</td></tr>`;
      const h = p.hrs || 8, e8 = p.funding*8/h;
      return `<tr><td class="name">${r.ex}</td><td class="${cls(p.funding)}">${pct(p.funding, 4)}</td><td>${h}h</td><td class="${cls(e8)}">${pct(e8, 3)}</td><td class="${cls(e8)}">${pct(e8*3, 2)}</td><td data-next="${p.next || ''}">${countdown(p.next)}</td></tr>`; }).join('') +
    `<tr class="tot"><td class="name">Média (OI)</td><td class="${cls(T.wf)}">${pct(T.wf, 4)}</td><td></td><td></td><td></td><td></td></tr></tbody>`;
  const fh = D.fhist; $('fNote').textContent = fh.length ? `Últimas ${fh.length} cobranças na ${D.fsrc}. Barras verdes: comprados pagaram. Vermelhas: vendidos pagaram.` : 'Sem histórico de funding na Binance nem na Bybit para este token.';

  // Social
  $('social').innerHTML = socialHTML();
  $('socMini').innerHTML = socialMini();
  $('notesSym').textContent = st.sym;
  status();
}

function readout(T) {
  const out = [], X = D.extras, L = T.L;
  if (T.sv && T.pv) out.push(`Futuros giram <b>${br((T.pv/T.sv).toFixed(1))}x</b> o spot${T.pv/T.sv > 10 ? ': mercado dominado por alavancagem, movimentos bruscos são mais prováveis.' : '.'}`);
  if (T.wf != null) out.push(T.wf <= -0.0005 ? `Funding médio <b class="neg">${pct(T.wf, 4)}</b>: vendidos pagando caro, risco de short squeeze.` :
    T.wf >= 0.0005 ? `Funding médio <b class="pos">${pct(T.wf, 4)}</b>: comprados pagando caro, risco de long squeeze.` : `Funding médio ${pct(T.wf, 4)}: perto do neutro.`);
  const fv = L.map(r => ({ex:r.ex, v:(r.perp && r.perp.vol) || 0})).sort((a, z) => z.v - a.v);
  if (T.pv && fv[0].v) out.push(`${fv[0].ex} concentra ${(fv[0].v/T.pv*100).toFixed(0)}% do volume de futuros; a MEXC tem ${br(((fv.find(s => s.ex === 'MEXC') || {v:0}).v/T.pv*100).toFixed(1))}%${/acesso|resposta/.test((D.rows.MEXC || {}).pWhy || '') ? ' (sem acesso à MEXC agora)' : ''}.`);
  if (X.oiChg != null) out.push(`Open interest ${X.oiChg > 0 ? 'subiu' : 'caiu'} ${pct(Math.abs(X.oiChg), 1).replace('+', '')} em 24h${T.chg != null ? (X.oiChg > 0 && T.chg < 0 ? ', com preço caindo: novas posições vendidas entrando.' : X.oiChg > 0 && T.chg > 0 ? ', com preço subindo: novas posições compradas entrando.' : X.oiChg < 0 ? ': posições sendo fechadas.' : '.') : '.'}`);
  if (X.longAcc != null) out.push(`${br((X.longAcc*100).toFixed(0))}% das contas estão compradas (${X.lsSrc})${X.longAcc > .7 ? ': público muito comprado, combustível para queda se o suporte quebrar.' : X.longAcc < .3 ? ': público muito vendido, combustível para squeeze de alta.' : '.'}`);
  const k = D.candles;
  if (k.length > 50) {
    const c = k.map(x => x.close), last = c[c.length-1], e21 = ema(c, 21).pop(), e50 = ema(c, 50).pop(), r = rsi(c).pop();
    out.push(`No ${st.tf}: preço ${last > e21 ? 'acima' : 'abaixo'} da EMA 21 e ${last > e50 ? 'acima' : 'abaixo'} da EMA 50; EMA 21 ${e21 > e50 ? 'acima' : 'abaixo'} da 50 (tendência ${e21 > e50 ? 'de alta' : 'de baixa'}).`);
    if (r != null) out.push(`RSI 14 em <b>${r.toFixed(0)}</b>${r >= 70 ? ': sobrecomprado.' : r <= 30 ? ': sobrevendido.' : '.'}`);
    const v = k.slice(-21, -1).map(x => x.vol || 0), avg = sum(v)/v.length, lv = k[k.length-1].vol || 0;
    if (avg && lv > 2*avg) out.push(`Volume da vela atual está ${br((lv/avg).toFixed(1))}x a média das 20 anteriores.`);
  }
  return out;
}

const sCard = (h, b, cls = '') => `<div class="evCard${cls ? ' ' + cls : ''}"><h3>${h}</h3>${b}</div>`;
function cmcSocialHTML() {
  const Ev = D.eval && D.eval.sym === st.sym ? D.eval : null;
  if (!Ev || Ev.loading) return sCard('No CoinMarketCap', '<div class="dim">Buscando os dados do CoinMarketCap…</div>');
  const C = Ev.cmc, Cs = Ev.cmcSoc;
  if (!C) return sCard('No CoinMarketCap', `<div class="dim">${esc(Ev.errs && Ev.errs.cmc ? 'Sem dados: ' + Ev.errs.cmc + '.' : 'Sem dados do CoinMarketCap para este token.')}</div>`);
  const dd = t => t ? new Date(t).toLocaleDateString('pt-BR') : '—';
  const main = `<div class="kpis">${kpi('Watchlists', Cs && Cs.w != null ? Cs.w.toLocaleString('pt-BR') : '—', Cs && Cs.wr ? '#' + Cs.wr.toLocaleString('pt-BR') + ' entre os mais acompanhados' : 'pessoas acompanhando')}` +
    kpi('Posição', C.rank ? '#' + C.rank : '—', C.pairs ? C.pairs + ' pares de negociação' : '') + kpi('Listado desde', dd(C.added), 'primeiro registro no CMC') +
    kpi('Volume 24h', usd(C.vol), Cs && (Cs.cex || Cs.dex) ? `corretoras ${usd(Cs.cex)} · DEX ${usd(Cs.dex)}` : 'CoinMarketCap') +
    (Cs && Cs.ath ? kpi('Topo histórico', px(Cs.ath), dd(Cs.athT)) : '') + '</div>' +
    (Cs && Cs.tags && Cs.tags.length ? `<div class="note">Categorias no CMC: ${Cs.tags.map(esc).join(', ')}</div>` : '') +
    (!Cs ? '<div class="dim">As watchlists e as notícias deste token ainda não foram buscadas pelo robô; ele atualiza aos poucos os tokens mais usados.</div>' : '');
  const news = Cs && Cs.news && Cs.news.length ? sCard('Notícias no CoinMarketCap', `<ul class="news">${Cs.news.map(n => `<li>${n[1] ? dd(n[1]) + ' · ' : ''}${n[3] && /^https:\/\/coinmarketcap\.com\//.test(n[3]) ? `<a href="${esc(n[3])}" target="_blank" rel="noopener noreferrer" style="color:var(--blue)">${esc(n[0])}</a>` : esc(n[0])}${n[2] ? ' <span class="dim">(' + esc(n[2]) + ')</span>' : ''}</li>`).join('')}</ul>`) : '';
  return sCard('No CoinMarketCap', main) + news;
}
function socialHTML() {
  const S = D.social, b = esc(st.sym);
  const links = `<div class="links"><a href="https://x.com/search?q=%24${encodeURIComponent(st.sym)}&amp;f=live" target="_blank" rel="noopener">Posts recentes sobre $${b} no X</a>` +
    (S && S.id ? `<a href="https://www.coingecko.com/pt/moedas/${encodeURIComponent(S.id)}" target="_blank" rel="noopener">${esc(S.name)} no CoinGecko</a>` : '') +
    (S && /^[A-Za-z0-9_]{1,30}$/.test(S.twName || '') ? `<a href="https://x.com/${S.twName}" target="_blank" rel="noopener">Perfil oficial no X</a>` : '') +
    (S && S.home ? `<a href="${esc(S.home)}" target="_blank" rel="noopener">Site do projeto</a>` : '') + '</div>';
  const grid = x => `<h2>Social de ${esc(S && S.name && S.sym === st.sym ? S.name : st.sym)}</h2><div class="socGrid">${x}</div>` + SOC_NOTE;
  if (!S || S.sym !== st.sym) return grid(sCard('Movimentação social', '<div class="dim">Abrindo…</div>' + links));
  if (S.loading) return grid(sCard('Movimentação social', '<div class="dim">Buscando no CoinGecko…</div>' + links));
  if (S.err) return grid(sCard('Movimentação social', `<div class="note">${esc(S.err)} <button id="socRetry" class="link">Tentar de novo</button></div>` + links) + cmcSocialHTML());
  const circ = S.circ && (S.max || S.total) ? S.circ/(S.max || S.total) : null;
  const mov = `<p>${socialText(S)}</p>` +
    `<div class="kpis">${kpi('No trending do CoinGecko', S.trending >= 0 ? (S.trending + 1) + 'º lugar' : 'Não', 'buscas das últimas 24h', S.trending >= 0 ? 'pos' : '')}` +
    kpi('Sentimento CoinGecko', S.up != null ? br(S.up.toFixed(0)) + '% otimista' : '—', 'votos de usuários', S.up == null ? '' : S.up >= 60 ? 'pos' : S.up <= 40 ? 'neg' : '') +
    kpi('Usuários acompanhando', S.watch != null ? S.watch.toLocaleString('pt-BR') : '—', 'listas no CoinGecko') +
    (S.tw ? kpi('Seguidores no X', S.tw.toLocaleString('pt-BR')) : '') + (S.tg ? kpi('Membros no Telegram', S.tg.toLocaleString('pt-BR')) : '') + (S.rd ? kpi('Inscritos no Reddit', S.rd.toLocaleString('pt-BR')) : '') + '</div>' +
    (S.up != null ? `<div class="meter"><em style="width:${S.up}%"></em></div>` : '') + links;
  const fund = `<div class="kpis">${kpi('Ranking', S.rank ? S.rank + 'º' : '—')}${kpi('Market cap', usd(S.mcap))}${kpi('FDV', usd(S.fdv), S.mcap && S.fdv ? 'market cap é ' + br((S.mcap/S.fdv*100).toFixed(0)) + '% do FDV' : '')}` +
    `${kpi('Em circulação', circ != null ? br((circ*100).toFixed(1)) + '%' : '—', 'da oferta ' + (S.max ? 'máxima' : 'total'), circ != null && circ < 0.3 ? 'neg' : '')}${kpi('Distância da máxima', S.athChg != null ? br(S.athChg.toFixed(0)) + '%' : '—', '', 'neg')}</div>` +
    (S.cats.length ? `<div class="note">Categorias: ${S.cats.map(esc).join(', ')}</div>` : '');
  return grid(sCard('Movimentação social', mov) + cmcSocialHTML() + sCard('Fundamentos rápidos', fund) +
    (S.trend.length ? sCard('Em alta no CoinGecko agora', `<div class="chips">${S.trend.map(t => `<button data-sym="${esc(t.s)}">${esc(t.s)}</button>`).join('')}</div><div class="dim">Toque num token para abrir o painel dele.</div>`) : '') +
    (S.reddit && S.reddit.top.length ? sCard('Posts recentes no Reddit', redditList(S.reddit)) : ''));
}

function socialMini() {
  const S = D.social;
  if (!S || S.sym !== st.sym || S.loading) return '<div class="dim">Buscando no CoinGecko…</div>';
  const Ev = D.eval && D.eval.sym === st.sym ? D.eval : null, Cs = Ev && Ev.cmcSoc;
  const cmK = Cs ? kpi('Watchlists no CMC', Cs.w != null ? Cs.w.toLocaleString('pt-BR') : '—', Cs.wr ? '#' + Cs.wr.toLocaleString('pt-BR') + ' entre os mais acompanhados' : 'CoinMarketCap') : '';
  const cmNews = Cs && Cs.news && Cs.news.length ? `<div class="dim">Últimas no CoinMarketCap: ${Cs.news.slice(0, 2).map(n => (n[1] ? new Date(n[1]).toLocaleDateString('pt-BR') + ' · ' : '') + esc(n[0])).join(' | ')}</div>` : '';
  const cmMiss = Ev && Ev.cmc && !Cs ? '<div class="dim">O social do CoinMarketCap deste token ainda não foi buscado pelo robô; ele atualiza aos poucos os tokens mais usados.</div>' : '';
  const Cm = Ev && Ev.cmc, cmLine = Cm ? `<div class="dim">No CoinMarketCap: posição #${Cm.rank || '—'}${Cm.pairs ? ', ' + Cm.pairs + ' pares' : ''}, listado desde ${Cm.added ? new Date(Cm.added).toLocaleDateString('pt-BR') : '—'}${Cm.vol ? ', volume 24h ' + usd(Cm.vol) : ''}.</div>` : '';
  if (S.err) return `<div class="dim">${esc(S.err)}</div>` + (cmK ? `<div class="kpis">${cmK}</div>` : '') + cmLine + cmNews + cmMiss;
  const circ = S.circ && (S.max || S.total) ? S.circ/(S.max || S.total) : null;
  return `<div class="kpis">${kpi('Trending', S.trending >= 0 ? (S.trending + 1) + 'º lugar' : 'Não', 'CoinGecko, 24h', S.trending >= 0 ? 'pos' : '')}` +
    kpi('Sentimento', S.up != null ? br(S.up.toFixed(0)) + '% otimista' : '—', 'votos no CoinGecko', S.up == null ? '' : S.up >= 60 ? 'pos' : S.up <= 40 ? 'neg' : '') +
    kpi(S.tw ? 'Seguidores no X' : 'Acompanhando', S.tw ? S.tw.toLocaleString('pt-BR') : S.watch != null ? S.watch.toLocaleString('pt-BR') : '—', S.tw ? '' : 'listas no CoinGecko') +
    kpi('Em circulação', circ != null ? br((circ*100).toFixed(1)) + '%' : '—', 'da oferta ' + (S.max ? 'máxima' : 'total'), circ != null && circ < 0.3 ? 'neg' : '') + cmK + '</div>' +
    `<p>${socialText(S)} <a href="#social" style="color:var(--blue)">Ver a aba Social</a></p>` + cmLine + cmNews + cmMiss + redditList(S.reddit) + SOC_NOTE;
}

function status() {
  const L = EXS.map(ex => D.rows[ex] || {pending:true});
  let s = pend(L) ? `Buscando ${esc(st.sym)} nas corretoras…` : `Atualizado às ${(D.updated || new Date()).toLocaleTimeString('pt-BR')} · preço do gráfico a cada 2 s, tabelas a cada 30 s.`;
  const blocked = EXS.filter(ex => D.rows[ex] && /acesso|resposta/.test(D.rows[ex].sWhy) && /acesso|resposta/.test(D.rows[ex].pWhy));
  if (allFailed) s = '<span class="err">Nenhuma corretora respondeu. Confira a internet e desligue os Escudos do Brave nesta página (leão na barra de endereço).</span>';
  else if (blocked.length) s += ` Sem acesso a ${blocked.join(', ')}.`;
  $('status').innerHTML = s;
}

/* ---------- controles ---------- */
function controls() {
  $('sym').value = st.sym;
  $('ex').innerHTML = EXS.map(e => `<option>${e}</option>`).join(''); $('ex').value = st.ex;
  $('tfs').innerHTML = TFS.map(t => `<button data-tf="${t}" class="${t === st.tf ? 'on' : ''}">${t}</button>`).join('');
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === st.tab));
  document.querySelectorAll('section[data-pane]').forEach(s => s.classList.toggle('show', s.dataset.pane === st.tab));
  $('chartBox').classList.toggle('hide', !['resumo','spot','perp'].includes(st.tab));
}
function setTab(t, fromHash) {
  if (!TABS.includes(t)) t = 'resumo';
  const before = mkt(); st.tab = t; save(); controls();
  if (mkt() !== before) loadCandles();
  if ((t === 'social' || t === 'resumo') && (!D.social || D.social.sym !== st.sym)) loadSocial();
  if (t === 'mercado') { loadRank(); loadAmp(); }
  if ((t === 'aval' || t === 'resumo' || t === 'social') && (!D.eval || D.eval.sym !== st.sym)) setTimeout(() => { if (!D.eval || D.eval.sym !== st.sym) loadEval(); }, t === 'aval' ? 0 : 2500);
  if (t === 'favs') { drawFavs(); loadPicker(); loadFavSummary(); }
  if (t === 'notas') drawSync();
  if (t === 'result') drawResults();
  if (t === 'mercado') loadMarket();
  if (t === 'volume') loadVolume(); else if (typeof VL !== 'undefined' && VL.ws.length) { VL.ws.forEach(w => { try { w.close(); } catch (e) {} }); VL.ws = []; }
  try { sideCheck(); } catch (e) {}
  if (t === 'funding' && !R.at) loadRadar();
  if (!fromHash && location.hash !== '#' + t) { try { history.replaceState(null, '', '#' + t); } catch (e) {} }
}
function setSym(v) {
  v = String(v).toUpperCase().replace(/[^A-Z0-9]/g, ''); if (!v) return;
  st.sym = v; save(); controls(); loadNotes(); favBtn(); D.extras = {}; D.fhist = []; if (fs) fs.setData([]);
  loadAll(); if (st.tab === 'social' || st.tab === 'resumo') loadSocial();
  if (st.tab === 'volume') loadVolume(true);
  if (st.tab === 'resumo' || st.tab === 'aval' || st.tab === 'social') { const s0 = st.sym; setTimeout(() => { if (st.sym === s0) loadEval(); }, st.tab === 'aval' ? 0 : 2500); }
}
$('tabs').addEventListener('click', e => { const b = e.target.closest('button'); if (b) setTab(b.dataset.tab); });
addEventListener('hashchange', () => setTab(location.hash.slice(1), true));
$('tfs').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; st.tf = b.dataset.tf; save(); controls(); loadCandles(); });
$('ex').addEventListener('change', () => { st.ex = $('ex').value; save(); loadCandles(); });
$('sym').addEventListener('change', () => setSym($('sym').value));
$('sym').addEventListener('keydown', e => { if (e.key === 'Enter') $('sym').blur(); });
$('notes').addEventListener('input', () => { try { localStorage.setItem('notas-' + st.sym, $('notes').value); } catch (e) {} });
function loadNotes() { try { $('notes').value = localStorage.getItem('notas-' + st.sym) || ''; } catch (e) {} }
$('radar').addEventListener('click', e => { const sb = e.target.closest('button[data-fav]'); if (sb) { toggleFav(sb.dataset.fav); drawRadar(); return; } const tr = e.target.closest('tr[data-i]'); if (!tr) return; const r = R.view[+tr.dataset.i]; if (!r) return;
  st.ex = r.ex; setTab('perp'); setSym(r.b); scrollTo({top:0, behavior:'smooth'}); });
$('social').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.id === 'socRetry') loadSocial(true); else if (b.dataset.sym) setSym(b.dataset.sym); });
$('rGo').addEventListener('click', loadRadar); $('rLim').addEventListener('change', loadRadar); $('rVol').addEventListener('change', loadRadar); $('rDir').addEventListener('change', () => { try { localStorage.setItem('radar-cfg', JSON.stringify({lim:$('rLim').value, vol:$('rVol').value, dir:$('rDir').value})); } catch (e) {} drawRadar(); });


/* ---------- ranking do mercado (aba Social) ---------- */
const STABLE = new Set(['USDT','USDC','FDUSD','DAI','USDE','TUSD','PYUSD','USD1','BUSD','USDS','USDD','FRAX','RLUSD','USDX','EURC','USD0','SUSDE','BSC-USD','WBTC','WETH','STETH','WSTETH','WEETH','CBBTC','BTCB','WBETH','RETH','METH','SOLVBTC','LBTC','JITOSOL','MSOL','BNSOL']);
const PERS = [['24h','24h'],['7d','7 dias'],['30d','30 dias']];
const RK = {per:'24h', cg:null, trend:[], vol:null, at:0, busy:false, err:'', volErr:''};
try { const p = localStorage.getItem('rk-per'); if (PERS.some(x => x[0] === p)) RK.per = p; } catch (e) {}
function rkControls() { $('rkPer').innerHTML = PERS.map(([k, l]) => `<button data-per="${k}" class="${k === RK.per ? 'on' : ''}">${l}</button>`).join(''); }
async function loadRank(force) {
  if (RK.busy) return;
  if (!force && RK.cg && Date.now() - RK.at < 5*60e3) { drawRank(); return; }
  RK.busy = true; $('rkStatus').textContent = 'Buscando o mercado no CoinGecko…';
  try {
    const u = p => `https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=volume_desc&per_page=250&page=${p}&price_change_percentage=24h,7d,30d`;
    const [p1, p2, tr] = await Promise.all([getJSON(u(1), 15000), getJSON(u(2), 15000).catch(() => []), getJSON('https://api.coingecko.com/api/v3/search/trending').catch(() => null)]);
    RK.cg = [...p1, ...p2].map(c => ({s:String(c.symbol).toUpperCase(), n:c.name, rank:c.market_cap_rank, vol:num(c.total_volume), mcap:num(c.market_cap),
      c24h:num(c.price_change_percentage_24h_in_currency), c7d:num(c.price_change_percentage_7d_in_currency), c30d:num(c.price_change_percentage_30d_in_currency)}))
      .filter((c, i, a) => !STABLE.has(c.s) && a.findIndex(x => x.s === c.s) === i);
    RK.trend = tr ? (tr.coins || []).map(x => x.item).map(i => ({s:String(i.symbol).toUpperCase(), n:i.name, rank:i.market_cap_rank,
      c24h:i.data && i.data.price_change_percentage_24h ? num(i.data.price_change_percentage_24h.usd) : null})) : [];
    RK.at = Date.now(); RK.err = '';
    RK.src = 'CoinGecko';
  } catch (e) {
    try {
      const j = await cmcData();
      if (j.cg && j.cg.markets && j.cg.markets.length) {
        RK.cg = j.cg.markets.map(c => ({s:c[0], n:c[1], rank:c[2], vol:c[3], mcap:c[4], c24h:c[5], c7d:c[6], c30d:c[7]})).filter((c, i, a) => !STABLE.has(c.s) && a.findIndex(x => x.s === c.s) === i);
        RK.trend = (j.cg.trend || []).map(t => ({s:t[0], n:t[1], rank:t[2], c24h:t[3]})); RK.at = j.cg.at; RK.src = 'cópia do CoinGecko feita pelo robô';
      } else {
        const all = Object.values(j.coins || {}).map(l => l[0]).filter(x => x && x[12] && !STABLE.has(String(x[1]).toUpperCase()));
        RK.cg = all.sort((a, z) => (z[12] || 0) - (a[12] || 0)).slice(0, 500).map(x => ({s:Object.keys(j.coins).find(k => j.coins[k][0] === x) || x[1], n:x[2], rank:x[3], vol:x[12], mcap:x[7], c24h:x[15], c7d:x[16], c30d:x[17]}));
        RK.trend = []; RK.at = j.at; RK.src = 'CoinMarketCap (robô)';
      }
      RK.err = '';
    } catch (e2) { RK.err = `O CoinGecko não respondeu (${e.message}) e a cópia do robô também não carregou. Tente de novo em 1 minuto.`; }
  }
  RK.busy = false; drawRank(); drawPicker();
  loadRankVol();
}
async function loadRankVol() {
  try {
    const tk = (await getJSON('https://fapi.binance.com/fapi/v1/ticker/24hr')).filter(x => /USDT$/.test(x.symbol));
    const top = tk.map(x => ({s:x.symbol.replace(/USDT$/, ''), v:num(x.quoteVolume), chg:chgOf(num(x.lastPrice), num(x.openPrice))}))
      .filter(x => x.v && !STABLE.has(x.s)).sort((a, z) => z.v - a.v).slice(0, 40);
    const out = [];
    for (let i = 0; i < top.length; i += 10) {
      await Promise.all(top.slice(i, i + 10).map(async t => {
        try {
          const k = await getJSON(`https://fapi.binance.com/fapi/v1/klines?symbol=${t.s}USDT&interval=1d&limit=61`);
          const closed = k.slice(0, -1).map(r => num(r[7])).filter(v => v != null);
          const avg = n => { const a = closed.slice(-n); return a.length ? sum(a)/a.length : null; };
          const prev = n => { const a = closed.slice(-2*n, -n); return a.length >= n*.6 ? sum(a)/a.length : null; };
          out.push({...t, a7:avg(7), a30:avg(30), p7:prev(7), p30:prev(30), s7:sum(closed.slice(-6)) + t.v, s30:sum(closed.slice(-29)) + t.v});
        } catch (e) {}
      }));
    }
    RK.vol = out; RK.volErr = '';
  } catch (e) { RK.volErr = 'A Binance não respondeu agora.'; }
  drawRank();
}
const rkItem = (s, val, extra, c) => `<li><span class="dot ${c || ''}"></span><button data-sym="${esc(s)}">${esc(s)}</button> ${val}${extra ? ` <span class="dim">${extra}</span>` : ''}</li>`;
function drawRank() {
  rkControls();
  const P = RK.per, key = 'c' + P, lbl = PERS.find(x => x[0] === P)[1];
  if (RK.err && !RK.cg) { $('rk').innerHTML = ''; $('rkStatus').innerHTML = `<span class="err">${esc(RK.err)}</span>`; return; }
  if (!RK.cg) return;
  $('rkStatus').textContent = `Atualizado às ${new Date(RK.at).toLocaleTimeString('pt-BR')} · ${RK.cg.length} tokens de maior volume · fonte: ${RK.src || 'CoinGecko'}${RK.src && RK.src !== 'CoinGecko' ? ' (o CoinGecko não respondeu ao navegador agora)' : ''}.`;
  const liquid = RK.cg.filter(c => c[key] != null && (c.vol || 0) >= 1e6);
  const up = liquid.filter(c => c[key] > 0).sort((a, z) => z[key] - a[key]).slice(0, 10), dn = liquid.filter(c => c[key] < 0).sort((a, z) => a[key] - z[key]).slice(0, 10);
  const vol = [...RK.cg].filter(c => c.vol).sort((a, z) => z.vol - a.vol).slice(0, 10);
  const rk = c => c.rank ? `(${c.rank})` : '';
  const ch = (v, d = 1) => `<b class="${cls(v / 100)}">${pct(v / 100, d)}</b>`;
  const card = (title, sub, items) => `<div class="rkc"><h3>${title}</h3><div class="note">${sub}</div><ol>${items || '<li class="dim">Sem dados.</li>'}</ol></div>`;
  let html = card('Mais buscados', 'buscas no CoinGecko, sempre das últimas 24h (a fonte só dá 24h)', RK.trend.slice(0, 10).map(t => rkItem(t.s, t.c24h != null ? ch(t.c24h) : '', rk(t), t.c24h > 0 ? 'pos' : t.c24h < 0 ? 'neg' : '')).join(''));
  html += card('Maiores altas', `variação em ${lbl}, só tokens com mais de US$ 1 mi de volume`, up.map(c => rkItem(c.s, ch(c[key]), rk(c), 'pos')).join(''));
  html += card('Maiores quedas', `variação em ${lbl}`, dn.map(c => rkItem(c.s, ch(c[key]), rk(c), 'neg')).join(''));
  if (P === '24h' || !RK.vol) html += card('Maior volume', 'volume das últimas 24h e quanto ele representa do market cap' + (P !== '24h' ? ' (buscando o volume do período na Binance…)' : ''), vol.map(c => rkItem(c.s, `<b>${usd(c.vol)}</b>`, c.mcap ? br((c.vol / c.mcap * 100).toFixed(0)) + '% do mcap ' + rk(c) : rk(c), c[key] > 0 ? 'pos' : c[key] < 0 ? 'neg' : '')).join(''));
  else { const sk = P === '30d' ? 's30' : 's7'; html += card('Maior volume', `volume somado em ${lbl}, Binance perpétuo (40 maiores)`, [...RK.vol].filter(x => x[sk]).sort((a, z) => z[sk] - a[sk]).slice(0, 10).map(x => rkItem(x.s, `<b>${usd(x[sk])}</b>`, `média ${usd(x[sk]/(P === '30d' ? 30 : 7))}/dia`, x.chg > 0 ? 'pos' : x.chg < 0 ? 'neg' : '')).join('')); }
  const VR = P === '24h' ? {now:x => x.v, ref:x => x.a7, sub:'volume de 24h dividido pela média diária dos 7 dias anteriores', nowL:'hoje', refL:'média 7 dias'}
    : P === '7d' ? {now:x => x.a7, ref:x => x.p7, sub:'média diária dos últimos 7 dias dividida pela média dos 7 dias antes deles', nowL:'média 7 dias', refL:'7 dias antes'}
    : {now:x => x.a30, ref:x => x.p30, sub:'média diária dos últimos 30 dias dividida pela média dos 30 dias antes deles', nowL:'média 30 dias', refL:'30 dias antes'};
  const V = (RK.vol || []).filter(x => VR.now(x) && VR.ref(x)).map(x => ({...x, r:VR.now(x) / VR.ref(x)})).sort((a, z) => z.r - a.r).slice(0, 10);
  html += card('Volume: pico ou movimento que se sustenta', `${VR.sub}, Binance perpétuo. Acima de 3x é pico; perto de 1x é volume normal.`,
    RK.vol ? (V.length ? V.map(x => rkItem(x.s, `<b class="${x.r >= 3 ? 'neg' : x.r >= 1.5 ? '' : 'pos'}">${br(x.r.toFixed(1))}x</b>`, `${usd(VR.now(x))}${P === '24h' ? '' : '/dia'} ${VR.nowL} · ${usd(VR.ref(x))}/dia ${VR.refL} · ${x.r >= 3 ? 'pico' : x.r >= 1.5 ? 'subindo' : x.r < .7 ? 'caindo' : 'estável'}`, x.chg > 0 ? 'pos' : x.chg < 0 ? 'neg' : '')).join('') : '<li class="dim">Sem histórico suficiente para este período.</li>')
      : `<li class="dim">${RK.volErr || 'Buscando os volumes diários na Binance…'}</li>`);
  $('rk').innerHTML = html;
}
$('rkPer').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; RK.per = b.dataset.per; try { localStorage.setItem('rk-per', RK.per); } catch (x) {} drawRank(); drawAmp(); });
rkControls();
$('rkGo').addEventListener('click', () => { loadRank(true); loadAmp(true); });
$('rk').addEventListener('click', e => { const b = e.target.closest('button[data-sym]'); if (!b) return; setTab('resumo'); setSym(b.dataset.sym); scrollTo({top:0, behavior:'smooth'}); });


/* ---------- Resultados dos trades (dados só no navegador) ---------- */
let RES = {v:1, src:[], o:[]}; try { const r = JSON.parse(localStorage.getItem('results') || 'null'); if (r && Array.isArray(r.o)) RES = r; } catch (e) {}
let resYear = localStorage.getItem('res-year') || '';
const saveRES = () => { try { localStorage.setItem('results', JSON.stringify(RES)); return true; } catch (e) { return false; } };
const resKey = x => [String(x[0]).slice(0, 16), x[1], x[2], x[3], x[5], x[6]].join('|');
async function resDecode(txt) {
  txt = String(txt || '').trim();
  if (txt.startsWith('{')) return JSON.parse(txt);
  const m = txt.match(/RESULTADOS1:([A-Za-z0-9+/=\s]+)/); if (!m) throw new Error('Esse texto não parece um código de resultados.');
  const bin = Uint8Array.from(atob(m[1].replace(/\s+/g, '')), c => c.charCodeAt(0));
  const ds = new Blob([bin]).stream().pipeThrough(new DecompressionStream('gzip'));
  return JSON.parse(await new Response(ds).text());
}
function resMerge(d) {
  if (!d || !Array.isArray(d.o)) throw new Error('Código sem ordens.');
  const have = new Set(RES.o.map(resKey)); let add = 0;
  d.o.forEach(x => { if (!Array.isArray(x) || x.length < 11 || !x[0] || !x[1]) return; const k = resKey(x); if (have.has(k)) return; have.add(k); RES.o.push(x); add++; });
  RES.o.sort((a, z) => String(a[0]).localeCompare(String(z[0])));
  (d.src || []).forEach(s => { if (s && !RES.src.some(y => y.nome === s.nome && y.de === s.de && y.ate === s.ate)) RES.src.push(s); });
  return add;
}
async function resImport(txt) {
  const msg = $('resMsg');
  try { const d = await resDecode(txt); const n = resMerge(d); if (!saveRES()) throw new Error('O navegador não deixou salvar.'); msg.innerHTML = `<span class="pos">${n} ordens novas importadas (${d.o.length - n} já estavam aqui).</span>`; $('resIn').value = ''; drawResults(); }
  catch (e) { msg.innerHTML = `<span class="err">${esc(e.message || 'Não consegui ler esse código.')}</span>`; }
}
function resTrades(list) { // junta as ordens em operações: abre com compra (long) ou venda (short) e fecha quando a quantidade zera
  const open = {}, T = [];
  for (const x of list) {
    const [t, s, side, ps, lev, qty, amt, px, pnl, fee, type, ex] = x, k = (ex || 'MEXC') + '|' + s + '|' + ps; let p = open[k];
    if (!p) p = open[k] = {s, ex:ex || 'MEXC', side:ps === 'L' ? 'long' : 'short', lev, q:0, mx:0, pnl:0, fee:0, vol:0, n:0, t0:t, orphan:side !== 'b'};
    if (side === 'b') { p.q += qty; p.mx = Math.max(p.mx, p.q); } else { p.q -= qty; p.pnl += pnl || 0; }
    p.fee += fee || 0; p.vol += amt || 0; p.n++; p.t1 = t;
    if (side === 's' && p.q <= Math.max(1e-9, p.mx*0.005)) { p.net = p.pnl - p.fee; T.push(p); delete open[k]; }
  }
  return {T, open:Object.values(open)};
}
function resChartSVG(M) {
  const W = 760, H = 250, L = 56, R = 46, top = 16, bot = 34, n = M.length || 1, bw = (W - L - R)/n;
  let cum = 0; const cv = M.map(m => (cum += m.net));
  const vmax = Math.max(1, ...M.map(m => Math.abs(m.net))), cmax = Math.max(1, ...cv.map(Math.abs));
  const y0 = top + (H - top - bot)/2, sy = (H - top - bot)/2/vmax, sc = (H - top - bot)/2/cmax;
  const bars = M.map((m, i) => { const h = Math.abs(m.net)*sy, x = L + i*bw + bw*0.18, y = m.net >= 0 ? y0 - h : y0;
    return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${(bw*0.64).toFixed(1)}" height="${Math.max(1, h).toFixed(1)}" fill="${m.net >= 0 ? '#26a69a' : '#ef5350'}"><title>${m.lbl}: ${(m.net < 0 ? '-' : '') + usd(Math.abs(m.net))}</title></rect>` +
      `<text x="${(L + i*bw + bw/2).toFixed(1)}" y="${H - 18}" text-anchor="middle">${m.short}</text>` +
      `<text class="lb" x="${(L + i*bw + bw/2).toFixed(1)}" y="${(m.net >= 0 ? y - 4 : y + h + 12).toFixed(1)}" text-anchor="middle">${Math.abs(m.net) >= 1000 ? br((m.net/1000).toFixed(1)) + ' mil' : Math.round(m.net)}</text>`; }).join('');
  const pts = cv.map((c, i) => `${(L + i*bw + bw/2).toFixed(1)},${(y0 - c*sc).toFixed(1)}`).join(' ');
  return `<svg class="resChart" viewBox="0 0 ${W} ${H}"><line x1="${L}" x2="${W - R}" y1="${y0}" y2="${y0}" stroke="#3a4250"/>` + bars +
    `<polyline points="${pts}" fill="none" stroke="#f0b90b" stroke-width="2"/>${cv.map((c, i) => `<circle cx="${(L + i*bw + bw/2).toFixed(1)}" cy="${(y0 - c*sc).toFixed(1)}" r="3" fill="#f0b90b"><title>Acumulado até ${M[i].lbl}: ${(c < 0 ? '-' : '') + usd(Math.abs(c))}</title></circle>`).join('')}` +
    `<text x="4" y="${top + 4}">mês</text><text x="${W - 4}" y="${top + 4}" text-anchor="end" style="fill:#f0b90b">acumulado ${(cum < 0 ? '-' : '') + usd(Math.abs(cum))}</text></svg>`;
}
function drawResults() {
  const box = $('resBox'); if (!box) return;
  const years = [...new Set(RES.o.map(x => String(x[0]).slice(0, 4)))].sort();
  if (resYear && !years.includes(resYear)) resYear = '';
  if (!resYear && years.length) resYear = years[years.length - 1];
  $('resYear').innerHTML = years.map(y => `<option value="${y}">${y}</option>`).join('') + (years.length > 1 ? '<option value="all">Tudo</option>' : '');
  $('resYear').value = resYear || ''; $('resYear').hidden = !years.length;
  if (!RES.o.length) { $('resImp').hidden = false; box.innerHTML = '<div class="dim">Ainda não há resultados neste navegador. Importe o arquivo ou o código que eu mandar no chat.</div>'; return; }
  const {T: all, open} = resTrades(RES.o), T = all.filter(t => resYear === 'all' || String(t.t1).startsWith(resYear));
  const ords = RES.o.filter(x => resYear === 'all' || String(x[0]).startsWith(resYear));
  const sum = (L, f) => L.reduce((a, x) => a + f(x), 0), W = T.filter(t => t.net > 0), Lo = T.filter(t => t.net <= 0);
  const net = sum(T, t => t.net), gross = sum(T, t => t.pnl), fee = sum(ords, x => x[9] || 0), vol = sum(ords, x => x[6] || 0), gp = sum(W, t => t.net), gl = sum(Lo, t => t.net);
  const best = T.reduce((a, t) => !a || t.net > a.net ? t : a, null), worst = T.reduce((a, t) => !a || t.net < a.net ? t : a, null);
  const MN = ['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'];
  const mk = [...new Set(T.map(t => String(t.t1).slice(0, 7)))].sort();
  const M = mk.map(k => { const L = T.filter(t => String(t.t1).startsWith(k)), O = ords.filter(x => String(x[0]).startsWith(k)), w = L.filter(t => t.net > 0);
    return {k, lbl:MN[+k.slice(5, 7) - 1] + '/' + k.slice(0, 4), short:MN[+k.slice(5, 7) - 1] + (resYear === 'all' ? '/' + k.slice(2, 4) : ''), n:L.length, w:w.length, gp:sum(w, t => t.net), gl:sum(L.filter(t => t.net <= 0), t => t.net), vol:sum(O, x => x[6] || 0), pnl:sum(L, t => t.pnl), fee:sum(O, x => x[9] || 0), net:sum(L, t => t.net)}; });
  const byTok = {}; T.forEach(t => { const b = byTok[t.s] = byTok[t.s] || {s:t.s, n:0, w:0, net:0, vol:0}; b.n++; b.w += t.net > 0; b.net += t.net; b.vol += t.vol; });
  const toks = Object.values(byTok).sort((a, z) => z.net - a.net);
  const side = k => { const L = T.filter(t => t.side === k); return {n:L.length, w:L.filter(t => t.net > 0).length, net:sum(L, t => t.net)}; }, SL = side('long'), SS = side('short');
  const m = v => `<b class="${cls(v)}">${(v < 0 ? '-' : '') + usd(Math.abs(v))}</b>`, pc = (a, b) => b ? br((a/b*100).toFixed(0)) + '%' : '—';
  const dd = t => new Date(String(t).replace(' ', 'T')).toLocaleDateString('pt-BR');
  const posM = M.filter(x => x.net > 0).length;
  const src = RES.src.map(s => `${esc(s.nome)} de ${dd(s.de)} a ${dd(s.ate)}`).join('; ');
  const first = ords[0] && String(ords[0][0]).slice(0, 10), gapStart = resYear !== 'all' && first && first > resYear + '-01-01' ? ` O primeiro extrato começa em ${dd(first)}, então o que foi feito antes disso no ano não entra.` : '';
  const tokRow = b => `<tr><td><button class="link" data-sym="${esc(b.s)}">${esc(b.s)}</button></td><td>${b.n}</td><td>${pc(b.w, b.n)}</td><td>${usd(b.vol)}</td><td>${m(b.net)}</td></tr>`;
  box.innerHTML = `<div class="kpis">${kpi('Resultado depois das taxas', (net < 0 ? '-' : '') + usd(Math.abs(net)), `${T.length} operações fechadas`, cls(net))}` +
    kpi('Lucro das que ganharam', usd(gp), `${W.length} operações · média ${usd(W.length ? gp/W.length : 0)}`, 'pos') +
    kpi('Prejuízo das que perderam', '-' + usd(Math.abs(gl)), `${Lo.length} operações · média -${usd(Lo.length ? Math.abs(gl)/Lo.length : 0)}`, 'neg') +
    kpi('Taxa de acerto', pc(W.length, T.length), `fator de lucro ${gl ? br((gp/Math.abs(gl)).toFixed(2)) : '—'}`) +
    kpi('Volume operado', usd(vol), `${ords.length} ordens executadas`) +
    kpi('Taxas de negociação', '-' + usd(fee), `PNL de fechamento ${(gross < 0 ? '-' : '') + usd(Math.abs(gross))}`) +
    kpi('Meses no positivo', `${posM} de ${M.length}`, M.length ? `melhor ${M.reduce((a, x) => x.net > a.net ? x : a).lbl}` : '') + '</div>' +
    `<div class="socGrid">` +
    sCard('Fechamento mensal <span class="dim">(barras: resultado do mês; linha: acumulado)</span>', resChartSVG(M), 'wide') +
    sCard('Long x short', `<table class="vlT"><thead><tr><th></th><th>Operações</th><th>Acerto</th><th>Resultado</th></tr></thead><tbody><tr><td>Long</td><td>${SL.n}</td><td>${pc(SL.w, SL.n)}</td><td>${m(SL.net)}</td></tr><tr><td>Short</td><td>${SS.n}</td><td>${pc(SS.w, SS.n)}</td><td>${m(SS.net)}</td></tr></tbody></table>` +
      (best ? `<div class="kpis">${kpi('Melhor operação', usd(best.net), `${esc(best.s)} ${best.side} · ${dd(best.t1)}`, 'pos')}${kpi('Pior operação', '-' + usd(Math.abs(worst.net)), `${esc(worst.s)} ${worst.side} · ${dd(worst.t1)}`, 'neg')}</div>` : '')) +
    sCard('Mês a mês', `<div class="scroll"><table class="vlT"><thead><tr><th>Mês</th><th>Operações</th><th>Acerto</th><th>Ganhos</th><th>Perdas</th><th>Volume</th><th>Taxas</th><th>Resultado</th></tr></thead><tbody>${M.map(x => `<tr><td>${x.lbl}</td><td>${x.n}</td><td>${pc(x.w, x.n)}</td><td class="pos">${usd(x.gp)}</td><td class="neg">-${usd(Math.abs(x.gl))}</td><td>${usd(x.vol)}</td><td>-${usd(x.fee)}</td><td>${m(x.net)}</td></tr>`).join('')}<tr><td><b>Total</b></td><td><b>${T.length}</b></td><td>${pc(W.length, T.length)}</td><td class="pos">${usd(gp)}</td><td class="neg">-${usd(Math.abs(gl))}</td><td>${usd(vol)}</td><td>-${usd(fee)}</td><td>${m(net)}</td></tr></tbody></table></div>`, 'wide') +
    sCard('Tokens que mais deram lucro', `<table class="vlT"><thead><tr><th>Token</th><th>Operações</th><th>Acerto</th><th>Volume</th><th>Resultado</th></tr></thead><tbody>${toks.filter(b => b.net > 0).slice(0, 10).map(tokRow).join('') || '<tr><td colspan="5" class="dim">Nenhum.</td></tr>'}</tbody></table>`) +
    sCard('Tokens que mais deram prejuízo', `<table class="vlT"><thead><tr><th>Token</th><th>Operações</th><th>Acerto</th><th>Volume</th><th>Resultado</th></tr></thead><tbody>${toks.filter(b => b.net <= 0).reverse().slice(0, 10).map(tokRow).join('') || '<tr><td colspan="5" class="dim">Nenhum.</td></tr>'}</tbody></table>`) +
    `</div><div class="note">Uma operação vai da primeira ordem de abertura até a quantidade zerar, juntando as entradas e saídas parciais. Resultado = PNL de fechamento da MEXC menos as taxas de negociação. Extratos importados: ${src || '—'}.${gapStart}${open.length ? ` Posições ainda abertas no fim do extrato: ${open.map(o => esc(o.s) + ' ' + o.side).join(', ')}.` : ''}</div>`;
}
$('resImpBtn').addEventListener('click', () => { $('resImp').hidden = !$('resImp').hidden; });
$('resPaste').addEventListener('click', () => resImport($('resIn').value));
$('resFile').addEventListener('change', e => { const f = e.target.files && e.target.files[0]; if (!f) return; f.text().then(resImport); e.target.value = ''; });
$('resYear').addEventListener('change', e => { resYear = e.target.value; try { localStorage.setItem('res-year', resYear); } catch (x) {} drawResults(); });
$('resWipe').addEventListener('click', e => { const b = e.target; if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Toque de novo para apagar tudo'; setTimeout(() => { b.dataset.sure = ''; b.textContent = 'Apagar resultados deste navegador'; }, 5000); return; } RES = {v:1, src:[], o:[]}; saveRES(); b.dataset.sure = ''; b.textContent = 'Apagar resultados deste navegador'; $('resMsg').textContent = 'Resultados apagados deste navegador.'; drawResults(); });
$('resBox').addEventListener('click', e => { const b = e.target.closest('button[data-sym]'); if (!b) return; setTab('resumo'); setSym(b.dataset.sym); scrollTo({top:0, behavior:'smooth'}); });

/* ---------- ranking de amplitude (máxima x mínima) ---------- */
const AMP_URL = 'https://raw.githubusercontent.com/welingtonalicinha-sudo/Trading-WR-Consulting/data/amp.json';
const AMP = {cfg:{how:'d', mc:1e6, ex:'all', mk:'all', v:1e5}, live:null, liveAt:0, robot:null, robotAt:0, kl:{}, klAt:0, busy:false, err:''};
try { Object.assign(AMP.cfg, JSON.parse(localStorage.getItem('amp-cfg') || '{}')); } catch (e) {}
const ampSave = () => { try { localStorage.setItem('amp-cfg', JSON.stringify(AMP.cfg)); } catch (e) {} };
const ampBase = s => String(s).toUpperCase().replace(/^(1000000|100000|10000|1000)(?=[A-Z])/, '');
const AMP_SKIP = /(\d+[LS]|UP|DOWN|BULL|BEAR)$/;
async function ampLive() { // 24h ao vivo, uma chamada por mercado
  const L = {}, put = (ex, m, s, h, l, v) => { if (!(h > 0 && l > 0) || !s || AMP_SKIP.test(s)) return; ((L[ex] = L[ex] || {})[m] = L[ex][m] || {})[s] = {r1:h/l - 1, v}; };
  const jobs = [
    ['Binance','perp', async () => (await getJSON('https://fapi.binance.com/fapi/v1/ticker/24hr')).forEach(x => /USDT$/.test(x.symbol) && put('Binance','perp', x.symbol.replace(/USDT$/, ''), num(x.highPrice), num(x.lowPrice), num(x.quoteVolume)))],
    ['Binance','spot', async () => (await getJSON('https://api.binance.com/api/v3/ticker/24hr')).forEach(x => /USDT$/.test(x.symbol) && num(x.count) > 0 && put('Binance','spot', x.symbol.replace(/USDT$/, ''), num(x.highPrice), num(x.lowPrice), num(x.quoteVolume)))],
    ['Bybit','perp', async () => (await getJSON('https://api.bybit.com/v5/market/tickers?category=linear')).result.list.forEach(x => /USDT$/.test(x.symbol) && put('Bybit','perp', x.symbol.replace(/USDT$/, ''), num(x.highPrice24h), num(x.lowPrice24h), num(x.turnover24h)))],
    ['Bybit','spot', async () => (await getJSON('https://api.bybit.com/v5/market/tickers?category=spot')).result.list.forEach(x => /USDT$/.test(x.symbol) && put('Bybit','spot', x.symbol.replace(/USDT$/, ''), num(x.highPrice24h), num(x.lowPrice24h), num(x.turnover24h)))],
    ['OKX','perp', async () => (await getJSON('https://www.okx.com/api/v5/market/tickers?instType=SWAP')).data.forEach(x => /-USDT-SWAP$/.test(x.instId) && put('OKX','perp', x.instId.replace(/-USDT-SWAP$/, ''), num(x.high24h), num(x.low24h), num(x.volCcy24h)*num(x.last)))],
    ['OKX','spot', async () => (await getJSON('https://www.okx.com/api/v5/market/tickers?instType=SPOT')).data.forEach(x => /-USDT$/.test(x.instId) && put('OKX','spot', x.instId.replace(/-USDT$/, ''), num(x.high24h), num(x.low24h), num(x.volCcy24h)))],
    ['Bitget','perp', async () => (await getJSON('https://api.bitget.com/api/v2/mix/market/tickers?productType=USDT-FUTURES')).data.forEach(x => /USDT$/.test(x.symbol) && put('Bitget','perp', x.symbol.replace(/USDT$/, ''), num(x.high24h), num(x.low24h), num(x.quoteVolume)))],
    ['Bitget','spot', async () => (await getJSON('https://api.bitget.com/api/v2/spot/market/tickers')).data.forEach(x => /USDT$/.test(x.symbol) && put('Bitget','spot', x.symbol.replace(/USDT$/, ''), num(x.high24h), num(x.low24h), num(x.quoteVolume)))],
    ['Gate','perp', async () => (await getJSON('https://api.gateio.ws/api/v4/futures/usdt/tickers')).forEach(x => /_USDT$/.test(x.contract) && put('Gate','perp', x.contract.replace(/_USDT$/, ''), num(x.high_24h), num(x.low_24h), num(x.volume_24h_quote)))],
    ['Gate','spot', async () => (await getJSON('https://api.gateio.ws/api/v4/spot/tickers')).forEach(x => /_USDT$/.test(x.currency_pair) && put('Gate','spot', x.currency_pair.replace(/_USDT$/, ''), num(x.high_24h), num(x.low_24h), num(x.quote_volume)))],
    ['MEXC','all', async () => { const r = await mexcRelay(); for (const m of ['spot','perp']) Object.entries(r[m] || {}).forEach(([s, x]) => put('MEXC', m, s, x.h, x.l, x.v)); }],
  ];
  const fail = [];
  await Promise.all(jobs.map(([e, m, f]) => f().catch(() => fail.push(e + (m === 'all' ? '' : ' ' + m)))));
  return {L, fail};
}
async function ampKlines(rows) { // 7 e 30 dias da Binance e da Bybit quando o robô não tem (elas bloqueiam o servidor do GitHub)
  const todo = rows.slice(0, 160), out = {};
  for (let i = 0; i < todo.length; i += 10) await Promise.all(todo.slice(i, i + 10).map(async x => {
    try {
      const u = x.ex === 'Binance' ? (x.m === 'perp' ? `https://fapi.binance.com/fapi/v1/klines?symbol=${x.s}USDT&interval=1d&limit=31` : `https://api.binance.com/api/v3/klines?symbol=${x.s}USDT&interval=1d&limit=31`)
        : `https://api.bybit.com/v5/market/kline?category=${x.m === 'perp' ? 'linear' : 'spot'}&symbol=${x.s}USDT&interval=D&limit=31`;
      const j = await getJSON(u); const k = (x.ex === 'Binance' ? j : j.result.list).map(r => ({t:+r[0], h:num(r[2]), l:num(r[3])})).filter(r => r.h > 0 && r.l > 0).sort((a, z) => a.t - z.t);
      const f = d => { const s = k.slice(-d); if (s.length < 3) return [null, null]; return [Math.max(...s.map(r => r.h))/Math.min(...s.map(r => r.l)) - 1, s.reduce((a, r) => a + r.h/r.l - 1, 0)/s.length]; };
      const [r7, d7] = f(7), [r30, d30] = f(30); out[x.ex + '|' + x.m + '|' + x.s] = {r7, d7, r30, d30, days:k.length};
    } catch (e) {}
  }));
  return out;
}
async function loadAmp(force) {
  if (AMP.busy) return; AMP.busy = true; $('ampStatus').textContent = 'Buscando os preços de máxima e mínima nas corretoras…';
  try {
    const now = Date.now();
    if (force || !AMP.robot || now - AMP.robotAt > 20*60e3) { try { AMP.robot = await getJSON(AMP_URL + '?t=' + Math.floor(now/600e3), 20000); AMP.robotAt = now; } catch (e) { if (!AMP.robot) AMP.robot = null; } }
    if (force || !AMP.live || now - AMP.liveAt > 60e3) { AMP.live = await ampLive(); AMP.liveAt = now; }
    try { if (!MCAP_OK) await ampMcaps(); } catch (e) {}
    drawAmp();
    const R = AMP.robot && AMP.robot.ex || {}, need = [];
    for (const e of ['Binance','Bybit']) for (const m of ['perp','spot']) if (!(R[e] && R[e][m] && Object.keys(R[e][m]).length)) Object.entries((AMP.live.L[e] || {})[m] || {}).forEach(([s, x]) => { if (x.v >= 1e6) need.push({ex:e, m, s, v:x.v}); });
    if (need.length && (force || now - AMP.klAt > 30*60e3)) { need.sort((a, z) => z.v - a.v); AMP.kl = await ampKlines(need); AMP.klAt = Date.now(); drawAmp(); }
  } catch (e) { AMP.err = 'Não consegui montar o ranking de amplitude agora.'; drawAmp(); }
  finally { AMP.busy = false; }
}
let MCAP = {}, MCAP_OK = false;
async function ampMcaps() {
  const M = {};
  try { const j = await cmcData(); Object.entries(j.coins || {}).forEach(([s, l]) => { const x = (l || [])[0]; if (x && x[7] > 0) M[s.toUpperCase()] = {mc:x[7], src:'CMC'}; }); } catch (e) {}
  (RK.cg || []).forEach(c => { if (!M[c.s] && c.mcap > 0) M[c.s] = {mc:c.mcap, src:'CoinGecko'}; });
  MCAP = M; MCAP_OK = Object.keys(M).length > 100;
}
function ampRows() {
  const P = RK.per, C = AMP.cfg, R = AMP.robot && AMP.robot.ex || {}, L = AMP.live ? AMP.live.L : {}, rows = [];
  const exs = ['Binance','Bybit','OKX','Bitget','Gate','MEXC'];
  for (const e of exs) for (const m of ['spot','perp']) {
    const live = (L[e] || {})[m] || {}, rob = (R[e] || {})[m] || {};
    for (const s of new Set([...Object.keys(live), ...Object.keys(rob)])) {
      if (AMP_SKIP.test(s)) continue;
      const a = live[s], b = rob[s], k = AMP.kl[e + '|' + m + '|' + s], v = a ? a.v : b ? b[5] : null;
      let val = null, alt = null;
      if (P === '24h') val = a ? a.r1 : b ? b[0] : null;
      else { const W = P === '7d' ? [1, 2, 'r7', 'd7'] : [3, 4, 'r30', 'd30'], r = b ? b[W[0]] : k ? k[W[2]] : null, d = b ? b[W[1]] : k ? k[W[3]] : null; val = C.how === 'r' ? r : d; alt = C.how === 'r' ? d : r; }
      if (val == null || !(v >= C.v)) continue;
      rows.push({s, base:ampBase(s), ex:e, m, v, val, alt, days:b ? b[6] : k ? k.days : null});
    }
  }
  return rows;
}
function drawAmp() {
  if (!$('ampT')) return;
  const C = AMP.cfg, P = RK.per, lbl = PERS.find(x => x[0] === P)[1];
  $('ampPer').textContent = '(' + lbl + (P === '24h' ? '' : C.how === 'r' ? ', faixa do período' : ', média por dia') + ')';
  $('ampHow').value = C.how; $('ampEx').value = C.ex; $('ampMk').value = C.mk; $('ampV').value = String(C.v);
  if (document.activeElement !== $('ampMc')) $('ampMc').value = C.mc ? C.mc.toLocaleString('pt-BR') : '';
  document.querySelectorAll('#ampMcP button').forEach(b => b.classList.toggle('on', +b.dataset.mc === C.mc));
  if (C.ex === 'dex') { $('ampT').innerHTML = ''; $('ampStatus').innerHTML = 'Ainda não tenho as DEX neste ranking: não há uma fonte pública e grátis que dê máxima e mínima de todos os tokens de DEX de uma vez. Por enquanto, escolha uma corretora ou "todas".'; return; }
  if (!AMP.live) { $('ampT').innerHTML = ''; $('ampStatus').textContent = AMP.err || 'Buscando os preços de máxima e mínima nas corretoras…'; return; }
  let rows = ampRows().filter(x => (C.ex === 'all' || x.ex === C.ex) && (C.mk === 'all' || x.m === C.mk));
  let noMc = 0;
  rows = rows.map(x => ({...x, mc:MCAP[x.base] ? MCAP[x.base].mc : null})).filter(x => { if (!C.mc) return true; if (x.mc == null) { noMc++; return false; } return x.mc >= C.mc; });
  if (C.ex === 'all') { const best = new Map(); rows.forEach(x => { const y = best.get(x.base); if (!y || x.v > y.v) best.set(x.base, x); }); rows = [...best.values()]; }
  rows.sort((a, z) => z.val - a.val);
  const top = rows.slice(0, 25), R = AMP.robot;
  const miss = P !== '24h' && (!R || !R.ex) ? ' O arquivo de 7 e 30 dias do robô ainda não existe; só aparecem Binance e Bybit, calculadas aqui.' : '';
  $('ampStatus').innerHTML = `${rows.length} tokens passam nos filtros${noMc ? ` · ${noMc} ficaram de fora por não ter market cap conhecido` : ''}${AMP.live.fail.length ? ` · sem resposta agora: ${esc(AMP.live.fail.join(', '))}` : ''}${P !== '24h' && R && R.at ? ` · candles diários de ${new Date(R.at).toLocaleString('pt-BR', {day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit'})}` : ''}.${miss}`;
  const pc = v => v == null ? '—' : br((v*100).toFixed(v >= 10 ? 0 : 1)) + '%';
  $('ampT').innerHTML = `<thead><tr><th>#</th><th>Token</th><th>Amplitude</th>${P === '24h' ? '' : `<th>${C.how === 'r' ? 'Média por dia' : 'Faixa do período'}</th>`}<th>Market cap</th><th>Volume 24h</th><th>Onde</th></tr></thead><tbody>` +
    (top.length ? top.map((x, i) => `<tr><td>${i + 1}</td><td><button data-sym="${esc(x.base)}">${esc(x.base)}</button></td><td><b>${pc(x.val)}</b></td>${P === '24h' ? '' : `<td>${pc(x.alt)}</td>`}<td>${x.mc ? usd(x.mc) : '—'}</td><td>${usd(x.v)}</td><td>${esc(x.ex)} ${x.m === 'perp' ? 'perpétuo' : 'spot'}${x.days != null && x.days < (P === '7d' ? 7 : 30) && P !== '24h' ? ` <span class="dim">(${x.days} dias de gráfico)</span>` : ''}</td></tr>`).join('')
      : `<tr><td colspan="7" class="dim" style="text-align:left">Nenhum token passou nos filtros.</td></tr>`) + '</tbody>';
}
['ampHow','ampEx','ampMk','ampV'].forEach(id => $(id).addEventListener('change', e => { const k = {ampHow:'how', ampEx:'ex', ampMk:'mk', ampV:'v'}[id]; AMP.cfg[k] = k === 'v' ? +e.target.value : e.target.value; ampSave(); drawAmp(); }));
$('ampMc').addEventListener('change', e => { const v = num(String(e.target.value).replace(/\./g, '').replace(',', '.')); AMP.cfg.mc = v > 0 ? v : 0; ampSave(); drawAmp(); });
$('ampMcP').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; AMP.cfg.mc = +b.dataset.mc; ampSave(); drawAmp(); });
$('ampT').addEventListener('click', e => { const b = e.target.closest('button[data-sym]'); if (!b) return; setTab('resumo'); setSym(b.dataset.sym); scrollTo({top:0, behavior:'smooth'}); });


/* ---------- seletor de tokens (campo do topo) ---------- */
const PK = {mode:'perp', ex:'Binance', spot:{}, perp:{}, at:0, busy:false, open:false};
const PK_MODES = [['fav','Favoritos'],['perp','Perpétuo'],['spot','Spot'],['vol','Volume total'],['ex','Por corretora'],['up','Altas 24h'],['down','Quedas 24h'],['social','Social']];
try { const s = JSON.parse(localStorage.getItem('pk-cfg') || '{}'); if (PK_MODES.some(m => m[0] === s.mode)) PK.mode = s.mode; if (EXS.includes(s.ex)) PK.ex = s.ex; } catch (e) {}
const row = (b, p, chg, vol, f = null) => ({b, p, chg, vol, f});
const PK_PERP = {
  Binance: async () => { const [t, pi] = await Promise.all([getJSON('https://fapi.binance.com/fapi/v1/ticker/24hr'), getJSON('https://fapi.binance.com/fapi/v1/premiumIndex').catch(() => [])]);
    const F = new Map(pi.map(x => [x.symbol, num(x.lastFundingRate)]));
    return t.filter(x => /USDT$/.test(x.symbol)).map(x => row(x.symbol.replace(/USDT$/, ''), num(x.lastPrice), chgOf(num(x.lastPrice), num(x.openPrice)), num(x.quoteVolume), F.get(x.symbol) ?? null)); },
  OKX: async () => ((await getJSON('https://www.okx.com/api/v5/market/tickers?instType=SWAP')).data || []).filter(x => /-USDT-SWAP$/.test(x.instId)).map(x => row(x.instId.replace(/-USDT-SWAP$/, ''), num(x.last), chgOf(num(x.last), num(x.open24h)), num(x.volCcy24h) * num(x.last))),
  Bybit: async () => ((await getJSON('https://api.bybit.com/v5/market/tickers?category=linear')).result.list || []).filter(x => /USDT$/.test(x.symbol)).map(x => row(x.symbol.replace(/USDT$/, ''), num(x.lastPrice), num(x.price24hPcnt), num(x.turnover24h), num(x.fundingRate))),
  Bitget: async () => ((await getJSON('https://api.bitget.com/api/v2/mix/market/tickers?productType=USDT-FUTURES')).data || []).filter(x => /USDT$/.test(x.symbol)).map(x => row(x.symbol.replace(/USDT$/, ''), num(x.lastPr), num(x.change24h), num(x.usdtVolume) ?? num(x.quoteVolume), num(x.fundingRate))),
  Gate: async () => (await getJSON('https://api.gateio.ws/api/v4/futures/usdt/tickers')).map(x => row(x.contract.replace(/_USDT$/, ''), num(x.last), num(x.change_percentage) != null ? num(x.change_percentage)/100 : null, num(x.volume_24h_quote), num(x.funding_rate))),
  MEXC: async () => {
    try { return ((await getJSON('https://contract.mexc.com/api/v1/contract/ticker')).data || []).filter(x => /_USDT$/.test(x.symbol)).map(x => row(x.symbol.replace(/_USDT$/, ''), num(x.lastPrice), num(x.riseFallRate), num(x.amount24), num(x.fundingRate))); }
    catch (e) { const j = await mexcRelay(); return Object.entries(j.perp || {}).map(([b, x]) => row(b, x.p, x.chg, x.v, x.f)); }
  }
};
const PK_SPOT = {
  Binance: async () => (await getJSON('https://api.binance.com/api/v3/ticker/24hr?type=MINI')).filter(x => /USDT$/.test(x.symbol)).map(x => row(x.symbol.replace(/USDT$/, ''), num(x.lastPrice), chgOf(num(x.lastPrice), num(x.openPrice)), num(x.quoteVolume))),
  OKX: async () => ((await getJSON('https://www.okx.com/api/v5/market/tickers?instType=SPOT')).data || []).filter(x => /-USDT$/.test(x.instId)).map(x => row(x.instId.replace(/-USDT$/, ''), num(x.last), chgOf(num(x.last), num(x.open24h)), num(x.volCcy24h))),
  Bybit: async () => ((await getJSON('https://api.bybit.com/v5/market/tickers?category=spot')).result.list || []).filter(x => /USDT$/.test(x.symbol)).map(x => row(x.symbol.replace(/USDT$/, ''), num(x.lastPrice), num(x.price24hPcnt), num(x.turnover24h))),
  Bitget: async () => ((await getJSON('https://api.bitget.com/api/v2/spot/market/tickers')).data || []).filter(x => /USDT$/.test(x.symbol)).map(x => row(x.symbol.replace(/USDT$/, ''), num(x.lastPr), num(x.change24h), num(x.quoteVolume))),
  Gate: async () => (await getJSON('https://api.gateio.ws/api/v4/spot/tickers')).filter(x => /_USDT$/.test(x.currency_pair)).map(x => row(x.currency_pair.replace(/_USDT$/, ''), num(x.last), num(x.change_percentage) != null ? num(x.change_percentage)/100 : null, num(x.quote_volume))),
  MEXC: async () => {
    try { return (await getJSON('https://api.mexc.com/api/v3/ticker/24hr')).filter(x => /USDT$/.test(x.symbol)).map(x => row(x.symbol.replace(/USDT$/, ''), num(x.lastPrice), chgOf(num(x.lastPrice), num(x.openPrice)), num(x.quoteVolume))); }
    catch (e) { const j = await mexcRelay(); return Object.entries(j.spot || {}).map(([b, x]) => row(b, x.p, chgOf(x.p, x.o), x.v)); }
  }
};
async function loadPicker(force) {
  if (PK.busy || (!force && PK.at && Date.now() - PK.at < 2*60e3)) { drawPicker(); return; }
  PK.busy = true; $('pkNote').textContent = 'Buscando as listas das corretoras…';
  const jobs = [];
  EXS.forEach(ex => {
    jobs.push(PK_PERP[ex]().then(r => { PK.perp[ex] = r.filter(x => x.vol && !STABLE.has(x.b)); drawPicker(); }).catch(() => { PK.perp[ex] = PK.perp[ex] || null; }));
    jobs.push(PK_SPOT[ex]().then(r => { PK.spot[ex] = r.filter(x => x.vol && !STABLE.has(x.b)); drawPicker(); }).catch(() => { PK.spot[ex] = PK.spot[ex] || null; }));
  });
  await Promise.all(jobs);
  PK.at = Date.now(); PK.busy = false; drawPicker(); if (st.tab === 'favs') { drawFavs(); loadFavSummary(); }
}
/* junta as corretoras: volume somado, preço e variação da corretora com mais volume */
function merged(kind) {
  const M = new Map();
  const add = (list, ex, k) => (list || []).forEach(x => { let m = M.get(x.b); if (!m) { m = {b:x.b, vol:0, top:0, p:null, chg:null, exs:[], fsum:0, fw:0}; M.set(x.b, m); }
    m.vol += x.vol || 0; if (x.f != null && x.vol) { m.fsum += x.f*x.vol; m.fw += x.vol; } if (!m.exs.includes(ex)) m.exs.push(ex); if ((x.vol || 0) > m.top) { m.top = x.vol; m.p = x.p; m.chg = x.chg; } });
  EXS.forEach(ex => { if (kind !== 'spot') add(PK.perp[ex], ex); if (kind !== 'perp') add(PK.spot[ex], ex); });
  return [...M.values()];
}
function pickerRows() {
  const q = $('sym').value.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  const typing = PK.typed && q && q !== st.sym;
  if (typing) return {rows:merged('all').filter(x => x.b.startsWith(q)).sort((a, z) => z.vol - a.vol).slice(0, 10), note:`Tokens que começam com ${q}, pelo volume total.`};
  const M = PK.mode;
  if (M === 'fav') { const all = new Map(merged('all').map(x => [x.b, x])); return {rows:FAVS.map(b => ({b, ...(all.get(b) || {})})), note:FAVS.length ? 'Seus favoritos.' : 'Nenhum favorito ainda: use a estrela ao lado do token.'}; }
  if (M === 'perp') return {rows:merged('perp').sort((a, z) => z.vol - a.vol).slice(0, 10), note:'Top 10 por volume de perpétuo, somando as 6 corretoras.'};
  if (M === 'spot') return {rows:merged('spot').sort((a, z) => z.vol - a.vol).slice(0, 10), note:'Top 10 por volume spot, somando as 6 corretoras.'};
  if (M === 'vol') return {rows:merged('all').sort((a, z) => z.vol - a.vol).slice(0, 10), note:'Top 10 por volume total (spot + perpétuo) nas 6 corretoras.'};
  if (M === 'ex') {
    const all = [...(PK.perp[PK.ex] || []).map(x => ({...x, k:'perp'})), ...(PK.spot[PK.ex] || []).map(x => ({...x, k:'spot'}))];
    const M2 = new Map(); all.forEach(x => { const m = M2.get(x.b) || {b:x.b, vol:0, top:0}; m.vol += x.vol; if (x.vol > m.top) { m.top = x.vol; m.p = x.p; m.chg = x.chg; } M2.set(x.b, m); });
    const blocked = PK.perp[PK.ex] === null && PK.spot[PK.ex] === null;
    return {rows:[...M2.values()].sort((a, z) => z.vol - a.vol).slice(0, 10), note:blocked ? `Sem acesso à ${PK.ex} agora.` : `Top 10 por volume na ${PK.ex} (spot + perpétuo).`};
  }
  if (M === 'up' || M === 'down') {
    const L = merged('perp').filter(x => x.chg != null && x.vol >= 5e6 && (M === 'up' ? x.chg > 0 : x.chg < 0));
    return {rows:L.sort((a, z) => M === 'up' ? z.chg - a.chg : a.chg - z.chg).slice(0, 10), note:`Maiores ${M === 'up' ? 'altas' : 'quedas'} de perpétuo em 24h, só tokens com mais de US$ 5 mi de volume.`};
  }
  if (M === 'social') {
    const all = new Map(merged('all').map(x => [x.b, x]));
    if (!RK.at && !RK.busy) loadRank();
    return {rows:RK.trend.slice(0, 10).map(t => ({b:t.s, ...(all.get(t.s) || {}), chg:(all.get(t.s) || {}).chg ?? (t.c24h != null ? t.c24h/100 : null)})), note:'Top 10 mais buscados no CoinGecko nas últimas 24h.'};
  }
  return {rows:[], note:''};
}
function drawPicker() {
  if (!PK.open) return;
  $('pkModes').innerHTML = PK_MODES.map(([k, l]) => `<button data-mode="${k}" class="${k === PK.mode && !PK.typed ? 'on' : ''}">${l}</button>`).join('');
  $('pkExBar').hidden = PK.mode !== 'ex';
  if (!$('pkEx').options.length) $('pkEx').innerHTML = EXS.map(e => `<option>${e}</option>`).join('');
  $('pkEx').value = PK.ex;
  const {rows, note} = pickerRows();
  $('pkList').innerHTML = '<thead><tr><th class="rnk">#</th><th></th><th class="name">Token</th><th>Preço</th><th>24h</th><th>Volume</th></tr></thead><tbody>' +
    (rows.length ? rows.map((r, i) => `<tr data-sym="${esc(r.b)}"><td class="rnk">${i + 1}</td><td>${starBtn(r.b)}</td><td class="name"><b>${esc(r.b)}</b></td><td>${px(r.p)}</td><td class="${cls(r.chg)}">${pct(r.chg)}</td><td>${usd(r.vol || null)}</td></tr>`).join('')
      : `<tr><td colspan="6" class="dim" style="text-align:left">${PK.busy || (PK.mode === 'social' && RK.busy) ? 'Carregando…' : 'Nada encontrado.'}</td></tr>`) + '</tbody>';
  $('pkNote').textContent = note + (PK.busy ? ' Carregando o resto das corretoras…' : '');
}
function openPicker() { if (PK.open) return; PK.open = true; PK.typed = false; $('picker').hidden = false; $('sym').select(); drawPicker(); loadPicker(); }
function closePicker() { PK.open = false; $('picker').hidden = true; $('sym').value = st.sym; }
$('sym').addEventListener('focus', openPicker);
$('sym').addEventListener('click', openPicker);
$('sym').addEventListener('input', () => { PK.typed = true; drawPicker(); });
$('sym').addEventListener('change', () => { if (PK.open) closePicker(); });
$('sym').addEventListener('keydown', e => { if (e.key === 'Escape') { closePicker(); $('sym').blur(); } });
$('pkModes').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; PK.mode = b.dataset.mode; PK.typed = false; $('sym').value = st.sym;
  try { localStorage.setItem('pk-cfg', JSON.stringify({mode:PK.mode, ex:PK.ex})); } catch (x) {} drawPicker(); });
$('pkEx').addEventListener('change', () => { PK.ex = $('pkEx').value; try { localStorage.setItem('pk-cfg', JSON.stringify({mode:PK.mode, ex:PK.ex})); } catch (x) {} drawPicker(); });
$('pkList').addEventListener('mousedown', e => e.preventDefault());
$('pkList').addEventListener('click', e => { const sb = e.target.closest('button[data-fav]'); if (sb) { toggleFav(sb.dataset.fav); drawPicker(); return; } const tr = e.target.closest('tr[data-sym]'); if (!tr) return; const s = tr.dataset.sym; closePicker(); $('sym').blur(); setSym(s); });
document.addEventListener('pointerdown', e => { if (PK.open && !e.target.closest('.pickWrap')) closePicker(); });


/* ---------- favoritos ---------- */
let FAVS = [];
try { FAVS = JSON.parse(localStorage.getItem('favs') || '[]').filter(x => typeof x === 'string'); } catch (e) {}
const FS = {};
const starSvg = on => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.8l2.85 5.9 6.45.85-4.72 4.5 1.2 6.4L12 17.35l-5.78 3.1 1.2-6.4-4.72-4.5 6.45-.85z" fill="${on ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>`;
const starBtn = b => { const on = FAVS.includes(b); return `<button class="star${on ? ' is-fav' : ''}" data-fav="${esc(b)}" aria-label="${on ? 'Tirar' : 'Adicionar'} ${esc(b)} ${on ? 'dos' : 'aos'} favoritos" title="Favoritos">${starSvg(on)}</button>`; };
const saveFavs = () => { try { localStorage.setItem('favs', JSON.stringify(FAVS)); } catch (e) {} };
function favBtn() { const on = FAVS.includes(st.sym); $('favBtn').innerHTML = starSvg(on); $('favBtn').classList.toggle('is-fav', on);
  $('favBtn').setAttribute('aria-label', on ? 'Tirar dos favoritos' : 'Adicionar aos favoritos'); }
function toggleFav(s, force) {
  s = String(s).toUpperCase().replace(/[^A-Z0-9]/g, ''); if (!s) return;
  const has = FAVS.includes(s), want = force ?? !has;
  if (want && !has) FAVS.push(s); if (!want && has) FAVS = FAVS.filter(x => x !== s);
  saveFavs(); favBtn(); drawFavs(); if (want) loadFavSummary();
}
/* onde achar velas diárias do token: perpétuo primeiro, na corretora de mais volume */
function bestSource(b) {
  for (const m of ['perp', 'spot']) {
    const L = EXS.map(ex => ({ex, r:((m === 'perp' ? PK.perp : PK.spot)[ex] || []).find(x => x.b === b)})).filter(x => x.r).sort((a, z) => z.r.vol - a.r.vol);
    if (L.length && L[0].ex !== 'MEXC') return {ex:L[0].ex, m};
    if (L.length > 1) return {ex:L[1].ex, m};
  }
  return null;
}
let favBusy = false;
async function loadFavSummary() {
  if (favBusy || !FAVS.length) { drawFavs(); return; }
  favBusy = true;
  if (!PK.at) await loadPicker();
  await Promise.all(FAVS.slice(0, 30).map(async b => {
    if (FS[b] && Date.now() - FS[b].at < 10*60e3) return;
    const src = bestSource(b);
    if (!src) { FS[b] = {at:Date.now(), none:true}; return; }
    try {
      const k = (await candles(src.ex, src.m, b, '1d', 100)).filter(x => x.close != null).sort((a, z) => a.time - z.time);
      const c = k.map(x => x.close), last = c[c.length-1];
      const e21 = ema(c, 21).pop(), e50 = ema(c, 50).pop(), r = rsi(c).pop();
      const prev = k.slice(-8, -1).map(x => x.vol || 0), avg = prev.length ? sum(prev)/prev.length : null;
      FS[b] = {at:Date.now(), ex:src.ex, m:src.m, rsi:r, c7:c.length > 7 ? chgOf(last, c[c.length-8]) : null,
        trend:e21 != null && e50 != null ? (last > e21 && e21 > e50 ? 'alta' : last < e21 && e21 < e50 ? 'baixa' : 'lateral') : (e21 != null ? (last > e21 ? 'acima da EMA 21' : 'abaixo da EMA 21') : 'pouco histórico'),
        vr:avg ? (k[k.length-1].vol || 0)/avg : null};
    } catch (e) { FS[b] = {at:Date.now(), err:true}; }
    drawFavs();
  }));
  favBusy = false; drawFavs();
}
function drawFavs() {
  favBtn();
  if (!FAVS.length) { $('tFav').innerHTML = ''; $('favStatus').textContent = 'Nenhum favorito ainda. Adicione pelo campo acima ou pela estrela ao lado do token.'; return; }
  const all = new Map(merged('all').map(x => [x.b, x])), perp = new Map(merged('perp').map(x => [x.b, x]));
  $('favStatus').textContent = PK.at ? `${FAVS.length} favorito(s) · preços de ${new Date(PK.at).toLocaleTimeString('pt-BR')}` : 'Buscando os preços…';
  $('tFav').innerHTML = '<thead><tr><th class="name">Token</th><th>Preço</th><th>24h</th><th>7 dias</th><th>Volume 24h</th><th>Funding</th><th>Tendência 1d</th><th>RSI 1d</th><th>Vol. hoje</th><th></th></tr></thead><tbody>' +
    FAVS.map(b => {
      const a = all.get(b) || {}, p = perp.get(b) || {}, f = p.fw ? p.fsum/p.fw : null, S = FS[b] || {};
      const tr = S.trend ? `<span class="${S.trend === 'alta' ? 'pos' : S.trend === 'baixa' ? 'neg' : ''}">${S.trend}</span>` : S.none ? '<span class="dim">não achei</span>' : S.err ? '<span class="dim">sem resposta</span>' : '<span class="dim">…</span>';
      return `<tr data-sym="${esc(b)}"><td class="name"><b>${esc(b)}</b></td><td>${px(a.p)}</td><td class="${cls(a.chg)}">${pct(a.chg)}</td><td class="${cls(S.c7)}">${pct(S.c7, 1)}</td>` +
        `<td>${usd(a.vol || null)}</td><td class="${cls(f)}">${pct(f, 4)}</td><td>${tr}</td><td>${S.rsi != null ? S.rsi.toFixed(0) : '—'}</td>` +
        `<td class="${S.vr >= 3 ? 'neg' : S.vr >= 1.5 ? 'pos' : ''}">${S.vr != null ? br(S.vr.toFixed(1)) + 'x' : '—'}</td><td><button class="rm" data-rm="${esc(b)}" aria-label="Tirar ${esc(b)} dos favoritos">×</button></td></tr>`;
    }).join('') + '</tbody>';
}
$('favBtn').addEventListener('click', () => toggleFav(st.sym));
$('favAddBtn').addEventListener('click', () => { toggleFav($('favAdd').value, true); $('favAdd').value = ''; });
$('favAdd').addEventListener('keydown', e => { if (e.key === 'Enter') { toggleFav($('favAdd').value, true); $('favAdd').value = ''; } });
$('tFav').addEventListener('click', e => {
  const rm = e.target.closest('button[data-rm]'); if (rm) { toggleFav(rm.dataset.rm, false); return; }
  const tr = e.target.closest('tr[data-sym]'); if (tr) { setTab('resumo'); setSym(tr.dataset.sym); scrollTo({top:0, behavior:'smooth'}); }
});


/* ---------- simulação Wyckoff (cenário, não previsão) ---------- */
let wykLines = [], wykPath = null, wykZones = [];
const quant = (a, q) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.max(0, Math.floor(q*(s.length - 1))))] : null; };
const fmtWhen = t => { const d = new Date(t*1000); return ['1d','1w','1M'].includes(st.tf) ? d.toLocaleDateString('pt-BR') : d.toLocaleString('pt-BR', {day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit'}); };
function wyckoff(k, N, mode) {
  if (k.length < 30) return {err:'Poucos candles neste tempo gráfico para montar a faixa. Tente um tempo menor.'};
  N = Math.max(20, Math.min(N, k.length - 1));
  const W = k.slice(-N), base = W.slice(0, -3);
  const S = quant(base.map(x => x.low), 0.1), R = quant(base.map(x => x.high), 0.9), H = R - S;
  if (!(H > 0)) return {err:'Não achei uma faixa nesse trecho.'};
  const medV = quant(W.map(x => x.vol || 0), 0.5) || 0, mid = (S + R)/2;
  /* acumulação vem depois de queda; distribuição vem depois de alta */
  let dir = mode === 'acc' || mode === 'dist' ? mode : null, why = '';
  if (!dir) {
    const pre = k.slice(Math.max(0, k.length - 2*N), k.length - N);
    if (pre.length >= 10) { const pm = quant(pre.map(x => x.close), 0.5); dir = pm < mid ? 'dist' : 'acc'; why = pm < mid ? 'o preço vinha de baixo antes da faixa' : 'o preço vinha de cima antes da faixa'; }
    else { dir = W[0].close < mid ? 'dist' : 'acc'; why = W[0].close < mid ? 'a faixa começou na parte de baixo' : 'a faixa começou na parte de cima, como num token novo que estreou alto'; }
  }
  const firstPart = W.slice(0, Math.max(5, Math.floor(W.length*0.6)));
  const heavy = firstPart.filter(x => (x.vol || 0) >= 1.5*medV);
  const after = t => W.filter(x => x.time > t);
  const last = k[k.length - 1], price = last.close;
  const common = {N, S, R, H, medV, price, last, dir, auto:!(mode === 'acc' || mode === 'dist'), why};
  if (dir === 'acc') {
    const sc = (heavy.length ? heavy : firstPart).reduce((a, x) => x.low < a.low ? x : a);
    const springs = after(sc.time).filter(x => x.low < S && x.close > S);
    const spring = springs.length ? springs[springs.length - 1] : null;
    const test = spring ? after(spring.time).find(x => x.low <= S + 0.25*H && x.low > spring.low && (x.vol || 0) < medV) : null;
    const sos = after((spring || sc).time).find(x => x.close > R && (x.vol || 0) >= 1.5*medV) || null;
    const lps = sos ? after(sos.time).find(x => x.low <= R + 0.05*H && x.close > R - 0.15*H && (x.vol || 0) < medV) || null : null;
    const inv = springs.length ? Math.min(...springs.map(x => x.low)) : Math.min(...W.map(x => x.low));
    const T1 = R + H;
    let phase, broken = false;
    if (price < inv) { broken = true; phase = 'Cenário caiu: o preço fechou abaixo do fundo que sustentava a acumulação.'; }
    else if (sos && price > R + 0.5*H) phase = 'Fase E: o preço já saiu da faixa e está em tendência de alta.';
    else if (sos) phase = lps ? 'Fase D: houve rompimento com volume e a volta para testar a resistência (LPS). O cenário espera a alta seguir até o alvo.' : 'Fase D: houve rompimento da resistência com volume. Falta a volta para testar a resistência (LPS) e seguir.';
    else if (spring && test) phase = 'Fase C para D: houve spring e teste com volume baixo. Falta o rompimento da resistência com volume.';
    else if (spring) phase = 'Fase C: houve spring. Falta um teste com volume baixo e depois o rompimento.';
    else phase = 'Fase B: o preço está construindo a faixa. Ainda não houve spring nem rompimento.';
    const marks = [{x:sc, pos:'belowBar', c:'#ef5350', s:'arrowUp', t:'SC'}];
    if (spring) marks.push({x:spring, pos:'belowBar', c:'#f0b90b', s:'arrowUp', t:'Spring'});
    if (test) marks.push({x:test, pos:'belowBar', c:'#d2a8ff', s:'circle', t:'Teste'});
    if (sos) marks.push({x:sos, pos:'aboveBar', c:'#2ea043', s:'arrowDown', t:'SOS'});
    if (lps) marks.push({x:lps, pos:'belowBar', c:'#2ea043', s:'circle', t:'LPS'});
    const ev = [`Clímax de venda (SC) em ${fmtWhen(sc.time)}, fundo ${px(sc.low)}`,
      spring ? `Spring em ${fmtWhen(spring.time)}: pavio até ${px(spring.low)} e fechamento de volta dentro da faixa` : 'Spring: ainda não houve',
      test ? `Teste com volume baixo em ${fmtWhen(test.time)}` : 'Teste com volume baixo: ainda não houve',
      sos ? `Rompimento da resistência com volume (SOS) em ${fmtWhen(sos.time)}` : 'Rompimento da resistência com volume (SOS): ainda não houve'];
    if (sos) ev.push(lps ? `Volta para testar a resistência (LPS) em ${fmtWhen(lps.time)}` : 'Volta para testar a resistência (LPS): ainda não houve');
    return {...common, early:spring, brk:sos, inv, T1, phase, broken, marks, ev};
  }
  /* distribuição: BC, AR, ST, UTAD, SOW, LPSY. O topo mais alto da faixa é sempre o BC ou o UTAD. */
  const top = W.reduce((a, x) => x.high > a.high ? x : a);
  let bc = (heavy.length ? heavy : firstPart).reduce((a, x) => x.high > a.high ? x : a), utadTop = null;
  if (top !== bc) {
    if (top.time > bc.time && top.high > bc.high*1.05 && W.some(x => x.time > top.time && x.close < bc.high)) utadTop = top;
    else bc = top;
  }
  const Rd = utadTop ? bc.high : Math.min(R, bc.high);
  const arWin = after(bc.time).filter(x => !utadTop || x.time < utadTop.time).slice(0, Math.max(5, Math.floor(N*0.35)));
  const ar = arWin.length ? arWin.reduce((a, x) => x.low < a.low ? x : a) : null;
  const Sd = ar && ar.low < Rd ? ar.low : S, Hd = Rd - Sd;
  if (!(Hd > 0)) return {err:'Não achei uma faixa de distribuição nesse trecho. Mude o número de candles.'};
  const stt = ar ? after(ar.time).find(x => (!utadTop || x.time < utadTop.time) && x.high >= Rd - 0.15*Hd && x.high <= bc.high*1.02 && (x.vol || 0) < medV) || null : null;
  const utads = after(bc.time).filter(x => x.high > Rd && x.close < Rd);
  const utad = utadTop || (utads.length ? utads[utads.length - 1] : null);
  const sow = after((utad || stt || ar || bc).time).find(x => x.close < Sd && (x.vol || 0) >= 1.5*medV) || null;
  const lpsy = sow ? after(sow.time).find(x => x.high >= Sd - 0.05*Hd && x.close < Sd + 0.15*Hd && (x.vol || 0) < medV) || null : null;
  const inv = top.high;
  const logT = Sd - Hd <= 0.2*Sd, T1 = logT ? Sd*Sd/Rd : Sd - Hd;
  let phase, broken = false;
  if (price > inv) { broken = true; phase = 'Cenário caiu: o preço fechou acima do topo mais alto da faixa, que segurava a distribuição.'; }
  else if (sow && price < Sd - 0.5*(Sd - T1)) phase = 'Fase E: o preço já saiu da faixa e está em tendência de baixa.';
  else if (sow) phase = lpsy ? 'Fase D: houve sinal de fraqueza (SOW) e o repique fraco (LPSY). O cenário espera a queda seguir até o alvo.' : 'Fase D: houve sinal de fraqueza (SOW), a perda do suporte com volume. Falta o repique fraco (LPSY) até perto do suporte perdido, e então a queda seguir.';
  else if (utad && price < Sd) phase = 'Fase C para D: houve UTAD e o preço já está abaixo do suporte, mas sem volume forte. Um SOW com volume confirma; um repique fraco até o suporte seria o LPSY.';
  else if (utad) phase = 'Fase C: houve UTAD, um rompimento falso do topo que voltou para dentro da faixa. Falta a perda do suporte com volume (SOW).';
  else phase = 'Fase B: o preço está construindo a faixa de distribuição. Ainda não houve UTAD nem perda do suporte.';
  const marks = [{x:bc, pos:'aboveBar', c:'#ef5350', s:'arrowDown', t:'BC'}];
  if (ar) marks.push({x:ar, pos:'belowBar', c:'#8b949e', s:'arrowUp', t:'AR'});
  if (stt) marks.push({x:stt, pos:'aboveBar', c:'#d2a8ff', s:'circle', t:'ST'});
  if (utad) marks.push({x:utad, pos:'aboveBar', c:'#f0b90b', s:'arrowDown', t:'UTAD'});
  if (sow) marks.push({x:sow, pos:'belowBar', c:'#ef5350', s:'arrowDown', t:'SOW'});
  if (lpsy) marks.push({x:lpsy, pos:'aboveBar', c:'#ff7b72', s:'circle', t:'LPSY'});
  const ev = [`Clímax de compra (BC) em ${fmtWhen(bc.time)}, topo ${px(bc.high)}${bc === top ? ', o topo mais alto da faixa' : ''}`,
    ar ? `Reação automática (AR) em ${fmtWhen(ar.time)}, fundo ${px(ar.low)}, que marca o suporte da faixa` : 'Reação automática (AR): ainda não houve',
    stt ? `Teste secundário (ST) em ${fmtWhen(stt.time)}: voltou perto do topo com volume baixo` : 'Teste secundário (ST) com volume baixo: não achei',
    utad ? `UTAD em ${fmtWhen(utad.time)}: pavio até ${px(utad.high)}${utad === top ? ', o topo mais alto da faixa,' : ''} e volta para dentro da faixa` : 'UTAD (rompimento falso do topo): ainda não houve',
    sow ? `Sinal de fraqueza (SOW) em ${fmtWhen(sow.time)}: fechou abaixo do suporte com volume` : 'Sinal de fraqueza (SOW), perda do suporte com volume: ainda não houve'];
  if (sow) ev.push(lpsy ? `Repique fraco (LPSY) em ${fmtWhen(lpsy.time)}, com volume baixo` : 'Repique fraco (LPSY) até perto do suporte perdido: ainda não houve');
  ev.push(`Invalidação no topo mais alto da faixa, ${px(top.high)} em ${fmtWhen(top.time)}.`);
  if (logT) ev.push('A altura da faixa é maior que o próprio suporte, então o alvo usa a mesma queda em porcentagem (escala log) em vez de suporte menos a altura.');
  return {...common, S:Sd, R:Rd, H:Hd, early:utad, brk:sow, inv, T1, phase, broken, marks, ev};
}
/* zonas: acumulação = compra no spring/teste (C) e na volta à resistência (D); distribuição = venda no UTAD (C) e no LPSY (D) */
function wykEntryZones(W) {
  const inZone = (lo, hi) => W.price >= lo && W.price <= hi;
  if (W.dir === 'dist') {
    const stopC = W.inv*1.01;
    let cHi = Math.min(W.R + 0.05*W.H, W.inv*0.995), cLo = W.R - 0.15*W.H;
    if (cHi <= cLo) cHi = W.R + 0.02*W.H;
    const dLo = W.S - 0.03*W.H, dHi = W.S + 0.12*W.H, stopD = W.S + 0.25*W.H;
    const rr = (lo, hi, stop) => { const e = (lo + hi)/2, risk = stop - e, rew = e - W.T1; return {e, risk, rew, ratio:risk > 0 ? rew/risk : null}; };
    return {
      c:{lo:cLo, hi:cHi, stop:stopC, ...rr(cLo, cHi, stopC), show:!W.brk && (W.early || W.price > W.S), solid:!!W.early, now:inZone(cLo, cHi)},
      d:{lo:dLo, hi:dHi, stop:stopD, ...rr(dLo, dHi, stopD), show:true, solid:!!W.brk, now:!!W.brk && inZone(dLo, dHi)}
    };
  }
  const stopC = W.inv*0.99;
  let cLo = Math.max(W.S - 0.05*W.H, W.inv*1.005), cHi = W.S + 0.15*W.H;
  if (cLo >= cHi) cLo = W.S - 0.02*W.H;
  const dLo = W.R - 0.12*W.H, dHi = W.R + 0.03*W.H, stopD = W.S + 0.5*W.H;
  const rr = (lo, hi, stop) => { const e = (lo + hi)/2, risk = e - stop, rew = W.T1 - e; return {e, risk, rew, ratio:risk > 0 ? rew/risk : null}; };
  return {
    c:{lo:cLo, hi:cHi, stop:stopC, ...rr(cLo, cHi, stopC), show:!W.brk && (W.early || W.price < W.R), solid:!!W.early, now:inZone(cLo, cHi)},
    d:{lo:dLo, hi:dHi, stop:stopD, ...rr(dLo, dHi, stopD), show:true, solid:!!W.brk, now:!!W.brk && inZone(dLo, dHi)}
  };
}
function zonesHTML(W, Z) {
  const r = z => z.ratio != null ? br(z.ratio.toFixed(1)) + ' para 1' : '—', dist = W.dir === 'dist';
  const row = (name, z, when) => `<li><b>${name}:</b> ${px(z.lo)} a ${px(z.hi)} · stop ${dist ? 'acima' : 'abaixo'} de ${px(z.stop)} (${pct(chgOf(z.stop, z.e), 1)} da entrada média) · risco/retorno até o alvo ${r(z)}. ${when}${z.now ? ' <b class="pos">O preço está dentro desta zona agora.</b>' : ''}</li>`;
  const items = [];
  if (dist) {
    if (Z.c.show) items.push(row('Venda agressiva (fase C, no UTAD)', Z.c, W.early ? 'Já houve UTAD: a venda vale num novo teste do topo que falhe com volume baixo, dentro da faixa vermelha.' : 'Ainda sem UTAD: a faixa vermelha clara mostra onde um rompimento falso do topo costuma acontecer.'));
    items.push(row('Venda mais segura (fase D, no repique fraco LPSY)', Z.d, W.brk ? 'Já houve SOW: a venda vale no repique até a faixa vermelha, se o volume for baixo na subida.' : 'Zona prevista, em vermelho tracejado: só vale depois da perda do suporte com volume (SOW).'));
    return `<h3 style="margin-top:10px">Zonas de venda (short)</h3><ul>${items.join('')}</ul>`;
  }
  if (Z.c.show) items.push(row('Entrada agressiva (fase C, no spring e no teste)', Z.c, W.early ? 'Já houve spring: a entrada vale no teste com volume baixo dentro da faixa verde.' : 'Ainda sem spring: a faixa verde clara mostra onde ele deveria acontecer.'));
  items.push(row('Entrada mais segura (fase D, volta para testar a resistência)', Z.d, W.brk ? 'Já houve rompimento com volume: a entrada vale na volta do preço até a faixa verde, se o volume cair na volta.' : 'Zona prevista, em verde tracejado: só vale depois de um rompimento da resistência com volume.'));
  return `<h3 style="margin-top:10px">Zonas de entrada</h3><ul>${items.join('')}</ul>`;
}
function wykClear() {
  if (!cs) return;
  wykLines.forEach(l => { try { cs.removePriceLine(l); } catch (e) {} }); wykLines = [];
  if (wykPath) { try { chart.removeSeries(wykPath); } catch (e) {} wykPath = null; }
  wykZones.forEach(z => { try { chart.removeSeries(z); } catch (e) {} }); wykZones = [];
}
function drawWyckoff() {
  if (!chart) return;
  wykClear();
  $('wyk').hidden = !st.wyk; $('wykNBox').hidden = !st.wyk;
  if (!st.wyk) return;
  const W = wyckoff(D.candles, st.wykN || 60, st.wykMode || 'auto');
  if (W.err) { $('wyk').innerHTML = `<h3>Simulação Wyckoff</h3><div class="dim">${esc(W.err)}</div>`; return; }
  const dist = W.dir === 'dist', tt = x => x.time + tz, line = (price, color, title, style = 2) => wykLines.push(cs.createPriceLine({price, color, lineWidth:1, lineStyle:style, axisLabelVisible:true, title}));
  line(W.R, '#58a6ff', 'Resistência'); line(W.S, '#58a6ff', 'Suporte'); line(W.inv, '#ef5350', 'Invalidação', 1);
  if (!W.broken) line(W.T1, '#2ea043', W.H/W.S > 1 ? 'Alvo (pouco confiável)' : 'Alvo');
  const mk = W.marks.slice(); mk.push({x:D.candles[D.candles.length - W.N], pos:'aboveBar', c:'#8b949e', s:'square', t:'Início da faixa'});
  M.markers.push(...mk.map(m => ({time:tt(m.x), position:m.pos, color:m.c, shape:m.s, text:m.t})));
  const step = TFSEC[st.tf] || 86400;
  if (!W.broken) {
    const n = Math.max(3, Math.round(W.N*0.12)), pts = [[0, W.price]];
    if (!dist) {
      if (!W.brk && !W.early) pts.push([n, W.S + 0.05*W.H]);
      if (!W.brk && W.early) pts.push([n, W.S + 0.3*W.H]);
      if (!W.brk) pts.push([pts.length*n, W.R + 0.05*W.H]);
      pts.push([pts.length*n, W.R - 0.1*W.H]);
    } else {
      if (!W.brk && !W.early && W.price < W.R) pts.push([n, W.R - 0.05*W.H]);
      if (!W.brk && W.price > W.S) pts.push([pts.length*n, W.S - 0.05*W.H]);
      pts.push([pts.length*n, Math.max(W.price, W.S + 0.08*W.H)]);
    }
    pts.push([pts.length*n + 2*n, W.T1]);
    wykPath = chart.addLineSeries({color:'#f0b90b', lineWidth:2, lineStyle:2, priceLineVisible:false, lastValueVisible:false, crosshairMarkerVisible:false, autoscaleInfoProvider:() => null});
    wykPath.setData(pts.map(([i, v]) => ({time:tt(W.last) + i*step, value:v})));
    W.endT = tt(W.last) + pts[pts.length - 1][0]*step;
  }
  const Z = wykEntryZones(W), rgb = dist ? '239,83,80' : '46,160,67';
  if (!W.broken) {
    const band = (lo, hi, from, to, solid) => {
      const z = chart.addBaselineSeries({baseValue:{type:'price', price:lo}, topLineColor:`rgba(${rgb},${solid ? .9 : .6})`, topFillColor1:`rgba(${rgb},${solid ? .28 : .12})`,
        topFillColor2:`rgba(${rgb},${solid ? .28 : .12})`, bottomLineColor:'rgba(0,0,0,0)', bottomFillColor1:'rgba(0,0,0,0)', bottomFillColor2:'rgba(0,0,0,0)',
        lineWidth:1, lineStyle:solid ? 0 : 2, priceLineVisible:false, lastValueVisible:false, crosshairMarkerVisible:false, autoscaleInfoProvider:() => null});
      const lastT = tt(W.last), pts = D.candles.map(tt).filter(t => t >= from).map(t => ({time:t, value:hi}));
      for (let t = lastT + step; t <= to; t += step) pts.push({time:t, value:hi});
      if (pts.length < 2) pts.push({time:lastT + step, value:hi});
      z.setData(pts); wykZones.push(z);
    };
    const end = W.endT || tt(W.last) + 10*step;
    if (Z.c.show) band(Z.c.lo, Z.c.hi, tt(W.early || D.candles[D.candles.length - Math.min(W.N, 20)]), end, Z.c.solid);
    if (Z.d.show) band(Z.d.lo, Z.d.hi, tt(W.brk || W.last), end, Z.d.solid);
  }
  const pc = v => pct(chgOf(v, W.price), 1), wide = W.H/W.S > 1;
  const kind = (dist ? 'Distribuição' : 'Acumulação') + (W.auto ? ' (detectada: ' + W.why + ')' : ' (escolhida por você)');
  $('wyk').innerHTML = `<h3>Simulação Wyckoff · ${esc(st.sym)} · ${st.tf} · ${dist ? 'distribuição' : 'acumulação'}</h3>` +
    `<div class="dim">${esc(kind)}</div>` +
    `<div class="${W.broken ? 'err' : ''}"><b>${esc(W.phase)}</b></div>` +
    (wide ? `<div class="warn"><b>Atenção: a faixa tem ${br((W.H/W.S*100).toFixed(0))}% de altura e não parece uma lateral clássica de Wyckoff.</b> Provavelmente ela pegou um ciclo inteiro, com pernas de alta e de queda, em vez de só a fase lateral. Por isso o alvo, a invalidação e as zonas estão pouco confiáveis. Diminua o número de candles ou use um tempo gráfico menor, até a faixa ficar só na lateral que você enxerga.</div>` : '') +
    `<div class="kpis">${kpi('Suporte', px(W.S), pc(W.S))}${kpi('Resistência', px(W.R), pc(W.R))}${kpi('Altura da faixa', br((W.H/W.S*100).toFixed(1)) + '%')}` +
    `${W.broken ? '' : kpi('Alvo do cenário' + (wide ? ' (pouco confiável)' : ''), px(W.T1), pc(W.T1) + ' do preço atual', wide ? 'dim' : 'pos')}${kpi('Invalidação' + (wide ? ' (pouco confiável)' : ''), px(W.inv), (dist ? 'fechar acima · ' : 'fechar abaixo · ') + pc(W.inv), wide ? 'dim' : 'neg')}</div>` +
    `<ul>${W.ev.map(e => `<li>${e}</li>`).join('')}</ul>` + (W.broken ? '' : zonesHTML(W, Z)) +
    `<div class="note">Faixa dos últimos ${W.N} candles. Linha amarela tracejada: o caminho se o Wyckoff se confirmar (${dist ? 'perda do suporte, repique fraco e queda até o alvo' : 'teste, rompimento, volta para testar a resistência e alvo'}). Faixas ${dist ? 'vermelhas: zonas de venda' : 'verdes: zonas de entrada'}; cheia quando a fase já aconteceu, clara e tracejada quando ainda é prevista. É um cenário, não uma previsão: a faixa automática pode pegar o trecho errado, o tempo da linha é só ilustrativo e o alvo pela altura da faixa é a regra clássica, mas o mercado pode parar antes ou ir além. Ajuste o número de candles e o tipo para encaixar a faixa que você enxerga.</div>`;
}
$('wykN').addEventListener('change', () => { const v = Math.round(num($('wykN').value) || 60); st.wykN = Math.max(20, Math.min(400, v)); $('wykN').value = st.wykN; save(); drawModels(); });
$('wykN').value = st.wykN || 60;
$('wykMode').value = st.wykMode || 'auto';
$('wykMode').addEventListener('change', () => { st.wykMode = $('wykMode').value; save(); drawModels(); });

/* ---------- indicadores configuráveis ---------- */
const PAL = ['#f0b90b','#58a6ff','#d2a8ff','#ff7b72','#3fb950','#f778ba','#79c0ff','#ffa657'];
const IND = {
  ema:{name:'EMA', long:'Média móvel exponencial', std:'padrão 9, 21, 50 e 200', params:[{k:'p', l:'Período', d:20, min:1, max:500}], color:true},
  sma:{name:'SMA', long:'Média móvel simples', std:'padrão 20, 50, 100 e 200', params:[{k:'p', l:'Período', d:20, min:1, max:500}], color:true},
  bb:{name:'Bollinger', long:'Bandas de Bollinger', std:'padrão 20 e 2 desvios', params:[{k:'p', l:'Período', d:20, min:2, max:300}, {k:'m', l:'Desvios', d:2, min:0.5, max:5, step:0.1}], color:true},
  vwap:{name:'VWAP', long:'Preço médio ponderado pelo volume', std:'reinicia a cada dia, semana ou mês', params:[{k:'r', l:'Reinicia', d:'auto', opts:[['auto','Automático pelo tempo gráfico'],['d','Todo dia'],['w','Toda semana'],['m','Todo mês'],['n','Nunca']]}], color:true},
  vol:{name:'Volume', long:'Volume de cada candle, com média', std:'média de 20, zero desliga', params:[{k:'ma', l:'Média do volume', d:20, min:0, max:500}], colors:[['c','Cor da média'],['cu','Barras de alta'],['cd','Barras de baixa']]},
  rsi:{name:'RSI', long:'Índice de força relativa', std:'padrão 14 e 7 juntos, níveis 70 e 30', pane:true, colors:[['c','Cor do RSI principal'],['c2','Cor da segunda linha']], params:[{k:'p', l:'Período', d:14, min:2, max:100}, {k:'p2', l:'Segunda linha (curto prazo; 0 desliga)', d:7, min:0, max:100, hide:true}, {k:'hi', l:'Sobrecompra', d:70, min:50, max:95, hide:true}, {k:'lo', l:'Sobrevenda', d:30, min:5, max:50, hide:true}], color:true},
  macd:{name:'MACD', long:'Convergência e divergência de médias', std:'padrão 12, 26 e 9', pane:true, params:[{k:'f', l:'Rápida', d:12, min:1, max:200}, {k:'s', l:'Lenta', d:26, min:2, max:400}, {k:'g', l:'Sinal', d:9, min:1, max:100}], color:true},
  stoch:{name:'Estocástico', long:'Oscilador estocástico', std:'padrão 14, 3 e 3', pane:true, params:[{k:'k', l:'%K', d:14, min:2, max:100}, {k:'ks', l:'Suavização', d:3, min:1, max:20}, {k:'d', l:'%D', d:3, min:1, max:20}], color:true},
  atr:{name:'ATR', long:'Amplitude média (volatilidade)', std:'padrão 14', pane:true, params:[{k:'p', l:'Período', d:14, min:1, max:200}], color:true}
};
const IND_NEXT = {ema:[9,21,50,200,20,100], sma:[20,50,100,200,30]};
const indLabel = x => { const d = IND[x.t]; if (!d) return x.t; if (x.t === 'vol') return x.p.ma ? 'Volume MA ' + x.p.ma : 'Volume'; if (x.t === 'rsi') return 'RSI ' + x.p.p + (x.p.p2 ? ' e ' + x.p.p2 : ''); const v = d.params.filter(p => !p.opts && !p.hide).map(p => br(x.p[p.k])); return d.name + (v.length ? ' ' + v.join(' ') : ''); };
let indSeq = 0;
const newInd = (t, extra) => {
  const d = IND[t], p = {}; d.params.forEach(q => p[q.k] = q.d);
  if (IND_NEXT[t]) { const used = (st.inds || []).filter(x => x.t === t).map(x => x.p.p); const n = IND_NEXT[t].find(v => !used.includes(v)); if (n) p.p = n; }
  const usedC = (st.inds || []).map(x => x.c), c = PAL.find(v => !usedC.includes(v)) || PAL[0];
  return {id:'i' + Date.now().toString(36) + (indSeq++), t, p, c:t === 'rsi' ? '#d2a8ff' : t === 'vol' ? '#58a6ff' : c, ...(t === 'vol' ? {cu:'#26a69a', cd:'#ef5350'} : {}), ...(extra || {})};
};
function defaultInds() {
  const on = st.emaOn || {9:true, 21:true, 50:true};
  const list = [{id:'vol', t:'vol', p:{ma:20}, c:'#58a6ff', cu:'#26a69a', cd:'#ef5350'}];
  EMAS.forEach(e => { if (on[e.p]) list.push({id:'ema' + e.p, t:'ema', p:{p:e.p}, c:e.c}); });
  list.push({id:'rsi14', t:'rsi', p:{p:14, hi:70, lo:30}, c:'#d2a8ff'});
  return list;
}
if (!Array.isArray(st.inds)) st.inds = defaultInds();
st.inds = st.inds.filter(x => x && IND[x.t]);
st.inds.forEach(x => { x.p = x.p || {}; IND[x.t].params.forEach(q => { if (x.p[q.k] == null) x.p[q.k] = q.d; }); if (x.t === 'rsi' && !x.c2) x.c2 = '#ffa657'; if (x.t === 'vol') { if (!x.c) x.c = '#58a6ff'; x.cu = x.cu || '#26a69a'; x.cd = x.cd || '#ef5350'; } });
const hexA = (h, a) => { const m = /^#?([0-9a-f]{6})$/i.exec(h || ''); if (!m) return h; const n = parseInt(m[1], 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };

function sma(v, p) { const out = []; let s = 0, n = 0; v.forEach((x, i) => { if (x == null) { out.push(null); s = 0; n = 0; return; } s += x; n++; if (n > p) { s -= v[i - p]; n = p; } out.push(n === p ? s/p : null); }); return out; }
function emaN(v, p) { const out = []; const k = 2/(p+1); let e = null, buf = [];
  v.forEach(x => { if (x == null) { out.push(null); return; } if (e === null) { buf.push(x); if (buf.length < p) { out.push(null); return; } e = sum(buf)/p; out.push(e); return; } e = x*k + e*(1-k); out.push(e); }); return out; }
function stdev(v, p, m) { return v.map((x, i) => { if (i < p - 1 || m[i] == null) return null; let s = 0; for (let j = i - p + 1; j <= i; j++) s += (v[j] - m[i])**2; return Math.sqrt(s/p); }); }
function rma(v, p) { const out = []; let r = null, buf = []; v.forEach(x => { if (x == null) { out.push(null); return; } if (r === null) { buf.push(x); if (buf.length < p) { out.push(null); return; } r = sum(buf)/p; out.push(r); return; } r = (r*(p-1) + x)/p; out.push(r); }); return out; }
const vwapKey = (t, r) => { const d = new Date(t*1000); return r === 'd' ? Math.floor(t/86400) : r === 'w' ? Math.floor((t/86400 + 3)/7) : r === 'm' ? d.getUTCFullYear()*12 + d.getUTCMonth() : 0; };
function vwapCalc(k, r) {
  if (r === 'auto') r = ['5m','15m','1h','2h'].includes(st.tf) ? 'd' : st.tf === '4h' ? 'w' : st.tf === '1d' ? 'm' : 'n';
  let key = null, pv = 0, vv = 0; return k.map(x => { const kk = vwapKey(x.time, r); if (kk !== key) { key = kk; pv = 0; vv = 0; } const tp = (x.high + x.low + x.close)/3, v = x.vol || 0; pv += tp*v; vv += v; return vv > 0 ? pv/vv : tp; });
}

const IS = {}; let indSig = '', panes = [];
const lineOpt = (color, w = 1, style = 0) => ({color, lineWidth:w, lineStyle:style, priceLineVisible:false, lastValueVisible:false, crosshairMarkerVisible:false});
function buildInds() {
  const sig = JSON.stringify(st.inds); if (sig === indSig) return; indSig = sig;
  Object.keys(IS).forEach(id => { const o = IS[id]; o.s.forEach(s => { try { (o.ch || chart).removeSeries(s); } catch (e) {} }); if (o.ch) { try { o.ch.remove(); } catch (e) {} o.el.remove(); } delete IS[id]; });
  panes = [];
  st.inds.forEach(x => {
    const d = IND[x.t], o = {s:[], x};
    if (x.t === 'vol') { if (x.p.ma) o.s.push(chart.addLineSeries({...lineOpt(x.c), priceScaleId:''})); IS[x.id] = o; return; }
    if (d.pane) {
      o.el = document.createElement('div'); o.el.className = 'pane';
      o.el.innerHTML = `<span class="plabel">${x.t === 'rsi' ? `<b style="color:${esc(x.c)}">RSI ${x.p.p}</b>${x.p.p2 ? ` · <b style="color:${esc(x.c2 || '#ffa657')}">RSI ${x.p.p2}</b> <span class="dim">curto prazo</span>` : ''}` : `<span style="color:${esc(x.c)}">${esc(indLabel(x))}</span>`}</span><div class="pch"></div>`;
      $('osc').appendChild(o.el);
      o.ch = LW.createChart(o.el.querySelector('.pch'), {...base, timeScale:{...base.timeScale, visible:false}});
      panes.push(o.ch);
      if (x.t === 'rsi' || x.t === 'stoch') {
        const a = o.ch.addLineSeries({...lineOpt(x.c), lastValueVisible:true}); o.s.push(a);
        const hi = x.t === 'rsi' ? x.p.hi : 80, lo = x.t === 'rsi' ? x.p.lo : 20;
        [hi, lo].forEach(v => a.createPriceLine({price:v, color:'#444c56', lineWidth:1, lineStyle:2, axisLabelVisible:false}));
        if (x.t === 'stoch') o.s.push(o.ch.addLineSeries(lineOpt('#ffa657')));
        if (x.t === 'rsi' && x.p.p2) o.s.push(o.ch.addLineSeries({...lineOpt(x.c2 || '#ffa657'), lastValueVisible:true}));
      } else if (x.t === 'macd') {
        o.s.push(o.ch.addHistogramSeries({priceLineVisible:false, lastValueVisible:false}));
        const m = o.ch.addLineSeries({...lineOpt(x.c), lastValueVisible:true}); o.s.push(m);
        o.s.push(o.ch.addLineSeries(lineOpt('#ffa657')));
        m.createPriceLine({price:0, color:'#444c56', lineWidth:1, lineStyle:2, axisLabelVisible:false});
      } else o.s.push(o.ch.addLineSeries({...lineOpt(x.c), lastValueVisible:true}));
    } else if (x.t === 'bb') {
      o.s.push(chart.addLineSeries(lineOpt(x.c, 1, 2)), chart.addLineSeries(lineOpt(x.c)), chart.addLineSeries(lineOpt(x.c, 1, 2)));
    } else o.s.push(chart.addLineSeries(lineOpt(x.c, x.t === 'vwap' ? 2 : 1)));
    IS[x.id] = o;
  });
  const r = chart.timeScale().getVisibleLogicalRange(); if (r) panes.forEach(p => p.timeScale().setVisibleLogicalRange(r));
  document.documentElement.style.setProperty('--oscH', (panes.length*110) + 'px');
  indChips();
}
function drawInds(k, t) {
  buildInds();
  const c = k.map(x => x.close), ser = a => k.map((x, i) => a[i] == null ? {time:t(x)} : {time:t(x), value:a[i]});
  const vi = st.inds.find(x => x.t === 'vol');
  vs.setData(vi ? k.map(x => ({time:t(x), value:x.vol || 0, color:hexA(x.close >= x.open ? vi.cu : vi.cd, .45)})) : []);
  st.inds.forEach(x => {
    const o = IS[x.id]; if (!o || !o.s.length) return; const p = x.p;
    if (x.t === 'vol') o.s[0].setData(ser(sma(k.map(x2 => x2.vol || 0), p.ma)));
    else if (x.t === 'ema') o.s[0].setData(ser(ema(c, p.p)));
    else if (x.t === 'sma') o.s[0].setData(ser(sma(c, p.p)));
    else if (x.t === 'bb') { const m = sma(c, p.p), sd = stdev(c, p.p, m); o.s[0].setData(ser(m.map((v, i) => v == null ? null : v + p.m*sd[i]))); o.s[1].setData(ser(m)); o.s[2].setData(ser(m.map((v, i) => v == null ? null : v - p.m*sd[i]))); }
    else if (x.t === 'vwap') o.s[0].setData(ser(vwapCalc(k, p.r)));
    else if (x.t === 'rsi') { o.s[0].setData(ser(rsi(c, p.p))); if (o.s[1]) o.s[1].setData(ser(rsi(c, p.p2))); }
    else if (x.t === 'atr') o.s[0].setData(ser(rma(k.map((x2, i) => i ? Math.max(x2.high - x2.low, Math.abs(x2.high - k[i-1].close), Math.abs(x2.low - k[i-1].close)) : x2.high - x2.low), p.p)));
    else if (x.t === 'stoch') {
      const raw = k.map((x2, i) => { if (i < p.k - 1) return null; let hh = -Infinity, ll = Infinity; for (let j = i - p.k + 1; j <= i; j++) { hh = Math.max(hh, k[j].high); ll = Math.min(ll, k[j].low); } return hh > ll ? (x2.close - ll)/(hh - ll)*100 : 50; });
      const kk = sma(raw, p.ks), dd = sma(kk, p.d); o.s[0].setData(ser(kk)); o.s[1].setData(ser(dd));
    } else if (x.t === 'macd') {
      const f = emaN(c, p.f), s = emaN(c, p.s), m = f.map((v, i) => v == null || s[i] == null ? null : v - s[i]), g = emaN(m, p.g);
      o.s[0].setData(k.map((x2, i) => { if (m[i] == null || g[i] == null) return {time:t(x2)}; const h = m[i] - g[i], hp = i && m[i-1] != null && g[i-1] != null ? m[i-1] - g[i-1] : h;
        return {time:t(x2), value:h, color:h >= 0 ? (h >= hp ? '#26a69a' : 'rgba(38,166,154,.5)') : (h <= hp ? '#ef5350' : 'rgba(239,83,80,.5)')}; }));
      o.s[1].setData(ser(m)); o.s[2].setData(ser(g));
    }
  });
}
function indChips() {
  $('indChips').innerHTML = st.inds.map(x => `<span class="ichip"><button data-ind-cfg="${x.id}" title="Configurar"><i style="background:${x.c ? esc(x.c) : 'var(--muted)'}"></i>${esc(indLabel(x))} <span aria-hidden="true">⚙</span></button><button data-ind-rm="${x.id}" aria-label="Remover ${esc(indLabel(x))}" title="Remover">×</button></span>`).join('');
  $('indBtn').textContent = 'Indicadores' + (st.inds.length ? ' · ' + st.inds.length : '');
}
const POP = {ind:false, mdl:false, pos:false, ask:false, al:false, cfg:null};
function drawIndPop() {
  const cfgRow = x => { const d = IND[x.t];
    const fields = d.params.map(q => q.opts ? `<label>${q.l} <select data-ind-p="${q.k}">${q.opts.map(([v, l]) => `<option value="${v}"${x.p[q.k] === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label>`
      : `<label>${q.l} <input type="number" data-ind-p="${q.k}" value="${x.p[q.k]}" min="${q.min}" max="${q.max}" step="${q.step || 1}"></label>`).join('');
    return `<div class="icfg" data-for="${x.id}">${fields}${(d.colors || (d.color ? [['c','Cor']] : [])).map(([ck, cl]) => `<label>${cl} <input type="color" data-ind-c="${ck}" value="${esc(x[ck] || '#888888')}"></label>`).join('')}${d.params.length ? `<button data-ind-def="${x.id}">Padrão de mercado</button>` : ''}</div>`; };
  $('indPop').innerHTML = `<div class="popHead"><b>Indicadores</b><button data-close>Fechar</button></div>` +
    `<h4>No gráfico</h4>` + (st.inds.length ? `<ul class="plist">${st.inds.map(x => `<li><div class="prow"><span><i class="sw" style="background:${x.c ? esc(x.c) : 'var(--muted)'}"></i><b>${esc(indLabel(x))}</b> <span class="dim">${esc(IND[x.t].long)}</span></span><span><button data-ind-cfg="${x.id}" class="${POP.cfg === x.id ? 'on' : ''}">Configurar</button><button data-ind-rm="${x.id}">Remover</button></span></div>${POP.cfg === x.id ? cfgRow(x) : ''}</li>`).join('')}</ul>` : '<div class="dim">Nenhum indicador. Adicione abaixo.</div>') +
    `<h4>Adicionar</h4><ul class="plist">${Object.keys(IND).map(t => `<li><button class="padd" data-ind-add="${t}"><b>${IND[t].name}</b> <span class="dim">${IND[t].long} · ${IND[t].std}</span></button></li>`).join('')}</ul>` +
    `<div class="row" style="margin-top:8px"><button data-ind-reset>Voltar ao conjunto inicial</button></div>` +
    `<div class="note">Cada indicador entra com o ajuste mais usado no mercado. Toque em Configurar para mudar período e cor. A escolha fica salva neste navegador.</div>`;
}
function indChanged() { save(); indSig = ''; drawChart(true); if (POP.ind) drawIndPop(); else indChips(); }
function onIndClick(e) {
  const b = e.target.closest('button'); if (!b) return;
  if (b.hasAttribute('data-close')) { closePops(); return; }
  if (b.dataset.indAdd) { const x = newInd(b.dataset.indAdd); if (x.t === 'vol' && st.inds.some(y => y.t === 'vol')) return; st.inds.push(x); POP.cfg = x.id; if (!POP.ind) openPop('ind'); indChanged(); return; }
  if (b.dataset.indRm) { st.inds = st.inds.filter(x => x.id !== b.dataset.indRm); indChanged(); return; }
  if (b.dataset.indCfg) { POP.cfg = POP.cfg === b.dataset.indCfg && POP.ind ? null : b.dataset.indCfg; if (!POP.ind) { POP.cfg = b.dataset.indCfg; openPop('ind'); } else drawIndPop(); return; }
  if (b.dataset.indDef) { const x = st.inds.find(y => y.id === b.dataset.indDef); if (x) { IND[x.t].params.forEach(q => x.p[q.k] = q.d); indChanged(); } return; }
  if (b.hasAttribute('data-ind-reset')) { st.inds = defaultInds(); POP.cfg = null; indChanged(); }
}
function onIndInput(e) {
  const box = e.target.closest('.icfg'); if (!box) return; const x = st.inds.find(y => y.id === box.dataset.for); if (!x) return;
  if (e.target.hasAttribute('data-ind-c')) x[e.target.dataset.indC || 'c'] = e.target.value;
  else { const q = IND[x.t].params.find(z => z.k === e.target.dataset.indP); if (!q) return;
    if (q.opts) x.p[q.k] = e.target.value; else { let v = num(e.target.value); if (v == null) v = q.d; v = Math.max(q.min, Math.min(q.max, v)); x.p[q.k] = q.step ? Math.round(v*10)/10 : Math.round(v); } }
  indChanged();
}

/* ---------- modelos de simulação ---------- */
const MODELS = [
  {k:'wyk', name:'Wyckoff (acumulação e distribuição)', desc:'Acumulação: SC, spring, teste, SOS, LPS e zonas de compra. Distribuição: BC, AR, ST, UTAD, SOW, LPSY e zonas de venda. Detecta o tipo sozinho, ou você escolhe na barra do gráfico, junto com os candles da faixa.'},
  {k:'ms', name:'Estrutura de mercado', desc:'Topos e fundos (HH, HL, LH, LL), rompimento de estrutura (BOS) e mudança de caráter (CHoCH), que marca a virada.'},
  {k:'dv', name:'Divergência de RSI', desc:'Preço faz fundo mais baixo e o RSI faz fundo mais alto (alta), ou o contrário nos topos (baixa).'},
  {k:'av', name:'VWAP ancorado', desc:'Preço médio pago por quem entrou desde um ponto, como a estreia ou o fundo. Linha laranja com faixas de um desvio.'},
  {k:'fib', name:'Fibonacci do último movimento', desc:'Retrações de 23,6% a 78,6% e extensão de 161,8% do maior movimento nos últimos candles.'}
];
if (!st.mdl || typeof st.mdl !== 'object') st.mdl = {};
if (st.wyk) st.mdl.wyk = true;
st.msL = st.msL || 5; st.dvP = st.dvP || 14; st.avA = st.avA || 'first'; st.fibN = st.fibN || 120;
function drawMdlPop() {
  const set = k => {
    if (k === 'ms') return `<label>Candles de cada lado do topo/fundo <input type="number" data-mset="msL" value="${st.msL}" min="2" max="20"></label>`;
    if (k === 'dv') return `<label>Período do RSI <input type="number" data-mset="dvP" value="${st.dvP}" min="2" max="50"></label>`;
    if (k === 'av') return `<label>Âncora <select data-mset="avA">${[['first','Início do histórico carregado (a estreia, num token novo no diário)'],['low','Menor fundo do histórico carregado'],['high','Maior topo do histórico carregado'],['click','Candle que eu tocar no gráfico']].map(([v, l]) => `<option value="${v}"${st.avA === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label>${st.avA === 'click' ? '<div class="dim">Toque num candle do gráfico para ancorar.</div>' : ''}`;
    if (k === 'fib') return `<label>Candles do movimento <input type="number" data-mset="fibN" value="${st.fibN}" min="20" max="500" step="10"></label>`;
    return '';
  };
  $('mdlPop').innerHTML = `<div class="popHead"><b>Modelos de simulação</b><button data-close>Fechar</button></div><div class="dim">Ligue um ou mais. Cada um desenha no gráfico e explica embaixo dele.</div>` +
    `<ul class="plist">${MODELS.map(m => `<li><label class="mrow"><input type="checkbox" data-mdl="${m.k}"${st.mdl[m.k] ? ' checked' : ''}> <b>${m.name}</b></label><div class="dim">${m.desc}</div>${st.mdl[m.k] ? `<div class="icfg">${set(m.k)}</div>` : ''}</li>`).join('')}</ul>` +
    `<div class="note">São leituras automáticas para estudo, não sinais de compra ou venda.</div>`;
}
function mdlCount() { const n = MODELS.filter(m => st.mdl[m.k]).length; $('mdlBtn').textContent = 'Modelos' + (n ? ' · ' + n : ''); }
function onMdlChange(e) {
  const el = e.target;
  if (el.dataset.mdl) { st.mdl[el.dataset.mdl] = el.checked; if (el.dataset.mdl === 'wyk') st.wyk = el.checked; save(); drawMdlPop(); drawModels(); return; }
  if (el.dataset.mset) { const k = el.dataset.mset; if (k === 'avA') st.avA = el.value; else { const lim = {msL:[2,20], dvP:[2,50], fibN:[20,500]}[k]; let v = Math.round(num(el.value) || st[k]); v = Math.max(lim[0], Math.min(lim[1], v)); st[k] = v; el.value = v; }
    save(); if (k === 'avA') drawMdlPop(); drawModels(); }
}

const M = {markers:[], lines:[], series:[], pane:[]};
function modelsClear() {
  M.lines.forEach(l => { try { cs.removePriceLine(l); } catch (e) {} });
  M.series.forEach(s => { try { chart.removeSeries(s); } catch (e) {} });
  M.pane.forEach(([ch, s]) => { try { ch.removeSeries(s); } catch (e) {} });
  M.markers = []; M.lines = []; M.series = []; M.pane = [];
}
const tt = x => x.time + tz;
const mLine = (price, color, title, style = 2) => M.lines.push(cs.createPriceLine({price, color, lineWidth:1, lineStyle:style, axisLabelVisible:true, title}));
const mSeg = (pts, color, style = 0, w = 1, ch) => { const s = (ch || chart).addLineSeries({...lineOpt(color, w, style), autoscaleInfoProvider:() => null}); s.setData(pts); if (ch) M.pane.push([ch, s]); else M.series.push(s); return s; };
const mMark = (x, position, color, shape, text) => M.markers.push({time:tt(x), position, color, shape, text});
function pivots(k, L) {
  const hs = [], ls = [];
  for (let i = L; i < k.length - L; i++) {
    let h = true, l = true;
    for (let j = i - L; j <= i + L && (h || l); j++) { if (j === i) continue; if (k[j].high > k[i].high || (j > i && k[j].high === k[i].high)) h = false; if (k[j].low < k[i].low || (j > i && k[j].low === k[i].low)) l = false; }
    if (h) hs.push(i); if (l) ls.push(i);
  }
  return {hs, ls};
}

function modelMS(k) {
  const L = st.msL, {hs, ls} = pivots(k, L); if (hs.length < 2 || ls.length < 2) return {err:'Poucos topos e fundos nesse histórico. Diminua os candles de cada lado ou mude o tempo gráfico.'};
  const tag = []; hs.forEach((i, n) => { if (n) tag.push({i, hi:true, t:k[i].high > k[hs[n-1]].high ? 'HH' : 'LH'}); }); ls.forEach((i, n) => { if (n) tag.push({i, hi:false, t:k[i].low > k[ls[n-1]].low ? 'HL' : 'LL'}); });
  tag.sort((a, b) => a.i - b.i).slice(-12).forEach(p => mMark(k[p.i], p.hi ? 'aboveBar' : 'belowBar', /HH|HL/.test(p.t) ? '#3fb950' : '#ff7b72', 'circle', p.t));
  let trend = null, lastH = null, lastL = null, hb = false, lb = false, hi = 0, li = 0; const ev = [];
  for (let j = 0; j < k.length; j++) {
    while (hi < hs.length && hs[hi] + L <= j) { lastH = hs[hi++]; hb = false; }
    while (li < ls.length && ls[li] + L <= j) { lastL = ls[li++]; lb = false; }
    if (lastH != null && !hb && k[j].close > k[lastH].high) { ev.push({j, from:lastH, up:true, t:trend === 'down' ? 'CHoCH' : 'BOS', p:k[lastH].high}); trend = 'up'; hb = true; }
    else if (lastL != null && !lb && k[j].close < k[lastL].low) { ev.push({j, from:lastL, up:false, t:trend === 'up' ? 'CHoCH' : 'BOS', p:k[lastL].low}); trend = 'down'; lb = true; }
  }
  ev.slice(-6).forEach(e => { const col = e.up ? '#3fb950' : '#ff7b72'; mSeg([{time:tt(k[e.from]), value:e.p}, {time:tt(k[e.j]), value:e.p}], col, e.t === 'CHoCH' ? 0 : 2); mMark(k[e.j], e.up ? 'belowBar' : 'aboveBar', col, e.up ? 'arrowUp' : 'arrowDown', e.t); });
  if (lastH != null && !hb) mLine(k[lastH].high, '#3fb950', trend === 'down' ? 'Virar p/ alta' : 'Topo a romper');
  if (lastL != null && !lb) mLine(k[lastL].low, '#ff7b72', trend === 'up' ? 'Virar p/ baixa' : 'Fundo a perder');
  const last = ev[ev.length - 1], price = k[k.length - 1].close;
  const head = trend === 'up' ? 'Tendência de alta: topos e fundos subindo.' : trend === 'down' ? 'Tendência de baixa: topos e fundos descendo.' : 'Sem tendência definida ainda.';
  const items = [];
  if (last) items.push(`Último evento: ${last.t === 'CHoCH' ? 'mudança de caráter (CHoCH)' : 'rompimento de estrutura (BOS)'} ${last.up ? 'para cima' : 'para baixo'} em ${fmtWhen(k[last.j].time)}, no nível ${px(last.p)}.`);
  if (trend === 'down' && lastH != null && !hb) items.push(`Para virar para alta, precisa fechar acima de ${px(k[lastH].high)}, o último topo mais baixo (${pct(chgOf(k[lastH].high, price), 1)} do preço atual).`);
  if (trend === 'up' && lastL != null && !lb) items.push(`A alta perde força se fechar abaixo de ${px(k[lastL].low)}, o último fundo mais alto (${pct(chgOf(k[lastL].low, price), 1)}).`);
  items.push('Marcas no gráfico: HH topo mais alto, HL fundo mais alto, LH topo mais baixo, LL fundo mais baixo. BOS segue a tendência; CHoCH é a primeira quebra contra ela.');
  return {title:'Estrutura de mercado', head, items};
}

function modelDV(k) {
  const L = 5, r = rsi(k.map(x => x.close), st.dvP), {hs, ls} = pivots(k, L), found = [];
  for (let n = 1; n < ls.length; n++) { const a = ls[n-1], b = ls[n]; if (b - a > 80 || r[a] == null) continue; if (k[b].low < k[a].low*0.997 && r[b] > r[a] + 3) found.push({a, b, up:true, live:false}); }
  for (let n = 1; n < hs.length; n++) { const a = hs[n-1], b = hs[n]; if (b - a > 80 || r[a] == null) continue; if (k[b].high > k[a].high*1.003 && r[b] < r[a] - 3) found.push({a, b, up:false, live:false}); }
  const n = k.length, tail = Array.from({length:L}, (_, i) => n - L + i).filter(i => i > 0);
  const lowTail = tail.reduce((m, i) => k[i].low < k[m].low ? i : m, tail[0]), highTail = tail.reduce((m, i) => k[i].high > k[m].high ? i : m, tail[0]);
  const lastL = ls[ls.length - 1], lastH = hs[hs.length - 1];
  if (lastL != null && lowTail - lastL > L && k[lowTail].low < k[lastL].low*0.997 && r[lowTail] > r[lastL] + 3) found.push({a:lastL, b:lowTail, up:true, live:true});
  if (lastH != null && highTail - lastH > L && k[highTail].high > k[lastH].high*1.003 && r[highTail] < r[lastH] - 3) found.push({a:lastH, b:highTail, up:false, live:true});
  found.sort((x, y) => x.b - y.b);
  const show = found.slice(-5), rp = (st.inds.find(x => x.t === 'rsi' && x.p.p === st.dvP) || st.inds.find(x => x.t === 'rsi')), pane = rp && IS[rp.id] && IS[rp.id].ch;
  show.forEach(d => { const col = d.up ? '#3fb950' : '#ff7b72', y = i => d.up ? k[i].low : k[i].high;
    mSeg([{time:tt(k[d.a]), value:y(d.a)}, {time:tt(k[d.b]), value:y(d.b)}], col, d.live ? 2 : 0, 2);
    if (pane && rp.p.p === st.dvP) mSeg([{time:tt(k[d.a]), value:r[d.a]}, {time:tt(k[d.b]), value:r[d.b]}], col, d.live ? 2 : 0, 2, pane);
    mMark(k[d.b], d.up ? 'belowBar' : 'aboveBar', col, d.up ? 'arrowUp' : 'arrowDown', (d.up ? 'Div. alta' : 'Div. baixa') + (d.live ? '?' : '')); });
  const items = show.slice().reverse().map(d => `${d.up ? 'De alta' : 'De baixa'}${d.live ? ', em formação (os próximos candles confirmam ou desfazem)' : ''}: ${fmtWhen(k[d.a].time)} a ${fmtWhen(k[d.b].time)}. Preço ${d.up ? 'fez fundo mais baixo' : 'fez topo mais alto'} (${px(d.up ? k[d.a].low : k[d.a].high)} para ${px(d.up ? k[d.b].low : k[d.b].high)}) e o RSI ${d.up ? 'subiu' : 'caiu'} de ${br(r[d.a].toFixed(0))} para ${br(r[d.b].toFixed(0))}.`);
  const lastD = show[show.length - 1], fresh = lastD && n - 1 - lastD.b <= 15;
  const head = !show.length ? 'Nenhuma divergência clara nos topos e fundos deste histórico.' : fresh ? (lastD.up ? 'Divergência de alta recente: a venda está perdendo força. É um sinal precoce, que pede confirmação por estrutura ou volume.' : 'Divergência de baixa recente: a compra está perdendo força.') : 'Sem divergência nos últimos candles; as marcadas são antigas.';
  if (!pane || rp.p.p !== st.dvP) items.push(`Para ver as linhas também no RSI, adicione o RSI ${st.dvP} em Indicadores.`);
  return {title:`Divergência de RSI ${st.dvP}`, head, items};
}

function modelAV(k) {
  let a = 0;
  if (st.avA === 'low') a = k.reduce((m, x, i) => x.low < k[m].low ? i : m, 0);
  else if (st.avA === 'high') a = k.reduce((m, x, i) => x.high > k[m].high ? i : m, 0);
  else if (st.avA === 'click') { if (!st.avT) return {err:'Toque num candle do gráfico para escolher a âncora.'}; a = k.findIndex(x => x.time >= st.avT); if (a < 0) return {err:'O candle escolhido não está no histórico deste tempo gráfico. Toque em outro.'}; }
  let pv = 0, vv = 0, p2 = 0; const v = [], up = [], dn = [];
  k.forEach((x, i) => { if (i < a) { v.push(null); up.push(null); dn.push(null); return; } const tp = (x.high + x.low + x.close)/3, w = x.vol || 0; pv += tp*w; vv += w; p2 += tp*tp*w;
    const m = vv > 0 ? pv/vv : tp, sd = vv > 0 ? Math.sqrt(Math.max(0, p2/vv - m*m)) : 0; v.push(m); up.push(m + sd); dn.push(m - sd); });
  const ser = arr => k.map((x, i) => arr[i] == null ? {time:tt(x)} : {time:tt(x), value:arr[i]});
  mSeg(ser(v), '#ffa657', 0, 2); mSeg(ser(up), 'rgba(255,166,87,.5)', 2); mSeg(ser(dn), 'rgba(255,166,87,.5)', 2);
  mMark(k[a], 'belowBar', '#ffa657', 'square', 'Âncora VWAP');
  const price = k[k.length - 1].close, w = v[v.length - 1], d = br((Math.abs(chgOf(price, w))*100).toFixed(1)) + '%';
  const head = price >= w ? `Preço ${d} acima do VWAP ancorado (${px(w)}): em média, quem comprou desde a âncora está no lucro.` : `Preço ${d} abaixo do VWAP ancorado (${px(w)}): em média, quem comprou desde a âncora está no prejuízo, e altas tendem a encontrar venda perto da linha.`;
  return {title:'VWAP ancorado', head, items:[`Âncora em ${fmtWhen(k[a].time)}.`, `Faixas tracejadas: um desvio acima (${px(up[up.length - 1])}) e abaixo (${px(dn[dn.length - 1])}).`, 'Retomar e segurar acima da linha mostra que os compradores voltaram a ter o controle desde aquele ponto.']};
}

function modelFIB(k) {
  const N = Math.min(st.fibN, k.length), s = k.length - N; let h = s, l = s;
  for (let i = s; i < k.length; i++) { if (k[i].high > k[h].high) h = i; if (k[i].low < k[l].low) l = i; }
  const H = k[h].high, Lo = k[l].low, R = H - Lo; if (!(R > 0)) return {err:'Movimento sem amplitude nesse trecho.'};
  const down = l > h, lv = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1], cols = ['#8b949e','#79c0ff','#58a6ff','#d2a8ff','#f0b90b','#ffa657','#8b949e'];
  const at = f => down ? Lo + R*f : H - R*f, price = k[k.length - 1].close;
  lv.forEach((f, i) => mLine(at(f), cols[i], 'Fib ' + br((f*100).toFixed(1)) + '%', f === 0.618 ? 0 : 2));
  const ext = down ? Lo - R*0.618 : H + R*0.618; mLine(ext, '#3fb950', 'Ext 161,8%');
  mMark(k[down ? h : l], down ? 'aboveBar' : 'belowBar', '#8b949e', 'square', 'Início');
  mMark(k[down ? l : h], down ? 'belowBar' : 'aboveBar', '#8b949e', 'square', 'Fim');
  const nearest = lv.reduce((m, f) => Math.abs(at(f) - price) < Math.abs(at(m) - price) ? f : m, 0);
  const head = down ? `Último movimento foi de queda (${px(H)} para ${px(Lo)}, ${pct(chgOf(Lo, H), 1)}). As linhas mostram até onde uma recuperação costuma voltar antes de nova queda.` : `Último movimento foi de alta (${px(Lo)} para ${px(H)}, ${pct(chgOf(H, Lo), 1)}). As linhas mostram onde uma correção costuma achar suporte.`;
  return {title:'Fibonacci do último movimento', head, items:[`O preço está mais perto do nível de ${br((nearest*100).toFixed(1))}% (${px(at(nearest))}).`, `A zona de 50% a 61,8% (${px(Math.min(at(0.5), at(0.618)))} a ${px(Math.max(at(0.5), at(0.618)))}) é a mais observada. A extensão de 161,8% fica em ${px(ext)}.`, `Movimento medido nos últimos ${N} candles.`]};
}

function drawModels() {
  if (!chart || !cs) return;
  const vr = chart.timeScale().getVisibleLogicalRange();
  modelsClear(); wykClear();
  const k = D.candles, out = [];
  st.wyk = !!st.mdl.wyk;
  $('wykNBox').hidden = !st.wyk;
  if (k.length > 30) {
    if (st.wyk) { try { drawWyckoff(); } catch (e) { $('wyk').innerHTML = '<div class="dim">Não deu para calcular o Wyckoff neste histórico.</div>'; } } else $('wyk').hidden = true;
    [['ms', modelMS], ['dv', modelDV], ['av', modelAV], ['fib', modelFIB]].forEach(([key, f]) => { if (!st.mdl[key]) return; let r; try { r = f(k); } catch (e) { r = {err:'Não deu para calcular com este histórico.'}; }
      const m = MODELS.find(x => x.k === key); out.push(r.err ? `<div class="mbox"><h3>${esc(m.name)}</h3><div class="dim">${esc(r.err)}</div></div>` : `<div class="mbox"><h3>${esc(r.title)} · ${esc(st.sym)} · ${st.tf}</h3><div><b>${r.head}</b></div><ul>${r.items.map(i => `<li>${i}</li>`).join('')}</ul></div>`); });
  } else $('wyk').hidden = true;
  try { cs.setMarkers(M.markers.sort((a, b) => a.time - b.time)); } catch (e) {}
  $('mdl').innerHTML = out.join(''); $('mdl').hidden = !out.length;
  if (vr) { try { chart.timeScale().setVisibleLogicalRange(vr); } catch (e) {} }
  mdlCount(); sideCheck();
}
function openPop(w) { closePops(); POP[w] = true; $(w + 'Pop').hidden = false; $(w + 'Btn').classList.add('open'); if (w === 'ind') drawIndPop(); else if (w === 'pos') drawPosPop(); else if (w === 'ask') drawAskPop(); else if (w === 'al') drawAlPop(); else drawMdlPop(); }
function closePops() { ['ind', 'mdl', 'pos', 'ask', 'al'].forEach(w => { POP[w] = false; $(w + 'Pop').hidden = true; $(w + 'Btn').classList.remove('open'); }); }
$('indBtn').addEventListener('click', () => POP.ind ? closePops() : openPop('ind'));
$('mdlBtn').addEventListener('click', () => POP.mdl ? closePops() : openPop('mdl'));
$('indPop').addEventListener('click', onIndClick); $('indChips').addEventListener('click', onIndClick);
$('indPop').addEventListener('change', onIndInput);
$('mdlPop').addEventListener('click', e => { if (e.target.closest('button[data-close]')) closePops(); });
$('mdlPop').addEventListener('change', onMdlChange);
document.addEventListener('click', e => { if (!POP.ind && !POP.mdl && !POP.pos && !POP.ask && !POP.al) return; const path = e.composedPath ? e.composedPath() : []; if (['indPop','mdlPop','posPop','askPop','alPop','indBtn','mdlBtn','posBtn','askBtn','alBtn','indChips','posBox'].some(id => path.includes($(id)))) return; closePops(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') closePops(); });

/* ---------- entradas (anotação das posições, não envia ordem) ---------- */
let POS = {};
try { POS = JSON.parse(localStorage.getItem('pos') || '{}') || {}; } catch (e) { POS = {}; }
const savePos = () => { try { localStorage.setItem('pos', JSON.stringify(POS)); } catch (e) {} };
let AV = {}; try { AV = JSON.parse(localStorage.getItem('aval') || '{}') || {}; } catch (e) { AV = {}; }
/* entradas do mesmo token, mesmo tipo e mesmo lado viram uma posição só, com preço médio; cada aumento fica guardado em fills */
function fillsOf(sym) { return (POS[sym] || []).flatMap(p => Array.isArray(p.fills) && p.fills.length ? p.fills.map(f => ({...f, mkt:f.mkt || p.mkt, side:f.side || p.side}))
  : [{id:p.id, mkt:p.mkt, side:p.side, entry:p.entry, amt:p.amt, lev:p.lev, at:p.at}]).filter(f => f && f.entry > 0 && f.amt > 0); }
function buildPos(fills) {
  const G = {}; fills.forEach(f => { const k = f.mkt === 'perp' ? 'perp-' + (f.side === 'short' ? 'short' : 'long') : 'spot'; (G[k] = G[k] || []).push(f); });
  return Object.values(G).map(L => { L.sort((a, z) => (a.at || 0) - (z.at || 0)); const f0 = L[0], perp = f0.mkt === 'perp'; let size = 0, qty = 0, amt = 0;
    L.forEach(f => { const s = f.amt*(perp ? (f.lev || 1) : 1); size += s; qty += s/f.entry; amt += f.amt; });
    return {id:f0.id, mkt:f0.mkt, side:perp ? (f0.side === 'short' ? 'short' : 'long') : 'long', entry:size/qty, amt, lev:perp ? size/amt : 1, at:f0.at,
      fills:L.map(f => ({id:f.id, mkt:f.mkt, side:perp ? f.side : 'long', entry:f.entry, amt:f.amt, lev:perp ? f.lev : 1, at:f.at}))}; });
}
function normSym(sym) { const L = buildPos(fillsOf(sym)); if (L.length) POS[sym] = L; else delete POS[sym]; liqAlertsFix(sym); }
function liqAlertsFix(sym) {
  if (typeof ALR === 'undefined') return; let ch = false;
  ALR.filter(a => a.on && a.kind === 'liq' && a.sym === sym).forEach(a => { const short = a.dir === 'up', p = (POS[sym] || []).find(x => x.mkt === 'perp' && (x.side === 'short') === short); if (!p) return;
    const liq = liqOf(p); if (!liq) return; const thr = short ? liq*(1 - a.val/100) : liq*(1 + a.val/100);
    if (Math.abs(thr - a.thr) > 1e-12) { a.liq = liq; a.thr = thr; a.pname = posName(p); ch = true; } });
  if (ch) { try { localStorage.setItem('alerts', JSON.stringify(ALR)); } catch (e) {} ALR._dirty = true; }
}
let ALR = []; try { ALR = JSON.parse(localStorage.getItem('alerts') || '[]'); if (!Array.isArray(ALR)) ALR = []; } catch (e) { ALR = []; }
let ALC = {}; try { ALC = JSON.parse(localStorage.getItem('alerts-cfg') || '{}') || {}; } catch (e) { ALC = {}; }
const saveALC = () => { try { localStorage.setItem('alerts-cfg', JSON.stringify(ALC)); } catch (e) {} };
const saveAV = () => { try { localStorage.setItem('aval', JSON.stringify(AV)); } catch (e) {} };
const myPos = () => POS[st.sym] || [];
let posLines = [], posEdit = null;
const liqOf = p => { if (p.mkt !== 'perp' || !(p.lev > 1)) return null; const m = 0.005; return p.side === 'short' ? p.entry*(1 + 1/p.lev - m) : p.entry*(1 - 1/p.lev + m); };
const posName = p => p.mkt === 'spot' ? 'Spot' : `Futuro ${p.side === 'short' ? 'short' : 'long'} ${br(Math.round(p.lev*10)/10)}x`;
const usd2 = v => v == null ? '—' : (v < 0 ? '-' : '') + 'US$ ' + br(Math.abs(v).toFixed(2));
function posCalc(p, price) {
  const size = p.amt*(p.mkt === 'perp' ? p.lev : 1), qty = size/p.entry, dir = p.mkt === 'perp' && p.side === 'short' ? -1 : 1;
  const pl = price ? qty*(price - p.entry)*dir : null, liq = liqOf(p);
  return {size, qty, pl, plPct:pl != null ? pl/p.amt : null, value:pl != null ? p.amt + pl : null, liq, liqDist:liq && price ? chgOf(liq, price) : null};
}
function drawPositions() {
  if (!cs) return;
  posLines.forEach(l => { try { cs.removePriceLine(l); } catch (e) {} }); posLines = [];
  const list = myPos(), k = D.candles, price = k.length ? k[k.length - 1].close : null;
  { const n = allPos().length; $('posBtn').textContent = 'Entrada' + (n ? ' · ' + n : ''); }
  list.forEach(p => {
    const short = p.mkt === 'perp' && p.side === 'short', c = posCalc(p, price);
    posLines.push(cs.createPriceLine({price:p.entry, color:short ? '#ff7b72' : '#58a6ff', lineWidth:2, lineStyle:0, axisLabelVisible:true, title:''}));
    if (c.liq) posLines.push(cs.createPriceLine({price:c.liq, color:'#ef5350', lineWidth:1, lineStyle:2, axisLabelVisible:true, title:''}));
  });
  if (!list.length) { $('posBox').hidden = true; $('posBox').innerHTML = ''; sideCheck(); return; }
  let tot = 0, totPl = 0;
  const rows = list.map(p => { const c = posCalc(p, price); tot += p.amt; totPl += c.pl || 0;
    return `<div class="pcard"><div class="phead"><b>${esc(posName(p))}</b><span class="${cls(c.pl)}"><b>${usd2(c.pl)}</b> ${pct(c.plPct, 1)}</span></div>` +
      `<div class="pgrid"><span>Entrada <b>${px(p.entry)}</b></span><span>Aporte <b>${usd2(p.amt)}</b></span>${p.mkt === 'perp' ? `<span>Tamanho <b>${usd2(c.size)}</b></span>` : ''}${c.liq ? `<span>Liquidação <b>${px(c.liq)}</b> <span class="dim">(${pct(c.liqDist, 1)})</span></span>` : ''}</div>` +
      (p.fills && p.fills.length > 1 ? `<div class="fills"><div class="dim">Preço médio de ${p.fills.length} entradas:</div>${p.fills.map(f => `<div class="fillRow"><span>${px(f.entry)} · ${usd2(f.amt)}${p.mkt === 'perp' ? ' · ' + br(f.lev) + 'x' : ''} <span class="dim">${f.at ? new Date(f.at).toLocaleString('pt-BR', {day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit'}) : ''}</span></span><span><button class="link" data-pos-edit="${f.id}">Editar</button> <button class="link" data-fill-rm="${f.id}">Apagar</button></span></div>`).join('')}</div>` : '') +
      `<div class="pbtn"><button data-pos-al="${p.id}">Alerta</button>${p.fills && p.fills.length > 1 ? '' : `<button data-pos-edit="${p.id}">Editar</button>`}<button data-pos-rm="${p.id}">${p.fills && p.fills.length > 1 ? 'Apagar posição' : 'Apagar'}</button></div></div>`; }).join('');
  $('posBox').hidden = false;
  $('posBox').innerHTML = `<h3>Minhas entradas em ${esc(st.sym)}</h3>` +
    `<div class="kpis">${kpi('Aporte total', usd2(tot))}${kpi('Preço atual', px(price), esc(D.chartEx || st.ex) + ' ' + (mkt() === 'perp' ? 'perpétuo' : 'spot'))}${kpi('Lucro ou prejuízo', usd2(totPl), pct(tot ? totPl/tot : null, 1) + ' sobre o aporte', cls(totPl))}${kpi('Valor agora', usd2(tot + totPl))}</div>` +
    `<div class="pcards">${rows}</div>` +
    (() => { const T = posTotals(), others = new Set(allPos().map(x => x.sym)).size; return others > 1 ? `<div class="ovLine"><span>Todas as posições: <b>${T.n}</b> em ${others} tokens · <b class="${cls(T.pl)}">${usd2(T.pl)}</b> ${T.aport ? pct(T.pl/T.aport, 1) : ''}${T.miss ? ' <span class="dim">(sem preço de ' + T.miss + ' ainda)</span>' : ''}</span><button data-pos-all="1">Ver todas</button></div>` : ''; })() +
    `<div class="note">Só uma anotação neste navegador: não envia ordem e não conecta na corretora. Para levar para outro aparelho, use a aba Notas. O cálculo usa o preço do gráfico e não inclui taxas nem funding. A liquidação é aproximada, com margem isolada e 0,5% de manutenção; a da corretora pode ser um pouco diferente.</div>`;
  sideCheck();
}
/* todas as posições, de todos os tokens, como na corretora */
let posEditSym = null;
const allPos = () => Object.entries(POS).flatMap(([s, l]) => (Array.isArray(l) ? l : []).map(p => ({...p, sym:s})));
const OVPX = {};
function pxOf(sym) { if (sym === st.sym && D.candles.length) return D.candles[D.candles.length - 1].close; return (typeof ALPX !== 'undefined' && ALPX[sym]) || OVPX[sym] || null; }
let ovBusy = false;
async function ovPrices() {
  if (ovBusy) return; ovBusy = true;
  try { for (const s of [...new Set(allPos().map(p => p.sym))].filter(s => s !== st.sym)) { const v = await priceAny(s); if (v > 0) OVPX[s] = v; } }
  catch (e) {} finally { ovBusy = false; if (POP.pos && $('posOv')) $('posOv').innerHTML = posOverviewHTML(); }
}
setInterval(() => { if (POP.pos && !document.hidden) ovPrices(); }, 10000);
function posTotals() { let aport = 0, pl = 0, miss = 0; allPos().forEach(p => { const c = posCalc(p, pxOf(p.sym)); aport += p.amt; if (c.pl != null) pl += c.pl; else miss++; }); return {aport, pl, miss, n:allPos().length}; }
function posOverviewHTML() {
  const L = allPos(); if (!L.length) return '<div class="dim">Nenhuma posição anotada ainda.</div>';
  const T = posTotals(), syms = new Set(L.map(p => p.sym)).size;
  const rows = L.sort((a, z) => (z.sym === st.sym) - (a.sym === st.sym) || a.sym.localeCompare(z.sym) || a.at - z.at).map(p => { const price = pxOf(p.sym), c = posCalc(p, price);
    return `<div class="ovRow${p.sym === st.sym ? ' cur' : ''}"><div class="phead"><span><button class="link ovSym" data-ovsym="${esc(p.sym)}" title="Abrir ${esc(p.sym)} no gráfico">${esc(p.sym)}</button> <span class="dim">${esc(posName(p))}</span></span><span class="${cls(c.pl)}"><b>${c.pl != null ? usd2(c.pl) : '…'}</b> ${c.plPct != null ? pct(c.plPct, 1) : ''}</span></div>` +
      `<div class="pgrid"><span>Entrada <b>${px(p.entry)}</b></span><span>Agora <b>${price ? px(price) : '…'}</b></span><span>Aporte <b>${usd2(p.amt)}</b></span>${c.liq ? `<span>Liquidação <b>${px(c.liq)}</b>${c.liqDist != null ? ' <span class="dim">(' + pct(c.liqDist, 1) + ')</span>' : ''}</span>` : ''}` +
      (p.fills && p.fills.length > 1 ? `<span class="dim">preço médio de ${p.fills.length} entradas</span>` : '') +
      `<span class="ovBtns">${p.fills && p.fills.length > 1 ? '' : `<button class="link" data-ovedit="${esc(p.id)}" data-sym="${esc(p.sym)}">Editar</button> `}<button class="link" data-ovrm="${esc(p.id)}" data-sym="${esc(p.sym)}">${p.fills && p.fills.length > 1 ? 'Apagar posição' : 'Apagar'}</button></span></div></div>`; }).join('');
  return `<div class="kpis">${kpi('Posições', String(T.n), syms + ' token' + (syms === 1 ? '' : 's'))}${kpi('Aporte total', usd2(T.aport))}${kpi('Lucro ou prejuízo', usd2(T.pl), (T.aport ? pct(T.pl/T.aport, 1) + ' sobre o aporte' : '') + (T.miss ? ' · buscando preço de ' + T.miss : ''), cls(T.pl))}${kpi('Valor agora', usd2(T.aport + T.pl))}</div><div class="pcards">${rows}</div>`;
}
function posTokOpts() { const s = new Set([st.sym, ...Object.keys(POS), ...(typeof FAVS !== 'undefined' ? FAVS : [])]); return [...s].map(x => `<option value="${esc(x)}">`).join(''); }
function drawPosPop() {
  const sym = posEditSym || st.sym, p = posEdit ? fillsOf(sym).find(x => x.id === posEdit) : null;
  const k = D.candles, price = sym === st.sym && k.length ? k[k.length - 1].close : pxOf(sym);
  const v = p || {entry:price, mkt:mkt(), side:'long', amt:'', lev:1};
  const n = allPos().length;
  $('posPop').innerHTML = `<div class="popHead"><b>Entradas</b><button data-close>Fechar</button></div>` +
    (n ? `<details class="posOvBox" open><summary><b>Minhas posições abertas</b> <span class="dim">(${n}, todos os tokens)</span></summary><div id="posOv">${posOverviewHTML()}</div></details>` : '') +
    `<h3 style="margin:12px 0 6px;font-size:14px">${p ? 'Editar entrada' : 'Nova entrada'}</h3>` +
    `<div class="icfg posForm">` +
    `<label>Token <input id="pT" list="pTList" value="${esc(sym)}" autocomplete="off" spellcheck="false" style="text-transform:uppercase;width:9em"${p ? ' disabled' : ''}><datalist id="pTList">${posTokOpts()}</datalist></label>` +
    `<label>Preço de entrada <input type="number" id="pE" step="any" min="0" value="${v.entry != null ? v.entry : ''}"></label>` +
    `<label>Tipo <select id="pM"><option value="spot"${v.mkt === 'spot' ? ' selected' : ''}>Spot</option><option value="perp"${v.mkt === 'perp' ? ' selected' : ''}>Futuro (perpétuo)</option></select></label>` +
    `<label class="perpOnly">Lado <select id="pS"><option value="long"${v.side !== 'short' ? ' selected' : ''}>Long (compra)</option><option value="short"${v.side === 'short' ? ' selected' : ''}>Short (venda)</option></select></label>` +
    `<label>Valor aportado (US$) <input type="number" id="pA" step="any" min="0" value="${v.amt}"></label>` +
    `<label class="perpOnly">Alavancagem <input type="number" id="pL" step="1" min="1" max="200" value="${v.lev || 1}"> x</label>` +
    `</div><div class="row" style="margin-top:8px"><button id="pSave" class="on">${p ? 'Salvar alterações' : 'Salvar entrada'}</button>${p ? '<button id="pNew">Nova entrada</button>' : ''}</div><div id="pErr" class="err"></div>` +
    `<div class="note">Escolha o token, que pode ser outro além do que está no gráfico. O preço vem preenchido com o preço atual dele; troque pelo preço em que você entrou. É só uma anotação: não envia ordem.</div>`;
  posPerpVis();
  if (n) ovPrices();
}
const posPerpVis = () => { const perp = $('pM') && $('pM').value === 'perp'; document.querySelectorAll('#posPop .perpOnly').forEach(e => e.hidden = !perp); };
const posSymIn = () => String($('pT') ? $('pT').value : st.sym).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20);
let posTokT = null;
function posTokChange() {
  const s = posSymIn(); if (!s) return;
  clearTimeout(posTokT); posTokT = setTimeout(async () => {
    if (s === st.sym && D.candles.length) { $('pE').value = D.candles[D.candles.length - 1].close; return; }
    $('pErr').textContent = 'Buscando o preço de ' + s + '…';
    const v = await priceAny(s); if (posSymIn() !== s) return;
    if (v > 0) { OVPX[s] = v; $('pE').value = v; $('pErr').textContent = ''; } else { $('pE').value = ''; $('pErr').textContent = 'Não achei o preço de ' + s + ' nas corretoras; digite o preço de entrada.'; }
  }, 600);
}
function posSave() {
  const sym = posEditSym || posSymIn(), entry = num($('pE').value), amt = num($('pA').value), m = $('pM').value, lev = m === 'perp' ? Math.max(1, Math.min(200, num($('pL').value) || 1)) : 1;
  if (!sym) { $('pErr').textContent = 'Escolha o token.'; return; }
  if (!(entry > 0)) { $('pErr').textContent = 'Coloque o preço de entrada.'; return; }
  if (!(amt > 0)) { $('pErr').textContent = 'Coloque o valor aportado em US$.'; return; }
  const fills = fillsOf(sym), rec = {id:posEdit || 'p' + Date.now().toString(36), mkt:m, side:m === 'perp' ? $('pS').value : 'long', entry, amt, lev, at:Date.now()};
  const i = fills.findIndex(x => x.id === rec.id); if (i >= 0) { rec.at = fills[i].at || rec.at; fills[i] = rec; } else fills.push(rec);
  const joined = i < 0 && fills.some(f => f.id !== rec.id && f.mkt === rec.mkt && (rec.mkt !== 'perp' || f.side === rec.side));
  POS[sym] = buildPos(fills); liqAlertsFix(sym); if (ALR._dirty) { delete ALR._dirty; saveAL(); }
  savePos(); posEdit = null; posEditSym = null;
  if (joined) { const g = POS[sym].find(x => x.fills.some(f => f.id === rec.id)); toast({title:`Entrada somada em ${sym}`, body:`Novo preço médio ${px(g.entry)}, aporte ${usd2(g.amt)}.`}); }
  if (sym !== st.sym) { drawPosPop(); $('pErr').textContent = `Entrada em ${sym} salva.`; drawPositions(); } else { closePops(); drawPositions(); }
}
function posRemove(sym, id) { POS[sym] = (POS[sym] || []).filter(x => x.id !== id); if (!POS[sym].length) delete POS[sym]; savePos(); drawPositions(); }
function fillRemove(sym, fid) { POS[sym] = buildPos(fillsOf(sym).filter(f => f.id !== fid)); if (!POS[sym].length) delete POS[sym]; liqAlertsFix(sym); if (ALR._dirty) { delete ALR._dirty; saveAL(); } savePos(); drawPositions(); }
function onPosClick(e) {
  const b = e.target.closest('button'); if (!b) return;
  if (b.hasAttribute('data-close')) { closePops(); return; }
  if (b.id === 'pSave') { posSave(); return; }
  if (b.id === 'pNew') { posEdit = null; posEditSym = null; drawPosPop(); return; }
  if (b.dataset.ovsym) { const s = b.dataset.ovsym; closePops(); if (s !== st.sym) setSym(s); if (!['resumo','spot','perp'].includes(st.tab)) setTab('resumo'); return; }
  if (b.dataset.ovedit) { posEdit = b.dataset.ovedit; posEditSym = b.dataset.sym; drawPosPop(); return; }
  if (b.dataset.ovrm) { posRemove(b.dataset.sym, b.dataset.ovrm); if ($('posOv')) $('posOv').innerHTML = posOverviewHTML(); return; }
  if (b.dataset.posAll) { posEdit = null; posEditSym = null; openPop('pos'); return; }
  if (b.dataset.posEdit) { posEdit = b.dataset.posEdit; posEditSym = st.sym; openPop('pos'); return; }
  if (b.dataset.fillRm) { fillRemove(st.sym, b.dataset.fillRm); return; }
  if (b.dataset.posRm) { posRemove(st.sym, b.dataset.posRm); }
}
$('posBtn').addEventListener('click', () => { if (POP.pos) closePops(); else { posEdit = null; posEditSym = null; openPop('pos'); } });
$('posPop').addEventListener('click', onPosClick); $('posBox').addEventListener('click', onPosClick);
$('posBox').addEventListener('click', e => { const b = e.target.closest('[data-pos-al]'); if (!b) return; e.stopPropagation(); POP.alKind = 'liq'; POP.alPos = b.dataset.posAl; openPop('al'); });
$('posPop').addEventListener('change', e => { if (e.target.id === 'pM') posPerpVis(); if (e.target.id === 'pT') posTokChange(); });
$('posPop').addEventListener('input', e => { if (e.target.id === 'pT') posTokChange(); });
$('posPop').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') posSave(); });

/* ---------- levar os dados para outro aparelho (código ou arquivo; nada sai do navegador) ---------- */
const CFG_KEYS = ['inds','mdl','msL','dvP','avA','fibN','wykN','wykMode','wyk'];
function exportData() {
  const notes = {};
  try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith('notas-')) { const v = localStorage.getItem(k); if (v) notes[k.slice(6)] = v; } } } catch (e) {}
  const cfg = {}; CFG_KEYS.forEach(k => { if (st[k] !== undefined) cfg[k] = st[k]; });
  let radar = null; try { radar = JSON.parse(localStorage.getItem('radar-cfg') || 'null'); } catch (e) {}
  return {app:'painel-trading', v:1, at:new Date().toISOString(), pos:POS, favs:FAVS, cfg, notes, radar, aval:AV, alerts:ALR, results:RES};
}
const toCode = o => 'PAINEL1:' + btoa(unescape(encodeURIComponent(JSON.stringify(o))));
function fromCode(txt) {
  txt = String(txt || '').trim(); if (!txt) throw new Error('vazio');
  let o;
  if (txt.startsWith('{')) o = JSON.parse(txt);
  else { const b = txt.replace(/^PAINEL1:/, '').replace(/\s+/g, ''); o = JSON.parse(decodeURIComponent(escape(atob(b)))); }
  if (!o || o.app !== 'painel-trading') throw new Error('formato');
  return o;
}
function syncSummary(o) {
  const np = Object.values(o.pos || {}).reduce((a, l) => a + (Array.isArray(l) ? l.length : 0), 0);
  return `${np} entrada${np === 1 ? '' : 's'}, ${(o.favs || []).length} favorito${(o.favs || []).length === 1 ? '' : 's'}, ${Object.keys(o.notes || {}).length} ${Object.keys(o.notes || {}).length === 1 ? 'anotação' : 'anotações'} e ${(o.cfg && o.cfg.inds || []).length} indicadores`;
}
function drawSync() {
  const o = exportData();
  $('syncBox').innerHTML = `<h2>Levar para outro aparelho</h2>` +
    `<div class="note" style="margin-top:0">Cada navegador guarda a própria lista. Para usar o mesmo no celular e no computador, gere o código aqui e cole no outro aparelho, nesta mesma aba. O código fica só com você: nada é enviado para fora do navegador.</div>` +
    `<h3>1. Exportar deste aparelho</h3><div class="dim">Tem ${esc(syncSummary(o))}.</div>` +
    `<div class="row" style="margin:6px 0"><button id="sxCopy" class="on">Copiar código</button><button id="sxFile">Baixar arquivo</button></div>` +
    `<textarea id="sxOut" readonly rows="3" aria-label="Código para copiar"></textarea><div id="sxMsg" class="dim"></div>` +
    `<h3 style="margin-top:14px">2. Importar no outro aparelho</h3>` +
    `<textarea id="sxIn" rows="3" placeholder="Cole aqui o código que começa com PAINEL1:" aria-label="Código para importar"></textarea>` +
    `<div class="row" style="margin:6px 0"><label class="dim">ou escolha o arquivo <input type="file" id="sxFileIn" accept=".json,application/json,text/plain"></label></div>` +
    `<div id="sxPrev"></div>`;
}
function syncPreview() {
  let o; try { o = fromCode($('sxIn').value); } catch (e) { $('sxPrev').innerHTML = $('sxIn').value.trim() ? '<div class="err">Esse código não é do painel ou veio incompleto. Copie de novo o código inteiro.</div>' : ''; return; }
  $('sxPrev').innerHTML = `<div>O código tem ${esc(syncSummary(o))}${o.at ? ', gerado em ' + esc(new Date(o.at).toLocaleString('pt-BR')) : ''}.</div>` +
    `<div class="row" style="margin:6px 0"><button id="sxMerge" class="on">Juntar com o que já tenho</button><button id="sxReplace">Substituir tudo</button></div>` +
    `<div class="dim">Juntar soma as entradas, os favoritos e as anotações e mantém os indicadores deste aparelho. Substituir troca tudo deste aparelho pelo que veio no código.</div>`;
}
function syncApply(replace) {
  let o; try { o = fromCode($('sxIn').value); } catch (e) { return; }
  try {
    const pos = replace ? {} : JSON.parse(localStorage.getItem('pos') || '{}') || {};
    Object.entries(o.pos || {}).forEach(([sym, list]) => { if (!Array.isArray(list)) return; const cur = pos[sym] || []; list.forEach(p => { if (p && p.id && p.entry > 0 && p.amt > 0 && !cur.some(x => x.id === p.id)) cur.push(p); }); if (cur.length) pos[sym] = cur; });
    localStorage.setItem('pos', JSON.stringify(pos));
    const favs = replace ? [] : (JSON.parse(localStorage.getItem('favs') || '[]') || []).filter(x => typeof x === 'string'); (o.favs || []).forEach(f => { if (typeof f === 'string' && !favs.includes(f)) favs.push(f); });
    localStorage.setItem('favs', JSON.stringify(favs));
    if (replace) { for (let i = localStorage.length - 1; i >= 0; i--) { const k = localStorage.key(i); if (k && k.startsWith('notas-')) localStorage.removeItem(k); } }
    Object.entries(o.notes || {}).forEach(([sym, txt]) => { if (typeof txt !== 'string') return; const k = 'notas-' + sym, cur = localStorage.getItem(k) || '';
      localStorage.setItem(k, !cur || replace || cur === txt ? txt : cur.includes(txt) ? cur : cur + '\n\n--- importado ---\n' + txt); });
    if (replace && o.cfg) { const cur = JSON.parse(localStorage.getItem('painel3') || '{}'); CFG_KEYS.forEach(k => { if (o.cfg[k] !== undefined) cur[k] = o.cfg[k]; }); localStorage.setItem('painel3', JSON.stringify(cur)); }
    if (replace && o.radar) localStorage.setItem('radar-cfg', JSON.stringify(o.radar));
    { const av = replace ? {} : JSON.parse(localStorage.getItem('aval') || '{}') || {};
      Object.entries(o.aval || {}).forEach(([sym, list]) => { if (!Array.isArray(list)) return; const cur = av[sym] || []; list.forEach(a => { if (a && a.id && typeof a.a === 'string' && !cur.some(x => x.id === a.id)) cur.push(a); }); cur.sort((x, y) => x.t - y.t); if (cur.length) av[sym] = cur.slice(-50); });
      localStorage.setItem('aval', JSON.stringify(av)); }
    { const al = replace ? [] : (JSON.parse(localStorage.getItem('alerts') || '[]') || []); (o.alerts || []).forEach(a => { if (a && a.id && a.sym && a.thr > 0 && (a.dir === 'up' || a.dir === 'dn') && !al.some(x => x.id === a.id)) al.push(a); });
      localStorage.setItem('alerts', JSON.stringify(al)); }
    if (o.results && Array.isArray(o.results.o)) { if (replace) RES = {v:1, src:[], o:[]}; resMerge(o.results); saveRES(); }
  } catch (e) { $('sxPrev').innerHTML = '<div class="err">Não consegui salvar os dados neste navegador.</div>'; return; }
  $('sxPrev').innerHTML = '<div class="pos">Importado. Recarregando o painel…</div>';
  setTimeout(() => location.reload(), 700);
}
$('syncBox').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.id === 'sxCopy') { const code = toCode(exportData()); $('sxOut').value = code; $('sxOut').select();
    const ok = () => { $('sxMsg').textContent = 'Código copiado. Agora cole no outro aparelho, na aba Notas.'; };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(code).then(ok, () => { try { document.execCommand('copy'); ok(); } catch (er) { $('sxMsg').textContent = 'Selecionei o código: copie com Ctrl+C ou segurando o dedo nele.'; } });
    else { try { document.execCommand('copy'); ok(); } catch (er) { $('sxMsg').textContent = 'Selecionei o código: copie com Ctrl+C ou segurando o dedo nele.'; } } }
  if (b.id === 'sxFile') { const blob = new Blob([JSON.stringify(exportData(), null, 1)], {type:'application/json'}), a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'painel-trading-' + new Date().toISOString().slice(0, 10) + '.json'; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    $('sxMsg').textContent = 'Arquivo baixado. Abra o painel no outro aparelho, vá na aba Notas e escolha o arquivo.'; }
  if (b.id === 'sxMerge') syncApply(false);
  if (b.id === 'sxReplace') syncApply(true);
});
$('syncBox').addEventListener('input', e => { if (e.target.id === 'sxIn') syncPreview(); });
$('syncBox').addEventListener('change', e => { if (e.target.id === 'sxFileIn' && e.target.files && e.target.files[0]) { const r = new FileReader(); r.onload = () => { $('sxIn').value = String(r.result || ''); syncPreview(); }; r.readAsText(e.target.files[0]); } });
drawSync();
/* coluna lateral do gráfico em telas largas: some quando não há quadro */
const WIDE = window.matchMedia ? window.matchMedia('(min-width:1600px)') : null;
function placeResumo() {
  const body = $('resumoBody'), side = WIDE && WIDE.matches && st.tab === 'resumo';
  const target = side ? $('sideResumo') : document.querySelector('section[data-pane="resumo"]');
  if (body.parentNode !== target) target.appendChild(body);
  document.body.classList.toggle('wideResumo', !!side);
}
function sideCheck() { placeResumo(); const any = ['posBox','wyk','mdl'].some(id => !$(id).hidden) || document.body.classList.contains('wideResumo'); $('chartGrid').classList.toggle('noside', !any);
  const inSide = any && window.matchMedia && window.matchMedia('(min-width:1280px)').matches, tgt = inSide ? $('askRow') : $('askSlot').parentNode;
  if (inSide) { if ($('askWrap').parentNode !== tgt) tgt.appendChild($('askWrap')); } else if ($('askWrap').previousSibling !== $('askSlot')) $('askSlot').after($('askWrap'));
  $('askRow').hidden = !inSide; }
if (window.matchMedia) { const q = window.matchMedia('(min-width:1280px)'), f = () => { try { sideCheck(); } catch (e) {} }; if (q.addEventListener) q.addEventListener('change', f); else if (q.addListener) q.addListener(f); }
if (WIDE) { const f = () => { try { sideCheck(); } catch (e) {} }; if (WIDE.addEventListener) WIDE.addEventListener('change', f); else if (WIDE.addListener) WIDE.addListener(f); }

/* ---------- avaliação do token (checklist do guia de treinamento) ---------- */
const GP_CHAIN = {'ethereum':'1','binance-smart-chain':'56','polygon-pos':'137','arbitrum-one':'42161','base':'8453','optimistic-ethereum':'10','avalanche':'43114','fantom':'250','linea':'59144','zksync':'324','scroll':'534352','mantle':'5000','blast':'81457','sonic':'146','berachain':'80094','solana':'solana'};
const CHAIN_NAME = {'ethereum':'Ethereum','binance-smart-chain':'BNB Chain','polygon-pos':'Polygon','arbitrum-one':'Arbitrum','base':'Base','optimistic-ethereum':'Optimism','avalanche':'Avalanche','fantom':'Fantom','linea':'Linea','zksync':'zkSync','scroll':'Scroll','mantle':'Mantle','blast':'Blast','sonic':'Sonic','berachain':'Berachain','solana':'Solana'};
const BURN = /^0x0{30,}(dead)?$|^0x0{24}dead|dead$/i;
/* ---------- CoinMarketCap (pelo robô do repositório; o CMC não deixa o navegador ler a API dele sem chave) ---------- */
const CMC_URL = 'https://raw.githubusercontent.com/welingtonalicinha-sudo/Trading-WR-Consulting/data/cmc.json';
const CMC_CHAIN = {'ethereum':'ethereum','bnb':'binance-smart-chain','bnb-smart-chain-bep20':'binance-smart-chain','solana':'solana','base':'base','arbitrum':'arbitrum-one','polygon':'polygon-pos','optimism-ethereum':'optimistic-ethereum','avalanche':'avalanche','avalanche-c-chain':'avalanche','sonic':'sonic','berachain':'berachain','linea':'linea','zksync':'zksync','zksync-era':'zksync','scroll':'scroll','mantle':'mantle','blast':'blast','fantom':'fantom'};
let CMCJ = null, CMCAt = 0, CMCS = null, CMCSAt = 0;
const CMCSOC_URL = 'https://raw.githubusercontent.com/welingtonalicinha-sudo/Trading-WR-Consulting/data/cmcsoc.json';
async function cmcSoc() { if (CMCS && Date.now() - CMCSAt < 20*60e3) return CMCS; const j = await getJSON(CMCSOC_URL + '?t=' + Math.floor(Date.now()/600e3), 25000); CMCS = j; CMCSAt = Date.now(); return j; }
const LLAMA_URL = 'https://raw.githubusercontent.com/welingtonalicinha-sudo/Trading-WR-Consulting/data/llama.json';
let LLJ = null, LLAt = 0;
async function llamaData() { if (LLJ && Date.now() - LLAt < 60*60e3) return LLJ; const j = await getJSON(LLAMA_URL + '?t=' + Math.floor(Date.now()/3600e3), 25000); LLJ = j; LLAt = Date.now(); return j; }
async function cmcData() { if (CMCJ && Date.now() - CMCAt < 30*60e3) return CMCJ; const j = await getJSON(CMC_URL + '?t=' + Math.floor(Date.now()/600e3), 25000); CMCJ = j; CMCAt = Date.now(); return j; }
function cmcPick(j, sym, plats, name) {
  const l = (j && j.coins || {})[sym] || []; if (!l.length) return null;
  const low = x => String(x || '').toLowerCase(), addrs = (plats || []).map(p => low(p.addr));
  let x = l.find(e => e[6] && addrs.includes(low(e[6]))), sure = !!x;
  if (!x && name) { x = l.find(e => low(e[2]) === low(name)); sure = !!x; }
  if (!x) { x = l[0]; sure = !plats || !plats.length ? l.length === 1 : false; }
  return {id:x[0], slug:x[1], name:x[2], rank:x[3], chain:x[5], addr:x[6], mcap:x[7], fdv:x[8], circ:x[9], total:x[10], max:x[11], vol:x[12], added:x[13], pairs:x[14], at:j.at, sure, others:l.length - 1};
}
async function loadEval(force) {
  const b = st.sym, key = 'ev8-' + b;
  try { const c = JSON.parse(localStorage.getItem(key) || 'null'); if (!force && c && Date.now() - c.at < 30*60e3) { D.eval = c; render(); return; } } catch (e) {}
  if (D.eval && D.eval.loading && D.eval.sym === b) return;
  D.eval = {loading:true, sym:b}; render();
  const out = {sym:b, at:Date.now(), errs:{}};
  try {
    const id = (D.social && D.social.sym === b && D.social.id) || await cgId(b);
    const coin = await cgCoin(id);
    const md = coin.market_data || {};
    Object.assign(out, {id:coin.id, name:coin.name, mcap:num(md.market_cap && md.market_cap.usd), fdv:num(md.fully_diluted_valuation && md.fully_diluted_valuation.usd),
      circ:num(md.circulating_supply), total:num(md.total_supply), max:num(md.max_supply), vol:num(md.total_volume && md.total_volume.usd), genesis:coin.genesis_date || null,
      ath:num(md.ath && md.ath.usd), athDate:md.ath_date && md.ath_date.usd || null, athChg:num(md.ath_change_percentage && md.ath_change_percentage.usd), cats:(coin.categories || []).filter(Boolean).slice(0, 3)});
    const plats = Object.entries(coin.platforms || {}).filter(([k, v]) => k && v);
    out.plats = plats.slice(0, 12).map(([k, v]) => ({chain:k, addr:v}));
    const pick = plats.find(([k]) => GP_CHAIN[k]) || plats[0];
    if (pick) { out.chain = pick[0]; out.addr = pick[1]; }
    out.native = !plats.length;
    await Promise.all([
      getJSON(`https://api.coingecko.com/api/v3/coins/${id}/tickers?depth=true&order=volume_desc`).then(t => {
        const tk = (t.tickers || []).filter(x => x.target === 'USDT' || x.target === 'USD' || x.target === 'USDC');
        out.markets = tk.slice(0, 8).map(x => ({ex:x.market && x.market.name, pair:x.base + '/' + x.target, vol:num(x.converted_volume && x.converted_volume.usd), spread:num(x.bid_ask_spread_percentage), up:num(x.cost_to_move_up_usd), dn:num(x.cost_to_move_down_usd), trust:x.trust_score}));
        out.nMarkets = new Set((t.tickers || []).map(x => x.market && x.market.name)).size;
      }).catch(e => { out.errs.markets = e.message; }),
      getJSON(`https://api.coingecko.com/api/v3/coins/${id}/market_chart?vs_currency=usd&days=max&interval=daily`).then(c => { const p = c.prices || []; if (p.length) out.first = p[0][0]; }).catch(e => { out.errs.age = e.message; })
    ]);
  } catch (e) { out.errs.cg = e.kind === 'missing' ? 'o CoinGecko não encontrou ' + b : 'O CoinGecko não respondeu (' + e.message + '). Ele limita consultas sem chave; tente de novo em 1 minuto.'; }
  try {
    const c = cmcPick(await cmcData(), b, out.plats, out.name);
    if (c) { out.cmc = c; out.cmcOk = true;
      try { const sj = await cmcSoc(); out.cmcSoc = sj.data && sj.data[c.id] || null; if (!out.cmcSoc) out.cmcSocMiss = sj.total || true; } catch (e) { out.errs.cmcsoc = e.message; }
      if ((!out.plats || !out.plats.length) && c.addr) { const ch = CMC_CHAIN[c.chain] || c.chain; out.plats = [{chain:ch, addr:c.addr}]; out.chain = ch; out.addr = c.addr; out.native = false; out.addrFrom = 'CoinMarketCap'; }
      if (out.mcap == null && c.mcap) Object.assign(out, {mcap:c.mcap, fdv:c.fdv, circ:c.circ, total:c.total, max:c.max, vol:c.vol, fromCMC:true});
      if (!out.name) out.name = c.name;
    } else out.errs.cmc = 'o CoinMarketCap não tem ' + b;
  } catch (e) { out.errs.cmc = e.message; }
  /* TVL no DefiLlama (lista copiada pelo robô; histórico da rede direto do DefiLlama) */
  try { const L = await llamaData(); out.llamaOk = true; const pr = out.id && L.p && L.p[out.id], ch = out.id && L.c && L.c[out.id];
    if (pr) out.tvl = {kind:'protocolo', name:pr[0], slug:pr[1], tvl:pr[2], c1:pr[3], c7:pr[4], cat:pr[5], chains:pr[6], at:L.at};
    if (ch) { out.tvlChain = {kind:'rede', name:ch[0], tvl:ch[1], at:L.at};
      try { const h = await getJSON('https://api.llama.fi/v2/historicalChainTvl/' + encodeURIComponent(ch[0]), 12000); if (Array.isArray(h) && h.length > 31) { const last = h[h.length - 1].tvl, d7 = h[h.length - 8].tvl, d30 = h[h.length - 31].tvl; Object.assign(out.tvlChain, {tvl:last, c7:d7 ? (last/d7 - 1)*100 : null, c30:d30 ? (last/d30 - 1)*100 : null}); } } catch (e) {} }
  } catch (e) { out.errs.llama = e.message; }
  /* DexScreener com todos os contratos do token; usa a rede com mais liquidez */
  if (out.plats && out.plats.length) {
    try {
      const addrs = out.plats.map(x => x.addr).slice(0, 12), d = await getJSON(`https://api.dexscreener.com/latest/dex/tokens/${addrs.map(encodeURIComponent).join(',')}`);
      const all = (d.pairs || []).filter(p => p && p.liquidity && p.baseToken), low = x => String(x || '').toLowerCase();
      const byAddr = out.plats.map(x => { const ps = all.filter(p => low(p.baseToken.address) === low(x.addr)); return {...x, ps, liq:sum(ps.map(p => num(p.liquidity.usd)))}; });
      out.platLiq = byAddr.map(x => ({chain:x.chain, liq:x.liq, n:x.ps.length}));
      out.allPools = all.map(p => String(p.pairAddress || '').toLowerCase()).filter(Boolean).slice(0, 300);
      const best = byAddr.filter(x => x.ps.length).sort((x, y) => y.liq - x.liq)[0];
      if (best) { out.chain = best.chain; out.addr = best.addr; out.chainWhy = byAddr.filter(x => x.ps.length).length > 1 ? 'a rede com mais liquidez nas DEX' : 'a única rede com pools nas DEX'; }
      const ps = best ? best.ps : [];
      out.dex = {n:ps.length, liq:sum(ps.map(p => num(p.liquidity.usd))), vol:sum(ps.map(p => num(p.volume && p.volume.h24))),
        buys:sum(ps.map(p => p.txns && p.txns.h24 && p.txns.h24.buys)), sells:sum(ps.map(p => p.txns && p.txns.h24 && p.txns.h24.sells)), created:Math.min(...ps.map(p => p.pairCreatedAt || Infinity)),
        pools:ps.slice().sort((x, y) => num(y.liquidity.usd) - num(x.liquidity.usd)).slice(0, 6).map(p => ({addr:p.pairAddress || '', dex:p.dexId, chain:p.chainId, quote:p.quoteToken && p.quoteToken.symbol, liq:num(p.liquidity.usd), vol:num(p.volume && p.volume.h24),
          buys:num(p.txns && p.txns.h24 && p.txns.h24.buys), sells:num(p.txns && p.txns.h24 && p.txns.h24.sells), created:p.pairCreatedAt || null, labels:p.labels || []}))};
      out.dexOk = true;
    } catch (e) { out.errs.dex = e.message; }
  }
  /* carteiras: se o GoPlus não cobre a rede com mais liquidez (ex.: Starknet), usa outra rede do token que ele cubra */
  if (out.addr) { if (GP_CHAIN[out.chain]) { out.gpChain = out.chain; out.gpAddr = out.addr; }
    else { const liq = c => ((out.platLiq || []).find(x => x.chain === c) || {}).liq || 0; const alt = (out.plats || []).filter(x => GP_CHAIN[x.chain]).sort((x, y) => liq(y.chain) - liq(x.chain))[0];
      if (alt) { out.gpChain = alt.chain; out.gpAddr = alt.addr; out.gpAlt = out.chain; } } }
  if (out.gpAddr && GP_CHAIN[out.gpChain]) {
    const c = GP_CHAIN[out.gpChain], a = c === 'solana' ? out.gpAddr : out.gpAddr.toLowerCase();
    const url = c === 'solana' ? `https://api.gopluslabs.io/api/v1/solana/token_security?contract_addresses=${encodeURIComponent(a)}` : `https://api.gopluslabs.io/api/v1/token_security/${c}?contract_addresses=${encodeURIComponent(a)}`;
    try { const g = await getJSON(url, 15000); const r = g.result && (g.result[a] || g.result[out.gpAddr] || Object.values(g.result)[0]); if (r) { out.gp = slimGP(r, c === 'solana'); out.gpOk = true; } else out.errs.gp = 'respondeu, mas sem dados para este contrato'; }
    catch (e) { out.errs.gp = e.message; }
  } else if (out.addr) out.errs.gp = 'o GoPlus não cobre a rede ' + (CHAIN_NAME[out.chain] || out.chain) + ' e o token não tem contrato em outra rede que ele cubra';
  /* nome dos contratos sem nome (Sourcify, grátis): trava, vesting, staking ou tesouraria */
  if (out.gp && !out.gp.sol && /^\d+$/.test(GP_CHAIN[out.gpChain] || '')) {
    const pools = poolSet(out), cid = GP_CHAIN[out.gpChain];
    const todo = out.gp.holders.filter(h => h.c && !h.tag && !h.lock && !BURN.test(h.a) && !pools.has(h.a.toLowerCase()) && /^0x[0-9a-fA-F]{40}$/.test(h.a)).slice(0, 8);
    let ok = 0;
    await Promise.all(todo.map(h => getJSON(`https://sourcify.dev/server/v2/contract/${cid}/${h.a}?fields=compilation`, 8000).then(r => { ok++;
      const nm = r && r.compilation && r.compilation.name; if (!nm) return; h.name = String(nm).slice(0, 60);
      h.kind = /vest|lock|timelock|escrow|cliff|unlock/i.test(nm) ? 'lock' : /stak|farm|reward|masterchef/i.test(nm) ? 'stake' : /bridge|portal|gateway|wormhole|layerzero|oft/i.test(nm) ? 'bridge' : /safe|multisig|gnosis|treasury|vault|wallet/i.test(nm) ? 'team' : 'other';
    }).catch(e => { if (e.kind === 'missing') { ok++; h.unverified = true; } })));
    out.srcOk = todo.length ? ok > 0 : null;
  }
  try { localStorage.setItem(key, JSON.stringify(out)); } catch (e) {}
  if (b === st.sym) { D.eval = out; render(); }
}
function slimGP(r, sol) {
  const f = v => v === '1' || v === 1 || v === true || (v && v.status === '1');
  const holders = (r.holders || []).map(h => ({a:h.address || h.account || '', p:num(h.percent), tag:h.tag || '', c:f(h.is_contract), lock:f(h.is_locked)}));
  const lp = (r.lp_holders || []).map(h => ({a:h.address || '', p:num(h.percent), tag:h.tag || '', lock:f(h.is_locked)}));
  const pairs = (r.dex || []).map(d => ({name:d.name || '', pair:d.pair || '', liq:num(d.liquidity)}));
  return {sol, holders, lp, pairs, count:num(r.holder_count), honeypot:f(r.is_honeypot), mint:f(r.is_mintable) || f(r.mintable), proxy:f(r.is_proxy), pause:f(r.transfer_pausable), black:f(r.is_blacklisted),
    owBal:f(r.owner_change_balance) || f(r.balance_mutable_authority), freeze:f(r.freezable), buyTax:num(r.buy_tax), sellTax:num(r.sell_tax), creator:num(r.creator_percent), owner:num(r.owner_percent), creatorAddr:String(r.creator_address || ''), ownerAddr:String(r.owner_address || '')};
}
const V = {ok:['Aprovado','pos'], att:['Atenção','warnc'], bad:['Reprovado','neg'], na:['Sem dado','dim'], nv:['Não verificado','dim'], info:['Informativo','dim']};
const lv = (v, good, bad, hiIsBad = true) => v == null ? 'na' : hiIsBad ? (v < good ? 'ok' : v <= bad ? 'att' : 'bad') : (v > good ? 'ok' : v >= bad ? 'att' : 'bad');
function evalItems(T) {
  const E = D.eval || {}, items = [], add = (blk, name, val, ref, v, src) => items.push({blk, name, val, ref, v, src});
  const p0 = x => x == null ? '—' : br((x*100).toFixed(1)) + '%';
  // Bloco 1: tokenomics
  const C = E.cmc && E.cmc.sure !== false ? E.cmc : (E.cmc && !E.id ? E.cmc : null), cgName = E.fromCMC ? 'CoinMarketCap' : 'CoinGecko';
  const mcf = E.mcap && E.fdv ? E.mcap/E.fdv : (E.circ && (E.max || E.total) ? E.circ/(E.max || E.total) : null);
  const cmf = C && C.mcap && C.fdv ? C.mcap/C.fdv : C && C.circ && (C.max || C.total) ? C.circ/(C.max || C.total) : null;
  const two = (a, b, f) => E.fromCMC || b == null ? f(a) : a == null ? f(b) + ' (CoinMarketCap)' : `${f(a)} no CoinGecko · ${f(b)} no CoinMarketCap` + (Math.abs(a - b)/Math.max(a, b) > 0.15 ? ' (as fontes divergem)' : '');
  const mcfV = mcf != null ? mcf : cmf;
  add(1, 'Razão MC/FDV (quanto da oferta já circula)', mcfV == null ? '—' : two(mcf, cmf, v => br(v.toFixed(2)) + ` (${p0(v)} circulando)`), 'bom acima de 0,5; alerta abaixo de 0,2', lv(mcfV, 0.5, 0.2, false), C && !E.fromCMC ? 'CoinGecko + CoinMarketCap' : cgName);
  add(1, 'Oferta circulante / máxima', E.circ ? `${usdN(E.circ)} de ${E.max ? usdN(E.max) : E.total ? usdN(E.total) + ' (total)' : 'sem máximo'}` + (C && C.circ && !E.fromCMC && Math.abs(C.circ - E.circ)/Math.max(C.circ, E.circ) > 0.05 ? ` · CoinMarketCap: ${usdN(C.circ)}` : '') : '—', 'informativo', 'info', C && !E.fromCMC ? 'CoinGecko + CoinMarketCap' : cgName);
  add(1, 'Valor de mercado e FDV', E.mcap ? `${usd(E.mcap)} · FDV ${usd(E.fdv)}` + (C && C.mcap && !E.fromCMC ? ` (CoinGecko) · ${usd(C.mcap)} · FDV ${usd(C.fdv)} (CoinMarketCap)` : '') : '—', 'compare com projetos do mesmo setor', 'info', C && !E.fromCMC ? 'CoinGecko + CoinMarketCap' : cgName);
  { const tv = E.tvl || E.tvlChain, pc = v => v == null ? '' : (v >= 0 ? '+' : '') + br(v.toFixed(1)) + '%';
    if (tv) { const r = E.mcap && tv.tvl ? E.mcap/tv.tvl : null;
      add(1, 'TVL (valor travado no ' + tv.kind + ')', `${usd(tv.tvl)}${tv.c1 != null ? ' · 24h ' + pc(tv.c1) : ''}${tv.c7 != null ? ' · 7 dias ' + pc(tv.c7) : ''}${tv.c30 != null ? ' · 30 dias ' + pc(tv.c30) : ''}${r ? ' · valor de mercado ÷ TVL ' + br(r.toFixed(2)) + 'x' : ''}${E.tvl && E.tvlChain ? ' · rede ' + E.tvlChain.name + ' ' + usd(E.tvlChain.tvl) : ''}`,
        'informativo: TVL caindo forte é sinal de saída de dinheiro; valor de mercado bem acima do TVL quer dizer que o preço depende mais de expectativa', 'info', 'DefiLlama (' + tv.name + (tv.cat ? ', ' + tv.cat : '') + ')'); }
    else if (E.llamaOk) add(1, 'TVL (valor travado)', 'não tem', 'informativo', 'info', 'O DefiLlama não lista TVL para este token');
  }
  if (E.cmc) add(1, 'Posição no CoinMarketCap', `#${E.cmc.rank || '—'}${E.cmc.pairs ? ' · ' + E.cmc.pairs + ' pares de negociação' : ''}${E.cmc.sure === false ? ' · pode ser outro token com o mesmo símbolo' : ''}`, 'informativo', E.cmc.sure === false ? 'att' : 'info', 'CoinMarketCap');
  add(1, 'Desbloqueio nos próximos 30 dias', 'não verificado', 'bom abaixo de 2% da oferta circulante; alerta acima de 5%', 'nv', 'Sem fonte grátis no navegador. Confira no Tokenomist ou no CryptoRank, ou peça no chat.');
  const G = E.gp, pools = poolSet(E), hs = G ? G.holders.filter(h => !h.lock && !h.tag && !BURN.test(h.a) && !pools.has(h.a.toLowerCase()) && !['lock','stake','bridge'].includes(h.kind)) : [];
  const top10 = G && G.holders.length ? sum(hs.slice(0, 10).map(h => h.p)) : null;
  const unconf = sum(hs.slice(0, 10).filter(h => h.c && !h.kind).map(h => h.p)), vest = G ? sum(G.holders.filter(h => h.kind === 'lock' || (h.lock && !h.tag)).map(h => h.p)) : 0;
  const cNote = (unconf > 0.01 ? ` · inclui ${p0(unconf)} em contratos sem nome, não confirmados como trava` : '') + (vest > 0.01 ? ` · ${p0(vest)} em travas ou vesting ficaram fora: entram em circulação nos desbloqueios` : '');
  add(1, '10 maiores carteiras (sem corretoras, pools, travadas, vesting e queima)', top10 == null ? '—' : p0(top10) + cNote + (G.count ? ` · ${G.count.toLocaleString('pt-BR')} carteiras no total` : ''), 'bom abaixo de 30%; alerta acima de 50%', lv(top10, 0.3, 0.5), G ? 'GoPlus (' + (CHAIN_NAME[E.gpChain || E.chain] || E.gpChain || E.chain) + (E.gpAlt ? '; o GoPlus não cobre ' + (CHAIN_NAME[E.gpAlt] || E.gpAlt) + ', então mostra só a oferta nesta rede' : '') + ')' : E.native ? 'Moeda de rede própria: sem contrato para consultar' : E.addr ? 'GoPlus não respondeu' + (E.errs && E.errs.gp ? ' (' + E.errs.gp + ')' : '') : 'Sem contrato no CoinGecko');
  // Bloco 2: liquidez
  const L = T.L.filter(r => r.spot && r.spot.vol).sort((a, z) => z.spot.vol - a.spot.vol), big = L[0];
  const sp = big ? spreadOf(big.spot.bid, big.spot.ask) : null;
  add(2, 'Spread na maior corretora spot', sp == null ? '—' : br((sp*100).toFixed(3)) + '%' + (big ? ' na ' + big.ex : ''), 'bom abaixo de 0,1%; alerta acima de 0,3%', lv(sp, 0.001, 0.003), 'Corretoras (ao vivo)');
  const pr = T.sv && T.pv ? T.pv/T.sv : null;
  add(2, 'Volume perpétuo ÷ spot', pr == null ? '—' : br(pr.toFixed(1)) + 'x', 'bom até 3x; alerta acima de 10x', lv(pr, 3.0001, 10), 'Corretoras (ao vivo)');
  const vm = E.mcap ? (T.sv + T.pv || E.vol || 0)/E.mcap : null;
  add(2, 'Volume 24h ÷ valor de mercado', vm == null ? '—' : p0(vm), 'bom de 5% a 30%; alerta acima de 100% ou abaixo de 1%', vm == null ? 'na' : vm > 1 || vm < 0.01 ? 'bad' : vm > 0.3 || vm < 0.05 ? 'att' : 'ok', 'Corretoras + CoinGecko');
  const m0 = E.markets && E.markets.find(m => m.up != null || m.dn != null), dep = m0 ? Math.min(m0.up || Infinity, m0.dn || Infinity) : null;
  add(2, 'Profundidade ±2% na maior corretora', dep == null || !isFinite(dep) ? '—' : usd(dep) + ' na ' + m0.ex, 'bom acima de US$ 200 mil; alerta abaixo de US$ 50 mil', dep == null || !isFinite(dep) ? 'na' : lv(dep, 200e3, 50e3, false), E.errs && E.errs.markets ? 'CoinGecko não respondeu' : 'CoinGecko (mercados)');
  const tv = T.sv + T.pv, mx = T.L.find(r => r.ex === 'MEXC'), ms = tv && mx ? (((mx.spot && mx.spot.vol) || 0) + ((mx.perp && mx.perp.vol) || 0))/tv : null;
  add(2, 'Participação da MEXC no volume', ms == null ? '—' : p0(ms), 'abaixo de 2%: o gráfico da MEXC só copia as outras', ms == null ? 'na' : ms < 0.02 ? 'att' : 'ok', 'Corretoras (ao vivo)');
  if (E.dex) {
    add(2, 'Liquidez em DEX', E.dex.n ? `${usd(E.dex.liq)} em ${E.dex.n} pool${E.dex.n === 1 ? '' : 's'}` : 'sem pools', 'bom acima de US$ 200 mil; alerta abaixo de US$ 50 mil', E.dex.n ? lv(E.dex.liq, 200e3, 50e3, false) : 'na', 'DexScreener');
    const cex = T.sv + T.pv, share = E.dex.vol && cex ? E.dex.vol/(E.dex.vol + cex) : null;
    add(2, 'DEX contra corretoras', share == null ? '—' : `DEX tem ${p0(share)} do volume 24h (${usd(E.dex.vol)} contra ${usd(cex)} nas corretoras); a liquidez da DEX é ${E.dex.liq && cex ? br((E.dex.liq/cex*100).toFixed(1)) + '%' : '—'} do volume das corretoras`, 'informativo: mostra se o preço se forma na DEX ou nas corretoras', 'info', 'DexScreener + corretoras');
  }
  if (G && G.lp && G.lp.length) { const lk = sum(G.lp.filter(h => h.lock || BURN.test(h.a)).map(h => h.p));
    add(2, 'Liquidez da pool travada ou queimada', p0(lk) + ' dos tokens de LP', 'bom acima de 90%; alerta abaixo de 50% (a equipe pode tirar a liquidez)', lv(lk, 0.9, 0.5, false), 'GoPlus (donos do LP)'); }
  else if (G) add(2, 'Liquidez da pool travada ou queimada', 'não informado', 'pools do tipo V3 e Solana nem sempre mostram isso', 'nv', 'GoPlus');
  // Bloco 3: derivativos
  add(3, 'Funding médio (por cobrança)', T.wf == null ? '—' : pct(T.wf, 4), 'neutro entre -0,01% e +0,01%; alerta além de ±0,1%', T.wf == null ? 'na' : Math.abs(T.wf) > 0.001 ? 'bad' : Math.abs(T.wf) > 0.0003 ? 'att' : 'ok', 'Corretoras (ao vivo)');
  const om = E.mcap && T.oi ? T.oi/E.mcap : null;
  add(3, 'Open interest ÷ valor de mercado', om == null ? '—' : p0(om), 'bom abaixo de 30%; alerta acima de 50%', lv(om, 0.3, 0.5), 'Corretoras + CoinGecko');
  // Bloco 4: contrato e carteiras
  if (G) {
    const risks = []; if (G.honeypot) risks.push('não deixa vender (honeypot)'); if (G.owBal) risks.push('dono pode mudar saldos'); if (G.black) risks.push('pode bloquear carteiras');
    const warns = []; if (G.mint) warns.push('pode emitir tokens novos'); if (G.proxy) warns.push('contrato pode ser trocado (proxy)'); if (G.pause) warns.push('pode pausar transferências'); if (G.freeze) warns.push('pode congelar contas');
    const tax = Math.max(G.buyTax || 0, G.sellTax || 0); if (tax > 0.1) risks.push('taxa de ' + p0(tax) + ' na compra ou venda'); else if (tax > 0) warns.push('taxa de ' + p0(tax));
    add(4, 'Segurança do contrato', risks.concat(warns).join('; ') || 'nenhum poder perigoso encontrado', 'alerta se não deixa vender, muda saldos ou bloqueia carteiras', risks.length ? 'bad' : warns.length ? 'att' : 'ok', 'GoPlus');
    const dev = Math.max(G.creator || 0, G.owner || 0);
    add(4, 'Carteira do criador ou dono', p0(dev), 'atenção acima de 5% da oferta', dev > 0.05 ? 'att' : 'ok', 'GoPlus');
  } else add(4, 'Segurança do contrato', '—', '', 'na', E.native ? 'Moeda de rede própria' : 'GoPlus não respondeu ou sem contrato');
  if (E.dex && (E.dex.buys || E.dex.sells)) { const r = E.dex.buys/(E.dex.buys + E.dex.sells);
    add(4, 'Compras e vendas em DEX (24h)', `${E.dex.buys.toLocaleString('pt-BR')} compras e ${E.dex.sells.toLocaleString('pt-BR')} vendas`, 'informativo: mostra a pressão nas DEX, não as baleias', r < 0.4 ? 'att' : 'info', 'DexScreener'); }
  add(4, 'Movimentações grandes de carteiras', 'não verificado', 'transferências de baleias para corretoras', 'nv', 'Sem fonte grátis no navegador. Peça no chat para eu olhar o explorador da rede.');
  // Bloco 5: idade e histórico
  const cmcT = C && C.added ? Date.parse(C.added) : null, dexT = E.dex && isFinite(E.dex.created) ? E.dex.created : null;
  const cands = [[cmcT, 'CoinMarketCap'], [E.first || null, 'CoinGecko'], [dexT, 'DexScreener']].filter(x => x[0]);
  const firstT = cands.length ? Math.min(...cands.map(x => x[0])) : (E.genesis ? Date.parse(E.genesis) : null);
  const days = firstT ? Math.floor((Date.now() - firstT)/86400e3) : null, dd = t => new Date(t).toLocaleDateString('pt-BR');
  add(5, 'Idade (primeiro registro)', days == null ? '—' : `${dd(firstT)} · ${days} dias` + (cands.length > 1 ? ' · ' + cands.map(x => x[1] + ' desde ' + dd(x[0])).join(', ') : ''), 'menos de 30 dias: token novo, padrão de estreia do Wyckoff', days == null ? 'na' : days < 30 ? 'att' : 'ok', cands.length ? cands.sort((a, z) => a[0] - z[0])[0][1] + ' (o que começou antes)' : 'CoinGecko');
  add(5, 'Distância do topo histórico', E.athChg == null ? '—' : br(E.athChg.toFixed(1)) + '% do topo de ' + px(E.ath) + (E.athDate ? ' em ' + new Date(E.athDate).toLocaleDateString('pt-BR') : ''), 'informativo', 'info', 'CoinGecko');
  const NW = E.cmcSoc && E.cmcSoc.news || [];
  if (E.cmcSoc) add(5, 'Notícias recentes', NW.length ? `${NW.length} no CoinMarketCap · a mais nova em ${NW[0][1] ? new Date(NW[0][1]).toLocaleDateString('pt-BR') : '—'}: ${NW[0][0]}` : 'nenhuma notícia no CoinMarketCap', 'leia os títulos abaixo', 'info', 'CoinMarketCap (robô)');
  add(5, 'Acusações, equipe e deslistagem', 'não verificado', 'scam, exploit, hack, ZachXBT, deslistagem', 'nv', 'Peça no chat: eu pesquiso as notícias.');
  return items;
}
const usdN = v => v == null ? '—' : br(v >= 1e9 ? (v/1e9).toFixed(2) + ' bi' : v >= 1e6 ? (v/1e6).toFixed(2) + ' mi' : v >= 1e3 ? (v/1e3).toFixed(1) + ' mil' : v.toFixed(0));
const EXPL = {'ethereum':'https://etherscan.io/address/','binance-smart-chain':'https://bscscan.com/address/','polygon-pos':'https://polygonscan.com/address/','arbitrum-one':'https://arbiscan.io/address/','base':'https://basescan.org/address/','optimistic-ethereum':'https://optimistic.etherscan.io/address/','avalanche':'https://snowtrace.io/address/','fantom':'https://ftmscan.com/address/','linea':'https://lineascan.build/address/','zksync':'https://explorer.zksync.io/address/','scroll':'https://scrollscan.com/address/','mantle':'https://mantlescan.xyz/address/','blast':'https://blastscan.io/address/','sonic':'https://sonicscan.org/address/','berachain':'https://berascan.com/address/','solana':'https://solscan.io/account/'};
const EXPL_NAME = {'ethereum':'Etherscan','binance-smart-chain':'BscScan','polygon-pos':'PolygonScan','arbitrum-one':'Arbiscan','base':'BaseScan','optimistic-ethereum':'Etherscan OP','avalanche':'Snowtrace','fantom':'FTMScan','linea':'LineaScan','zksync':'zkSync Explorer','scroll':'ScrollScan','mantle':'MantleScan','blast':'BlastScan','sonic':'SonicScan','berachain':'BeraScan','solana':'Solscan'};
function addrLinks(a, chain, small) {
  const evm = /^0x[0-9a-fA-F]{40}$/.test(a), sol = chain === 'solana' && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a); if (!evm && !sol) return '';
  const out = []; if (EXPL[chain]) out.push(`<a href="${EXPL[chain]}${a}" target="_blank" rel="noopener noreferrer">${small ? 'explorador' : EXPL_NAME[chain]}</a>`);
  if (evm && !small) out.push(`<a href="https://debank.com/profile/${a}" target="_blank" rel="noopener noreferrer">DeBank</a>`);
  return out.join(' · ');
}
function holderType(h, E) {
  const a = h.a.toLowerCase(), G = E.gp || {};
  if (poolSet(E).has(a)) return 'pool de liquidez (DEX)';
  if (h.tag) return h.tag + (h.lock ? ' (travada)' : '');
  if (BURN.test(h.a)) return 'queima';
  if ((E.addr && a === E.addr.toLowerCase()) || (E.gpAddr && a === E.gpAddr.toLowerCase())) return 'o próprio contrato do token';
  if (G.creatorAddr && a === G.creatorAddr.toLowerCase()) return 'carteira de quem criou o token';
  if (G.ownerAddr && a === G.ownerAddr.toLowerCase()) return 'carteira dona do contrato';
  if (h.lock) return h.c ? 'contrato com tokens travados (fora da soma)' : 'carteira travada (fora da soma)';
  if (h.kind === 'lock') return `trava ou vesting: ${h.name} (fora da soma; entra em circulação nos desbloqueios)`;
  if (h.kind === 'stake') return `staking: ${h.name} (tokens de vários usuários, fora da soma)`;
  if (h.kind === 'bridge') return `ponte entre redes: ${h.name} (fora da soma)`;
  if (h.kind === 'team') return `tesouraria ou multisig: ${h.name} (conta na soma: a equipe controla)`;
  if (h.kind === 'other') return `contrato ${h.name}: não confirmado como trava (conta na soma)`;
  if (h.c) return h.unverified ? 'contrato sem código publicado: não identificado (conta na soma)' : 'contrato sem nome: não identificado (conta na soma)';
  return 'carteira comum (pessoa ou equipe)';
}
function poolSet(E) {
  const s = new Set((E.allPools || []).slice()); (E.dex && E.dex.pools || []).forEach(p => p.addr && s.add(p.addr.toLowerCase())); (E.gp && E.gp.pairs || []).forEach(p => p.pair && s.add(p.pair.toLowerCase())); return s;
}
function evalVerdict(items) {
  const c = {ok:0, att:0, bad:0, na:0}; items.forEach(i => { if (i.v === 'nv') c.na++; else if (i.v !== 'info') c[i.v]++; });
  const v = c.bad >= 2 ? 'bad' : c.bad || c.att >= 3 ? 'att' : c.ok >= 3 ? 'ok' : 'na';
  return {c, v};
}
function drawEval(T) {
  const E = D.eval, box = $('evBox'), mini = $('evMini'); if (!box || !mini) return;
  if (!E || E.sym !== st.sym) { mini.innerHTML = '<div class="dim">Carregando a avaliação…</div>'; box.innerHTML = '<div class="dim">Carregando a avaliação…</div>'; return; }
  if (E.loading) { mini.innerHTML = '<div class="dim">Buscando dados do token…</div>'; box.innerHTML = '<div class="dim">Buscando dados no CoinGecko, GoPlus e DexScreener…</div>'; return; }
  const items = evalItems(T), Vd = evalVerdict(items), bad = items.filter(i => i.v === 'bad'), att = items.filter(i => i.v === 'att');
  const head = Vd.v === 'bad' ? 'Reprovado' : Vd.v === 'att' ? 'Atenção' : Vd.v === 'ok' ? 'Aprovado' : 'Avaliação incompleta';
  const short = i => i.name.replace(/ \(.*\)$/, '').toLowerCase() + ' ' + String(i.val).split(' · ')[0].replace(/<[^>]+>/g, '');
  const why = (bad.length ? 'Reprovado em ' + bad.map(short).join(', ') + '. ' : '') + (att.length ? 'Atenção para ' + att.slice(0, 3).map(short).join(', ') + '. ' : '') + (!bad.length && !att.length ? 'Nenhum item reprovado nos dados disponíveis. ' : '');
  mini.innerHTML = `<div class="evMini"><b class="${V[Vd.v][1]}">${head}</b>: ${esc(why)}${Vd.c.na ? Vd.c.na + ' itens sem dado ou não verificados. ' : ''}<button class="link" data-tab="aval">Ver avaliação completa</button></div>`;
  const blk = ['', 'Tokenomics: quanto vale e quanto ainda vai entrar', 'Liquidez e volume: onde o preço se forma', 'Derivativos: o que os alavancados estão fazendo', 'Contrato e carteiras', 'Idade, histórico e notícias'];
  const rows = n => items.filter(i => i.blk === n).map(i => `<tr><td class="name">${esc(i.name)}</td><td>${esc(i.val)}</td><td><span class="badge ${V[i.v][1]}">${V[i.v][0]}</span></td><td class="dim">${esc(i.ref)}</td><td class="dim">${esc(i.src)}</td></tr>`).join('');
  const G = E.gp, hl = G && G.holders.length ? `<h3>10 maiores carteiras${E.gpChain ? ' <span class="dim">(' + esc(CHAIN_NAME[E.gpChain] || E.gpChain) + (E.gpAlt ? ', porque o GoPlus não cobre ' + esc(CHAIN_NAME[E.gpAlt] || E.gpAlt) : '') + ')</span>' : ''}</h3><div class="cutHint dim">Mostrando as 3 primeiras. Amplie (setinhas) para ver as 10, com endereço, tipo e link.</div><div class="tbl cut"><table><thead><tr><th class="name">Carteira</th><th>% da oferta</th><th>Tipo</th><th>Ver</th></tr></thead><tbody>${G.holders.slice(0, 10).map(h => `<tr><td class="name mono" title="${esc(h.a)}">${esc(h.a.slice(0, 6) + '…' + h.a.slice(-4))}</td><td>${br(((h.p || 0)*100).toFixed(2))}%</td><td class="dim" style="text-align:left">${esc(holderType(h, E))}</td><td class="nowrap">${addrLinks(h.a, E.gpChain || E.chain)}</td></tr>`).join('')}</tbody></table></div><div class="note">Pools de liquidez das DEX (cruzadas com o DexScreener e o GoPlus), carteiras com nome (corretoras), travadas e de queima ficam fora da soma dos 10 maiores. O painel procura o nome de cada contrato no Sourcify: trava, vesting, staking e ponte saem da soma; tesouraria, multisig e contratos não identificados continuam na soma, porque a equipe pode mexer neles. Abra o explorador para conferir o nome do contrato.</div>` : '';
  const pl = E.dex && E.dex.pools && E.dex.pools.length ? `<h3>Pools de liquidez (DexScreener)</h3><div class="cutHint dim">Mostrando as 3 maiores. Amplie (setinhas) para ver todas.</div><div class="tbl cut"><table><thead><tr><th class="name">Pool</th><th>Endereço</th><th>Liquidez</th><th>Volume 24h</th><th>Compras / vendas 24h</th><th>Idade</th></tr></thead><tbody>${E.dex.pools.map(p => `<tr><td class="name">${esc(p.dex + (p.labels.length ? ' ' + p.labels.join(' ') : '') + ' · ' + st.sym + '/' + (p.quote || '?'))}</td><td class="mono">${esc(p.addr.slice(0, 6) + '…' + p.addr.slice(-4))} ${addrLinks(p.addr, E.chain, true)}</td><td>${usd(p.liq)}</td><td>${usd(p.vol)}</td><td>${p.buys != null ? p.buys.toLocaleString('pt-BR') + ' / ' + (p.sells || 0).toLocaleString('pt-BR') : '—'}</td><td>${p.created ? Math.floor((Date.now() - p.created)/86400e3) + ' dias' : '—'}</td></tr>`).join('')}</tbody></table></div><div class="note">O DexScreener conta transações de compra e venda, não quantas carteiras diferentes compraram ou venderam.</div>` : '';
  const mk = E.markets && E.markets.length ? `<h3>Onde negocia (CoinGecko)</h3><div class="cutHint dim">Mostrando as 3 maiores. Amplie (setinhas) para ver todas.</div><div class="tbl cut"><table><thead><tr><th class="name">Corretora</th><th>Par</th><th>Volume 24h</th><th>Spread</th><th>+2%</th><th>−2%</th></tr></thead><tbody>${E.markets.map(m => `<tr><td class="name">${esc(m.ex || '')}</td><td>${esc(m.pair)}</td><td>${usd(m.vol)}</td><td>${m.spread != null ? br(m.spread.toFixed(2)) + '%' : '—'}</td><td>${usd(m.up)}</td><td>${usd(m.dn)}</td></tr>`).join('')}</tbody></table></div><div class="dim">${E.nMarkets || 0} mercados no total.</div>` : '';
  const errs = Object.entries(E.errs || {}).filter(([k]) => k !== 'gp' || E.addr).map(([k, m]) => ({cg:'CoinGecko', cmc:'CoinMarketCap (robô)', cmcsoc:'Social do CoinMarketCap (robô)', markets:'CoinGecko (mercados)', age:'CoinGecko (histórico)', gp:'GoPlus (contrato e carteiras)', dex:'DexScreener'}[k] + ': ' + m));
  box.innerHTML = `<div class="evHead"><div><b class="${V[Vd.v][1]}" style="font-size:20px">${head}</b> <span class="dim">· ${Vd.c.ok} aprovados, ${Vd.c.att} em atenção, ${Vd.c.bad} reprovados, ${Vd.c.na} sem dado ou não verificados</span></div><button id="evGo">Atualizar</button></div>` +
    `<div>${esc(why)}</div>` + (E.native ? '<div class="warnbox">Nem o CoinGecko nem o CoinMarketCap têm contrato para este token: ele é a moeda da própria rede ou o contrato não foi cadastrado. Sem contrato, não dá para ver as maiores carteiras, as pools nem a segurança do contrato.</div>' : '') +
    (E.platLiq && E.platLiq.length > 1 ? `<div class="dim">Redes do token: ${E.platLiq.map(x => esc(CHAIN_NAME[x.chain] || x.chain) + ' ' + (x.n ? usd(x.liq) : 'sem pool')).join(' · ')}</div>` : '') + (E.name ? `<div class="dim">${esc(E.name)}${E.cats && E.cats.length ? ' · ' + esc(E.cats.join(', ')) : ''}${E.addrFrom ? ' · contrato tirado do ' + esc(E.addrFrom) : ''}${E.chain ? ' · contrato usado: ' + esc(CHAIN_NAME[E.chain] || E.chain) + ' ' + esc(E.addr.slice(0, 6) + '…' + E.addr.slice(-4)) + (E.chainWhy ? ' (' + esc(E.chainWhy) + (E.platLiq && E.platLiq.length > 1 ? ', de ' + E.platLiq.length + ' redes' : '') + ')' : '') : ''}${E.at ? ' · dados de ' + new Date(E.at).toLocaleTimeString('pt-BR', {hour:'2-digit', minute:'2-digit'}) : ''}</div>` : '') +
    '<div class="evGrid">' + [1, 2, 3, 4, 5].map(n => `<div class="evCard"><h3>${n}. ${blk[n]}</h3><div class="tbl"><table class="evt"><thead><tr><th class="name">Item</th><th>Valor</th><th>Veredito</th><th>Referência</th><th>Fonte</th></tr></thead><tbody>${rows(n)}</tbody></table></div></div>`).join('') + '</div>' +
    `<div class="dim" style="margin-top:6px">Fontes lidas pelo seu navegador agora: ${[['CoinGecko', E.mcap != null && !E.fromCMC], ['CoinMarketCap', E.cmcOk], ['GoPlus', E.gpOk], ['DexScreener', E.dexOk], ['DefiLlama', E.llamaOk]].concat(E.srcOk != null ? [['Sourcify', E.srcOk]] : []).map(([n, ok]) => `${n} <b class="${ok ? 'pos' : 'neg'}">${ok ? 'ok' : 'não respondeu'}</b>`).join(' · ')}</div>` +
    (E.cmcSoc && E.cmcSoc.news && E.cmcSoc.news.length ? `<h3>Notícias no CoinMarketCap</h3><ul>${E.cmcSoc.news.map(n => `<li>${n[1] ? new Date(n[1]).toLocaleDateString('pt-BR') + ' · ' : ''}${n[3] && /^https:\/\/coinmarketcap\.com\//.test(n[3]) ? `<a href="${esc(n[3])}" target="_blank" rel="noopener noreferrer">${esc(n[0])}</a>` : esc(n[0])}${n[2] ? ' <span class="dim">(' + esc(n[2]) + ')</span>' : ''}</li>`).join('')}</ul><div class="note">Títulos como o CoinMarketCap publica, de várias fontes. Notícia não é confirmação: leia antes de agir.</div>` : '') +
    ([hl, pl, mk].filter(Boolean).length ? '<div class="evGrid">' + [hl, pl, mk].filter(Boolean).map(x => '<div class="evCard">' + x + '</div>').join('') + '</div>' : '') + (errs.length ? `<div class="note">Não respondeu agora: ${esc(errs.join(' · '))}.</div>` : '') +
    `<div class="note">Referências do guia de treinamento. Desbloqueios, movimentações de baleias e notícias não têm fonte grátis que o navegador consiga ler: peça no chat. Material para estudo, não recomendação de compra ou venda.</div>`;
}
$('evBox').addEventListener('click', e => { if (e.target.closest('#evGo')) loadEval(true); });
document.addEventListener('click', e => { const b = e.target.closest('button.link[data-tab]'); if (b) { setTab(b.dataset.tab); scrollTo({top:0, behavior:'smooth'}); } });

/* ---------- aba Mercado: sentimento geral, atualizado ---------- */
const MK = {at:0, busy:false};
async function loadMarket(force) {
  if (MK.busy) return; if (!force && MK.at && Date.now() - MK.at < 3*60e3) { drawMarket(); return; }
  MK.busy = true; MK.errs = {}; drawMarket();
  const tasks = {
    fng:getJSON('https://api.alternative.me/fng/?limit=31').then(j => (j.data || []).map(x => ({v:num(x.value), t:num(x.timestamp)*1000, c:x.value_classification}))),
    glob:getJSON('https://api.coingecko.com/api/v3/global').then(j => { const d = j.data || {}; return {mcap:num(d.total_market_cap && d.total_market_cap.usd), vol:num(d.total_volume && d.total_volume.usd), chg:num(d.market_cap_change_percentage_24h_usd), btcD:num(d.market_cap_percentage && d.market_cap_percentage.btc), ethD:num(d.market_cap_percentage && d.market_cap_percentage.eth), src:'CoinGecko'}; })
      .catch(async e => { const j = await cmcData(); if (j.glob) return {...j.glob, src:'cópia do robô'}; throw e; }),
    tk:getJSON('https://fapi.binance.com/fapi/v1/ticker/24hr').then(a => a.filter(x => /USDT$/.test(x.symbol)).map(x => ({s:x.symbol.replace(/USDT$/, ''), p:num(x.lastPrice), chg:chgOf(num(x.lastPrice), num(x.openPrice)), v:num(x.quoteVolume)}))),
    fund:getJSON('https://fapi.binance.com/fapi/v1/premiumIndex').then(a => a.filter(x => /USDT$/.test(x.symbol)).map(x => ({s:x.symbol.replace(/USDT$/, ''), f:num(x.lastFundingRate)}))),
    oi:Promise.all(['BTC', 'ETH'].map(s => getJSON(`https://fapi.binance.com/futures/data/openInterestHist?symbol=${s}USDT&period=1h&limit=25`).then(h => ({s, now:num(h[h.length - 1].sumOpenInterestValue), d:num(h[0].sumOpenInterestValue)})))),
    ls:getJSON('https://fapi.binance.com/futures/data/globalLongShortAccountRatio?symbol=BTCUSDT&period=1h&limit=1').then(a => num(a[0].longAccount)),
    mk:(async () => { try { const j = await cmcData(); if (j.cg && j.cg.markets) return {list:j.cg.markets.map(c => ({s:c[0], rank:c[2], vol:c[3], mcap:c[4], c24:c[5], c7:c[6], c30:c[7]})), trend:(j.cg.trend || []).map(t => t[0]), at:j.cg.at}; } catch (e) {} return null; })()
  };
  const keys = Object.keys(tasks), res = await Promise.allSettled(Object.values(tasks));
  res.forEach((r, i) => { if (r.status === 'fulfilled') MK[keys[i]] = r.value; else MK.errs[keys[i]] = r.reason && r.reason.message || 'erro'; });
  MK.at = Date.now(); MK.busy = false; drawMarket();
}
const fngPt = v => v == null ? '—' : v < 25 ? 'medo extremo' : v < 45 ? 'medo' : v <= 55 ? 'neutro' : v <= 75 ? 'ganância' : 'ganância extrema';
function marketText() {
  const out = [], F = MK.fng, G = MK.glob, T = MK.tk || [], btc = T.find(x => x.s === 'BTC'), eth = T.find(x => x.s === 'ETH');
  if (F && F.length) { const n = F[0].v, w = F[7] && F[7].v; out.push(`O índice de medo e ganância está em <b>${n}</b> (${fngPt(n)})${w != null ? `, ${n > w ? 'subiu' : n < w ? 'caiu' : 'igual'} desde ${w} há 7 dias` : ''}.`); }
  if (btc) out.push(`O BTC está em <b>${usd2m(btc.p)}</b>, <span class="${cls(btc.chg)}">${pct(btc.chg, 1)}</span> em 24h${eth ? `; o ETH ${pct(eth.chg, 1)}` : ''}.`);
  if (G && G.mcap) out.push(`O mercado todo vale ${usd(G.mcap)}${G.chg != null ? `, <span class="${cls(G.chg/100)}">${pct(G.chg/100, 1)}</span> em 24h` : ''}, com dominância do BTC em ${br(G.btcD.toFixed(1))}%.`);
  const fb = (MK.fund || []).find(x => x.s === 'BTC');
  if (fb) out.push(fb.f > 0.0003 ? 'O funding do BTC está alto: muitos comprados alavancados pagando, risco de queda rápida.' : fb.f < -0.0001 ? 'O funding do BTC está negativo: os vendidos pagam, o que pode alimentar uma alta rápida.' : 'O funding do BTC está neutro: ninguém muito apertado.');
  const alt = altSeason();
  if (alt) out.push(`${br((alt.share*100).toFixed(0))}% das ${alt.n} maiores altcoins subiram mais que o BTC em 30 dias: ${alt.share >= 0.75 ? 'temporada de altcoins.' : alt.share >= 0.5 ? 'altcoins ganhando força.' : 'o BTC segue mais forte que as altcoins.'}`);
  return out;
}
function altSeason() {
  const L = MK.mk && MK.mk.list; if (!L) return null; const b = L.find(x => x.s === 'BTC'); if (!b || b.c30 == null) return null;
  const alts = L.filter(x => x.s !== 'BTC' && !STABLE.has(x.s) && x.c30 != null && x.mcap).sort((a, z) => z.mcap - a.mcap).slice(0, 50);
  return alts.length ? {share:alts.filter(x => x.c30 > b.c30).length/alts.length, n:alts.length} : null;
}
const usd2m = v => v == null ? '—' : '$' + br(v >= 1000 ? Math.round(v).toLocaleString('pt-BR') : px(v));
function drawMarket() {
  const box = $('mkBox'); if (!box) return;
  if (!MK.at) { box.innerHTML = '<div class="dim">Buscando o mercado…</div>'; return; }
  const F = MK.fng, G = MK.glob, T = MK.tk || [], btc = T.find(x => x.s === 'BTC'), eth = T.find(x => x.s === 'ETH');
  const fb = (MK.fund || []).find(x => x.s === 'BTC'), fe = (MK.fund || []).find(x => x.s === 'ETH'), oiB = (MK.oi || []).find(x => x.s === 'BTC'), oiE = (MK.oi || []).find(x => x.s === 'ETH');
  const liquid = T.filter(x => x.v > 20e6 && !STABLE.has(x.s)), up = liquid.filter(x => x.chg > 0).sort((a, z) => z.chg - a.chg).slice(0, 5), dn = liquid.filter(x => x.chg < 0).sort((a, z) => a.chg - z.chg).slice(0, 5);
  const breadth = liquid.length ? liquid.filter(x => x.chg > 0).length/liquid.length : null, alt = altSeason();
  const fngBar = F && F.length ? `<div class="fng"><div class="fngBar"><i style="left:${F[0].v}%"></i></div><div class="fngLbl"><span>medo extremo</span><span>neutro</span><span>ganância extrema</span></div><div class="fngHist">${F.slice(0, 30).reverse().map(x => `<em title="${new Date(x.t).toLocaleDateString('pt-BR')}: ${x.v}" style="height:${x.v}%;background:${x.v < 45 ? 'var(--down)' : x.v > 55 ? 'var(--up)' : 'var(--muted)'}"></em>`).join('')}</div><div class="dim">últimos 30 dias</div></div>` : '';
  const li = (x, c) => `<li><button data-sym="${esc(x.s)}">${esc(x.s)}</button> <b class="${c}">${pct(x.chg, 1)}</b> <span class="dim">${usd(x.v)}</span></li>`;
  const errs = Object.entries(MK.errs || {}).map(([k, m]) => ({fng:'Medo e ganância', glob:'Mercado total', tk:'Binance', fund:'Funding', oi:'Open interest', ls:'Long/short'}[k] || k) + ': ' + m);
  box.innerHTML = `<div class="evHead"><div class="dim">Atualizado às ${new Date(MK.at).toLocaleTimeString('pt-BR')}${MK.busy ? ' · atualizando…' : ''}</div><button id="mkGo">Atualizar</button></div>` +
    `<div class="evMini">${marketText().join(' ') || 'Esperando os dados…'}</div>` +
    `<div class="kpis">${kpi('Medo e ganância', F && F.length ? F[0].v : '—', F && F.length ? fngPt(F[0].v) + ' · alternative.me' : '', F && F.length ? (F[0].v < 45 ? 'neg' : F[0].v > 55 ? 'pos' : '') : '')}` +
    kpi('BTC', btc ? usd2m(btc.p) : '—', btc ? pct(btc.chg, 2) + ' em 24h' : '', btc ? cls(btc.chg) : '') + kpi('ETH', eth ? usd2m(eth.p) : '—', eth ? pct(eth.chg, 2) + ' em 24h' : '', eth ? cls(eth.chg) : '') +
    kpi('Mercado total', G ? usd(G.mcap) : '—', G && G.chg != null ? pct(G.chg/100, 1) + ' em 24h · ' + esc(G.src) : '', G ? cls(G.chg) : '') +
    kpi('Dominância do BTC', G && G.btcD != null ? br(G.btcD.toFixed(1)) + '%' : '—', G && G.ethD != null ? 'ETH ' + br(G.ethD.toFixed(1)) + '%' : '') +
    kpi('Altcoins x BTC (30 dias)', alt ? br((alt.share*100).toFixed(0)) + '%' : '—', alt ? `das ${alt.n} maiores bateram o BTC` : 'cópia do robô') +
    kpi('Funding BTC', fb ? pct(fb.f, 4) : '—', fe ? 'ETH ' + pct(fe.f, 4) + ' · Binance' : 'Binance', fb ? cls(fb.f) : '') +
    kpi('Open interest BTC', oiB ? usd(oiB.now) : '—', oiB && oiB.d ? pct(chgOf(oiB.now, oiB.d), 1) + ' em 24h · Binance' : '') +
    kpi('Open interest ETH', oiE ? usd(oiE.now) : '—', oiE && oiE.d ? pct(chgOf(oiE.now, oiE.d), 1) + ' em 24h' : '') +
    kpi('Long/short BTC (contas)', MK.ls != null ? br((MK.ls*100).toFixed(0)) + '% long' : '—', 'Binance') +
    kpi('Perpétuos subindo', breadth != null ? br((breadth*100).toFixed(0)) + '%' : '—', breadth != null ? `de ${liquid.length} com mais de US$ 20 mi de volume` : '', breadth != null ? (breadth > 0.6 ? 'pos' : breadth < 0.4 ? 'neg' : '') : '') + '</div>' +
    '<div class="mkGrid"><div>' + fngBar + '</div>' +
    `<div class="rk"><div class="rkc"><h3>Maiores altas 24h</h3><div class="note">perpétuos da Binance com mais de US$ 20 mi de volume</div><ol>${up.map(x => li(x, 'pos')).join('') || '<li class="dim">Sem dados.</li>'}</ol></div>` +
    `<div class="rkc"><h3>Maiores quedas 24h</h3><div class="note">perpétuos da Binance com mais de US$ 20 mi de volume</div><ol>${dn.map(x => li(x, 'neg')).join('') || '<li class="dim">Sem dados.</li>'}</ol></div>` +
    (MK.mk && MK.mk.trend && MK.mk.trend.length ? `<div class="rkc"><h3>Mais buscados</h3><div class="note">CoinGecko, últimas 24h (cópia do robô)</div><div class="chips">${MK.mk.trend.slice(0, 10).map(s => `<button data-sym="${esc(s)}">${esc(s)}</button>`).join('')}</div></div>` : '') + '</div></div>' +
    (errs.length ? `<div class="note">Não respondeu agora: ${esc(errs.join(' · '))}.</div>` : '') +
    `<div class="note">Liquidações do mercado todo não entram: as fontes que somam todas as corretoras (como a CoinGlass) pedem chave paga. Leitura automática dos números, não recomendação.</div>`;
}
$('mkBox').addEventListener('click', e => { if (e.target.closest('#mkGo')) { loadMarket(true); return; } const b = e.target.closest('button[data-sym]'); if (b) { setTab('resumo'); setSym(b.dataset.sym); scrollTo({top:0, behavior:'smooth'}); } });

/* ---------- pedir avaliação ao Claude: monta o pedido com os dados do painel ---------- */
function snapshotText(q) {
  const T = totals(), X = D.extras, k = D.candles, c = k.map(x => x.close), last = k[k.length - 1];
  const r14 = rsi(c, 14), r7 = rsi(c, 7), e21 = ema(c, 21), e50 = ema(c, 50), L = [];
  L.push(q.trim() || `Faça uma avaliação técnica de ${st.sym} agora.`);
  L.push('', `Dados do meu painel em ${new Date().toLocaleString('pt-BR')}:`);
  L.push(`- ${st.sym}: preço ${px(T.price)} (${pct(T.chg, 2)} em 24h, ${T.src}).`);
  L.push(`- Volume 24h: spot ${usd(T.sv)}, perpétuo ${usd(T.pv)}${T.sv && T.pv ? ' (' + br((T.pv/T.sv).toFixed(1)) + 'x o spot)' : ''}. Open interest ${usd(T.oi)}${X.oiChg != null ? ' (' + pct(X.oiChg, 1) + ' em 24h)' : ''}. Funding médio ${pct(T.wf, 4)}${X.longAcc != null ? '. Contas long: ' + br((X.longAcc*100).toFixed(0)) + '%' : ''}.`);
  if (last) L.push(`- Gráfico ${D.chartEx || st.ex} ${st.tf}: RSI 14 ${r14[r14.length-1] != null ? br(r14[r14.length-1].toFixed(0)) : '—'}, RSI 7 ${r7[r7.length-1] != null ? br(r7[r7.length-1].toFixed(0)) : '—'}; preço ${e21[e21.length-1] != null ? (last.close > e21[e21.length-1] ? 'acima' : 'abaixo') + ' da EMA 21' : ''}${e50[e50.length-1] != null ? ' e ' + (last.close > e50[e50.length-1] ? 'acima' : 'abaixo') + ' da EMA 50' : ''}.`);
  try { if (st.mdl && st.mdl.wyk) { const W = wyckoff(k, st.wykN || 60, st.wykMode || 'auto'); if (!W.err) L.push(`- Wyckoff do painel (${W.dir === 'dist' ? 'distribuição' : 'acumulação'}, ${W.N} candles): ${W.phase} Suporte ${px(W.S)}, resistência ${px(W.R)}, invalidação ${px(W.inv)}.`); } } catch (e) {}
  try { const E = D.eval; if (E && E.sym === st.sym && !E.loading) { const V = evalVerdict(evalItems(T)); L.push(`- Avaliação do painel: ${V.v === 'bad' ? 'reprovado' : V.v === 'att' ? 'atenção' : V.v === 'ok' ? 'aprovado' : 'incompleta'} (${V.c.ok} aprovados, ${V.c.att} atenção, ${V.c.bad} reprovados).`); } } catch (e) {}
  const P = myPos(); if ($('askPos') && $('askPos').checked && P.length) P.forEach(p => { const cc = posCalc(p, T.price); L.push(`- Minha posição: ${posName(p)}, entrada ${px(p.entry)}, aporte US$ ${br(p.amt.toFixed(2))}, resultado ${usd2(cc.pl)} (${pct(cc.plPct, 1)})${cc.liq ? ', liquidação aprox. ' + px(cc.liq) : ''}.`); });
  if (MK.fng && MK.fng.length) L.push(`- Mercado: medo e ganância ${MK.fng[0].v} (${fngPt(MK.fng[0].v)}).`);
  return L.join('\n');
}
/* respostas do Claude coladas de volta, guardadas por token neste navegador */
let askLastQ = '';
function askHist() {
  const L = (AV[st.sym] || []).slice().reverse();
  if (!L.length) return '<div class="dim">Nenhuma avaliação guardada para ' + esc(st.sym) + ' ainda.</div>';
  return L.map((a, i) => `<details class="avItem"${i ? '' : ' open'}><summary><b>${esc(new Date(a.t).toLocaleString('pt-BR', {day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit'}))}</b>${a.px ? ' · preço ' + px(a.px) : ''}${a.q ? ' · <span class="dim">' + esc(a.q.slice(0, 60)) + (a.q.length > 60 ? '…' : '') + '</span>' : ''}</summary><div class="avTxt">${esc(a.a)}</div><button class="link" data-avdel="${esc(a.id)}">Apagar</button></details>`).join('');
}
function drawAskHist() { if ($('askHist')) $('askHist').innerHTML = askHist(); }
function drawAskPop() {
  const has = myPos().length;
  $('askPop').innerHTML = `<div class="popHead"><b>Pedir avaliação ao Claude</b><button data-close>Fechar</button></div>` +
    `<label class="dim">Sua pergunta<textarea id="askQ" rows="3">${esc(`Faça uma avaliação técnica de ${st.sym} agora${has ? ', considerando minha posição' : ''}.`)}</textarea></label>` +
    (has ? `<label class="mrow"><input type="checkbox" id="askPos" checked> Incluir minhas entradas em ${esc(st.sym)}</label>` : '') +
    `<div class="row" style="margin:6px 0"><a id="askApp" class="btnlink on" href="claude://claude.ai/new">Abrir no app do Claude</a><button id="askCopy">Copiar pedido</button><a class="btnlink" href="https://claude.ai/messages" target="_blank" rel="noopener noreferrer">Abrir no navegador</a></div><div id="askMsg" class="dim"></div>` +
    `<details><summary class="dim">Ver o que vai no pedido</summary><pre id="askPrev" class="askPrev"></pre></details>` +
    `<label class="dim" style="display:block;margin-top:10px">Resposta do Claude (cole aqui)<textarea id="askA" rows="4" placeholder="Copie a minha resposta no chat e cole aqui"></textarea></label>` +
    `<div class="row" style="margin:6px 0"><button id="askPaste">Colar</button><button id="askSave" class="on">Guardar resposta</button></div><div id="askMsg2" class="dim"></div>` +
    `<h3 style="margin:10px 0 4px;font-size:14px">Avaliações de ${esc(st.sym)}</h3><div id="askHist">${askHist()}</div>` +
    `<div class="note">"Abrir no app do Claude" abre o aplicativo instalado numa conversa nova, com o pedido já escrito: é só conferir e enviar. A página não consegue enviar sozinha nem ler a minha resposta, então copie a resposta e cole acima para guardar: ela fica com data, hora e preço neste navegador e vai junto no Exportar da aba Notas. Essa conversa nova é do Claude comum, não da conversa do canal trading; para falar comigo no canal, use Copiar pedido e cole lá.</div>`;
  askRefresh();
}
$('askBtn').addEventListener('click', () => POP.ask ? closePops() : openPop('ask'));
/* link oficial do app do Claude (claude://claude.ai/new?q=), que abre uma conversa nova com o pedido já escrito; o envio é seu */
function askRefresh() { if (!$('askPrev')) return; const t = snapshotText($('askQ').value); $('askPrev').textContent = t; if ($('askApp')) $('askApp').href = 'claude://claude.ai/new?q=' + encodeURIComponent(t.slice(0, 13000)); }
$('askPop').addEventListener('input', askRefresh);
$('askPop').addEventListener('change', askRefresh);
$('askPop').addEventListener('click', e => {
  if (e.target.closest('button[data-close]')) { closePops(); return; }
  const del = e.target.closest('[data-avdel]');
  if (del) { AV[st.sym] = (AV[st.sym] || []).filter(a => a.id !== del.dataset.avdel); if (!AV[st.sym].length) delete AV[st.sym]; saveAV(); drawAskHist(); return; }
  if (e.target.closest('#askPaste')) { if (navigator.clipboard && navigator.clipboard.readText) navigator.clipboard.readText().then(t => { $('askA').value = t; }, () => { $('askMsg2').textContent = 'O navegador não deixou colar pelo botão: toque na caixa e cole (Ctrl+V ou segure e Colar).'; }); else $('askMsg2').textContent = 'Toque na caixa e cole (Ctrl+V ou segure e Colar).'; return; }
  if (e.target.closest('#askSave')) { const a = $('askA').value.trim(); if (!a) { $('askMsg2').textContent = 'Cole a resposta antes de guardar.'; return; }
    const T = totals(); (AV[st.sym] = AV[st.sym] || []).push({id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), t: Date.now(), px: T.price || null, q: askLastQ || $('askQ').value.trim(), a});
    if (AV[st.sym].length > 50) AV[st.sym] = AV[st.sym].slice(-50); saveAV(); $('askA').value = ''; $('askMsg2').textContent = 'Resposta guardada.'; drawAskHist(); return; }
  if (e.target.closest('#askCopy')) { askLastQ = $('askQ').value.trim(); const t = snapshotText($('askQ').value), ok = () => { $('askMsg').textContent = 'Pedido copiado. Abra o Claude e cole na conversa.'; };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(ok, () => { $('askMsg').textContent = 'Não consegui copiar sozinho: abra "Ver o que vai no pedido", selecione o texto e copie.'; });
    else $('askMsg').textContent = 'Não consegui copiar sozinho: abra "Ver o que vai no pedido", selecione o texto e copie.'; }
});

/* contagem regressiva para o fechamento do candle, como nas corretoras */
function candleEnd(last) {
  if (st.tf === '1M') { const d = new Date(last.time*1000); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)/1000; }
  return last.time + (TFSEC[st.tf] || 3600);
}
function cdTick() {
  const el = $('cdown'), k = D.candles; if (!el) return;
  if (!cs || !k.length || !['resumo','spot','perp'].includes(st.tab)) { el.hidden = true; return; }
  const last = k[k.length - 1], rem = Math.floor(candleEnd(last) - Date.now()/1000);
  const two = n => String(n).padStart(2, '0'), d = Math.floor(rem/86400), h = Math.floor(rem % 86400/3600), m = Math.floor(rem % 3600/60), s = rem % 60;
  el.textContent = rem <= 0 ? 'fechando…' : (d ? d + 'd ' : '') + two(h) + ':' + two(m) + ':' + two(s);
  el.title = `Tempo até o candle de ${st.tf} fechar`;
  el.className = last.close >= last.open ? 'up' : 'dn';
  let y = null; try { y = cs.priceToCoordinate(last.close); } catch (e) {}
  let w = 72; try { w = chart.priceScale('right').width() || 72; } catch (e) {}
  if (y == null || y < 0 || y > $('chart').clientHeight - 10) { el.style.top = '6px'; } else el.style.top = Math.round(y + 12) + 'px';
  el.style.right = '0px'; el.style.width = w + 'px'; el.hidden = false;
}
setInterval(cdTick, 1000);
/* etiqueta de lucro ou prejuízo logo abaixo da linha de cada entrada, no próprio gráfico */
function plTags() {
  const box = $('plTags'); if (!box) return;
  const k = D.candles, list = myPos();
  if (!cs || !k.length || !list.length || !['resumo','spot','perp'].includes(st.tab)) { if (box.innerHTML) box.innerHTML = ''; return; }
  const price = k[k.length - 1].close, H = $('chart').clientHeight;
  const yOf = v => { try { return cs.priceToCoordinate(v); } catch (e) { return null; } }, inView = y => y != null && y > 2 && y < H - 4;
  box.innerHTML = list.map(p => { const c = posCalc(p, price), y = yOf(p.entry), short = p.mkt === 'perp' && p.side === 'short'; let h = '';
    if (inView(y)) {
      h += `<div class="pLbl ${short ? 'sh' : 'lg'}" style="top:${Math.round(y - 9)}px">Entrada ${esc(p.mkt === 'spot' ? 'spot' : (short ? 'short ' : 'long ') + br(p.lev) + 'x')} · ${px(p.entry)}</div>`;
      if (c.pl != null) h += `<div class="plTag ${c.pl >= 0 ? 'up' : 'dn'}" style="top:${Math.round(Math.min(y + 12, H - 40))}px"><b>${c.pl >= 0 ? '+' : '-'}US$ ${br(Math.abs(c.pl).toFixed(2))}</b> <span>${pct(c.plPct, 1)}</span></div>`;
    }
    const yl = c.liq ? yOf(c.liq) : null;
    if (inView(yl)) h += `<div class="pLbl liq" style="top:${Math.round(yl - 9)}px">Liquidação aprox. · ${px(c.liq)}</div>`;
    return h; }).join('');
}
setInterval(plTags, 1000);

/* ---------- alertas de preço (notificação neste aparelho; opcional: app ntfy e servidor grátis) ---------- */
const saveAL = () => { try { localStorage.setItem('alerts', JSON.stringify(ALR)); } catch (e) {} cloudPush(); alCount(); };
const AL_KIND = [['above','Preço sobe até'],['below','Preço cai até'],['up','Sobe % a partir de agora'],['dn','Cai % a partir de agora'],['liq','Perto da liquidação de uma entrada']];
const LIVE = {}, ALPX = {};
const rnd = n => { const a = new Uint8Array(n); crypto.getRandomValues(a); return Array.from(a, x => 'abcdefghijkmnpqrstuvwxyz23456789'[x % 32]).join(''); };
function alCount() { const n = ALR.filter(a => a.on).length; if ($('alBtn')) $('alBtn').textContent = 'Alertas' + (n ? ' · ' + n : ''); }
async function lastPrice(ex, m, b) {
  const P = m === 'perp';
  if (ex === 'Binance') return num((await getJSON(P ? `https://fapi.binance.com/fapi/v1/ticker/price?symbol=${b}USDT` : `https://api.binance.com/api/v3/ticker/price?symbol=${b}USDT`, 5000)).price);
  if (ex === 'OKX') { const j = await getJSON(`https://www.okx.com/api/v5/market/ticker?instId=${b}-USDT${P ? '-SWAP' : ''}`, 5000); return num(j.data && j.data[0] && j.data[0].last); }
  if (ex === 'Bybit') { const j = await getJSON(`https://api.bybit.com/v5/market/tickers?category=${P ? 'linear' : 'spot'}&symbol=${b}USDT`, 5000); return num(j.result && j.result.list && j.result.list[0] && j.result.list[0].lastPrice); }
  if (ex === 'Bitget') { const j = await getJSON(P ? `https://api.bitget.com/api/v2/mix/market/ticker?symbol=${b}USDT&productType=USDT-FUTURES` : `https://api.bitget.com/api/v2/spot/market/tickers?symbol=${b}USDT`, 5000); return num(j.data && j.data[0] && j.data[0].lastPr); }
  if (ex === 'Gate') { const j = await getJSON(P ? `https://api.gateio.ws/api/v4/futures/usdt/tickers?contract=${b}_USDT` : `https://api.gateio.ws/api/v4/spot/tickers?currency_pair=${b}_USDT`, 5000); return num(j[0] && j[0].last); }
  if (ex === 'MEXC') { if (P) { const j = await anyOf([`https://contract.mexc.com/api/v1/contract/ticker?symbol=${b}_USDT`, `https://futures.mexc.com/api/v1/contract/ticker?symbol=${b}_USDT`]); return num(j.data && j.data.lastPrice); }
    return num((await getJSON(`https://api.mexc.com/api/v3/ticker/price?symbol=${b}USDT`, 5000)).price); }
  return null;
}
async function priceAny(b) {
  for (const [ex, m] of [['Binance','perp'],['Bybit','perp'],['Bitget','perp'],['OKX','perp'],['Gate','perp'],['Binance','spot'],['Gate','spot'],['MEXC','perp']]) {
    try { const v = await lastPrice(ex, m, b); if (v > 0) return v; } catch (e) {}
  }
  return null;
}
/* preço do gráfico quase ao vivo: só o último preço da corretora do gráfico a cada 2 s (pedido pequeno, bem abaixo do limite das corretoras) */
let fastBusy = false, fastFail = 0;
async function fastTick() {
  if (document.hidden || fastBusy || !cs || !D.candles.length || !['resumo','spot','perp'].includes(st.tab) || fastFail > 5) return;
  const m = mkt(), b = st.sym, ex = D.chartEx || st.ex, r = D.rows[ex], alias = m === 'perp' && r && r.perp && r.perp.alias, scale = alias ? 1/1000 : 1, tf = st.tf;
  fastBusy = true;
  try {
    let p = await lastPrice(ex, m, alias || b); if (!(p > 0)) throw new Error('sem preço');
    p *= scale; fastFail = 0;
    if (b !== st.sym || m !== mkt() || tf !== st.tf || ex !== (D.chartEx || st.ex)) return;
    const k = D.candles, last = k[k.length - 1];
    if (Date.now()/1000 >= candleEnd(last)) { loadCandles(true); return; }
    last.close = p; if (p > last.high) last.high = p; if (p < last.low) last.low = p;
    cs.update({time:last.time + tz, open:last.open, high:last.high, low:last.low, close:p});
    LIVE[b] = {px:p, t:Date.now()}; legend();
  } catch (e) { fastFail++; } finally { fastBusy = false; }
}
setInterval(fastTick, 2000);
setInterval(() => { fastFail = 0; }, 60000);

let AC = null;
const acNew = () => { try { AC = AC || new (window.AudioContext || window.webkitAudioContext)(); if (AC.state === 'suspended') AC.resume(); } catch (e) {} };
document.addEventListener('click', acNew, {once:true});
function beep() { try { acNew(); if (!AC) return; const t = AC.currentTime; [0, .3, .6].forEach(d => { const o = AC.createOscillator(), g = AC.createGain(); o.frequency.value = 880; o.connect(g); g.connect(AC.destination); g.gain.setValueAtTime(.3, t + d); g.gain.exponentialRampToValueAtTime(.001, t + d + .25); o.start(t + d); o.stop(t + d + .26); }); } catch (e) {} }
let swReg = null;
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').then(r => { swReg = r; }).catch(() => {});
function toast(t) { const el = $('toast'); if (!el) return; el.innerHTML = `<b>${esc(t.title)}</b><span>${esc(t.body)}</span><button data-tclose>OK</button>`; el.hidden = false; }
$('toast').addEventListener('click', e => { if (e.target.closest('[data-tclose]')) $('toast').hidden = true; });
async function notify(title, body) {
  try { if ('Notification' in window && Notification.permission === 'granted') {
    const reg = swReg || (navigator.serviceWorker && await navigator.serviceWorker.getRegistration());
    if (reg) await reg.showNotification(title, {body, tag:'al-' + Date.now(), requireInteraction:true, renotify:true, vibrate:[300,100,300,100,300]});
    else new Notification(title, {body, requireInteraction:true});
  } } catch (e) {}
  beep(); try { navigator.vibrate && navigator.vibrate([300,100,300,100,300]); } catch (e) {}
  toast({title, body});
}
function ntfySend(title, body) {
  if (!ALC.topic) return Promise.resolve(false);
  const u = `https://ntfy.sh/${encodeURIComponent(ALC.topic)}?title=${encodeURIComponent(title)}&priority=high&tags=bell`;
  return fetch(u, {method:'POST', body}).then(r => r.ok, () => false);
}
function alText(a) {
  const K = {above:'subiu até', below:'caiu até', up:'subiu ' + br(a.val) + '% (até', dn:'caiu ' + br(a.val) + '% (até', liq:'chegou a ' + br(a.val) + '% da liquidação (' }[a.kind] || '';
  return a.kind === 'up' || a.kind === 'dn' || a.kind === 'liq' ? `${a.sym} ${K}${px(a.thr)})` : `${a.sym} ${K} ${px(a.thr)}`;
}
function alLabel(a) {
  return a.kind === 'above' ? `sobe até ${px(a.thr)}` : a.kind === 'below' ? `cai até ${px(a.thr)}` : a.kind === 'up' ? `sobe ${br(a.val)}% (${px(a.thr)}, a partir de ${px(a.base)})` :
    a.kind === 'dn' ? `cai ${br(a.val)}% (${px(a.thr)}, a partir de ${px(a.base)})` : `${br(a.val)}% da liquidação ${px(a.liq)} (avisa em ${px(a.thr)})${a.pname ? ' · ' + a.pname : ''}`;
}
async function fireAlert(a, p) {
  a.on = false; a.hit = {t:Date.now(), px:p}; saveAL();
  const title = `Alerta ${a.sym}`, body = `${alText(a)}. Agora ${px(p)}.${a.note ? ' ' + a.note : ''}`;
  notify(title, body); ntfySend(title, body);
}
let alBusy = false, cloudAt = 0;
async function checkAlerts() {
  if (alBusy) return; alBusy = true;
  try {
    if (ALC.cloud && ALC.key && Date.now() - cloudAt > 60e3) { cloudAt = Date.now(); await cloudPull(); }
    const act = ALR.filter(a => a.on);
    for (const s of [...new Set(act.map(a => a.sym))]) {
      const p = LIVE[s] && Date.now() - LIVE[s].t < 15e3 ? LIVE[s].px : await priceAny(s);
      if (!(p > 0)) continue; ALPX[s] = p;
      for (const a of act.filter(a => a.sym === s)) if (a.dir === 'up' ? p >= a.thr : p <= a.thr) await fireAlert(a, p);
    }
  } catch (e) {} finally { alBusy = false; if (POP.al) drawAlList(); }
}
setInterval(checkAlerts, 5000);
/* servidor grátis (Cloudflare Workers): recebe a lista e confere com o painel fechado */
const cloudURL = () => String(ALC.cloud || '').trim().replace(/\/+$/, '');
let cloudMsg = '';
async function cloudPush() {
  if (!ALC.cloud || !ALC.key) return;
  try {
    const r = await fetch(cloudURL() + '/alerts', {method:'POST', headers:{'content-type':'application/json', 'x-key':ALC.key},
      body:JSON.stringify({topic:ALC.topic || '', alerts:ALR.map(a => ({id:a.id, sym:a.sym, dir:a.dir, thr:a.thr, txt:alText(a), at:a.at, on:a.on, hit:a.hit || null}))})});
    cloudMsg = r.ok ? 'Servidor recebeu os alertas às ' + new Date().toLocaleTimeString('pt-BR') + '.' : r.status === 401 ? 'O servidor recusou a chave: confira se é a mesma da variável CHAVE.' : 'O servidor respondeu com erro ' + r.status + '.';
  } catch (e) { cloudMsg = 'Não consegui falar com o servidor: confira o endereço.'; }
  if ($('alCloudMsg')) $('alCloudMsg').textContent = cloudMsg;
}
async function cloudPull() {
  try {
    const r = await fetch(cloudURL() + '/alerts', {headers:{'x-key':ALC.key}}); if (!r.ok) return;
    const j = await r.json(); let ch = false;
    (j.alerts || []).forEach(x => { const a = ALR.find(y => y.id === x.id); if (a && a.on && x.hit && !x.on) { a.on = false; a.hit = x.hit; a.cloud = true; ch = true; } });
    if (ch) { try { localStorage.setItem('alerts', JSON.stringify(ALR)); } catch (e) {} alCount(); }
  } catch (e) {}
}
function alForm() {
  const list = myPos().filter(p => p.mkt === 'perp' && posCalc(p, null).liq);
  const k = $('alK') ? $('alK').value : (POP.alKind || 'below');
  const cur = LIVE[st.sym] && Date.now() - LIVE[st.sym].t < 15e3 ? LIVE[st.sym].px : (totals().price || null);
  return `<div class="alForm"><label>Tipo<select id="alK">${AL_KIND.filter(x => x[0] !== 'liq' || list.length).map(([v, t]) => `<option value="${v}"${v === k ? ' selected' : ''}>${t}</option>`).join('')}</select></label>` +
    (k === 'liq' && list.length ? `<label>Entrada<select id="alPos">${list.map(p => `<option value="${esc(p.id)}"${p.id === POP.alPos ? ' selected' : ''}>${esc(posName(p))} · liquidação ${px(posCalc(p, null).liq)}</option>`).join('')}</select></label>` : '') +
    `<label>${k === 'above' || k === 'below' ? 'Preço' : k === 'liq' ? 'Avisar quando faltar (%)' : 'Variação (%)'}<input id="alV" inputmode="decimal" placeholder="${k === 'above' || k === 'below' ? (cur ? px(cur) : 'preço') : k === 'liq' ? '10' : '5'}"></label>` +
    `<label>Nota (opcional)<input id="alN" maxlength="80" placeholder="ex.: realizar metade"></label>` +
    `<button id="alAdd" class="on">Criar alerta</button></div><div class="dim">${esc(st.sym)} agora: ${cur ? px(cur) : '—'}</div><div id="alErr" class="warn"></div>`;
}
function drawAlList() {
  const el = $('alList'); if (!el) return;
  const on = ALR.filter(a => a.on).sort((a, z) => (z.sym === st.sym) - (a.sym === st.sym) || a.at - z.at), hit = ALR.filter(a => !a.on).sort((a, z) => (z.hit ? z.hit.t : 0) - (a.hit ? a.hit.t : 0)).slice(0, 15);
  el.innerHTML = (on.length ? on.map(a => `<div class="alRow"><span><b>${esc(a.sym)}</b> ${esc(alLabel(a))}${ALPX[a.sym] ? ' <span class="dim">· agora ' + px(ALPX[a.sym]) + '</span>' : ''}${a.note ? ' <span class="dim">· ' + esc(a.note) + '</span>' : ''}</span><button class="link" data-alrm="${esc(a.id)}">Apagar</button></div>`).join('') : '<div class="dim">Nenhum alerta ativo.</div>') +
    (hit.length ? `<h3>Disparados</h3>` + hit.map(a => `<div class="alRow done"><span><b>${esc(a.sym)}</b> ${esc(alLabel(a))}${a.hit ? ' <span class="dim">· ' + new Date(a.hit.t).toLocaleString('pt-BR', {day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit'}) + ' a ' + px(a.hit.px) + (a.cloud ? ' (servidor)' : '') + '</span>' : ''}</span><span><button class="link" data-alre="${esc(a.id)}">Reativar</button> <button class="link" data-alrm="${esc(a.id)}">Apagar</button></span></div>`).join('') + `<button class="link" id="alClr">Limpar disparados</button>` : '');
}
function drawAlPop() {
  const perm = 'Notification' in window ? Notification.permission : 'none';
  $('alPop').innerHTML = `<div class="popHead"><b>Alertas de preço</b><button data-close>Fechar</button></div>` +
    `<div class="alPerm">${perm === 'granted' ? '<span class="pos">Notificações ligadas neste aparelho.</span>' : perm === 'denied' ? '<span class="neg">O navegador bloqueou as notificações deste site.</span> Libere no cadeado ao lado do endereço, em Notificações.' : perm === 'none' ? 'Este navegador não mostra notificações; o aviso aparece na tela com som.' : '<button id="alPerm" class="on">Ligar notificações</button>'} <button id="alTest">Testar aviso</button></div>` +
    `<div id="alFormBox">${alForm()}</div><h3>Ativos</h3><div id="alList"></div>` +
    `<details class="alMore"${ALC.topic || ALC.cloud ? ' open' : ''}><summary>Avisar também no celular pelo app ntfy e com o painel fechado</summary>` +
    `<label>Tópico do ntfy <span class="dim">(funciona como uma senha: quem souber o nome recebe os avisos)</span><span class="row"><input id="alTopic" value="${esc(ALC.topic || '')}" placeholder="ex.: painel-abc123"><button id="alTopicGen">Gerar</button></span></label>` +
    `<div class="row"><button id="alTopicSave">Salvar tópico</button><button id="alNtfyTest">Mandar teste ao ntfy</button></div><div id="alNtfyMsg" class="dim"></div>` +
    `<label>Endereço do seu servidor (Cloudflare)<input id="alCloud" value="${esc(ALC.cloud || '')}" placeholder="https://alertas-painel.SEU-NOME.workers.dev"></label>` +
    `<label>Chave do servidor <span class="dim">(a mesma da variável CHAVE)</span><span class="row"><input id="alKey" value="${esc(ALC.key || '')}"><button id="alKeyGen">Gerar</button></span></label>` +
    `<div class="row"><button id="alCloudSave" class="on">Salvar e enviar alertas</button></div><div id="alCloudMsg" class="dim">${esc(cloudMsg)}</div>` +
    `<p><a href="alertas-ajuda.html" target="_blank" rel="noopener">Passo a passo para instalar o ntfy e criar o servidor grátis</a></p>` +
    `<div class="note">Com o tópico salvo, todo alerta que disparar aqui também vai para o app ntfy. Com o servidor salvo, a lista de alertas vai para ele, que confere o preço a cada minuto e avisa no ntfy mesmo com o painel fechado. Os dados das suas entradas não vão: só o token, o preço do alerta e o texto.</div></details>` +
    `<div class="note">O painel confere os preços a cada 5 segundos enquanto estiver aberto. Com a aba em segundo plano o navegador pode conferir só uma vez por minuto, e no celular pode pausar depois de alguns minutos. Cada alerta dispara uma vez; depois você pode reativar. Os alertas ficam neste navegador e vão no Exportar da aba Notas.</div>`;
  drawAlList();
}
function alAdd() {
  const k = $('alK').value, v = num(String($('alV').value).replace(',', '.')), note = $('alN').value.trim().slice(0, 80);
  const cur = LIVE[st.sym] && Date.now() - LIVE[st.sym].t < 15e3 ? LIVE[st.sym].px : (totals().price || null);
  const err = t => { $('alErr').textContent = t; };
  if (!(v > 0)) return err(k === 'above' || k === 'below' ? 'Digite o preço.' : 'Digite a porcentagem.');
  const a = {id:Date.now().toString(36) + rnd(4), sym:st.sym, kind:k, val:v, on:true, at:Date.now(), note};
  if (k === 'above' || k === 'below') { if (cur && (k === 'above' ? v <= cur : v >= cur)) return err(k === 'above' ? 'Esse preço já está abaixo do preço atual.' : 'Esse preço já está acima do preço atual.'); a.dir = k === 'above' ? 'up' : 'dn'; a.thr = v; }
  else if (k === 'up' || k === 'dn') { if (!cur) return err('Ainda sem preço atual; espere carregar.'); if (k === 'dn' && v >= 100) return err('A queda tem que ser menor que 100%.'); a.base = cur; a.dir = k === 'up' ? 'up' : 'dn'; a.thr = cur*(k === 'up' ? 1 + v/100 : 1 - v/100); }
  else { const p = myPos().find(x => x.id === ($('alPos') && $('alPos').value)); const c = p && posCalc(p, cur); if (!c || !c.liq) return err('Escolha uma entrada de perpétuo com liquidação.'); if (v >= 100) return err('Use menos de 100%.');
    a.liq = c.liq; a.pname = posName(p); a.dir = p.side === 'short' ? 'up' : 'dn'; a.thr = p.side === 'short' ? c.liq*(1 - v/100) : c.liq*(1 + v/100);
    if (cur && (a.dir === 'up' ? cur >= a.thr : cur <= a.thr)) return err('O preço já está mais perto da liquidação do que isso.'); }
  ALR.push(a); saveAL(); $('alV').value = ''; $('alN').value = ''; err(''); drawAlList();
}
$('alBtn').addEventListener('click', () => POP.al ? closePops() : openPop('al'));
$('alPop').addEventListener('change', e => { if (e.target.id === 'alK') { POP.alKind = e.target.value; $('alFormBox').innerHTML = alForm(); } });
$('alPop').addEventListener('keydown', e => { if (e.key === 'Enter' && (e.target.id === 'alV' || e.target.id === 'alN')) alAdd(); });
$('alPop').addEventListener('click', async e => {
  const t = e.target, id = s => t.closest('#' + s);
  if (t.closest('button[data-close]')) { closePops(); return; }
  if (id('alAdd')) { alAdd(); return; }
  if (id('alPerm')) { acNew(); try { await Notification.requestPermission(); } catch (x) {} drawAlPop(); return; }
  if (id('alTest')) { acNew(); notify('Alerta de teste', 'Se você viu e ouviu isto, os alertas deste aparelho estão funcionando.'); return; }
  const rm = t.closest('[data-alrm]'); if (rm) { ALR = ALR.filter(a => a.id !== rm.dataset.alrm); saveAL(); drawAlList(); return; }
  const re = t.closest('[data-alre]'); if (re) { const a = ALR.find(x => x.id === re.dataset.alre); if (a) { a.on = true; a.hit = null; a.cloud = false; a.at = Date.now(); saveAL(); drawAlList(); } return; }
  if (id('alClr')) { ALR = ALR.filter(a => a.on); saveAL(); drawAlList(); return; }
  if (id('alTopicGen')) { $('alTopic').value = 'painel-' + rnd(14); return; }
  if (id('alKeyGen')) { $('alKey').value = rnd(32); return; }
  if (id('alTopicSave')) { ALC.topic = $('alTopic').value.trim().replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64); $('alTopic').value = ALC.topic; saveALC(); $('alNtfyMsg').textContent = ALC.topic ? 'Tópico salvo. Assine o mesmo nome no app ntfy.' : 'Tópico apagado.'; cloudPush(); return; }
  if (id('alNtfyTest')) { if (!ALC.topic) { $('alNtfyMsg').textContent = 'Salve o tópico antes.'; return; } $('alNtfyMsg').textContent = (await ntfySend('Teste do painel', 'Se chegou no celular, o ntfy está ligado ao painel.')) ? 'Teste enviado. Veja no app ntfy.' : 'Não consegui mandar ao ntfy.'; return; }
  if (id('alCloudSave')) { ALC.cloud = $('alCloud').value.trim(); ALC.key = $('alKey').value.trim(); if (ALC.cloud && !/^https:\/\/[a-z0-9.-]+\.workers\.dev\/?$/i.test(ALC.cloud)) { $('alCloudMsg').textContent = 'O endereço deve terminar em .workers.dev, como aparece no Cloudflare.'; return; } saveALC(); if (!ALC.cloud || !ALC.key) { $('alCloudMsg').textContent = 'Servidor desligado.'; return; } $('alCloudMsg').textContent = 'Enviando…'; await cloudPush(); return; }
});
alCount();

$('zoomBtn').addEventListener('click', () => applyZoom(true));
/* tela cheia: o gráfico ocupa a tela toda, com os botões, a legenda e as entradas; Esc ou o botão sai */
let FULL = false;
function fsSize() {
  const ch = $('chart'); if (!FULL) { ch.style.height = ''; return; }
  const box = $('chartBox'), top = ch.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop, osc = $('osc').offsetHeight;
  ch.style.height = Math.max(240, window.innerHeight - top - osc - 12) + 'px';
  try { fsPlace(); } catch (e) {}
}
function setFS(on) {
  FULL = !!on; document.body.classList.toggle('fsOn', FULL); $('chartBox').classList.toggle('fs', FULL);
  fsIcon();
  if (FULL) { $('chartBox').scrollTop = 0; try { const r = document.documentElement.requestFullscreen && document.documentElement.requestFullscreen({navigationUI:'hide'}); if (r && r.catch) r.catch(() => {}); } catch (e) {} }
  else if (document.fullscreenElement) { try { document.exitFullscreen(); } catch (e) {} }
  requestAnimationFrame(() => { fsSize(); setTimeout(fsSize, 250); });
}
const FS_IN = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7"/></svg>';
const FS_OUT = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10h-6V4M14 10l7-7M4 14h6v6M10 14l-7 7"/></svg>';
function fsIcon() { const b = $('fsBtn'); b.innerHTML = FULL ? FS_OUT : FS_IN; b.title = FULL ? 'Sair da tela cheia (Esc)' : 'Tela cheia (Esc sai)'; b.setAttribute('aria-label', FULL ? 'Sair da tela cheia' : 'Tela cheia'); }
fsIcon();
$('fsBtn').addEventListener('click', () => setFS(!FULL));
function fsPlace() { const b = $('fsBtn'), ch = $('chart'); if (!b || !ch) return; b.style.top = Math.max(40, ch.offsetTop + ch.offsetHeight - 76) + 'px'; }
setInterval(fsPlace, 1000); window.addEventListener('resize', fsPlace);
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && FULL) setFS(false); else setTimeout(fsSize, 100); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && FULL && !document.fullscreenElement) setFS(false); });
window.addEventListener('resize', () => { if (FULL) fsSize(); });
new MutationObserver(() => { if (FULL) fsSize(); }).observe($('osc'), {childList:true});

/* junta entradas repetidas que já estavam guardadas */
{ const before = JSON.stringify(POS); Object.keys(POS).forEach(normSym); if (JSON.stringify(POS) !== before) savePos(); if (ALR._dirty) { delete ALR._dirty; saveAL(); } }

/* ---------- aba Volume: spot x perpétuo e volume por tamanho de ordem ---------- */
const VTFS = ['5m','15m','1h','4h','1d','1w'];
const VL = {sym:null, tf:null, rows:[], ex:{}, bn:null, ratio:null, trades:[], ids:new Set(), ws:[], at:0, busy:false, err:[]};
let VC = null;
try { const v = JSON.parse(localStorage.getItem('vol-cfg') || '{}'); VL.cfg = {tf:VTFS.includes(v.tf) ? v.tf : '1h', small:v.small > 0 ? v.small : 1000, big:v.big > 0 ? v.big : 25000}; } catch (e) { VL.cfg = {tf:'1h', small:1000, big:25000}; }
const saveVC = () => { try { localStorage.setItem('vol-cfg', JSON.stringify(VL.cfg)); } catch (e) {} };
const BN_PER = {'5m':'5m','15m':'15m','1h':'1h','4h':'4h','1d':'1d','1w':'1d'};
async function bnRaw(perp, b, tf, limit) {
  const u = perp ? `https://fapi.binance.com/fapi/v1/klines?symbol=${b}USDT&interval=${tf}&limit=${limit}` : `https://api.binance.com/api/v3/klines?symbol=${b}USDT&interval=${tf}&limit=${limit}`;
  return (await getJSON(u)).map(k => ({time:Math.floor(k[0]/1000), vol:num(k[7]), buy:num(k[10])}));
}
async function aggTrades(perp, b, pages) {
  const base = perp ? 'https://fapi.binance.com/fapi/v1/aggTrades' : 'https://api.binance.com/api/v3/aggTrades';
  let out = [], from = null;
  for (let i = 0; i < pages; i++) {
    const j = await getJSON(`${base}?symbol=${b}USDT&limit=1000${from != null ? '&fromId=' + Math.max(0, from) : ''}`);
    if (!Array.isArray(j) || !j.length) break;
    out = j.concat(out); const first = j[0].a; if (first <= 0) break; from = first - 1000;
    if (from < 0) { if (first > 0) { const j2 = await getJSON(`${base}?symbol=${b}USDT&limit=${first}&fromId=0`); out = j2.concat(out); } break; }
  }
  const seen = new Set(); return out.filter(t => !seen.has(t.a) && seen.add(t.a)).map(t => ({id:(perp ? 'p' : 's') + t.a, t:t.T, usd:num(t.p)*num(t.q), side:t.m ? -1 : 1, perp}));
}

/* outras corretoras quando a Binance não tem o mercado: a de maior volume do token no momento */
const nfmt = v => Number(v).toLocaleString('pt-BR');
function exByVol(perp) {
  const L = EXS.filter(e => e !== 'Binance').map(e => { const r = D.rowsSym === st.sym && D.rows[e]; const x = r && (perp ? r.perp : r.spot); return [e, x && x.vol || 0]; }).filter(x => x[1] > 0).sort((a, z) => z[1] - a[1]);
  const rest = ['Bybit','Gate','OKX','Bitget','MEXC'].filter(e => !L.some(x => x[0] === e)).map(e => [e, 0]);
  return L.concat(rest).map(x => x[0]);
}
async function exTrades(ex, perp, b) {
  if (ex === 'Bybit') { const j = await getJSON(`https://api.bybit.com/v5/market/recent-trade?category=${perp ? 'linear' : 'spot'}&symbol=${b}USDT&limit=1000`); return ((j.result && j.result.list) || []).map(t => ({id:'y' + (perp ? 'p' : 's') + t.execId, t:+t.time, usd:num(t.price)*num(t.size), side:t.side === 'Buy' ? 1 : -1, perp})); }
  if (ex === 'Bitget') { const j = await getJSON(perp ? `https://api.bitget.com/api/v2/mix/market/fills?symbol=${b}USDT&productType=USDT-FUTURES&limit=100` : `https://api.bitget.com/api/v2/spot/market/fills?symbol=${b}USDT&limit=100`); return (j.data || []).map(t => ({id:'b' + (perp ? 'p' : 's') + t.tradeId, t:+t.ts, usd:num(t.price)*num(t.size), side:t.side === 'buy' ? 1 : -1, perp})); }
  if (perp) return [];
  if (ex === 'Gate') { const j = await getJSON(`https://api.gateio.ws/api/v4/spot/trades?currency_pair=${b}_USDT&limit=1000`); return (Array.isArray(j) ? j : []).map(t => ({id:'g' + t.id, t:Math.round(num(t.create_time_ms)), usd:num(t.price)*num(t.amount), side:t.side === 'buy' ? 1 : -1, perp:false})); }
  if (ex === 'OKX') { const j = await getJSON(`https://www.okx.com/api/v5/market/trades?instId=${b}-USDT&limit=500`); return (j.data || []).map(t => ({id:'o' + t.tradeId, t:+t.ts, usd:num(t.px)*num(t.sz), side:t.side === 'buy' ? 1 : -1, perp:false})); }
  if (ex === 'MEXC') { const j = await getJSON(`https://api.mexc.com/api/v3/trades?symbol=${b}USDT&limit=1000`); return (Array.isArray(j) ? j : []).map(t => ({id:'m' + t.time + '-' + t.price + '-' + t.qty, t:+t.time, usd:num(t.quoteQty) || num(t.price)*num(t.qty), side:t.isBuyerMaker ? -1 : 1, perp:false})); }
  return [];
}
async function exDepth(ex, perp, b) {
  let bids, asks;
  if (ex === 'Binance') { const j = await getJSON(perp ? `https://fapi.binance.com/fapi/v1/depth?symbol=${b}USDT&limit=1000` : `https://api.binance.com/api/v3/depth?symbol=${b}USDT&limit=1000`); bids = j.bids; asks = j.asks; }
  else if (ex === 'Bybit') { const j = await getJSON(`https://api.bybit.com/v5/market/orderbook?category=${perp ? 'linear' : 'spot'}&symbol=${b}USDT&limit=${perp ? 500 : 200}`); bids = j.result && j.result.b; asks = j.result && j.result.a; }
  else if (ex === 'Bitget') { const j = await getJSON(perp ? `https://api.bitget.com/api/v2/mix/market/merge-depth?symbol=${b}USDT&productType=USDT-FUTURES&limit=max` : `https://api.bitget.com/api/v2/spot/market/orderbook?symbol=${b}USDT&type=step0&limit=150`); bids = j.data && j.data.bids; asks = j.data && j.data.asks; }
  else if (!perp && ex === 'Gate') { const j = await getJSON(`https://api.gateio.ws/api/v4/spot/order_book?currency_pair=${b}_USDT&limit=1000`); bids = j.bids; asks = j.asks; }
  else if (!perp && ex === 'OKX') { const j = await getJSON(`https://www.okx.com/api/v5/market/books?instId=${b}-USDT&sz=400`); bids = j.data && j.data[0] && j.data[0].bids; asks = j.data && j.data[0] && j.data[0].asks; }
  else if (!perp && ex === 'MEXC') { const j = await getJSON(`https://api.mexc.com/api/v3/depth?symbol=${b}USDT&limit=1000`); bids = j.bids; asks = j.asks; }
  bids = (bids || []).map(x => [num(x[0]), num(x[1])]).filter(x => x[0] > 0); asks = (asks || []).map(x => [num(x[0]), num(x[1])]).filter(x => x[0] > 0);
  if (!bids.length || !asks.length) throw new Error('vazio');
  const mid = (bids[0][0] + asks[0][0])/2, sumIn = (L, f) => L.filter(x => Math.abs(x[0]/mid - 1) <= f).reduce((a, x) => a + x[0]*x[1], 0);
  return {ex, mid, b2:sumIn(bids, .02), a2:sumIn(asks, .02), b10:sumIn(bids, .1), a10:sumIn(asks, .1)};
}
async function firstOk(list, f) { for (const ex of list) { try { const r = await f(ex); if (r && (!Array.isArray(r) || r.length)) return [ex, r]; } catch (e) {} } return [null, null]; }
function niceNum(v) { if (!(v > 0)) return 1; const e = Math.pow(10, Math.floor(Math.log10(v))), m = v/e; return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10)*e; }
async function loadVolume(force) {
  const b = st.sym, tf = VL.cfg.tf;
  if (VL.busy) return; if (!force && VL.sym === b && VL.tf === tf && Date.now() - VL.at < 55e3) { drawVolume(); return; }
  const fresh = VL.sym !== b; VL.busy = true;
  if (fresh) { VL.trades = []; VL.ids = new Set(); VL.rows = []; VL.ratio = null; }
  if (fresh || !VL.ws.length) vlWS(b);
  VL.sym = b; VL.tf = tf; VL.err = []; drawVolume(true);
  const limit = 120, map = new Map(), add = (t, k, v) => { if (!(v > 0)) return; const r = map.get(t) || {time:t, spot:0, perp:0}; r[k] += v; map.set(t, r); };
  const ex = {};
  await Promise.all(EXS.flatMap(e => ['spot','perp'].map(async m => {
    try { const k = await candles(e, m, b, tf, limit); k.forEach(x => add(x.time, m, x.vol)); const tot = k.slice(-Math.min(k.length, Math.round(86400/TFSEC[tf]) || 1)).reduce((a, x) => a + (x.vol || 0), 0); (ex[e] = ex[e] || {})[m] = tot; }
    catch (x) { VL.err.push(e + ' ' + m); }
  })));
  let bnS = null, bnP = null;
  try { [bnS, bnP] = await Promise.all([bnRaw(false, b, tf, limit).catch(() => null), bnRaw(true, b, tf, limit).catch(() => null)]); } catch (e) {}
  let ratio = null; const per = BN_PER[tf];
  try { const [top, all, tk] = await Promise.all([
      getJSON(`https://fapi.binance.com/futures/data/topLongShortPositionRatio?symbol=${b}USDT&period=${per}&limit=200`).catch(() => null),
      getJSON(`https://fapi.binance.com/futures/data/globalLongShortAccountRatio?symbol=${b}USDT&period=${per}&limit=200`).catch(() => null),
      getJSON(`https://fapi.binance.com/futures/data/takerlongshortRatio?symbol=${b}USDT&period=${per}&limit=200`).catch(() => null)]);
    if (Array.isArray(top) && top.length) ratio = {top:top.map(x => ({time:Math.floor(x.timestamp/1000), v:num(x.longAccount)})), all:Array.isArray(all) ? all.map(x => ({time:Math.floor(x.timestamp/1000), v:num(x.longAccount)})) : [], tk:Array.isArray(tk) ? tk.map(x => ({time:Math.floor(x.timestamp/1000), buy:num(x.buyVol), sell:num(x.sellVol)})) : []};
  } catch (e) {}
  if (b !== st.sym || tf !== VL.cfg.tf) { VL.busy = false; return; }
  VL.rows = [...map.values()].sort((a, z) => a.time - z.time).slice(-limit); VL.ex = ex; VL.bn = {s:bnS, p:bnP}; VL.ratio = ratio;
  if (!VL.trades.length) {
    let [p, s] = await Promise.all([aggTrades(true, b, 8).catch(() => []), aggTrades(false, b, 4).catch(() => [])]);
    VL.src = {perp:p.length ? 'Binance' : null, spot:s.length ? 'Binance' : null};
    if (!p.length) { const [ex, r] = await firstOk(exByVol(true), e => exTrades(e, true, b)); if (r) { p = r; VL.src.perp = ex; } }
    if (!s.length) { const [ex, r] = await firstOk(exByVol(false), e => exTrades(e, false, b)); if (r) { s = r; VL.src.spot = ex; } }
    p.concat(s).forEach(t => { if (!VL.ids.has(t.id)) { VL.ids.add(t.id); VL.trades.push(t); } });
    VL.trades.sort((a, z) => a.t - z.t);
  } else await vlPollFallback(b);
  try { const j = await cmcData(); const c = cmcPick(j, b); VL.cmc = c && (c.sure || !c.others) ? c : null; } catch (e) { VL.cmc = null; }
  VL.at = Date.now(); VL.busy = false; drawVolume(); loadVol2(force);
}
function vlWS(b) {
  VL.ws.forEach(w => { try { w.onclose = null; w.close(); } catch (e) {} }); VL.ws = [];
  if (!('WebSocket' in window)) return;
  const s = b.toLowerCase() + 'usdt';
  [['wss://fstream.binance.com/ws/' + s + '@aggTrade', true], ['wss://stream.binance.com:9443/ws/' + s + '@aggTrade', false]].forEach(([u, perp]) => {
    let w; try { w = new WebSocket(u); } catch (e) { return; }
    w.onmessage = ev => { try { const t = JSON.parse(ev.data), id = (perp ? 'p' : 's') + t.a; if (VL.sym !== b || VL.ids.has(id)) return; VL.ids.add(id); VL.trades.push({id, t:t.T, usd:num(t.p)*num(t.q), side:t.m ? -1 : 1, perp});
      if (VL.trades.length > 150000) { const cut = VL.trades.splice(0, 30000); cut.forEach(x => VL.ids.delete(x.id)); } } catch (e) {} };
    VL.ws.push(w);
  });
}
async function vlPollFallback(b) {
  for (const perp of [true, false]) { const ex = VL.src && VL.src[perp ? 'perp' : 'spot']; if (!ex || ex === 'Binance') continue;
    try { (await exTrades(ex, perp, b)).forEach(t => { if (!VL.ids.has(t.id)) { VL.ids.add(t.id); VL.trades.push(t); } }); VL.trades.sort((a, z) => a.t - z.t); } catch (e) {} }
}
let vlTick = 0;
setInterval(() => { if (st.tab === 'volume' && !document.hidden) { if (++vlTick % 3 === 0 && VL.sym === st.sym) vlPollFallback(st.sym); drawVolTrades(); } }, 5000);
setInterval(() => { if (st.tab === 'volume' && !document.hidden) loadVolume(true); }, 60000);
function vlBucket(u) { return u >= VL.cfg.big ? 2 : u >= VL.cfg.small ? 1 : 0; }
function vlStats(list) {
  const B = [0,1,2].map(() => ({n:0, usd:0, buy:0, sell:0}));
  list.forEach(t => { const x = B[vlBucket(t.usd)]; x.n++; x.usd += t.usd; if (t.side > 0) x.buy += t.usd; else x.sell += t.usd; });
  const tot = B.reduce((a, x) => a + x.usd, 0); return {B, tot};
}
function vlCharts() {
  if (!LW || VC || !$('vlChart')) return;
  const mk = (el, h) => LW.createChart(el, {...base, height:h, autoSize:true, timeScale:{...base.timeScale, timeVisible:true}});
  const a = mk($('vlChart'), 260);
  const ps = a.addHistogramSeries({color:'rgba(38,166,154,.75)', priceFormat:{type:'volume'}, priceLineVisible:false, lastValueVisible:false});
  const ss = a.addHistogramSeries({color:'rgba(88,166,255,.9)', priceFormat:{type:'volume'}, priceLineVisible:false, lastValueVisible:false});
  const rs = a.addLineSeries({color:'#f0b90b', lineWidth:2, priceScaleId:'left', priceLineVisible:false, priceFormat:{type:'custom', formatter:v => br(v.toFixed(1)) + 'x'}});
  a.applyOptions({leftPriceScale:{visible:true, borderColor:'#2a313c'}});
  const c2 = mk($('vlWhale'), 200);
  const top = c2.addLineSeries({color:'#f0b90b', lineWidth:2, priceLineVisible:false, priceFormat:{type:'custom', formatter:v => br((v*100).toFixed(0)) + '%'}});
  const all = c2.addLineSeries({color:'#8b949e', lineWidth:1, priceLineVisible:false, priceFormat:{type:'custom', formatter:v => br((v*100).toFixed(0)) + '%'}});
  VC = {a, ps, ss, rs, c2, top, all};
}
function drawVolume(loading) {
  const box = $('vlBox'); if (!box) return;
  if (!$('vlChart')) {
    box.innerHTML = `<div class="row vlBar"><div class="seg" id="vlTfs">${VTFS.map(t => `<button data-vtf="${t}">${t}</button>`).join('')}</div><span id="vlStat" class="dim"></span></div>` +
      `<div class="vlTop"><div id="vlKpis" class="kpis"></div><div id="vlRead" class="vlRead"></div></div>` +
      `<div class="vlGrid">` +
      `<div class="vlCard"><h3>Volume spot x perpétuo por candle <span class="dim">(soma das 6 corretoras)</span></h3><div class="vlLeg"><i style="background:#58a6ff"></i>Spot <i style="background:#26a69a"></i>Perpétuo <i style="background:#f0b90b"></i>Perpétuo ÷ spot (escala da esquerda)</div><div id="vlChart" class="vlChart"></div></div>` +
      `<div class="vlCard" id="vlS2"></div><div class="vlCard" id="vlS3"></div><div class="vlCard" id="vlS4"></div><div class="vlCard" id="vlS5"></div>` +
      `<div class="vlCard"><h3>Volume por tamanho de ordem <span class="dim">(negociação a negociação: Binance ou, se ela não tiver, a corretora de maior volume)</span></h3>` +
      `<div class="vlCfg szCfg"><div class="szRow"><b>Pequena</b> até US$ <input id="vlSmall" type="number" min="1" step="any" value="${VL.cfg.small}"></div><div class="szRow"><b>Média</b> de US$ <span id="vlMidFrom">${nfmt(VL.cfg.small)}</span> até US$ <input id="vlBig" type="number" min="1" step="any" value="${VL.cfg.big}"></div><div class="szRow"><b>Grande</b> acima de US$ <span id="vlBigFrom">${nfmt(VL.cfg.big)}</span></div>` +
      `<div class="szBtns"><button id="vlAuto" title="Usa as últimas negociações deste token: pequena até onde ficam 70% das ordens, grande a partir das 3% maiores">Ajustar ao token</button><button data-szp="500,10000">Token pequeno</button><button data-szp="1000,25000">Padrão</button><button data-szp="10000,250000">BTC e ETH</button></div><div id="vlCfgMsg" class="warn"></div></div>` +
      `<div id="vlSizes"></div><div id="vlBars"></div></div>` +
      `<div class="vlCard"><h3>Baleias x todos no perpétuo <span class="dim">(Binance)</span></h3><div class="vlLeg"><i style="background:#f0b90b"></i>Maiores contas: % da posição em long <i style="background:#8b949e"></i>Todas as contas: % em long</div><div id="vlWhale" class="vlChart sm"></div><div id="vlWhaleTxt" class="dim"></div></div>` +
      `</div>` +
      `<div class="note">Volume em US$. O spot e o perpétuo somam Binance, OKX, Bybit, Bitget, Gate e MEXC (a MEXC só quando o navegador consegue ler). O tamanho de ordem vem das negociações da Binance: cada negociação agrupa o que uma ordem executou de uma vez no mesmo preço, então uma ordem grande dividida em pedaços aparece como várias menores. O histórico por tamanho começa com as últimas negociações e cresce enquanto esta aba fica aberta. Leitura automática dos números, não recomendação.</div>`;
    vlCharts();
  }
  document.querySelectorAll('#vlTfs button').forEach(x => x.classList.toggle('on', x.dataset.vtf === VL.cfg.tf));
  $('vlStat').textContent = loading ? 'Carregando ' + st.sym + '…' : VL.at ? 'Atualizado às ' + new Date(VL.at).toLocaleTimeString('pt-BR') + ' · ' + st.sym + (VL.err.length ? ' · sem dados de ' + VL.err.length + ' fonte(s)' : '') : '';
  if (loading) return;
  const R = VL.rows, per = Math.max(1, Math.round(86400/TFSEC[VL.cfg.tf])), last = R.slice(-Math.min(R.length, per));
  const sp = last.reduce((a, r) => a + r.spot, 0), pp = last.reduce((a, r) => a + r.perp, 0);
  const bs = VL.bn && VL.bn.s ? VL.bn.s.slice(-last.length) : null, bp = VL.bn && VL.bn.p ? VL.bn.p.slice(-last.length) : null;
  const buyPct = L => { if (!L || !L.length) return null; const v = L.reduce((a, x) => a + (x.vol || 0), 0), b = L.reduce((a, x) => a + (x.buy || 0), 0); return v ? b/v : null; };
  const pb = buyPct(bp), sb = buyPct(bs), lbl = VL.cfg.tf === '1w' ? 'no último candle' : 'nas últimas 24h';
  $('vlKpis').innerHTML = kpi('Spot ' + lbl, usd(sp)) + kpi('Perpétuo ' + lbl, usd(pp)) + kpi('Perpétuo ÷ spot', sp ? br((pp/sp).toFixed(1)) + 'x' : '—', pp/sp >= 5 ? 'puxado por alavancagem' : pp/sp >= 2 ? 'alavancagem alta' : 'equilibrado', pp/sp >= 5 ? 'neg' : '') +
    kpi('Compra a mercado no perpétuo', pb != null ? br((pb*100).toFixed(0)) + '%' : '—', 'Binance, ' + lbl, pb != null ? (pb > .52 ? 'pos' : pb < .48 ? 'neg' : '') : '') +
    (() => { if (sb != null) return kpi('Compra a mercado no spot', br((sb*100).toFixed(0)) + '%', 'Binance, ' + lbl, sb > .52 ? 'pos' : sb < .48 ? 'neg' : '');
      const src = VL.src && VL.src.spot, T = src ? vlStats(VL.trades.filter(t => !t.perp)) : null, tb = T ? T.B.reduce((a, x) => a + x.buy, 0) : 0, sh = T && T.tot ? tb/T.tot : null;
      return kpi('Compra a mercado no spot', sh != null ? br((sh*100).toFixed(0)) + '%' : '—', sh != null ? 'últimas negociações da ' + esc(src) : 'sem spot na Binance', sh != null ? (sh > .52 ? 'pos' : sh < .48 ? 'neg' : '') : ''); })() +
    (VL.cmc && VL.cmc.vol ? kpi('Volume 24h no CoinMarketCap', usd(VL.cmc.vol), 'todas as corretoras e DEX · cópia do robô') : '');
  if (VC) {
    VC.ps.setData(R.map(r => ({time:r.time + tz, value:r.perp})));
    VC.ss.setData(R.map(r => ({time:r.time + tz, value:r.spot})));
    VC.rs.setData(R.filter(r => r.spot > 0).map(r => ({time:r.time + tz, value:r.perp/r.spot})));
    VC.a.timeScale().fitContent();
    if (VL.ratio) { VC.top.setData(VL.ratio.top.map(x => ({time:x.time + tz, value:x.v}))); VC.all.setData(VL.ratio.all.map(x => ({time:x.time + tz, value:x.v}))); VC.c2.timeScale().fitContent(); }
    else { VC.top.setData([]); VC.all.setData([]); }
  }
  const T = VL.ratio && VL.ratio.top.length ? VL.ratio.top[VL.ratio.top.length - 1].v : null, A = VL.ratio && VL.ratio.all.length ? VL.ratio.all[VL.ratio.all.length - 1].v : null;
  $('vlWhaleTxt').textContent = T != null ? `Agora as maiores contas da Binance têm ${br((T*100).toFixed(0))}% da posição em long${A != null ? `, e o total das contas tem ${br((A*100).toFixed(0))}% em long` : ''}.${A != null && Math.abs(T - A) >= .08 ? (T > A ? ' As baleias estão mais compradas que o resto.' : ' As baleias estão mais vendidas que o resto.') : ''} No 1w usa o período diário.` : 'A Binance não tem esses dados para ' + st.sym + '.';
  drawVolTrades(); drawVol2();
}
function drawVolTrades() {
  if (!$('vlSizes')) return;
  const L = VL.trades; if (!L.length) { $('vlSizes').innerHTML = '<div class="dim">' + (VL.at ? 'A Binance não tem negociações de ' + esc(st.sym) + ', então a separação por tamanho não está disponível.' : 'Carregando negociações…') + '</div>'; $('vlBars').innerHTML = ''; $('vlRead').innerHTML = vlReadText(null); return; }
  const span = (L[L.length - 1].t - L[0].t)/60000, nm = ['Pequenas', 'Médias', 'Grandes'];
  const sgn = v => (v >= 0 ? '+' : '-') + usd(Math.abs(v));
  const tab = (perp) => { const S = vlStats(L.filter(t => t.perp === perp)); if (!S.tot) return `<div class="dim">${perp ? 'Perpétuo' : 'Spot'}: nenhuma corretora mostrou negociações de ${esc(st.sym)}.</div>`; const T = S.B.reduce((a, x) => ({n:a.n + x.n, buy:a.buy + x.buy, sell:a.sell + x.sell}), {n:0, buy:0, sell:0});
    return `<table class="vlT"><thead><tr><th>${perp ? 'Perpétuo' : 'Spot'} <span class="dim">${esc((VL.src && VL.src[perp ? 'perp' : 'spot']) || '')}</span></th><th>Ordens</th><th>Entrada (compra)</th><th>Saída (venda)</th><th>Líquido</th><th>% do volume</th></tr></thead><tbody>` +
    S.B.map((x, i) => `<tr><td>${nm[i]}</td><td>${x.n.toLocaleString('pt-BR')}</td><td class="pos">${usd(x.buy)}</td><td class="neg">${usd(x.sell)}</td><td class="${cls(x.buy - x.sell)}"><b>${sgn(x.buy - x.sell)}</b></td><td><span class="vlPct"><i style="width:${S.tot ? (x.usd/S.tot*100).toFixed(1) : 0}%"></i></span> ${S.tot ? br((x.usd/S.tot*100).toFixed(0)) + '%' : '—'}</td></tr>`).join('') +
    `<tr class="tot"><td><b>Total</b></td><td>${T.n.toLocaleString('pt-BR')}</td><td class="pos">${usd(T.buy)}</td><td class="neg">${usd(T.sell)}</td><td class="${cls(T.buy - T.sell)}"><b>${sgn(T.buy - T.sell)}</b></td><td>100%</td></tr></tbody></table>`; };
  $('vlSizes').innerHTML = `<div class="dim">${L.length.toLocaleString('pt-BR')} negociações, cobrindo ${span >= 120 ? br((span/60).toFixed(1)) + ' h' : Math.max(1, Math.round(span)) + ' min'}. Pequena até US$ ${VL.cfg.small.toLocaleString('pt-BR')}, grande a partir de US$ ${VL.cfg.big.toLocaleString('pt-BR')}. Entrada é compra a mercado, saída é venda a mercado, e líquido é a diferença.</div>` + tab(true) + tab(false);
  const sec = TFSEC[VL.cfg.tf], G = new Map();
  L.forEach(t => { const k = Math.floor(t.t/1000/sec)*sec, g = G.get(k) || {v:[0,0,0], net:0}; const i = vlBucket(t.usd); g.v[i] += t.usd; if (i === 2) g.net += t.side*t.usd; G.set(k, g); });
  const ks = [...G.keys()].sort((a, z) => a - z).slice(-48);
  $('vlBars').innerHTML = ks.length ? `<div class="dim" style="margin-top:8px">Divisão por candle de ${VL.cfg.tf} (só o período que as negociações cobrem). A seta mostra se as ordens grandes compraram ou venderam mais.</div><div class="vlBars">` + ks.map(k => { const g = G.get(k), tot = g.v[0] + g.v[1] + g.v[2] || 1, d = new Date((k)*1000);
    return `<div class="vlCol" title="${d.toLocaleString('pt-BR', {day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit'})}: pequenas ${br((g.v[0]/tot*100).toFixed(0))}%, médias ${br((g.v[1]/tot*100).toFixed(0))}%, grandes ${br((g.v[2]/tot*100).toFixed(0))}%"><span class="${g.net >= 0 ? 'pos' : 'neg'}">${Math.abs(g.net) < 1 ? '·' : g.net > 0 ? '▲' : '▼'}</span><div class="vlStack"><i class="b2" style="height:${(g.v[2]/tot*100).toFixed(1)}%"></i><i class="b1" style="height:${(g.v[1]/tot*100).toFixed(1)}%"></i><i class="b0" style="height:${(g.v[0]/tot*100).toFixed(1)}%"></i></div><em>${d.toLocaleTimeString('pt-BR', {hour:'2-digit', minute:'2-digit'})}</em></div>`; }).join('') + `</div><div class="vlLeg"><i class="b2"></i>Grandes <i class="b1"></i>Médias <i class="b0"></i>Pequenas</div>` : '';
  $('vlRead').innerHTML = vlReadText(vlStats(L.filter(t => t.perp)));
}
function vlReadText(S) {
  const R = VL.rows, per = Math.max(1, Math.round(86400/TFSEC[VL.cfg.tf])), last = R.slice(-Math.min(R.length, per)), sp = last.reduce((a, r) => a + r.spot, 0), pp = last.reduce((a, r) => a + r.perp, 0), out = [];
  if (sp && pp) out.push(pp/sp >= 5 ? `O perpétuo negocia ${br((pp/sp).toFixed(1))}x o spot: o movimento está sendo puxado por alavancagem, e quedas ou altas bruscas por liquidação ficam mais prováveis.` : pp/sp >= 2 ? `O perpétuo negocia ${br((pp/sp).toFixed(1))}x o spot: alavancagem alta, mas ainda com spot relevante.` : pp/sp < 1 ? `O spot negocia mais que o perpétuo (${br((pp/sp).toFixed(1))}x): o movimento vem de compra e venda à vista, com pouca alavancagem.` : `Spot e perpétuo estão equilibrados (${br((pp/sp).toFixed(1))}x), com bastante compra e venda à vista.`);
  if (S && S.tot) { const g = S.B[2], p = S.B[0]; const gs = g.usd/S.tot;
    out.push(gs >= .5 ? `No perpétuo, ${br((gs*100).toFixed(0))}% do volume recente veio de ordens grandes: quem move o preço são as baleias, ${g.buy > g.sell * 1.1 ? 'com saldo comprador' : g.sell > g.buy * 1.1 ? 'com saldo vendedor' : 'sem lado claro'} (${(g.buy - g.sell >= 0 ? '+' : '-') + usd(Math.abs(g.buy - g.sell))}).`
      : p.usd/S.tot >= .5 ? `No perpétuo, ${br((p.usd/S.tot*100).toFixed(0))}% do volume recente veio de ordens pequenas: o movimento é mais de varejo.` : `No perpétuo o volume recente está dividido: ${br((gs*100).toFixed(0))}% em ordens grandes, ${br((S.B[1].usd/S.tot*100).toFixed(0))}% em médias e ${br((p.usd/S.tot*100).toFixed(0))}% em pequenas.`); }
  return out.length ? out.map(x => `<p>${x}</p>`).join('') : '';
}
function vlSetSizes(sm, bg) {
  if (!(sm > 0) || !(bg > sm)) { if ($('vlCfgMsg')) $('vlCfgMsg').textContent = 'O limite da média tem que ser maior que o da pequena.'; return; }
  VL.cfg.small = sm; VL.cfg.big = bg; saveVC(); if ($('vlCfgMsg')) $('vlCfgMsg').textContent = '';
  if ($('vlSmall') && num($('vlSmall').value) !== sm) $('vlSmall').value = sm; if ($('vlBig') && num($('vlBig').value) !== bg) $('vlBig').value = bg;
  if ($('vlMidFrom')) $('vlMidFrom').textContent = nfmt(sm); if ($('vlBigFrom')) $('vlBigFrom').textContent = nfmt(bg); drawVolTrades();
}
let vlSzT = null;
$('vlBox').addEventListener('input', e => { if (e.target.id !== 'vlSmall' && e.target.id !== 'vlBig') return; clearTimeout(vlSzT); vlSzT = setTimeout(() => vlSetSizes(num($('vlSmall').value), num($('vlBig').value)), 400); });
$('vlBox').addEventListener('click', e => {
  const t = e.target.closest('[data-vtf]'); if (t) { VL.cfg.tf = t.dataset.vtf; saveVC(); loadVolume(true); return; }
  const pz = e.target.closest('[data-szp]'); if (pz) { const [s, g] = pz.dataset.szp.split(',').map(Number); vlSetSizes(s, g); return; }
  if (e.target.closest('#vlAuto')) { const L = VL.trades.map(t => t.usd).filter(v => v > 0).sort((a, z) => a - z); if (L.length < 50) { $('vlCfgMsg').textContent = 'Ainda há poucas negociações para ajustar; espere um pouco.'; return; }
    const s = niceNum(L[Math.floor(L.length*.7)]); let g = niceNum(L[Math.floor(L.length*.97)]); if (g <= s) g = s*10; vlSetSizes(s, g); }
});

/* ---------- aba Volume, parte 2: termômetro dos indicadores, pivôs, livro de ofertas, compras e vendas ativas, fluxo de capital ---------- */
const V2 = {sym:null, at:0, busy:false, gtf:'15m', g:{}, book:null, days:null, flow:null};
try { const g = localStorage.getItem('vol-gtf'); if (['5m','15m','1h','4h','1d','1w'].includes(g)) V2.gtf = g; } catch (e) {}
const vSma = (v, p) => v.map((_, i) => i < p - 1 ? null : v.slice(i - p + 1, i + 1).reduce((a, x) => a + x, 0)/p);
const vEma = (v, p) => { const k = 2/(p + 1), o = []; let e = null; v.forEach((x, i) => { if (i < p - 1) { o.push(null); return; } e = e == null ? v.slice(0, p).reduce((a, y) => a + y, 0)/p : x*k + e*(1 - k); o.push(e); }); return o; };
const lastOf = a => { for (let i = a.length - 1; i >= 0; i--) if (a[i] != null) return a[i]; return null; };
async function anyCandles(b, tf, limit) {
  for (const [e, m] of [['Binance','perp'],['Bybit','perp'],['OKX','perp'],['Bitget','perp'],['Gate','perp'],['MEXC','perp'],['Binance','spot'],['Gate','spot']]) {
    try { const k = (await candles(e, m, b, tf, limit)).filter(x => x.close != null).sort((a, z) => a.time - z.time); if (k.length > 30) return {k, ex:e, m}; } catch (x) {}
  }
  return null;
}
function gaugeOf(k) {
  const c = k.map(x => x.close), h = k.map(x => x.high), l = k.map(x => x.low), last = c[c.length - 1], S = {ma:[], osc:[]};
  [10, 20, 30, 50, 100, 200].forEach(p => { if (c.length < p) return; [['EMA', vEma(c, p)], ['SMA', vSma(c, p)]].forEach(([n, a]) => { const v = lastOf(a); if (v != null) S.ma.push({n:n + ' ' + p, v, s:last > v ? 1 : last < v ? -1 : 0}); }); });
  const r = lastOf(rsi(c, 14)); if (r != null) S.osc.push({n:'RSI 14', v:r, s:r < 30 ? 1 : r > 70 ? -1 : 0});
  const st = i => { const hh = Math.max(...h.slice(i - 13, i + 1)), ll = Math.min(...l.slice(i - 13, i + 1)); return hh > ll ? (c[i] - ll)/(hh - ll)*100 : 50; };
  if (c.length > 20) { const K = [], n = c.length; for (let i = n - 5; i < n; i++) K.push(vSma(Array.from({length:3}, (_, j) => st(i - 2 + j)), 3)[2]); const kN = K[K.length - 1], dN = (K[2] + K[3] + K[4])/3; S.osc.push({n:'Estocástico %K', v:kN, s:kN < 20 && kN > dN ? 1 : kN > 80 && kN < dN ? -1 : 0}); }
  if (c.length > 25) { const tp = k.map(x => (x.high + x.low + x.close)/3), n = tp.length, w = tp.slice(n - 20), m = w.reduce((a, x) => a + x, 0)/20, md = w.reduce((a, x) => a + Math.abs(x - m), 0)/20, cci = md ? (tp[n - 1] - m)/(0.015*md) : 0; S.osc.push({n:'CCI 20', v:cci, s:cci < -100 ? 1 : cci > 100 ? -1 : 0}); }
  if (c.length > 40) { const med = k.map(x => (x.high + x.low)/2), ao = vSma(med, 5).map((x, i) => x != null && vSma(med, 34)[i] != null ? x - vSma(med, 34)[i] : null), a1 = ao[ao.length - 1], a0 = ao[ao.length - 2]; S.osc.push({n:'Oscilador Awesome', v:a1, s:a1 > 0 && a1 > a0 ? 1 : a1 < 0 && a1 < a0 ? -1 : 0}); }
  if (c.length > 12) { const m1 = last - c[c.length - 11], m0 = c[c.length - 2] - c[c.length - 12]; S.osc.push({n:'Momento 10', v:m1, s:m1 > 0 && m1 > m0 ? 1 : m1 < 0 && m1 < m0 ? -1 : 0}); }
  if (c.length > 35) { const e12 = vEma(c, 12), e26 = vEma(c, 26), mac = c.map((_, i) => e12[i] != null && e26[i] != null ? e12[i] - e26[i] : null).filter(x => x != null), sig = lastOf(vEma(mac, 9)), mv = mac[mac.length - 1]; S.osc.push({n:'MACD', v:mv, s:mv > sig ? 1 : mv < sig ? -1 : 0}); }
  if (c.length > 40) { const R = rsi(c, 14).filter(x => x != null), n = R.length, w = R.slice(n - 14), mn = Math.min(...w), mx = Math.max(...w), sr = mx > mn ? (R[n - 1] - mn)/(mx - mn)*100 : 50; S.osc.push({n:'RSI estocástico', v:sr, s:sr < 20 ? 1 : sr > 80 ? -1 : 0}); }
  if (c.length > 15) { const n = c.length, hh = Math.max(...h.slice(n - 14)), ll = Math.min(...l.slice(n - 14)), wr = hh > ll ? (hh - last)/(hh - ll)*-100 : -50; S.osc.push({n:'Williams %R', v:wr, s:wr < -80 ? 1 : wr > -20 ? -1 : 0}); }
  const cnt = L => ({b:L.filter(x => x.s > 0).length, n:L.filter(x => !x.s).length, s:L.filter(x => x.s < 0).length});
  const all = S.ma.concat(S.osc), C = cnt(all), score = all.length ? (C.b - C.s)/all.length : 0;
  const prev = k[k.length - 2], P = prev ? (prev.high + prev.low + prev.close)/3 : null, rg = prev ? prev.high - prev.low : null;
  const piv = prev ? {P, cl:{R3:prev.high + 2*(P - prev.low), R2:P + rg, R1:2*P - prev.low, S1:2*P - prev.high, S2:P - rg, S3:prev.low - 2*(prev.high - P)}, fb:{R3:P + rg, R2:P + .618*rg, R1:P + .382*rg, S1:P - .382*rg, S2:P - .618*rg, S3:P - rg}} : null;
  return {S, C, cm:cnt(S.ma), co:cnt(S.osc), score, piv, last};
}
const gLabel = s => s <= -.5 ? ['Venda forte', 'neg'] : s <= -.1 ? ['Venda', 'neg'] : s < .1 ? ['Neutro', 'warnc'] : s < .5 ? ['Compra', 'pos'] : ['Compra forte', 'pos'];
async function loadVol2(force) {
  const b = st.sym; if (V2.busy) return; if (!force && V2.sym === b && V2.tf === VL.cfg.tf && Date.now() - V2.at < 55e3) { drawVol2(); return; }
  V2.busy = true; if (V2.sym !== b) { V2.g = {}; V2.book = null; V2.days = null; V2.flow = null; } V2.sym = b;
  const tfs = ['5m','15m','1h','4h','1d','1w'];
  await Promise.all(tfs.map(async tf => { const r = await anyCandles(b, tf, 260).catch(() => null); if (b === st.sym) V2.g[tf] = r ? {...gaugeOf(r.k), ex:r.ex, m:r.m, n:r.k.length, lt:r.k[r.k.length - 1].time} : {err:true}; }));
  const [bp, bs] = await Promise.all([firstOk(['Binance', ...exByVol(true)], e => exDepth(e, true, b)).then(r => r[1]), firstOk(['Binance', ...exByVol(false)], e => exDepth(e, false, b)).then(r => r[1])]); V2.book = {p:bp, s:bs};
  const vtf = VL.cfg.tf; V2.tf = vtf;
  const kl = async (perp, tf, n) => (await getJSON(perp ? `https://fapi.binance.com/fapi/v1/klines?symbol=${b}USDT&interval=${tf}&limit=${n}` : `https://api.binance.com/api/v3/klines?symbol=${b}USDT&interval=${tf}&limit=${n}`)).slice(-n).map(k => ({time:Math.floor(k[0]/1000), buy:num(k[10]), sell:num(k[7]) - num(k[10])}));
  const [dp, ds, cp, cs2] = await Promise.all([kl(true, '1d', 7).catch(() => null), kl(false, '1d', 7).catch(() => null), kl(true, vtf, 14).catch(() => null), kl(false, vtf, 14).catch(() => null)]);
  V2.days = {p:dp, s:ds, cp, cs:cs2, tf:vtf};
  const FN = {'5m':288, '15m':288, '1h':168, '4h':180, '1d':90, '1w':52}[vtf] || 168;
  try { const k = await getJSON(`https://fapi.binance.com/fapi/v1/klines?symbol=${b}USDT&interval=${vtf}&limit=${FN}`); let cum = 0; V2.flow = k.slice(-FN).map(x => { const net = 2*num(x[10]) - num(x[7]); cum += net; return {time:Math.floor(x[0]/1000), net, cum, price:num(x[4])}; }); } catch (e) { V2.flow = null; }
  V2.at = Date.now(); V2.busy = false; if (st.tab === 'volume' && b === st.sym) drawVol2();
}
let VF = null;
function gaugeSVG(score) {
  const a = Math.PI*(1 - (score + 1)/2), cx = 110, cy = 100, r = 80, x = cx + Math.cos(a)*(r - 18), y = cy - Math.sin(a)*(r - 18);
  return `<svg viewBox="0 0 220 120" class="gauge"><defs><linearGradient id="gg" x1="0" x2="1"><stop offset="0" stop-color="#ef5350"/><stop offset=".5" stop-color="#f0b90b"/><stop offset="1" stop-color="#26a69a"/></linearGradient></defs>` +
    `<path d="M30 100 A80 80 0 0 1 190 100" fill="none" stroke="url(#gg)" stroke-width="12" stroke-linecap="round"/>` +
    `<line x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="currentColor" stroke-width="4" stroke-linecap="round"/><circle cx="${cx}" cy="${cy}" r="6" fill="currentColor"/>` +
    `<text x="18" y="116" class="gl">Venda forte</text><text x="202" y="116" text-anchor="end" class="gl">Compra forte</text></svg>`;
}
function drawVol2() {
  const box = $('vlBox'); if (!box || !$('vlKpis')) return;
  if (!$('vlGauge')) {
    $('vlS2').innerHTML = `<h3>Fluxo de capital no perpétuo <span class="dim" id="vlFlowT">(Binance, compra a mercado menos venda, por candle)</span></h3><div id="vlFlowK" class="kpis"></div><div class="vlLeg"><i style="background:#26a69a"></i>Entrada líquida na hora <i style="background:#f0b90b"></i>Acumulado (escala da esquerda) <i style="background:#c9d1d9"></i>Preço</div><div id="vlFlow" class="vlChart sm"></div>`;
    $('vlS3').innerHTML = `<h3>Termômetro dos indicadores <span id="vlGaugeT"></span> <span class="dim">(muda com o tempo escolhido em cima; a bolinha em cada botão de tempo mostra o resultado dele)</span></h3><div id="vlGauge" class="vlGauge"></div>`;
    $('vlS4').innerHTML = `<h3>Ordens abertas no livro <span class="dim">(compras e vendas esperando agora, na Binance ou na corretora de maior volume; não depende do tempo gráfico)</span></h3><div id="vlBook"></div>`;
    $('vlS5').innerHTML = `<h3>Compras e vendas ativas <span class="dim" id="vlDaysT">(Binance, a mercado, por candle)</span></h3><div id="vlDays"></div>`;
  }
  V2.gtf = VL.cfg.tf;
  document.querySelectorAll('#vlTfs button').forEach(x => { const g = V2.g[x.dataset.vtf], L = g && !g.err ? gLabel(g.score) : null; x.innerHTML = esc(x.dataset.vtf) + (L ? ` <span class="${x.dataset.vtf === VL.cfg.tf ? '' : L[1]}" title="Termômetro: ${L[0]}">●</span>` : ''); });
  const g = V2.g[V2.gtf]; if ($('vlGaugeT')) $('vlGaugeT').textContent = 'no ' + V2.gtf;
  if (!g) $('vlGauge').innerHTML = '<div class="dim">Calculando…</div>';
  else if (g.err) $('vlGauge').innerHTML = '<div class="dim">Sem gráfico de ' + esc(st.sym) + ' neste tempo.</div>';
  else { const L = gLabel(g.score), row = (n, C, l) => `<tr><td>${n}</td><td class="${gLabel((C.b - C.s)/Math.max(1, C.b + C.n + C.s))[1]}">${gLabel((C.b - C.s)/Math.max(1, C.b + C.n + C.s))[0]}</td><td class="neg">Venda ${C.s}</td><td class="warnc">Neutro ${C.n}</td><td class="pos">Compra ${C.b}</td></tr>`;
    const P = g.piv, pv = P ? `<table class="vlT piv"><thead><tr><th>Pivô (${V2.gtf})</th><th>Clássico</th><th>Fibonacci</th></tr></thead><tbody>${['R3','R2','R1'].map(r => `<tr><td>${r}</td><td>${px(P.cl[r])}</td><td>${px(P.fb[r])}</td></tr>`).join('')}<tr><td><b>PP</b></td><td><b>${px(P.P)}</b></td><td><b>${px(P.P)}</b></td></tr>${['S1','S2','S3'].map(r => `<tr><td>${r}</td><td>${px(P.cl[r])}</td><td>${px(P.fb[r])}</td></tr>`).join('')}</tbody></table><div class="dim">Calculado pelo candle anterior de ${V2.gtf}. Preço agora ${px(g.last)}.</div>` : '';
    $('vlGauge').innerHTML = `<div class="gWrap"><div class="gCol">${gaugeSVG(g.score)}<div class="gTxt ${L[1]}">${L[0]}</div><div class="gCnt"><span class="neg">Venda ${g.C.s}</span><span class="warnc">Neutro ${g.C.n}</span><span class="pos">Compra ${g.C.b}</span></div>` +
      `<table class="vlT"><tbody>${row('Médias móveis', g.cm)}${row('Osciladores', g.co)}</tbody></table>` +
      `<details><summary class="dim">Ver cada indicador</summary><table class="vlT">${g.S.ma.concat(g.S.osc).map(x => `<tr><td>${x.n}</td><td>${Math.abs(x.v) >= 1e4 || x.n.startsWith('EMA') || x.n.startsWith('SMA') ? px(x.v) : br(x.v.toFixed(2))}</td><td class="${x.s > 0 ? 'pos' : x.s < 0 ? 'neg' : 'warnc'}">${x.s > 0 ? 'Compra' : x.s < 0 ? 'Venda' : 'Neutro'}</td></tr>`).join('')}</table></details>` +
      `<div class="dim">Calculado com ${g.n || ''} candles de ${esc(V2.gtf)} da ${esc(g.ex)} ${g.m === 'perp' ? 'perpétuo' : 'spot'}${g.lt ? ', último aberto em ' + new Date(g.lt*1000).toLocaleString('pt-BR', {day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit'}) : ''}.</div>` + `<table class="vlT gAll"><thead><tr><th>Tempo</th><th>Resultado</th><th>Venda</th><th>Neutro</th><th>Compra</th></tr></thead><tbody>${['5m','15m','1h','4h','1d','1w'].map(t => { const x = V2.g[t]; if (!x || x.err) return `<tr><td>${t}</td><td colspan="4" class="dim">${x ? 'sem gráfico' : 'calculando…'}</td></tr>`; const Lx = gLabel(x.score); return `<tr class="${t === V2.gtf ? 'cur' : ''}"><td>${t}</td><td class="${Lx[1]}">${Lx[0]}</td><td class="neg">${x.C.s}</td><td class="warnc">${x.C.n}</td><td class="pos">${x.C.b}</td></tr>`; }).join('')}</tbody></table></div><div class="gCol">${pv}</div></div>`; }
  const bk = V2.book, bookRow = (n, x) => { if (!x) return `<tr><td>${n}</td><td colspan="4" class="dim">Nenhuma das 6 corretoras mostrou o livro deste mercado para ${esc(st.sym)} agora.</td></tr>`;
    const cell = (b, a) => { const t = b + a || 1; return `<td><span class="bkBar"><i class="pos" style="width:${(b/t*100).toFixed(1)}%"></i><i class="neg" style="width:${(a/t*100).toFixed(1)}%"></i></span><span class="pos">${usd(b)}</span> x <span class="neg">${usd(a)}</span> <b class="${cls(b - a)}">${(b - a >= 0 ? '+' : '-') + usd(Math.abs(b - a))}</b></td>`; };
    return `<tr><td>${n}<div class="dim">${esc(x.ex)}</div></td>${cell(x.b2, x.a2)}${cell(x.b10, x.a10)}</tr>`; };
  $('vlBook').innerHTML = bk ? `<table class="vlT book"><thead><tr><th></th><th>Até 2% do preço: compra x venda e saldo</th><th>Até 10% do preço</th></tr></thead><tbody>${bookRow('Perpétuo', bk.p)}${bookRow('Spot', bk.s)}</tbody></table><div class="dim">Ordens limitadas esperando no livro (até 1.000 níveis de cada lado). Saldo positivo quer dizer mais compra esperando que venda. Ordens podem ser canceladas a qualquer momento.</div>` : '<div class="dim">Carregando…</div>';
  const dd = V2.days, sum = (L, n) => L ? L.slice(-n).reduce((a, x) => ({b:a.b + x.buy, s:a.s + x.sell}), {b:0, s:0}) : null;
  const intra = dd && (TFSEC[dd.tf] || 0) < 86400;
  const dayBlock = (nm, L, C) => { if (!L || !L.length) { const src = VL.src && VL.src[nm === 'Perpétuo' ? 'perp' : 'spot']; const T = src && src !== 'Binance' ? vlStats(VL.trades.filter(t => t.perp === (nm === 'Perpétuo'))) : null; const tb = T ? T.B.reduce((a, x) => a + x.buy, 0) : 0, ts = T ? T.B.reduce((a, x) => a + x.sell, 0) : 0;
    return `<div class="dayBox"><b>${nm}</b><div class="dim">A Binance não tem este mercado para ${esc(st.sym)}, e só ela informa compra e venda a mercado por candle.${T && T.tot ? ` Nas últimas negociações da ${esc(src)}: compras ${usd(tb)}, vendas ${usd(ts)}, saldo <b class="${cls(tb - ts)}">${(tb - ts >= 0 ? '+' : '-') + usd(Math.abs(tb - ts))}</b>.` : ''}</div></div>`; } const s3 = sum(L, 3), s7 = sum(L, 7); const B = C && C.length ? C : L, mx = Math.max(...B.map(x => Math.max(x.buy, x.sell))) || 1;
    return `<div class="dayBox"><b>${nm}</b><div class="kpis">${kpi('3 dias: saldo', (s3.b - s3.s >= 0 ? '+' : '-') + usd(Math.abs(s3.b - s3.s)), 'compras ' + usd(s3.b) + ' · vendas ' + usd(s3.s), cls(s3.b - s3.s))}${kpi('7 dias: saldo', (s7.b - s7.s >= 0 ? '+' : '-') + usd(Math.abs(s7.b - s7.s)), 'compras ' + usd(s7.b) + ' · vendas ' + usd(s7.s), cls(s7.b - s7.s))}</div>` +
      `<div class="dayBars">${B.map(x => { const d = new Date(x.time*1000); return `<div class="dayCol" title="${d.toLocaleString('pt-BR')}: compras ${usd(x.buy)}, vendas ${usd(x.sell)}"><div class="dayPair"><i class="pos" style="height:${(x.buy/mx*100).toFixed(1)}%"></i><i class="neg" style="height:${(x.sell/mx*100).toFixed(1)}%"></i></div><em>${intra ? d.toLocaleTimeString('pt-BR', {hour:'2-digit', minute:'2-digit'}) : d.toLocaleDateString('pt-BR', {day:'2-digit', month:'2-digit', timeZone:'UTC'})}</em></div>`; }).join('')}</div></div>`; };
  if ($('vlDaysT') && dd) $('vlDaysT').textContent = `(Binance, a mercado: barras dos últimos 14 candles de ${dd.tf}; os saldos de 3 e 7 dias são sempre diários)`;
  $('vlDays').innerHTML = dd ? `<div class="cols">${dayBlock('Perpétuo', dd.p, dd.cp)}${dayBlock('Spot', dd.s, dd.cs)}</div><div class="vlLeg"><i style="background:#26a69a"></i>Compra a mercado <i style="background:#ef5350"></i>Venda a mercado <span>· o último candle ainda está aberto</span></div>` : '<div class="dim">Carregando…</div>';
  if (LW && $('vlFlow')) {
    if (!VF) { VF = LW.createChart($('vlFlow'), {...base, autoSize:true, leftPriceScale:{visible:true, borderColor:'#2a313c'}, timeScale:{...base.timeScale, timeVisible:true}});
      VF.net = VF.addHistogramSeries({priceFormat:{type:'volume'}, priceLineVisible:false, lastValueVisible:false, priceScaleId:'net'}); VF.net.priceScale().applyOptions({scaleMargins:{top:.7, bottom:0}});
      VF.cum = VF.addLineSeries({color:'#f0b90b', lineWidth:2, priceScaleId:'left', priceLineVisible:false, priceFormat:{type:'volume'}});
      VF.px = VF.addLineSeries({color:'#c9d1d9', lineWidth:1, priceLineVisible:false}); }
    const F = V2.flow || [], now = Date.now()/1000, cover = F.length ? now - F[0].time : 0, nsum = h => F.filter(x => x.time >= now - h*3600).reduce((a, x) => a + x.net, 0);
    if ($('vlFlowT')) $('vlFlowT').textContent = `(Binance, compra a mercado menos venda, por candle de ${V2.tf || VL.cfg.tf}, ${F.length} candles)`;
    const wins = [[24, '24h'], [72, '3 dias'], [120, '5 dias'], [168, '7 dias'], [720, '30 dias']].filter(([h]) => h*3600 <= cover + TFSEC[V2.tf || '1h']).slice(-4);
    if ($('vlFlowK')) $('vlFlowK').innerHTML = F.length ? (wins.length ? wins : [[cover/3600, 'no período']]).map(([h, l]) => { const v = nsum(h); return kpi('Entrada líquida ' + l, (v >= 0 ? '+' : '-') + usd(Math.abs(v)), '', cls(v)); }).join('') : '<div class="dim">A Binance não tem perpétuo de ' + esc(st.sym) + '.</div>';
    VF.net.setData(F.map(x => ({time:x.time + tz, value:x.net, color:x.net >= 0 ? 'rgba(38,166,154,.8)' : 'rgba(239,83,80,.8)'})));
    VF.cum.setData(F.map(x => ({time:x.time + tz, value:x.cum}))); VF.px.setData(F.map(x => ({time:x.time + tz, value:x.price}))); VF.timeScale().fitContent();
  }
}

/* botão de ampliar em cada bloco com gráfico: abre o bloco grande na tela e volta */
let ZOOMED = null;
function zbSet(el, on) {
  if (ZOOMED && ZOOMED !== el) zbSet(ZOOMED, false);
  el.classList.toggle('zoomed', on); document.body.classList.toggle('zoomOn', on); ZOOMED = on ? el : null;
  const b = el.querySelector(':scope > .zbtn'); if (b) { b.innerHTML = on ? FS_OUT : FS_IN; b.title = on ? 'Voltar ao tamanho normal (Esc)' : 'Ampliar'; }
  setTimeout(() => window.dispatchEvent(new Event('resize')), 60);
}
function addZoomBtns() {
  try { const f = $('fchart'); if (f && f.parentNode) f.parentNode.classList.add('zoomable'); const m = document.querySelector('.mkGrid > div'); if (m) m.classList.add('zoomable'); } catch (e) {}
  document.querySelectorAll('.vlCard, .evCard, .zoomable').forEach(el => {
    if (el.querySelector(':scope > .zbtn')) return;
    const b = document.createElement('button'); b.className = 'zbtn'; b.type = 'button'; b.innerHTML = FS_IN; b.title = 'Ampliar'; b.setAttribute('aria-label', 'Ampliar');
    b.addEventListener('click', e => { e.stopPropagation(); zbSet(el, !el.classList.contains('zoomed')); });
    el.appendChild(b);
  });
}
setInterval(addZoomBtns, 1000);
document.addEventListener('keydown', e => { if (e.key === 'Escape' && ZOOMED) zbSet(ZOOMED, false); });

indChips(); mdlCount();
try { sideCheck(); } catch (e) {}

function loadAll(keep) { loadCandles(keep); loadRows(); loadExtras(); loadFundHist(); }

/* ---------- início ---------- */
const h0 = location.hash.slice(1); if (TABS.includes(h0)) st.tab = h0;
controls(); loadNotes();
$('status').textContent = 'Carregando…';
try { initCharts(); } catch (e) { $('chart').textContent = 'O gráfico não abriu neste navegador: ' + e.message; chart = null; }
render(); loadAll();
if (st.tab === 'social' || st.tab === 'resumo') loadSocial();
if (st.tab === 'mercado') { loadRank(); setTimeout(() => loadAmp(), 500); }
if (st.tab === 'resumo' || st.tab === 'aval' || st.tab === 'social') setTimeout(() => loadEval(), st.tab === 'aval' ? 0 : 2500);
if (st.tab === 'favs') { drawFavs(); loadPicker(); loadFavSummary(); }
favBtn();
if (st.tab === 'funding') loadRadar();
if (st.tab === 'mercado') loadMarket();
if (st.tab === 'volume') loadVolume();
if (st.tab === 'result') drawResults();
setInterval(() => { document.querySelectorAll('td[data-next]').forEach(td => { td.textContent = countdown(num(td.dataset.next)); }); }, 1000);
setInterval(() => { if (!document.hidden) { loadCandles(true); loadRows(); } }, 30000);
setInterval(() => { if (!document.hidden) { loadExtras(); if (st.tab === 'mercado') loadMarket(true); if (st.tab === 'funding') loadRadar(); if (st.tab === 'mercado') { loadRank(); loadAmp(); } } }, 60000);
}
