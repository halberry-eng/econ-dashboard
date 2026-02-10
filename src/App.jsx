import { useState, useEffect, useCallback, useRef } from "react";
import {
  AreaChart, Area, BarChart, Bar,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  ReferenceLine, Cell,
} from "recharts";

// ═══════════════════════════════════════════════════════════════════════
//  CONFIG
// ═══════════════════════════════════════════════════════════════════════
const FRED_BASE = "https://api.stlouisfed.org/fred/series/observations";

// You can set VITE_FRED_API_KEY in a .env file to skip the manual input
const ENV_KEY = import.meta.env.VITE_FRED_API_KEY || "";

const SERIES = {
  ism:        { id: "NAPM",            label: "ISM Manufacturing PMI",     limit: 13, freq: "monthly" },
  payrolls:   { id: "PAYEMS",          label: "Nonfarm Payrolls",          limit: 14, freq: "monthly" },
  confidence: { id: "UMCSENT",         label: "Consumer Sentiment (UMich)",limit: 13, freq: "monthly" },
  housing:    { id: "EXHOSLUSM495S",   label: "Existing Home Sales",       limit: 13, freq: "monthly" },
  claims:     { id: "ICSA",            label: "Initial Jobless Claims",    limit: 55, freq: "weekly"  },
  treasury:   { id: "DGS10",           label: "10-Year Treasury Yield",    limit: 260, freq: "daily"  },
};

const REFRESH_MS = 5 * 60 * 1000; // 5 minutes

const C = {
  bg: "#060a11", card: "#0d1321", cardBorder: "#1a2340",
  accent: "#4e8cff", green: "#34d399", red: "#f87171",
  amber: "#fbbf24", purple: "#a78bfa", teal: "#2dd4bf",
  textPrimary: "#eef2ff", textSecondary: "#8b9ec6", textMuted: "#4e5f82",
  gridLine: "#141e36",
};

// ═══════════════════════════════════════════════════════════════════════
//  FALLBACK DATA (shown before API connects)
// ═══════════════════════════════════════════════════════════════════════
const FALLBACK = {
  ism: [
    { month: "Feb 25", value: 50.3 }, { month: "Mar 25", value: 49.0 },
    { month: "Apr 25", value: 48.7 }, { month: "May 25", value: 48.7 },
    { month: "Jun 25", value: 48.5 }, { month: "Jul 25", value: 49.1 },
    { month: "Aug 25", value: 49.1 }, { month: "Sep 25", value: 49.1 },
    { month: "Oct 25", value: 48.7 }, { month: "Nov 25", value: 48.2 },
    { month: "Dec 25", value: 47.9 }, { month: "Jan 26", value: 52.6 },
  ],
  payrolls: [
    { month: "Jan 25", value: 170 }, { month: "Feb 25", value: 117 },
    { month: "Mar 25", value: 117 }, { month: "Apr 25", value: 108 },
    { month: "May 25", value: 139 }, { month: "Jun 25", value: 100 },
    { month: "Jul 25", value: 89 },  { month: "Aug 25", value: 22 },
    { month: "Sep 25", value: -26 }, { month: "Oct 25", value: -173 },
    { month: "Nov 25", value: 56 },  { month: "Dec 25", value: 50 },
  ],
  confidence: [
    { month: "Feb 25", value: 64.7 }, { month: "Mar 25", value: 57.0 },
    { month: "Apr 25", value: 52.2 }, { month: "May 25", value: 53.1 },
    { month: "Jun 25", value: 68.8 }, { month: "Jul 25", value: 66.4 },
    { month: "Aug 25", value: 67.9 }, { month: "Sep 25", value: 70.1 },
    { month: "Oct 25", value: 73.0 }, { month: "Nov 25", value: 71.8 },
    { month: "Dec 25", value: 74.0 }, { month: "Jan 26", value: 71.1 },
  ],
  housing: [
    { month: "Jan 25", value: 4.08 }, { month: "Feb 25", value: 4.26 },
    { month: "Mar 25", value: 4.02 }, { month: "Apr 25", value: 4.00 },
    { month: "May 25", value: 3.96 }, { month: "Jun 25", value: 3.89 },
    { month: "Jul 25", value: 3.95 }, { month: "Aug 25", value: 3.86 },
    { month: "Sep 25", value: 4.05 }, { month: "Oct 25", value: 4.10 },
    { month: "Nov 25", value: 4.13 }, { month: "Dec 25", value: 4.35 },
  ],
  claims: [
    { week: "Nov 28", value: 225 }, { week: "Dec 5", value: 220 },
    { week: "Dec 12", value: 227 }, { week: "Dec 19", value: 222 },
    { week: "Dec 26", value: 218 }, { week: "Jan 2", value: 215 },
    { week: "Jan 9", value: 210 },  { week: "Jan 17", value: 200 },
    { week: "Jan 24", value: 209 }, { week: "Jan 31", value: 231 },
  ],
  treasury: [
    { day: "Dec 9", value: 4.20 },  { day: "Dec 16", value: 4.38 },
    { day: "Dec 23", value: 4.59 }, { day: "Dec 30", value: 4.53 },
    { day: "Jan 6", value: 4.61 },  { day: "Jan 13", value: 4.78 },
    { day: "Jan 17", value: 4.61 }, { day: "Jan 22", value: 4.58 },
    { day: "Jan 27", value: 4.51 }, { day: "Jan 29", value: 4.51 },
    { day: "Feb 3", value: 4.36 },  { day: "Feb 5", value: 4.32 },
    { day: "Feb 7", value: 4.21 },
  ],
};

