import { useEffect, useMemo, useState } from 'react';
import { detect } from './rules.js';

const TEAMS = ['AICU', 'Automatoes', 'Digilog', 'IUACAAS', 'TheAutomators', 'Reference'];

const SLIDER_START = '2019-12-20';
const SLIDER_END = '2020-05-29';

const BASE = import.meta.env.BASE_URL;

function daysBetween(a, b) {
  const ms = new Date(b) - new Date(a);
  return Math.round(ms / 86400000);
}

function addDays(a, n) {
  const d = new Date(a);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function fmtDate(iso) {
  const d = new Date(iso);
  return d.toLocaleDateString(undefined, {
    weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
  });
}

function loadVotes() {
  try { return JSON.parse(localStorage.getItem('mb-votes') || '{}'); }
  catch { return {}; }
}
function saveVotes(v) { localStorage.setItem('mb-votes', JSON.stringify(v)); }

// Pick the single most-eventful day for a team: highest card count,
// breaking ties by total severity. Skipped the first few days (teams took
// over on 20 Dec) and the very last day (29 May cap).
function findBusiestDay(days) {
  let best = { idx: 0, count: 0, sev: 0 };
  for (let i = 0; i < days.length; i++) {
    const d = days[i].date;
    if (d < '2019-12-23' || d > '2020-05-29') continue;
    const cards = detect(days, i);
    const count = cards.length;
    const sev = cards.reduce((a, c) => a + (Number.isFinite(c.severity) ? c.severity : 0), 0);
    if (count > best.count || (count === best.count && sev > best.sev)) {
      best = { idx: i, count, sev };
    }
  }
  return best.idx;
}

function MiniChart({ chart }) {
  const vals = chart.series.map((p) => p.value).filter((v) => v != null && Number.isFinite(v));
  if (vals.length < 2) return <div className="chart-empty">Not enough data to chart</div>;
  const min = Math.min(...vals), max = Math.max(...vals);
  const pad = (max - min) * 0.1 || 1;
  const yMin = min - pad, yMax = max + pad;
  const W = 320, H = 80, PAD_L = 28, PAD_R = 8, PAD_T = 6, PAD_B = 18;
  const innerW = W - PAD_L - PAD_R, innerH = H - PAD_T - PAD_B;
  const n = chart.series.length;
  const x = (i) => PAD_L + (n === 1 ? innerW / 2 : (i * innerW) / (n - 1));
  const y = (v) => PAD_T + innerH - ((v - yMin) / (yMax - yMin)) * innerH;

  if (chart.kind === 'bar') {
    const barW = innerW / n * 0.6;
    return (
      <svg viewBox={`0 0 ${W} ${H}`} className="chart">
        <text x={2} y={14} className="axis">{chart.label}</text>
        {chart.series.map((p, i) => (
          p.value == null ? null : (
            <rect key={i} x={x(i) - barW/2} y={y(p.value)} width={barW} height={PAD_T + innerH - y(p.value)} className="bar" />
          )
        ))}
        <text x={PAD_L} y={H - 4} className="axis">{chart.series[0]?.date.slice(5)}</text>
        <text x={W - PAD_R} y={H - 4} textAnchor="end" className="axis">{chart.series[n-1]?.date.slice(5)}</text>
      </svg>
    );
  }
  const pts = chart.series
    .map((p, i) => (p.value == null ? null : `${x(i)},${y(p.value)}`))
    .filter(Boolean)
    .join(' ');
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="chart">
      <text x={2} y={14} className="axis">{chart.label}</text>
      <polyline points={pts} fill="none" className="line" />
      {chart.series.map((p, i) => (
        p.value == null ? null : <circle key={i} cx={x(i)} cy={y(p.value)} r="2" className="dot" />
      ))}
      <text x={PAD_L} y={H - 4} className="axis">{chart.series[0]?.date.slice(5)}</text>
      <text x={W - PAD_R} y={H - 4} textAnchor="end" className="axis">{chart.series[n-1]?.date.slice(5)}</text>
    </svg>
  );
}

