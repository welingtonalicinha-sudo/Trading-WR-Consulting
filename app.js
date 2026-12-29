/* Painel de trading - dados públicos de mercado. Não usa login, não envia ordens. */
window.onerror = function (m, s, l) {
  var e = document.getElementById('status');
  if (e) e.innerHTML = '<span class="err">Erro na página: ' + String(m).replace(/[<>&]/g, '') + ' (linha ' + l + '). Me mande um print desta mensagem.</span>';
};
{
const TABS = ['resumo','favs','spot','perp','funding','social','notas'];
const TFS = ['5m','15m','1h','2h','4h','1d','1w','1M'];
const EMAS = [{p:9,c:'#f0b90b'},{p:21,c:'#58a6ff'},{p:50,c:'#d2a8ff'},{p:200,c:'#ff7b72'}];
const EXS = ['Binance','OKX','Bybit','Bitget','Gate','MEXC'];
const st = {sym:'BTC', tf:'1h', ex:'Binance', tab:'resumo', emaOn:{9:true,21:true,50:true,200:false}};
try { Object.assign(st, JSON.parse(localStorage.getItem('painel3') || '{}')); } catch (e) {}
const save = () => { try { localStorage.setItem('painel3', JSON.stringify({sym:st.sym, tf:st.tf, ex:st.ex, tab:st.tab, emaOn:st.emaOn, wyk:st.wyk, wykN:st.wykN})); } catch (e) {} };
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
  grid:{vertLines:{color:'#1c222b'}, horzLines:{color:'#1c222b'}}, rightPriceScale:{borderColor:'#2a313c'},
  timeScale:{borderColor:'#2a313c', timeVisible:true}, crosshair:{mode:0}};