// ═══════════════════════════════════════════════════════════════════════
//  DATA FETCHING & PROCESSING
// ═══════════════════════════════════════════════════════════════════════
const fmtMonth = (d) => new Date(d).toLocaleDateString("en-US", { month: "short", year: "2-digit" });
const fmtWeek  = (d) => new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric" });

async function fetchFRED(seriesId, apiKey, limit = 14) {
  const url = `${FRED_BASE}?series_id=${seriesId}&api_key=${apiKey}&file_type=json&sort_order=desc&limit=${limit}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`FRED ${seriesId}: HTTP ${res.status}`);
  const json = await res.json();
  if (json.error_message) throw new Error(`FRED: ${json.error_message}`);
  return json.observations || [];
}

const clean = (obs) => obs.filter((o) => o.value !== ".");

function processISM(obs) {
  return clean(obs).map((o) => ({ month: fmtMonth(o.date), value: parseFloat(o.value) })).reverse().slice(-12);
}
function processPayrolls(obs) {
  const sorted = clean(obs).map((o) => ({ date: o.date, total: parseFloat(o.value) })).reverse();
  return sorted.slice(1).map((s, i) => ({
    month: fmtMonth(s.date),
    value: Math.round(s.total - sorted[i].total),
  })).slice(-12);
}
function processConfidence(obs) {
  return clean(obs).map((o) => ({ month: fmtMonth(o.date), value: parseFloat(o.value) })).reverse().slice(-12);
}
function processHousing(obs) {
  return clean(obs).map((o) => ({
    month: fmtMonth(o.date),
    value: parseFloat((parseFloat(o.value) / 1e6).toFixed(2)),
  })).reverse().slice(-12);
}
function processClaims(obs) {
  return clean(obs).map((o) => ({
    week: fmtWeek(o.date),
    value: Math.round(parseFloat(o.value) / 1000),
  })).reverse().slice(-52);
}
function processTreasury(obs) {
  return clean(obs).map((o) => ({
    day: fmtWeek(o.date),
    value: parseFloat(parseFloat(o.value).toFixed(2)),
  })).reverse().slice(-250);
}

// ═══════════════════════════════════════════════════════════════════════
//  UI COMPONENTS
// ═══════════════════════════════════════════════════════════════════════
function CustomTooltip({ active, payload, label, suffix = "", prefix = "" }) {
  if (!active || !payload?.length) return null;
  return (
    <div style={{
      background: "rgba(13,19,33,0.96)", border: `1px solid ${C.cardBorder}`,
      borderRadius: 8, padding: "10px 14px", backdropFilter: "blur(16px)",
      boxShadow: "0 8px 32px rgba(0,0,0,0.5)",
    }}>
      <p style={{ color: C.textMuted, fontSize: 10, margin: 0, marginBottom: 3, fontFamily: "var(--mono)" }}>{label}</p>
      <p style={{ color: C.textPrimary, fontSize: 16, fontWeight: 700, margin: 0, fontFamily: "var(--mono)" }}>
        {prefix}{typeof payload[0].value === "number" ? payload[0].value.toLocaleString() : payload[0].value}{suffix}
      </p>
    </div>
  );
}

function StatusDot({ status }) {
  const c = status === "positive" ? C.green : status === "negative" ? C.red : C.amber;
  return <span style={{ display: "inline-block", width: 7, height: 7, borderRadius: "50%", background: c, boxShadow: `0 0 6px ${c}60`, flexShrink: 0 }} />;
}

function KPICard({ title, value, change, sub, status, loading }) {
  const sc = status === "positive" ? C.green : status === "negative" ? C.red : C.amber;
  return (
    <div style={{
      background: C.card, border: `1px solid ${C.cardBorder}`,
      borderRadius: 12, padding: "16px 18px", position: "relative", overflow: "hidden",
    }}>
      <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 2, background: `linear-gradient(90deg, transparent, ${sc}90, transparent)` }} />
      <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 10 }}>
        <StatusDot status={status} />
        <span style={{ color: C.textMuted, fontSize: 10, textTransform: "uppercase", letterSpacing: "0.09em", fontWeight: 600 }}>{title}</span>
      </div>
      {loading ? (
        <div style={{ height: 36, display: "flex", alignItems: "center" }}>
          <div className="shimmer" style={{ width: 80, height: 20, borderRadius: 4 }} />
        </div>
      ) : (
        <>
          <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
            <span style={{ color: C.textPrimary, fontSize: 26, fontWeight: 700, fontFamily: "var(--mono)" }}>{value}</span>
            <span style={{ color: sc, fontSize: 12, fontWeight: 600, fontFamily: "var(--mono)" }}>{change}</span>
          </div>
          <p style={{ color: C.textSecondary, fontSize: 10, margin: "4px 0 0" }}>{sub}</p>
        </>
      )}
    </div>
  );
}

function ChartCard({ title, subtitle, children, span = 1, loading }) {
  return (
    <div style={{
      background: C.card, border: `1px solid ${C.cardBorder}`,
      borderRadius: 14, padding: "20px 18px 12px",
      gridColumn: span > 1 ? `span ${span}` : undefined, minHeight: 280,
    }}>
      <div style={{ marginBottom: 14 }}>
        <h3 style={{ color: C.textPrimary, fontSize: 14, fontWeight: 600, margin: 0 }}>{title}</h3>
        {subtitle && <p style={{ color: C.textMuted, fontSize: 10, margin: "3px 0 0" }}>{subtitle}</p>}
      </div>
      {loading ? (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: 200, flexDirection: "column", gap: 12 }}>
          <div className="spinner" />
          <span style={{ color: C.textMuted, fontSize: 11 }}>Fetching from FRED...</span>
        </div>
      ) : children}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════
//  MAIN DASHBOARD
// ═══════════════════════════════════════════════════════════════════════
export default function App() {
  const [apiKey, setApiKey]       = useState(ENV_KEY);
  const [keyInput, setKeyInput]   = useState(ENV_KEY);
  const [data, setData]           = useState(null);
  const [loading, setLoading]     = useState(false);
  const [error, setError]         = useState(null);
  const [lastUpdated, setLastUpdated] = useState(null);
  const [useFallback, setUseFallback] = useState(true);
  const [autoRefresh, setAutoRefresh] = useState(false);
  const intervalRef = useRef(null);

  const fetchAll = useCallback(async (key) => {
    setLoading(true);
    setError(null);
    try {
      const [ismObs, payObs, confObs, housObs, claimObs, trsyObs] = await Promise.all([
        fetchFRED(SERIES.ism.id, key, SERIES.ism.limit),
        fetchFRED(SERIES.payrolls.id, key, SERIES.payrolls.limit),
        fetchFRED(SERIES.confidence.id, key, SERIES.confidence.limit),
        fetchFRED(SERIES.housing.id, key, SERIES.housing.limit),
        fetchFRED(SERIES.claims.id, key, SERIES.claims.limit),
        fetchFRED(SERIES.treasury.id, key, SERIES.treasury.limit),
      ]);
      setData({
        ism:        processISM(ismObs),
        payrolls:   processPayrolls(payObs),
        confidence: processConfidence(confObs),
        housing:    processHousing(housObs),
        claims:     processClaims(claimObs),
        treasury:   processTreasury(trsyObs),
      });
      setLastUpdated(new Date());
      setUseFallback(false);
    } catch (e) {
      setError(e.message);
      setUseFallback(true);
    } finally {
      setLoading(false);
    }
  }, []);

  // Auto-connect if env key is set
  useEffect(() => {
    if (ENV_KEY) fetchAll(ENV_KEY);
  }, [fetchAll]);

  // Auto-refresh timer
  useEffect(() => {
    if (autoRefresh && apiKey) {
      intervalRef.current = setInterval(() => fetchAll(apiKey), REFRESH_MS);
      return () => clearInterval(intervalRef.current);
    }
  }, [autoRefresh, apiKey, fetchAll]);

  const handleConnect = () => {
    if (!keyInput.trim()) return;
    setApiKey(keyInput.trim());
    fetchAll(keyInput.trim());
  };

  const d = useFallback ? FALLBACK : data;
  if (!d) return null;

  const last = (a) => a?.[a.length - 1];
  const prev = (a) => a?.[a.length - 2];

  const ismL = last(d.ism), ismP = prev(d.ism);
  const payL = last(d.payrolls);
  const confL = last(d.confidence), confP = prev(d.confidence);
  const housL = last(d.housing), housP = prev(d.housing);
  const claimL = last(d.claims), claimP = prev(d.claims);
  const trsyL = last(d.treasury), trsyP = prev(d.treasury);

  return (
    <div style={{ "--mono": "'IBM Plex Mono', monospace", background: C.bg, minHeight: "100vh", fontFamily: "'Inter', -apple-system, sans-serif" }}>
      <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=IBM+Plex+Mono:wght@400;500;600;700&display=swap" rel="stylesheet" />

      {/* ── HEADER BAR ── */}
      <header style={{
        background: "linear-gradient(180deg, rgba(13,19,33,0.98), rgba(6,10,17,0.95))",
        borderBottom: `1px solid ${C.cardBorder}`, padding: "14px 28px",
        position: "sticky", top: 0, zIndex: 50, backdropFilter: "blur(12px)",
      }}>
        <div style={{ maxWidth: 1240, margin: "0 auto", display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div style={{
              width: 34, height: 34, borderRadius: 9, display: "flex", alignItems: "center", justifyContent: "center",
              background: `linear-gradient(135deg, ${C.accent}30, ${C.purple}30)`, border: `1px solid ${C.accent}40`,
            }}>
              <span style={{ fontSize: 17 }}>📊</span>
            </div>
            <div>
              <h1 style={{ color: C.textPrimary, fontSize: 16, fontWeight: 700, margin: 0, letterSpacing: "-0.02em" }}>
                U.S. Economic Monitor
              </h1>
              <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 2 }}>
                <div style={{
                  width: 5, height: 5, borderRadius: "50%",
                  background: useFallback ? C.amber : C.green,
                  boxShadow: `0 0 6px ${useFallback ? C.amber : C.green}`,
                  animation: !useFallback ? "pulse 2s infinite" : undefined,
                }} />
                <span style={{ color: C.textMuted, fontSize: 9, textTransform: "uppercase", letterSpacing: "0.08em" }}>
                  {useFallback ? "Cached data · enter API key to connect" : `Live via FRED API · ${lastUpdated?.toLocaleTimeString()}`}
                </span>
              </div>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <input
              type="password"
              placeholder="FRED API key"
              value={keyInput}
              onChange={(e) => setKeyInput(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleConnect()}
              style={{
                background: C.cardBorder, border: `1px solid ${C.textMuted}30`,
                borderRadius: 7, padding: "7px 12px", color: C.textPrimary,
                fontSize: 12, fontFamily: "var(--mono)", width: 220, outline: "none",
              }}
            />
            <button
              onClick={handleConnect}
              disabled={loading || !keyInput.trim()}
              style={{
                background: loading ? C.cardBorder : `linear-gradient(135deg, ${C.accent}, #6366f1)`,
                border: "none", borderRadius: 7, padding: "7px 18px",
                color: "#fff", fontSize: 12, fontWeight: 600,
                cursor: loading ? "wait" : "pointer",
                opacity: !keyInput.trim() ? 0.4 : 1,
              }}
            >
              {loading ? "Loading…" : apiKey && !useFallback ? "Reconnect" : "Connect"}
            </button>
            {apiKey && !useFallback && (
              <>
                <label style={{ display: "flex", alignItems: "center", gap: 5, cursor: "pointer" }}>
                  <input type="checkbox" checked={autoRefresh} onChange={(e) => setAutoRefresh(e.target.checked)} style={{ accentColor: C.accent }} />
                  <span style={{ color: C.textMuted, fontSize: 10 }}>Auto 5m</span>
                </label>
                <button onClick={() => fetchAll(apiKey)} style={{
                  background: "none", border: `1px solid ${C.cardBorder}`, borderRadius: 7,
                  padding: "5px 10px", color: C.textSecondary, fontSize: 12, cursor: "pointer",
                }}>↻</button>
              </>
            )}
          </div>
        </div>

        {error && (
          <div style={{ maxWidth: 1240, margin: "10px auto 0", padding: "8px 14px", background: `${C.red}15`, border: `1px solid ${C.red}30`, borderRadius: 8 }}>
            <span style={{ color: C.red, fontSize: 11 }}>⚠ {error} — Showing cached data. </span>
            <a href="https://fred.stlouisfed.org/docs/api/api_key.html" target="_blank" rel="noopener noreferrer" style={{ color: C.accent, fontSize: 11 }}>
              Get a free FRED key →
            </a>
          </div>
        )}
      </header>

      {/* ── MAIN CONTENT ── */}
      <main style={{ maxWidth: 1240, margin: "0 auto", padding: "24px 28px 48px" }}>

        {/* KPI Cards */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 12, marginBottom: 20 }}>
          <KPICard loading={loading} title="ISM Manufacturing" value={ismL?.value}
            status={ismL?.value >= 50 ? "positive" : "negative"}
            change={ismP ? `${ismL.value > ismP.value ? "+" : ""}${(ismL.value - ismP.value).toFixed(1)}` : ""}
            sub={ismL?.value >= 50 ? "Expansion territory" : "Contraction territory"} />
          <KPICard loading={loading} title="Nonfarm Payrolls"
            value={payL ? `${payL.value > 0 ? "+" : ""}${payL.value}K` : ""}
            status={payL?.value > 100 ? "positive" : payL?.value > 0 ? "neutral" : "negative"}
            change="m/m" sub="Change in total employment" />
          <KPICard loading={loading} title="Consumer Sentiment" value={confL?.value}
            status={confL?.value > 80 ? "positive" : confL?.value > 60 ? "neutral" : "negative"}
            change={confP ? `${confL.value > confP.value ? "+" : ""}${(confL.value - confP.value).toFixed(1)}` : ""}
            sub="U. of Michigan Index" />
          <KPICard loading={loading} title="Existing Home Sales" value={housL ? `${housL.value}M` : ""}
            status={housL && housP ? (housL.value > housP.value ? "positive" : "negative") : "neutral"}
            change={housP ? `${((housL.value / housP.value - 1) * 100).toFixed(1)}% m/m` : ""}
            sub="SAAR (millions of units)" />
          <KPICard loading={loading} title="Jobless Claims" value={claimL ? `${claimL.value}K` : ""}
            status={claimL?.value < 225 ? "positive" : claimL?.value < 260 ? "neutral" : "negative"}
            change={claimP ? `${claimL.value > claimP.value ? "+" : ""}${claimL.value - claimP.value}K w/w` : ""}
            sub="Initial claims, weekly SA" />
          <KPICard loading={loading} title="10Y Treasury Yield" value={trsyL ? `${trsyL.value}%` : ""}
            status={trsyL && trsyP ? (trsyL.value < trsyP.value ? "positive" : "neutral") : "neutral"}
            change={trsyP ? `${trsyL.value > trsyP.value ? "+" : ""}${(trsyL.value - trsyP.value).toFixed(2)} bps` : ""}
            sub="Daily · Fed H.15 release" />
        </div>

        {/* Charts */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 14 }}>

          {/* ISM */}
          <ChartCard title="ISM Manufacturing PMI" subtitle={`FRED: ${SERIES.ism.id} · 50 = expansion threshold`} loading={loading}>
            <ResponsiveContainer width="100%" height={220}>
              <AreaChart data={d.ism} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <defs><linearGradient id="ig" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={C.accent} stopOpacity={0.3} /><stop offset="100%" stopColor={C.accent} stopOpacity={0} /></linearGradient></defs>
                <CartesianGrid strokeDasharray="3 3" stroke={C.gridLine} />
                <XAxis dataKey="month" tick={{ fill: C.textMuted, fontSize: 9 }} axisLine={false} tickLine={false} interval={1} />
                <YAxis domain={[44, 56]} tick={{ fill: C.textMuted, fontSize: 9 }} axisLine={false} tickLine={false} />
                <Tooltip content={<CustomTooltip />} />
                <ReferenceLine y={50} stroke={C.amber} strokeDasharray="6 4" strokeWidth={1.5} label={{ value: "50", position: "insideTopLeft", fill: C.amber, fontSize: 9 }} />
                <Area type="monotone" dataKey="value" stroke={C.accent} strokeWidth={2.5} fill="url(#ig)" dot={{ r: 3, fill: C.accent, strokeWidth: 0 }} activeDot={{ r: 5, stroke: C.bg, strokeWidth: 2 }} />
              </AreaChart>
            </ResponsiveContainer>
          </ChartCard>

          {/* Payrolls */}
          <ChartCard title="Nonfarm Payrolls" subtitle={`FRED: ${SERIES.payrolls.id} · Monthly change (thousands)`} loading={loading}>
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={d.payrolls} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={C.gridLine} />
                <XAxis dataKey="month" tick={{ fill: C.textMuted, fontSize: 9 }} axisLine={false} tickLine={false} interval={1} />
                <YAxis tick={{ fill: C.textMuted, fontSize: 9 }} axisLine={false} tickLine={false} />
                <Tooltip content={<CustomTooltip suffix="K" />} />
                <ReferenceLine y={0} stroke={C.textMuted} strokeWidth={1} />
                <Bar dataKey="value" radius={[3, 3, 0, 0]} maxBarSize={30}>
                  {d.payrolls.map((e, i) => <Cell key={i} fill={e.value >= 0 ? C.green : C.red} opacity={0.85} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>

          {/* Confidence */}
          <ChartCard title="Consumer Sentiment" subtitle={`FRED: ${SERIES.confidence.id} · U. of Michigan Index`} loading={loading}>
            <ResponsiveContainer width="100%" height={220}>
              <AreaChart data={d.confidence} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <defs><linearGradient id="cg" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={C.amber} stopOpacity={0.25} /><stop offset="100%" stopColor={C.amber} stopOpacity={0} /></linearGradient></defs>
                <CartesianGrid strokeDasharray="3 3" stroke={C.gridLine} />
                <XAxis dataKey="month" tick={{ fill: C.textMuted, fontSize: 9 }} axisLine={false} tickLine={false} interval={1} />
                <YAxis domain={["auto", "auto"]} tick={{ fill: C.textMuted, fontSize: 9 }} axisLine={false} tickLine={false} />
                <Tooltip content={<CustomTooltip />} />
                <Area type="monotone" dataKey="value" stroke={C.amber} strokeWidth={2.5} fill="url(#cg)" dot={{ r: 3, fill: C.amber, strokeWidth: 0 }} activeDot={{ r: 5, stroke: C.bg, strokeWidth: 2 }} />
              </AreaChart>
            </ResponsiveContainer>
          </ChartCard>

          {/* Housing */}
          <ChartCard title="Existing Home Sales" subtitle={`FRED: ${SERIES.housing.id} · SAAR (millions)`} loading={loading}>
            <ResponsiveContainer width="100%" height={220}>
              <AreaChart data={d.housing} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <defs><linearGradient id="hg" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={C.purple} stopOpacity={0.25} /><stop offset="100%" stopColor={C.purple} stopOpacity={0} /></linearGradient></defs>
                <CartesianGrid strokeDasharray="3 3" stroke={C.gridLine} />
                <XAxis dataKey="month" tick={{ fill: C.textMuted, fontSize: 9 }} axisLine={false} tickLine={false} interval={1} />
                <YAxis domain={["auto", "auto"]} tick={{ fill: C.textMuted, fontSize: 9 }} axisLine={false} tickLine={false} tickFormatter={(v) => `${v}M`} />
                <Tooltip content={<CustomTooltip suffix="M" />} />
                <Area type="monotone" dataKey="value" stroke={C.purple} strokeWidth={2.5} fill="url(#hg)" dot={{ r: 3, fill: C.purple, strokeWidth: 0 }} activeDot={{ r: 5, stroke: C.bg, strokeWidth: 2 }} />
              </AreaChart>
            </ResponsiveContainer>
          </ChartCard>

          {/* Treasury */}
          <ChartCard title="10-Year Treasury Yield" subtitle={`FRED: ${SERIES.treasury.id} · Daily yield (%) · Fed H.15`} loading={loading}>
            <ResponsiveContainer width="100%" height={220}>
              <AreaChart data={d.treasury} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <defs><linearGradient id="tg" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={C.teal} stopOpacity={0.25} /><stop offset="100%" stopColor={C.teal} stopOpacity={0} /></linearGradient></defs>
                <CartesianGrid strokeDasharray="3 3" stroke={C.gridLine} />
                <XAxis dataKey="day" tick={{ fill: C.textMuted, fontSize: 9 }} axisLine={false} tickLine={false} interval={30} />
                <YAxis domain={["auto", "auto"]} tick={{ fill: C.textMuted, fontSize: 9 }} axisLine={false} tickLine={false} tickFormatter={(v) => `${v}%`} />
                <Tooltip content={<CustomTooltip suffix="%" />} />
                <Area type="monotone" dataKey="value" stroke={C.teal} strokeWidth={2} fill="url(#tg)" dot={false} activeDot={{ r: 4, stroke: C.bg, strokeWidth: 2 }} />
              </AreaChart>
            </ResponsiveContainer>
          </ChartCard>

          {/* Claims */}
          <ChartCard title="Initial Jobless Claims" subtitle={`FRED: ${SERIES.claims.id} · Weekly, seasonally adjusted (thousands)`} loading={loading}>
            <ResponsiveContainer width="100%" height={220}>
              <AreaChart data={d.claims} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <defs><linearGradient id="jg" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={C.red} stopOpacity={0.15} /><stop offset="100%" stopColor={C.red} stopOpacity={0} /></linearGradient></defs>
                <CartesianGrid strokeDasharray="3 3" stroke={C.gridLine} />
                <XAxis dataKey="week" tick={{ fill: C.textMuted, fontSize: 9 }} axisLine={false} tickLine={false} interval={7} />
                <YAxis domain={["auto", "auto"]} tick={{ fill: C.textMuted, fontSize: 9 }} axisLine={false} tickLine={false} tickFormatter={(v) => `${v}K`} />
                <Tooltip content={<CustomTooltip suffix="K" />} />
                <Area type="monotone" dataKey="value" stroke={C.red} strokeWidth={2} fill="url(#jg)" dot={false} activeDot={{ r: 4, stroke: C.bg, strokeWidth: 2 }} />
              </AreaChart>
            </ResponsiveContainer>
          </ChartCard>
        </div>

        {/* Info Footer */}
        <div style={{ marginTop: 20, padding: "18px 22px", background: C.card, border: `1px solid ${C.cardBorder}`, borderRadius: 12 }}>
          <h3 style={{ color: C.textPrimary, fontSize: 13, fontWeight: 700, margin: "0 0 12px" }}>FRED Data Series Reference</h3>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 10 }}>
            {Object.entries(SERIES).map(([key, s]) => (
              <div key={key} style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <code style={{ color: C.accent, fontSize: 11, fontFamily: "var(--mono)", background: `${C.accent}15`, padding: "2px 7px", borderRadius: 4 }}>{s.id}</code>
                <span style={{ color: C.textSecondary, fontSize: 11 }}>{s.label} ({s.freq})</span>
              </div>
            ))}
          </div>
          <p style={{ color: C.textMuted, fontSize: 10, margin: "14px 0 0", lineHeight: 1.7, borderTop: `1px solid ${C.cardBorder}`, paddingTop: 14 }}>
            <strong style={{ color: C.textSecondary }}>Tip:</strong> Create a <code style={{ color: C.accent, fontFamily: "var(--mono)" }}>.env</code> file
            with <code style={{ color: C.accent, fontFamily: "var(--mono)" }}>VITE_FRED_API_KEY=your_key_here</code> to auto-connect on startup.
          </p>
        </div>
      </main>

      <style>{`
        @keyframes pulse { 0%,100%{opacity:1} 50%{opacity:0.4} }
        .shimmer { background: ${C.cardBorder}; animation: shimmer 1.5s infinite; }
        @keyframes shimmer { 0%{opacity:0.3} 50%{opacity:0.6} 100%{opacity:0.3} }
        .spinner { width:24px;height:24px;border-radius:50%;border:2.5px solid ${C.cardBorder};border-top-color:${C.accent};animation:spin .8s linear infinite; }
        @keyframes spin { to{transform:rotate(360deg)} }
        input::placeholder { color: ${C.textMuted}; }
        input:focus { border-color: ${C.accent}60 !important; }
        button:hover { filter: brightness(1.1); }
        @media (max-width: 768px) {
          main > div:nth-child(2) { grid-template-columns: 1fr !important; }
          main > div:nth-child(2) > div { grid-column: span 1 !important; }
        }
      `}</style>
    </div>
  );
}