function Card({ card, vote, onVote, onApprove }) {
  const [showWhy, setShowWhy] = useState(false);
  const voted = vote?.action;
  return (
    <article className={`card ${card.missing ? 'card-missing' : ''}`}>
      <h3 className="card-title">{card.title}</h3>
      {!card.missing && card.numbers.length > 0 && (
        <dl className="numbers">
          {card.numbers.map((n, i) => (
            <div className="num" key={i}>
              <dt>{n.label}</dt>
              <dd>{n.value}<span className="unit">{n.unit && ' ' + n.unit}</span></dd>
            </div>
          ))}
        </dl>
      )}
      {card.chart && <MiniChart chart={card.chart} />}
      <p className="why">{card.why}</p>
      {card.suggestion && !card.missing && (
        <div className="suggestion">
          <div className="sugg-tag">Demo action — not agronomic advice</div>
          <div className="sugg-label">{card.suggestion.label}</div>
          <button
            className={`approve ${vote?.approved ? 'approved' : ''}`}
            onClick={onApprove}
            disabled={vote?.approved}
          >
            {vote?.approved
              ? `Recorded: ${card.suggestion.recordedLabel ?? 'noted'}`
              : 'Approve'}
          </button>
        </div>
      )}
      <button className="link" onClick={() => setShowWhy((s) => !s)}>
        {showWhy ? 'Hide why' : 'Why?'}
      </button>
      {showWhy && (
        <div className="why-detail">
          <div><strong>Rule fired:</strong> {card.rule ?? '(no rule — data missing)'}</div>
          {card.numbers.length > 0 && (
            <div>
              <strong>Numbers behind it:</strong>
              <ul>{card.numbers.map((n, i) => <li key={i}>{n.label}: {n.value}{n.unit ? ' ' + n.unit : ''}</li>)}</ul>
            </div>
          )}
        </div>
      )}
      <div className="actions">
        <button className={voted === 'act' ? 'act voted' : 'act'} onClick={() => onVote('act')}>Act</button>
        <button className={voted === 'dismiss' ? 'dismiss voted' : 'dismiss'} onClick={() => onVote('dismiss')}>Dismiss</button>
        <button className={voted === 'not_useful' ? 'nu voted' : 'nu'} onClick={() => onVote('not_useful')}>Not useful</button>
      </div>
    </article>
  );
}

export default function App() {
  const [team, setTeam] = useState('Digilog');
  const [dayOffset, setDayOffset] = useState(daysBetween(SLIDER_START, '2020-04-17')); // start on Digilog's EC day
  const [agg, setAgg] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [votes, setVotes] = useState(loadVotes);

  const date = addDays(SLIDER_START, dayOffset);
  const dayCount = daysBetween(SLIDER_START, SLIDER_END) + 1;

  useEffect(() => {
    let cancelled = false;
    setLoading(true); setError(null);
    fetch(`${BASE}aggregates/${team}.json`)
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then((j) => {
        if (cancelled) return;
        setAgg(j);
        // Jump the slider to this team's busiest day so visitors always
        // land on something real instead of "nothing needs you today".
        const d = j.days[findBusiestDay(j.days)]?.date;
        if (d) setDayOffset(daysBetween(SLIDER_START, d));
        setLoading(false);
      })
      .catch((e) => { if (!cancelled) { setError(e.message); setLoading(false); } });
    return () => { cancelled = true; };
  }, [team]);

  const cards = useMemo(() => {
    if (!agg) return [];
    const i = agg.days.findIndex((d) => d.date === date);
    if (i < 0) return [];
    return detect(agg.days, i);
  }, [agg, date]);

  const stats = useMemo(() => {
    const vals = Object.values(votes);
    const voted = vals.filter((v) => v.action);
    const useful = voted.filter((v) => v.action === 'act').length;
    return { total: voted.length, useful };
  }, [votes]);

  function cardKey(c) { return `${team}|${date}|${c.id}`; }

  function vote(card, action) {
    const k = cardKey(card);
    const next = { ...votes, [k]: { ...(votes[k] || {}), action } };
    setVotes(next); saveVotes(next);
  }
  function approve(card) {
    const k = cardKey(card);
    const next = { ...votes, [k]: { ...(votes[k] || {}), approved: true } };
    setVotes(next); saveVotes(next);
  }

  return (
    <main className="app">
      <aside className="sidebar">
        <header>
          <h1>Morning Brief</h1>
          <div className="useful-rate" title="Act / total votes">
            {stats.total === 0 ? '—' : `${Math.round((stats.useful / stats.total) * 100)}%`} useful
            <div className="small">({stats.useful}/{stats.total})</div>
          </div>
        </header>

        <div className="picker">
          {TEAMS.map((t) => (
            <button
              key={t}
              className={`team ${t === team ? 'active' : ''}`}
              onClick={() => setTeam(t)}
            >{t}</button>
          ))}
        </div>

        <div className="slider-row">
          <div className="date-label">{fmtDate(date)}</div>
          <input
            type="range"
            min={0}
            max={dayCount - 1}
            value={dayOffset}
            onChange={(e) => setDayOffset(Number(e.target.value))}
          />
          <div className="range-ends">
            <span>{fmtDate(SLIDER_START).split(',')[1]?.trim()}</span>
            <span>{fmtDate(SLIDER_END).split(',')[1]?.trim()}</span>
          </div>
        </div>
      </aside>

      <section className="cards">
        {loading && <div className="status">Loading {team}…</div>}
        {error && <div className="status error">Could not load data: {error}</div>}
        {!loading && !error && cards.length === 0 && (
          <div className="quiet">Nothing needs you today.</div>
        )}
        {!loading && !error && cards.map((c) => (
          <Card
            key={c.id}
            card={c}
            vote={votes[cardKey(c)]}
            onVote={(a) => vote(c, a)}
            onApprove={() => approve(c)}
          />
        ))}
      </section>
    </main>
  );
}
