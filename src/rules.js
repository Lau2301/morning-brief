// Rule-based detector. One config object + a few small pure functions.
// Each rule inspects today vs the previous N days and returns a card or null.

export const THRESHOLDS = {
  ecDrainRise: 1.0,              // today's filtered drain EC vs mean of previous 3 days
  nightTempAboveVentSp: 0.5,     // °C above the ventilation setpoint, for 2 nights in a row
  slabWCDropOver3Days: 3.0,      // % points drop, cumulative, over 3 days
  harvestRateDropVsPrev: 0.2,    // fractional drop in kg/m²/day vs previous interval
};

function last(arr, n) {
  return arr.slice(Math.max(0, arr.length - n));
}

function mean(nums) {
  const v = nums.filter((x) => x != null && Number.isFinite(x));
  return v.length === 0 ? null : v.reduce((a, b) => a + b, 0) / v.length;
}

// Return the last N days ending at (but NOT including) `today`.
function priorWindow(days, todayIdx, n) {
  return days.slice(Math.max(0, todayIdx - n), todayIdx);
}

// Rule 1: drain EC rose > threshold vs mean of previous 3 days.
function ruleDrainEcRise(days, todayIdx, cfg) {
  const today = days[todayIdx];
  const prior = priorWindow(days, todayIdx, 3);
  if (today.EC_drain == null) {
    return {
      id: 'ec_missing',
      title: 'Drain EC not available today',
      why: 'No drain EC readings qualified for the filter (water flowing, value below 20) on this day.',
      numbers: [],
      missing: true,
      severity: 0,
    };
  }
  const base = mean(prior.map((d) => d.EC_drain));
  if (base == null) return null;
  const delta = today.EC_drain - base;
  if (delta <= cfg.ecDrainRise) return null;
  const series = days
    .slice(Math.max(0, todayIdx - 6), todayIdx + 1)
    .map((d) => ({ date: d.date, value: d.EC_drain }));
  return {
    id: 'ec_rise',
    title: `Drain EC up ${delta.toFixed(1)} vs last 3 days`,
    why: 'A steady climb in drain EC means salts are building up in the slab. If it keeps rising, roots will struggle to take up water.',
    numbers: [
      { label: 'Today', value: today.EC_drain.toFixed(2), unit: 'dS/m' },
      { label: '3-day mean', value: base.toFixed(2), unit: 'dS/m' },
      { label: 'Change', value: `+${delta.toFixed(2)}`, unit: 'dS/m' },
    ],
    chart: { kind: 'line', series, unit: 'dS/m', label: 'Drain EC' },
    severity: delta,
    rule: `today - mean(prev 3 days) > ${cfg.ecDrainRise}`,
    suggestion: {
      label: 'Check feed EC and drain % for this compartment, then decide whether to irrigate more.',
      recordedLabel: 'check planned',
    },
  };
}

// Rule 2: night Tair above the *ventilation* setpoint for 2 nights in a row.
// (The heating setpoint is a minimum — exceeding it is normal. The ventilation
// setpoint is the ceiling the vents try to hold; exceeding it means the house
// couldn't shed heat.)
function ruleWarmerThanPlanned(days, todayIdx, cfg) {
  const today = days[todayIdx];
  const prev = days[todayIdx - 1];
  if (!prev) return null;
  if (today.Tair_night == null || today.t_vent_sp_night == null) return null;
  if (prev.Tair_night == null || prev.t_vent_sp_night == null) return null;
  const d1 = today.Tair_night - today.t_vent_sp_night;
  const d0 = prev.Tair_night - prev.t_vent_sp_night;
  if (d1 <= cfg.nightTempAboveVentSp || d0 <= cfg.nightTempAboveVentSp) return null;
  const series = days
    .slice(Math.max(0, todayIdx - 6), todayIdx + 1)
    .map((d) => ({ date: d.date, value: d.Tair_night }));
  return {
    id: 'warmer_than_planned',
    title: `Night was warmer than planned, 2 nights in a row`,
    why: 'Night Tair sat above the ventilation setpoint — the ceiling the vents try to hold — on last night and the one before. Not necessarily a fault; may just mean the house held heat.',
    numbers: [
      { label: 'Last night Tair', value: today.Tair_night.toFixed(1), unit: '°C' },
      { label: 'Vent setpoint', value: today.t_vent_sp_night.toFixed(1), unit: '°C' },
      { label: 'Over', value: `+${d1.toFixed(1)}`, unit: '°C' },
    ],
    chart: { kind: 'line', series, unit: '°C', label: 'Night Tair' },
    severity: d1,
    rule: `(night Tair - vent setpoint) > ${cfg.nightTempAboveVentSp} on last two nights`,
  };
}

