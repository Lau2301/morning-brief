// Reads the 6 team CSVs and writes one JSON per team into public/aggregates/.
// Per day: climate means (full day + night), drain EC (filtered: water flowing + <20),
// slab WC/EC (blank after 26 May), irrigation/drain/heat totals, harvest rows,
// and the most recent weekly crop params carried forward.

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const DATA = join(ROOT, 'data');
const OUT = join(ROOT, 'public', 'aggregates');

const TEAMS = ['AICU', 'Automatoes', 'Digilog', 'IUACAAS', 'TheAutomators', 'Reference'];

const EXCEL_EPOCH_MS = Date.UTC(1899, 11, 30);
function excelToDate(serial) {
  return new Date(EXCEL_EPOCH_MS + Math.round(parseFloat(serial) * 86400000));
}
function ymd(serial) {
  return excelToDate(serial).toISOString().slice(0, 10);
}

function parseCSV(path) {
  const txt = readFileSync(path, 'utf8');
  const lines = txt.split(/\r?\n/).filter((l) => l.length > 0);
  const headers = lines[0].split(',').map((h) => h.trim());
  const rows = lines.slice(1).map((line) => line.split(','));
  return { headers, rows };
}

function num(v) {
  if (v === undefined) return NaN;
  const t = v.trim();
  if (t === '' || t === 'NaN' || t === 'NAN' || t === 'nan') return NaN;
  const n = parseFloat(t);
  return Number.isFinite(n) ? n : NaN;
}

function mean(arr) {
  const v = arr.filter((x) => Number.isFinite(x));
  return v.length === 0 ? null : v.reduce((a, b) => a + b, 0) / v.length;
}

function round(x, d = 2) {
  if (x == null || !Number.isFinite(x)) return null;
  return Number(x.toFixed(d));
}

// "Night" = slots where Weather.csv Iglob == 0 (no solar radiation).
// Keyed by the raw time string so we don't have to worry about float equality.
function loadNightMask() {
  const w = parseCSV(join(DATA, 'Weather', 'Weather.csv'));
  const iT = w.headers.indexOf('%time');
  const iI = w.headers.indexOf('Iglob');
  const night = new Map();
  for (const row of w.rows) {
    const t = row[iT];
    const ig = num(row[iI]);
    if (Number.isFinite(ig)) night.set(t, ig === 0);
  }
  return night;
}
const NIGHT = loadNightMask();