let chart, rsiChart, fChart, cs, vs, rs, fs, emaS = {};
function initCharts() {
  if (!LW) { $('chart').textContent = 'A biblioteca do gráfico não carregou. Recarregue a página.'; return; }
  chart = LW.createChart($('chart'), base);
  cs = chart.addCandlestickSeries({upColor:'#26a69a', downColor:'#ef5350', borderVisible:false, wickUpColor:'#26a69a', wickDownColor:'#ef5350'});
  vs = chart.addHistogramSeries({priceFormat:{type:'volume'}, priceScaleId:'', lastValueVisible:false, priceLineVisible:false});
  vs.priceScale().applyOptions({scaleMargins:{top:0.8, bottom:0}});
  EMAS.forEach(e => { emaS[e.p] = chart.addLineSeries({color:e.c, lineWidth:1, priceLineVisible:false, lastValueVisible:false, crosshairMarkerVisible:false}); });
  rsiChart = LW.createChart($('rsi'), {...base, timeScale:{...base.timeScale, visible:false}});
  rs = rsiChart.addLineSeries({color:'#d2a8ff', lineWidth:1, priceLineVisible:false});
  [70, 30].forEach(v => rs.createPriceLine({price:v, color:'#444c56', lineWidth:1, lineStyle:2, axisLabelVisible:false}));
  chart.timeScale().subscribeVisibleLogicalRangeChange(r => { if (r) rsiChart.timeScale().setVisibleLogicalRange(r); });
  chart.subscribeCrosshairMove(p => legend(p && p.seriesData && p.seriesData.get(cs)));
  fChart = LW.createChart($('fchart'), {...base, timeScale:{...base.timeScale, timeVisible:true}});
  fs = fChart.addHistogramSeries({priceFormat:{type:'custom', formatter:v => br((v*100).toFixed(4)) + '%'}, priceLineVisible:false});
}
const mkt = () => st.tab === 'spot' ? 'spot' : 'perp';
function legend(d) {
  const k = d || D.candles[D.candles.length-1]; if (!k) { $('legend').textContent = ''; return; }
  const ch = chgOf(k.close, k.open);
  $('legend').innerHTML = `<b>${esc(st.sym)}/USDT</b> ${esc(D.chartEx || st.ex)} ${mkt() === 'perp' ? 'perpétuo' : 'spot'} · ${st.tf} &nbsp; A ${px(k.open)} M ${px(k.high)} m ${px(k.low)} F <span class="${cls(ch)}">${px(k.close)} ${pct(ch)}</span>`;
}
function drawChart(keep) {
  if (!chart) return;
  const k = D.candles, c = k.map(x => x.close), t = x => x.time + tz;
  const last = c[c.length-1] || 1, dig = last >= 100 ? 2 : last >= 1 ? 4 : Math.min(8, Math.max(4, 4 - Math.floor(Math.log10(last))));
  cs.applyOptions({priceFormat:{type:'price', precision:dig, minMove:Math.pow(10, -dig)}});
  cs.setData(k.map(x => ({time:t(x), open:x.open, high:x.high, low:x.low, close:x.close})));
  vs.setData(k.map(x => ({time:t(x), value:x.vol || 0, color:x.close >= x.open ? 'rgba(38,166,154,.45)' : 'rgba(239,83,80,.45)'})));
  EMAS.forEach(e => { const a = ema(c, e.p); emaS[e.p].setData(st.emaOn[e.p] ? k.map((x, i) => a[i] == null ? {time:t(x)} : {time:t(x), value:a[i]}) : []); });
  const r = rsi(c); rs.setData(k.map((x, i) => r[i] == null ? {time:t(x)} : {time:t(x), value:r[i]}));
  try { drawWyckoff(); } catch (e) {}
  if (!keep) chart.timeScale().fitContent();
  legend();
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
    D.candles = got.k; D.chartEx = got.ex;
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
const SOC_NOTE = '<div class="note">Fontes: CoinGecko (buscas, votos, seguidores) e Reddit (posts nos fóruns de cripto). Menções no X e vídeos no YouTube precisam de chave paga e ainda não entram aqui.</div>';
async function loadSocial(force) {
  const b = st.sym, key = 'cg2-' + b;
  try { const c = JSON.parse(localStorage.getItem(key) || 'null'); if (!force && c && Date.now() - c.at < 10*60e3) { D.social = c; render(); return; } } catch (e) {}
  D.social = {loading:true, sym:b}; render();
  try {
    const s = await getJSON(`https://api.coingecko.com/api/v3/search?query=${encodeURIComponent(b)}`);
    const hits = (s.coins || []).filter(c => String(c.symbol).toUpperCase() === b).sort((x, y) => (x.market_cap_rank || 1e9) - (y.market_cap_rank || 1e9));
    if (!hits.length) throw miss();
    const [coin, tr] = await Promise.all([
      getJSON(`https://api.coingecko.com/api/v3/coins/${hits[0].id}?localization=false&tickers=false&market_data=true&community_data=true&developer_data=false&sparkline=false`),
      getJSON('https://api.coingecko.com/api/v3/search/trending').catch(() => null)]);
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

function socialHTML() {
  const S = D.social, b = esc(st.sym);
  const links = `<div class="links"><a href="https://x.com/search?q=%24${encodeURIComponent(st.sym)}&amp;f=live" target="_blank" rel="noopener">Posts recentes sobre $${b} no X</a>` +
    (S && S.id ? `<a href="https://www.coingecko.com/pt/moedas/${encodeURIComponent(S.id)}" target="_blank" rel="noopener">${esc(S.name)} no CoinGecko</a>` : '') +
    (S && /^[A-Za-z0-9_]{1,30}$/.test(S.twName || '') ? `<a href="https://x.com/${S.twName}" target="_blank" rel="noopener">Perfil oficial no X</a>` : '') +
    (S && S.home ? `<a href="${esc(S.home)}" target="_blank" rel="noopener">Site do projeto</a>` : '') + '</div>';
  if (!S || S.sym !== st.sym) return '<h2>Movimentação social</h2><div class="dim">Abrindo…</div>' + links;
  if (S.loading) return '<h2>Movimentação social</h2><div class="dim">Buscando no CoinGecko…</div>' + links;
  if (S.err) return `<h2>Movimentação social</h2><div class="err">${esc(S.err)}</div><button id="socRetry">Tentar de novo</button>` + links;
  const circ = S.circ && (S.max || S.total) ? S.circ/(S.max || S.total) : null;
  return `<h2>Movimentação social de ${esc(S.name)}</h2><p>${socialText(S)}</p>` +
    `<div class="kpis">${kpi('No trending do CoinGecko', S.trending >= 0 ? (S.trending + 1) + 'º lugar' : 'Não', 'buscas das últimas 24h', S.trending >= 0 ? 'pos' : '')}` +
    kpi('Sentimento CoinGecko', S.up != null ? br(S.up.toFixed(0)) + '% otimista' : '—', 'votos de usuários', S.up == null ? '' : S.up >= 60 ? 'pos' : S.up <= 40 ? 'neg' : '') +
    kpi('Usuários acompanhando', S.watch != null ? S.watch.toLocaleString('pt-BR') : '—', 'listas no CoinGecko') +
    (S.tw ? kpi('Seguidores no X', S.tw.toLocaleString('pt-BR')) : '') + (S.tg ? kpi('Membros no Telegram', S.tg.toLocaleString('pt-BR')) : '') + (S.rd ? kpi('Inscritos no Reddit', S.rd.toLocaleString('pt-BR')) : '') + '</div>' +
    (S.up != null ? `<div class="meter"><em style="width:${S.up}%"></em></div>` : '') +
    `<h2>Fundamentos rápidos</h2><div class="kpis">${kpi('Ranking', S.rank ? S.rank + 'º' : '—')}${kpi('Market cap', usd(S.mcap))}${kpi('FDV', usd(S.fdv), S.mcap && S.fdv ? 'market cap é ' + br((S.mcap/S.fdv*100).toFixed(0)) + '% do FDV' : '')}` +
    `${kpi('Em circulação', circ != null ? br((circ*100).toFixed(1)) + '%' : '—', 'da oferta ' + (S.max ? 'máxima' : 'total'), circ != null && circ < 0.3 ? 'neg' : '')}${kpi('Distância da máxima', S.athChg != null ? br(S.athChg.toFixed(0)) + '%' : '—', '', 'neg')}</div>` +
    (S.cats.length ? `<div class="note">Categorias: ${S.cats.map(esc).join(', ')}</div>` : '') + links +
    (S.trend.length ? `<h2>Em alta no CoinGecko agora</h2><div class="chips">${S.trend.map(t => `<button data-sym="${esc(t.s)}">${esc(t.s)}</button>`).join('')}</div>` : '') +
    (S.reddit && S.reddit.top.length ? '<h2>Posts recentes no Reddit</h2>' + redditList(S.reddit) : '') + SOC_NOTE;
}

function socialMini() {
  const S = D.social;
  if (!S || S.sym !== st.sym || S.loading) return '<div class="dim">Buscando no CoinGecko…</div>';
  if (S.err) return `<div class="dim">${esc(S.err)}</div>`;
  const circ = S.circ && (S.max || S.total) ? S.circ/(S.max || S.total) : null;
  return `<div class="kpis">${kpi('Trending', S.trending >= 0 ? (S.trending + 1) + 'º lugar' : 'Não', 'CoinGecko, 24h', S.trending >= 0 ? 'pos' : '')}` +
    kpi('Sentimento', S.up != null ? br(S.up.toFixed(0)) + '% otimista' : '—', 'votos no CoinGecko', S.up == null ? '' : S.up >= 60 ? 'pos' : S.up <= 40 ? 'neg' : '') +
    kpi(S.tw ? 'Seguidores no X' : 'Acompanhando', S.tw ? S.tw.toLocaleString('pt-BR') : S.watch != null ? S.watch.toLocaleString('pt-BR') : '—', S.tw ? '' : 'listas no CoinGecko') +
    kpi('Em circulação', circ != null ? br((circ*100).toFixed(1)) + '%' : '—', 'da oferta ' + (S.max ? 'máxima' : 'total'), circ != null && circ < 0.3 ? 'neg' : '') + '</div>' +
    `<p>${socialText(S)} <a href="#social" style="color:var(--blue)">Ver a aba Social</a></p>` + redditList(S.reddit) + SOC_NOTE;
}

function status() {
  const L = EXS.map(ex => D.rows[ex] || {pending:true});
  let s = pend(L) ? `Buscando ${esc(st.sym)} nas corretoras…` : `Atualizado às ${(D.updated || new Date()).toLocaleTimeString('pt-BR')} · atualiza a cada 30 s.`;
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
  $('emas').innerHTML = EMAS.map(e => `<button data-ema="${e.p}" class="${st.emaOn[e.p] ? 'on' : ''}" style="${st.emaOn[e.p] ? '' : 'color:' + e.c}">EMA ${e.p}</button>`).join('');
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === st.tab));
  document.querySelectorAll('section[data-pane]').forEach(s => s.classList.toggle('show', s.dataset.pane === st.tab));
  $('chartBox').classList.toggle('hide', !['resumo','spot','perp'].includes(st.tab));
}
function setTab(t, fromHash) {
  if (!TABS.includes(t)) t = 'resumo';
  const before = mkt(); st.tab = t; save(); controls();
  if (mkt() !== before) loadCandles();
  if ((t === 'social' || t === 'resumo') && (!D.social || D.social.sym !== st.sym)) loadSocial();
  if (t === 'social') loadRank();
  if (t === 'favs') { drawFavs(); loadPicker(); loadFavSummary(); }
  if (t === 'funding' && !R.at) loadRadar();
  if (!fromHash && location.hash !== '#' + t) { try { history.replaceState(null, '', '#' + t); } catch (e) {} }
}
function setSym(v) {
  v = String(v).toUpperCase().replace(/[^A-Z0-9]/g, ''); if (!v) return;
  st.sym = v; save(); controls(); loadNotes(); favBtn(); D.extras = {}; D.fhist = []; if (fs) fs.setData([]);
  loadAll(); if (st.tab === 'social' || st.tab === 'resumo') loadSocial();
}
$('tabs').addEventListener('click', e => { const b = e.target.closest('button'); if (b) setTab(b.dataset.tab); });
addEventListener('hashchange', () => setTab(location.hash.slice(1), true));
$('tfs').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; st.tf = b.dataset.tf; save(); controls(); loadCandles(); });
$('emas').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; st.emaOn[b.dataset.ema] = !st.emaOn[b.dataset.ema]; save(); controls(); drawChart(true); });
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
  } catch (e) { RK.err = `O CoinGecko não respondeu (${e.message}). Ele limita buscas sem chave; tente de novo em 1 minuto.`; }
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
          const k = await getJSON(`https://fapi.binance.com/fapi/v1/klines?symbol=${t.s}USDT&interval=1d&limit=31`);
          const closed = k.slice(0, -1).map(r => num(r[7])).filter(v => v != null);
          const avg = n => { const a = closed.slice(-n); return a.length ? sum(a)/a.length : null; };
          out.push({...t, a7:avg(7), a30:avg(30)});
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
  $('rkStatus').textContent = `Atualizado às ${new Date(RK.at).toLocaleTimeString('pt-BR')} · ${RK.cg.length} tokens de maior volume no CoinGecko.`;
  const liquid = RK.cg.filter(c => c[key] != null && (c.vol || 0) >= 1e6);
  const up = liquid.filter(c => c[key] > 0).sort((a, z) => z[key] - a[key]).slice(0, 10), dn = liquid.filter(c => c[key] < 0).sort((a, z) => a[key] - z[key]).slice(0, 10);
  const vol = [...RK.cg].filter(c => c.vol).sort((a, z) => z.vol - a.vol).slice(0, 10);
  const rk = c => c.rank ? `(${c.rank})` : '';
  const ch = (v, d = 1) => `<b class="${cls(v / 100)}">${pct(v / 100, d)}</b>`;
  const card = (title, sub, items) => `<div class="rkc"><h3>${title}</h3><div class="note">${sub}</div><ol>${items || '<li class="dim">Sem dados.</li>'}</ol></div>`;
  let html = card('Mais buscados', 'buscas no CoinGecko, últimas 24h', RK.trend.slice(0, 10).map(t => rkItem(t.s, t.c24h != null ? ch(t.c24h) : '', rk(t), t.c24h > 0 ? 'pos' : t.c24h < 0 ? 'neg' : '')).join(''));
  html += card('Maiores altas', `variação em ${lbl}, só tokens com mais de US$ 1 mi de volume`, up.map(c => rkItem(c.s, ch(c[key]), rk(c), 'pos')).join(''));
  html += card('Maiores quedas', `variação em ${lbl}`, dn.map(c => rkItem(c.s, ch(c[key]), rk(c), 'neg')).join(''));
  html += card('Maior volume', 'volume das últimas 24h e quanto ele representa do market cap', vol.map(c => rkItem(c.s, `<b>${usd(c.vol)}</b>`, c.mcap ? br((c.vol / c.mcap * 100).toFixed(0)) + '% do mcap ' + rk(c) : rk(c), c[key] > 0 ? 'pos' : c[key] < 0 ? 'neg' : '')).join(''));
  const base = P === '30d' ? 'a30' : 'a7', baseL = P === '30d' ? '30 dias' : '7 dias';
  const V = (RK.vol || []).filter(x => x[base]).map(x => ({...x, r:x.v / x[base]})).sort((a, z) => z.r - a.r).slice(0, 10);
  html += card('Volume: pico ou movimento que se sustenta', `volume de 24h dividido pela média diária dos últimos ${baseL}, Binance perpétuo. Acima de 3x é pico; perto de 1x é volume normal.`,
    RK.vol ? V.map(x => rkItem(x.s, `<b class="${x.r >= 3 ? 'neg' : x.r >= 1.5 ? '' : 'pos'}">${br(x.r.toFixed(1))}x</b>`, `${usd(x.v)} hoje · média ${usd(x[base])}/dia · ${x.r >= 3 ? 'pico' : x.r >= 1.5 ? 'subindo' : 'estável'}`, x.chg > 0 ? 'pos' : x.chg < 0 ? 'neg' : '')).join('')
      : `<li class="dim">${RK.volErr || 'Buscando os volumes diários na Binance…'}</li>`);
  $('rk').innerHTML = html;
}
$('rkPer').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; RK.per = b.dataset.per; try { localStorage.setItem('rk-per', RK.per); } catch (x) {} drawRank(); });
rkControls();
$('rkGo').addEventListener('click', () => loadRank(true));
$('rk').addEventListener('click', e => { const b = e.target.closest('button[data-sym]'); if (!b) return; setTab('resumo'); setSym(b.dataset.sym); scrollTo({top:0, behavior:'smooth'}); });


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
function wyckoff(k, N) {
  if (k.length < 30) return {err:'Poucos candles neste tempo gráfico para montar a faixa. Tente um tempo menor.'};
  N = Math.max(20, Math.min(N, k.length - 1));
  const W = k.slice(-N), base = W.slice(0, -3);
  const S = quant(base.map(x => x.low), 0.1), R = quant(base.map(x => x.high), 0.9), H = R - S;
  if (!(H > 0)) return {err:'Não achei uma faixa nesse trecho.'};
  const medV = quant(W.map(x => x.vol || 0), 0.5) || 0;
  const firstPart = W.slice(0, Math.max(5, Math.floor(W.length*0.6)));
  const heavy = firstPart.filter(x => (x.vol || 0) >= 1.5*medV);
  const sc = (heavy.length ? heavy : firstPart).reduce((a, x) => x.low < a.low ? x : a);
  const after = t => W.filter(x => x.time > t);
  const springs = after(sc.time).filter(x => x.low < S && x.close > S);
  const spring = springs.length ? springs[springs.length - 1] : null;
  const test = spring ? after(spring.time).find(x => x.low <= S + 0.25*H && x.low > (spring.low) && (x.vol || 0) < medV) : null;
  const sos = after((spring || sc).time).find(x => x.close > R && (x.vol || 0) >= 1.5*medV) || null;
  const last = k[k.length - 1], price = last.close;
  const inv = springs.length ? Math.min(...springs.map(x => x.low)) : Math.min(...W.map(x => x.low));
  const T1 = R + H;
  let phase, broken = false;
  if (price < inv) { broken = true; phase = 'Cenário caiu: o preço fechou abaixo do fundo que sustentava a acumulação.'; }
  else if (sos && price > R + 0.5*H) phase = 'Fase E: o preço já saiu da faixa e está em tendência de alta.';
  else if (sos) phase = 'Fase D: houve rompimento da resistência com volume. Falta a volta para testar a resistência (LPS) e seguir.';
  else if (spring && test) phase = 'Fase C para D: houve spring e teste com volume baixo. Falta o rompimento da resistência com volume.';
  else if (spring) phase = 'Fase C: houve spring. Falta um teste com volume baixo e depois o rompimento.';
  else phase = 'Fase B: o preço está construindo a faixa. Ainda não houve spring nem rompimento.';
  return {N, S, R, H, medV, sc, spring, test, sos, inv, T1, price, last, phase, broken};
}
/* zonas de entrada: C (agressiva, no spring/teste) e D (mais segura, na volta para testar a resistência rompida) */
function wykEntryZones(W) {
  const stopC = W.inv*0.99;
  let cLo = Math.max(W.S - 0.05*W.H, W.inv*1.005), cHi = W.S + 0.15*W.H;
  if (cLo >= cHi) cLo = W.S - 0.02*W.H;
  const dLo = W.R - 0.12*W.H, dHi = W.R + 0.03*W.H, stopD = W.S + 0.5*W.H;
  const rr = (lo, hi, stop) => { const e = (lo + hi)/2, risk = e - stop, rew = W.T1 - e; return {e, risk, rew, ratio:risk > 0 ? rew/risk : null}; };
  const inZone = (lo, hi) => W.price >= lo && W.price <= hi;
  return {
    c:{lo:cLo, hi:cHi, stop:stopC, ...rr(cLo, cHi, stopC), show:!W.sos && (W.spring || W.price < W.R), solid:!!W.spring, now:inZone(cLo, cHi)},
    d:{lo:dLo, hi:dHi, stop:stopD, ...rr(dLo, dHi, stopD), show:true, solid:!!W.sos, now:!!W.sos && inZone(dLo, dHi)}
  };
}
function zonesHTML(W, Z) {
  const r = z => z.ratio != null ? br(z.ratio.toFixed(1)) + ' para 1' : '—';
  const row = (name, z, when) => `<li><b>${name}:</b> ${px(z.lo)} a ${px(z.hi)} · stop abaixo de ${px(z.stop)} (${pct(chgOf(z.stop, z.e), 1)} da entrada média) · risco/retorno até o alvo ${r(z)}. ${when}${z.now ? ' <b class="pos">O preço está dentro desta zona agora.</b>' : ''}</li>`;
  const items = [];
  if (Z.c.show) items.push(row('Entrada agressiva (fase C, no spring e no teste)', Z.c, W.spring ? 'Já houve spring: a entrada vale no teste com volume baixo dentro da faixa verde.' : 'Ainda sem spring: a faixa verde clara mostra onde ele deveria acontecer.'));
  items.push(row('Entrada mais segura (fase D, volta para testar a resistência)', Z.d, W.sos ? 'Já houve rompimento com volume: a entrada vale na volta do preço até a faixa verde, se o volume cair na volta.' : 'Zona prevista, em verde tracejado: só vale depois de um rompimento da resistência com volume.'));
  return `<h3 style="margin-top:10px">Zonas de entrada</h3><ul>${items.join('')}</ul>`;
}
function wykClear() {
  if (!cs) return;
  wykLines.forEach(l => { try { cs.removePriceLine(l); } catch (e) {} }); wykLines = [];
  try { cs.setMarkers([]); } catch (e) {}
  if (wykPath) { try { chart.removeSeries(wykPath); } catch (e) {} wykPath = null; }
  wykZones.forEach(z => { try { chart.removeSeries(z); } catch (e) {} }); wykZones = [];
}
function drawWyckoff() {
  if (!chart) return;
  wykClear();
  $('wyk').hidden = !st.wyk; $('wykNBox').hidden = !st.wyk; $('wykBtn').classList.toggle('on', !!st.wyk);
  if (!st.wyk) return;
  const W = wyckoff(D.candles, st.wykN || 60);
  if (W.err) { $('wyk').innerHTML = `<h3>Simulação Wyckoff</h3><div class="dim">${esc(W.err)}</div>`; return; }
  const tt = x => x.time + tz, line = (price, color, title, style = 2) => wykLines.push(cs.createPriceLine({price, color, lineWidth:1, lineStyle:style, axisLabelVisible:true, title}));
  line(W.R, '#58a6ff', 'Resistência'); line(W.S, '#58a6ff', 'Suporte'); line(W.inv, '#ef5350', 'Invalidação', 1);
  if (!W.broken) line(W.T1, '#2ea043', 'Alvo');
  const mk = [{x:W.sc, pos:'belowBar', c:'#ef5350', s:'arrowUp', t:'SC'}];
  if (W.spring) mk.push({x:W.spring, pos:'belowBar', c:'#f0b90b', s:'arrowUp', t:'Spring'});
  if (W.test) mk.push({x:W.test, pos:'belowBar', c:'#d2a8ff', s:'circle', t:'Teste'});
  if (W.sos) mk.push({x:W.sos, pos:'aboveBar', c:'#2ea043', s:'arrowDown', t:'Rompimento'});
  mk.push({x:D.candles[D.candles.length - W.N], pos:'aboveBar', c:'#8b949e', s:'square', t:'Início da faixa'});
  cs.setMarkers(mk.sort((a, z) => a.x.time - z.x.time).map(m => ({time:tt(m.x), position:m.pos, color:m.c, shape:m.s, text:m.t})));
  if (!W.broken) {
    const step = TFSEC[st.tf] || 86400, n = Math.max(3, Math.round(W.N*0.12));
    const pts = [[0, W.price]];
    if (!W.sos && !W.spring) pts.push([n, W.S + 0.05*W.H]);
    if (!W.sos && W.spring && !W.test) pts.push([n, W.S + 0.3*W.H]);
    if (!W.sos) pts.push([pts.length*n, W.R + 0.05*W.H]);
    pts.push([pts.length*n, W.R - 0.1*W.H]);
    pts.push([pts.length*n + 2*n, W.T1]);
    wykPath = chart.addLineSeries({color:'#f0b90b', lineWidth:2, lineStyle:2, priceLineVisible:false, lastValueVisible:false, crosshairMarkerVisible:false});
    wykPath.setData(pts.map(([i, v]) => ({time:tt(W.last) + i*step, value:v})));
    W.endT = tt(W.last) + pts[pts.length - 1][0]*step;
  }
  const Z = wykEntryZones(W);
  if (!W.broken) {
    const band = (lo, hi, from, to, solid) => {
      const z = chart.addBaselineSeries({baseValue:{type:'price', price:lo}, topLineColor:solid ? 'rgba(46,160,67,.9)' : 'rgba(46,160,67,.6)', topFillColor1:solid ? 'rgba(46,160,67,.28)' : 'rgba(46,160,67,.12)',
        topFillColor2:solid ? 'rgba(46,160,67,.28)' : 'rgba(46,160,67,.12)', bottomLineColor:'rgba(0,0,0,0)', bottomFillColor1:'rgba(0,0,0,0)', bottomFillColor2:'rgba(0,0,0,0)',
        lineWidth:1, lineStyle:solid ? 0 : 2, priceLineVisible:false, lastValueVisible:false, crosshairMarkerVisible:false});
      const step = TFSEC[st.tf] || 86400, lastT = tt(W.last), pts = D.candles.map(tt).filter(t => t >= from).map(t => ({time:t, value:hi}));
      for (let t = lastT + step; t <= to; t += step) pts.push({time:t, value:hi});
      if (pts.length < 2) pts.push({time:lastT + step, value:hi});
      z.setData(pts); wykZones.push(z);
    };
    const end = W.endT || tt(W.last) + 10*(TFSEC[st.tf] || 86400);
    if (Z.c.show) band(Z.c.lo, Z.c.hi, tt(W.spring || D.candles[D.candles.length - Math.min(W.N, 20)]), end, Z.c.solid);
    if (Z.d.show) band(Z.d.lo, Z.d.hi, tt(W.sos || W.last), end, Z.d.solid);
  }
  const pc = v => pct(chgOf(v, W.price), 1);
  const ev = [`Clímax de venda (SC) em ${fmtWhen(W.sc.time)}, fundo ${px(W.sc.low)}`];
  ev.push(W.spring ? `Spring em ${fmtWhen(W.spring.time)}: pavio até ${px(W.spring.low)} e fechamento de volta dentro da faixa` : 'Spring: ainda não houve');
  ev.push(W.test ? `Teste com volume baixo em ${fmtWhen(W.test.time)}` : 'Teste com volume baixo: ainda não houve');
  ev.push(W.sos ? `Rompimento com volume em ${fmtWhen(W.sos.time)}` : 'Rompimento da resistência com volume: ainda não houve');
  $('wyk').innerHTML = `<h3>Simulação Wyckoff · ${esc(st.sym)} · ${st.tf}</h3>` +
    `<div class="${W.broken ? 'err' : ''}"><b>${esc(W.phase)}</b></div>` +
    `<div class="kpis">${kpi('Suporte', px(W.S), pc(W.S))}${kpi('Resistência', px(W.R), pc(W.R))}${kpi('Altura da faixa', br((W.H/W.S*100).toFixed(1)) + '%')}` +
    `${W.broken ? '' : kpi('Alvo do cenário', px(W.T1), pc(W.T1) + ' do preço atual', 'pos')}${kpi('Invalidação', px(W.inv), 'fechar abaixo · ' + pc(W.inv), 'neg')}</div>` +
    `<ul>${ev.map(e => `<li>${e}</li>`).join('')}</ul>` + (W.broken ? '' : zonesHTML(W, Z)) +
    `<div class="note">Faixa dos últimos ${W.N} candles. Linha amarela tracejada: o caminho se o Wyckoff se confirmar (teste, rompimento, volta para testar a resistência e alvo). Faixas verdes: zonas de entrada; cheia quando a fase já aconteceu, clara e tracejada quando ainda é prevista. É um cenário, não uma previsão: a faixa automática pode pegar o trecho errado, o tempo da linha é só ilustrativo e o alvo pela altura da faixa é a regra clássica, mas o mercado pode parar antes ou ir além. Ajuste o número de candles para encaixar a faixa que você enxerga.</div>`;
}
$('wykBtn').addEventListener('click', () => { st.wyk = !st.wyk; save(); drawWyckoff(); if (st.wyk) chart.timeScale().fitContent(); });
$('wykN').addEventListener('change', () => { const v = Math.round(num($('wykN').value) || 60); st.wykN = Math.max(20, Math.min(400, v)); $('wykN').value = st.wykN; save(); drawWyckoff(); });
$('wykN').value = st.wykN || 60;

function loadAll(keep) { loadCandles(keep); loadRows(); loadExtras(); loadFundHist(); }

/* ---------- início ---------- */
const h0 = location.hash.slice(1); if (TABS.includes(h0)) st.tab = h0;
controls(); loadNotes();
$('status').textContent = 'Carregando…';
try { initCharts(); } catch (e) { $('chart').textContent = 'O gráfico não abriu neste navegador: ' + e.message; chart = null; }
render(); loadAll();
if (st.tab === 'social' || st.tab === 'resumo') loadSocial();
if (st.tab === 'social') loadRank();
if (st.tab === 'favs') { drawFavs(); loadPicker(); loadFavSummary(); }
favBtn();
if (st.tab === 'funding') loadRadar();
setInterval(() => { document.querySelectorAll('td[data-next]').forEach(td => { td.textContent = countdown(num(td.dataset.next)); }); }, 1000);
setInterval(() => { if (!document.hidden) { loadCandles(true); loadRows(); } }, 30000);
setInterval(() => { if (!document.hidden) { loadExtras(); if (st.tab === 'funding') loadRadar(); if (st.tab === 'social') loadRank(); } }, 60000);
}