// Rule 3: slab water content dropped by > threshold over 3 days.
function ruleSlabDrying(days, todayIdx, cfg) {
  const today = days[todayIdx];
  const three = days[todayIdx - 3];
  if (!three) return null;
  if (today.WC_slab == null) {
    if (today.date > '2020-05-26') {
      return {
        id: 'slab_missing',
        title: 'Slab readings missing after 26 May',
        why: 'GrodanSens data ends on 26 May 2020 in the source dataset. We cannot evaluate slab water content today.',
        numbers: [],
        missing: true,
        severity: 0,
      };
    }
    return null;
  }
  if (three.WC_slab == null) return null;
  const drop = three.WC_slab - today.WC_slab;
  if (drop < cfg.slabWCDropOver3Days) return null;
  const series = days
    .slice(Math.max(0, todayIdx - 6), todayIdx + 1)
    .map((d) => ({ date: d.date, value: d.WC_slab }));
  return {
    id: 'slab_drying',
    title: `Slab water content dropped ${drop.toFixed(1)} pts in 3 days`,
    why: 'A persistent drop in slab water content means the plant is pulling water out faster than you are putting it back in.',
    numbers: [
      { label: 'Today', value: today.WC_slab.toFixed(1), unit: '%' },
      { label: '3 days ago', value: three.WC_slab.toFixed(1), unit: '%' },
      { label: 'Drop', value: `-${drop.toFixed(1)}`, unit: 'pts' },
    ],
    chart: { kind: 'line', series, unit: '%', label: 'Slab WC' },
    severity: drop,
    rule: `WC_slab(today - 3d) - WC_slab(today) > ${cfg.slabWCDropOver3Days}`,
    suggestion: {
      label: 'Review irrigation schedule for this compartment and decide whether to add a turn.',
      recordedLabel: 'review planned',
    },
  };
}

// Days between two YYYY-MM-DD strings. Positive if b is after a.
function daysBetween(a, b) {
  return Math.round((new Date(b) - new Date(a)) / 86400000);
}

// Rule 4: kg/m²/day on today's harvest lower than the previous harvest's rate.
// Harvests come every 3-5 days; comparing per-harvest totals confuses "smaller
// pick" with "shorter gap", so we normalise to kg/m² per day since the previous
// harvest and compare that against the previous interval's rate.
function ruleHarvestRateDrop(days, todayIdx, cfg) {
  const today = days[todayIdx];
  if (today.ProdA == null) return null;
  // Find previous harvest and the one before it.
  let prevIdx = -1, prevPrevIdx = -1;
  for (let i = todayIdx - 1; i >= 0; i--) {
    if (days[i].ProdA == null) continue;
    if (prevIdx < 0) prevIdx = i;
    else { prevPrevIdx = i; break; }
  }
  if (prevIdx < 0 || prevPrevIdx < 0) return null;
  const prev = days[prevIdx];
  const prevPrev = days[prevPrevIdx];
  const gapToday = daysBetween(prev.date, today.date);
  const gapPrev = daysBetween(prevPrev.date, prev.date);
  if (gapToday <= 0 || gapPrev <= 0) return null;
  const rateToday = today.ProdA / gapToday;
  const ratePrev = prev.ProdA / gapPrev;
  if (ratePrev === 0) return null;
  const drop = (ratePrev - rateToday) / ratePrev;
  if (drop < cfg.harvestRateDropVsPrev) return null;
  // Chart the per-day rate for the last few harvests.
  const picks = days
    .slice(0, todayIdx + 1)
    .map((d, i) => ({ i, d }))
    .filter((x) => x.d.ProdA != null);
  const series = picks
    .slice(-6)
    .map((x, k, arr) => {
      const prevPick = k > 0 ? arr[k - 1].d
        : (picks.indexOf(x) > 0 ? picks[picks.indexOf(x) - 1].d : null);
      const gap = prevPick ? daysBetween(prevPick.date, x.d.date) : null;
      return { date: x.d.date, value: gap && gap > 0 ? x.d.ProdA / gap : null };
    });
  return {
    id: 'harvest_rate_drop',
    title: `Class-A pick rate down ${(drop * 100).toFixed(0)}% vs last interval`,
    why: `Kg/m² per day between the last two harvests fell from ${ratePrev.toFixed(2)} to ${rateToday.toFixed(2)}. Pick-to-pick variation is normal; worth watching whether the next pick recovers.`,
    numbers: [
      { label: 'Today', value: rateToday.toFixed(2), unit: 'kg/m²/d' },
      { label: 'Prev interval', value: ratePrev.toFixed(2), unit: 'kg/m²/d' },
      { label: 'Change', value: `-${(drop * 100).toFixed(0)}`, unit: '%' },
    ],
    chart: { kind: 'bar', series, unit: 'kg/m²/d', label: 'Pick rate' },
    severity: drop * 10,
    rule: `(prev rate - today rate) / prev rate > ${cfg.harvestRateDropVsPrev}, where rate = ProdA / days since previous harvest`,
  };
}

export function detect(days, todayIdx, cfg = THRESHOLDS) {
  const candidates = [
    ruleDrainEcRise(days, todayIdx, cfg),
    ruleWarmerThanPlanned(days, todayIdx, cfg),
    ruleSlabDrying(days, todayIdx, cfg),
    ruleHarvestRateDrop(days, todayIdx, cfg),
  ].filter(Boolean);
  // Biggest deviation first, cap at 3.
  candidates.sort((a, b) => (b.severity ?? 0) - (a.severity ?? 0));
  return candidates.slice(0, 3);
}