function aggregateTeam(team) {
  const gc = parseCSV(join(DATA, team, 'GreenhouseClimate.csv'));
  const gs = parseCSV(join(DATA, team, 'GrodanSens.csv'));
  const res = parseCSV(join(DATA, team, 'Resources.csv'));
  const prod = parseCSV(join(DATA, team, 'Production.csv'));
  const crop = parseCSV(join(DATA, team, 'CropParameters.csv'));

  const col = (c, name) => c.headers.indexOf(name);
  const iG = {
    t: col(gc, '%time'),
    Tair: col(gc, 'Tair'),
    Rhair: col(gc, 'Rhair'),
    HumDef: col(gc, 'HumDef'),
    CO2air: col(gc, 'CO2air'),
    co2_sp: col(gc, 'co2_sp'),
    t_heat_sp: col(gc, 't_heat_sp'),
    t_heat_vip: col(gc, 't_heat_vip'),
    t_vent_sp: col(gc, 't_vent_sp'),
    EC_drain: col(gc, 'EC_drain_PC'),
    pH_drain: col(gc, 'pH_drain_PC'),
    Cum_irr: col(gc, 'Cum_irr'),
  };

  // "Water was flowing" filter for drain EC:
  // Cum_irr is cumulative litres/m² per day, resets at midnight.
  // Flag a sample as "flowing" if Cum_irr increased in the last 30 min (6 samples).
  const cumIrr = gc.rows.map((r) => num(r[iG.Cum_irr]));
  const WIN = 6;
  const flowing = new Array(gc.rows.length).fill(false);
  for (let i = 1; i < gc.rows.length; i++) {
    const start = Math.max(1, i - WIN + 1);
    for (let j = start; j <= i; j++) {
      const a = cumIrr[j - 1];
      const b = cumIrr[j];
      if (Number.isFinite(a) && Number.isFinite(b) && b > a) {
        flowing[i] = true;
        break;
      }
    }
  }

  const byDay = new Map();
  const getBucket = (d) => {
    if (!byDay.has(d))
      byDay.set(d, {
        Tair: [], Tair_night: [],
        Rhair: [], HumDef: [],
        CO2air: [], co2_sp: [],
        t_heat_sp_night: [], t_heat_vip: [], t_vent_sp_night: [],
        pH_drain: [], EC_drain_filtered: [], EC_drain_raw: [],
      });
    return byDay.get(d);
  };

  for (let i = 0; i < gc.rows.length; i++) {
    const row = gc.rows[i];
    const tStr = row[iG.t];
    const d = ymd(parseFloat(tStr));
    const b = getBucket(d);
    b.Tair.push(num(row[iG.Tair]));
    b.Rhair.push(num(row[iG.Rhair]));
    b.HumDef.push(num(row[iG.HumDef]));
    b.CO2air.push(num(row[iG.CO2air]));
    b.co2_sp.push(num(row[iG.co2_sp]));
    b.t_heat_vip.push(num(row[iG.t_heat_vip]));
    b.pH_drain.push(num(row[iG.pH_drain]));
    if (NIGHT.get(tStr) === true) {
      b.Tair_night.push(num(row[iG.Tair]));
      b.t_heat_sp_night.push(num(row[iG.t_heat_sp]));
      b.t_vent_sp_night.push(num(row[iG.t_vent_sp]));
    }
    const ec = num(row[iG.EC_drain]);
    if (Number.isFinite(ec)) {
      b.EC_drain_raw.push(ec);
      if (ec < 20 && flowing[i]) b.EC_drain_filtered.push(ec);
    }
  }

  // GrodanSens — slab WC and EC. Data is blank after 26 May per ReadMe.
  const iS = {
    t: col(gs, '%time'),
    WC1: col(gs, 'WC_slab1'),
    WC2: col(gs, 'WC_slab2'),
    EC1: col(gs, 'EC_slab1'),
    EC2: col(gs, 'EC_slab2'),
  };
  const slab = new Map();
  for (const row of gs.rows) {
    const d = ymd(parseFloat(row[iS.t]));
    if (!slab.has(d)) slab.set(d, { WC: [], EC: [] });
    const b = slab.get(d);
    const w1 = num(row[iS.WC1]), w2 = num(row[iS.WC2]);
    const e1 = num(row[iS.EC1]), e2 = num(row[iS.EC2]);
    if (Number.isFinite(w1)) b.WC.push(w1);
    if (Number.isFinite(w2)) b.WC.push(w2);
    if (Number.isFinite(e1)) b.EC.push(e1);
    if (Number.isFinite(e2)) b.EC.push(e2);
  }

  // Resources — daily Irr, Drain, Heat.
  const iR = {
    t: col(res, '%Time'),
    Irr: col(res, 'Irr'),
    Drain: col(res, 'Drain'),
    Heat: col(res, 'Heat_cons'),
  };
  const resDay = new Map();
  for (const row of res.rows) {
    const d = ymd(parseFloat(row[iR.t]));
    resDay.set(d, {
      Irr: num(row[iR.Irr]),
      Drain: num(row[iR.Drain]),
      Heat: num(row[iR.Heat]),
    });
  }

  // Production — only on harvest days.
  const iP = {
    t: col(prod, '%time'),
    A: col(prod, 'ProdA'),
    B: col(prod, 'ProdB'),
  };
  const prodDay = new Map();
  for (const row of prod.rows) {
    const d = ymd(parseFloat(row[iP.t]));
    prodDay.set(d, { ProdA: num(row[iP.A]), ProdB: num(row[iP.B]) });
  }

  // Crop params — weekly, carry forward to each day.
  const iC = {
    t: col(crop, '%Time'),
    stem_dens: col(crop, 'stem_dens'),
    cum_trusses: col(crop, 'Cum_trusses'),
  };
  const weekly = crop.rows
    .map((row) => ({
      date: ymd(parseFloat(row[iC.t])),
      stem_dens: num(row[iC.stem_dens]),
      cum_trusses: num(row[iC.cum_trusses]),
    }))
    .sort((a, b) => (a.date < b.date ? -1 : 1));

  function carryForward(d) {
    let found = null;
    for (const w of weekly) {
      if (w.date <= d) found = w;
      else break;
    }
    return found;
  }

  const dates = [...byDay.keys()].sort();
  const out = { team, days: [] };
  for (const d of dates) {
    const b = byDay.get(d);
    const s = slab.get(d) || { WC: [], EC: [] };
    const r = resDay.get(d) || {};
    const p = prodDay.get(d) || {};
    const c = carryForward(d) || {};
    out.days.push({
      date: d,
      Tair: round(mean(b.Tair)),
      Tair_night: round(mean(b.Tair_night)),
      t_heat_sp_night: round(mean(b.t_heat_sp_night)),
      t_vent_sp_night: round(mean(b.t_vent_sp_night)),
      t_heat_vip: round(mean(b.t_heat_vip)),
      Rhair: round(mean(b.Rhair), 1),
      HumDef: round(mean(b.HumDef), 1),
      CO2air: round(mean(b.CO2air), 0),
      co2_sp: round(mean(b.co2_sp), 0),
      EC_drain: round(mean(b.EC_drain_filtered)),
      EC_drain_n: b.EC_drain_filtered.length,
      EC_drain_raw: round(mean(b.EC_drain_raw)),
      pH_drain: round(mean(b.pH_drain)),
      WC_slab: s.WC.length ? round(mean(s.WC), 1) : null,
      EC_slab: s.EC.length ? round(mean(s.EC)) : null,
      Irr: r.Irr != null ? round(r.Irr) : null,
      Drain: r.Drain != null ? round(r.Drain) : null,
      Heat: r.Heat != null ? round(r.Heat, 1) : null,
      ProdA: p.ProdA != null && Number.isFinite(p.ProdA) ? round(p.ProdA) : null,
      ProdB: p.ProdB != null && Number.isFinite(p.ProdB) ? round(p.ProdB) : null,
      stem_dens: Number.isFinite(c.stem_dens) ? c.stem_dens : null,
      cum_trusses: Number.isFinite(c.cum_trusses) ? c.cum_trusses : null,
    });
  }
  return out;
}

mkdirSync(OUT, { recursive: true });
for (const team of TEAMS) {
  console.log(`[${team}] aggregating...`);
  const agg = aggregateTeam(team);
  const outPath = join(OUT, `${team}.json`);
  writeFileSync(outPath, JSON.stringify(agg));
  const first = agg.days[0]?.date;
  const last = agg.days[agg.days.length - 1]?.date;
  const kb = (JSON.stringify(agg).length / 1024).toFixed(0);
  console.log(`  ${agg.days.length} days (${first} → ${last}), ${kb} KB`);
}
console.log('done');
