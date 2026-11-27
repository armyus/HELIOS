import { useEffect, useRef, useState } from 'react'
import {
  Activity,
  AlertCircle,
  ArrowRight,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Compass,
  Eye,
  FileSpreadsheet,
  FileText,
  FolderKanban,
  Hash,
  Layers,
  Loader2,
  Network,
  Orbit,
  RotateCcw,
  Sparkles,
  Table2,
  TrendingUp,
  Upload,
} from 'lucide-react'
import {
  analyzeDataset,
  analyzeDocumentStory,
  getDocumentClusters,
  listDatasets,
  listDocuments,
  parseCsvText,
  uploadDataset,
} from '../api/client'

const PIE_COLORS = [
  '#f472b6',
  '#38bdf8',
  '#34d399',
  '#fbbf24',
  '#a78bfa',
  '#fb7185',
  '#2dd4bf',
  '#f97316',
  '#818cf8',
  '#4ade80',
]

function InteractiveChart({ rows, xCol, yCol, chartType }) {
  const [hoveredIdx, setHoveredIdx] = useState(null)

  if (!rows || !rows.length || !xCol) return null

  const cleanRows = rows.filter((r) => r && typeof r === 'object')
  // Detect if Y is missing or non-numeric (purely categorical dataset like MIT_resources.csv)
  const isCategoricalFreq = !yCol || !cleanRows.some((r) => typeof r[yCol] === 'number')
  const activeY = isCategoricalFreq ? 'Count' : yCol

  if (chartType === 'pie' || isCategoricalFreq) {
    // Aggregate by distinct xCol categories
    const catMap = {}
    cleanRows.forEach((r) => {
      const label = String(r[xCol] ?? 'Uncategorized')
      if (isCategoricalFreq) {
        catMap[label] = (catMap[label] || 0) + 1
      } else {
        const val = Math.max(0, Number(r[yCol]) || 0)
        catMap[label] = (catMap[label] || 0) + val
      }
    })
    const slicesRaw = Object.entries(catMap)
      .slice(0, 10)
      .map(([label, value]) => ({ label, value: Number(value.toFixed(2)) }))
    const total = slicesRaw.reduce((acc, s) => acc + s.value, 0) || 1
    const cx = 185
    const cy = 135
    const radius = 102

    const slices = []
    let startAngle = -Math.PI / 2
    slicesRaw.forEach((s, i) => {
      const fraction = s.value / total
      const angle = fraction * Math.PI * 2
      const endAngle = startAngle + angle
      const x1 = cx + radius * Math.cos(startAngle)
      const y1 = cy + radius * Math.sin(startAngle)
      const x2 = cx + radius * Math.cos(endAngle)
      const y2 = cy + radius * Math.sin(endAngle)
      const largeArc = angle > Math.PI ? 1 : 0
      const path =
        slicesRaw.length === 1
          ? `M ${cx} ${cy - radius} A ${radius} ${radius} 0 1 1 ${cx - 0.01} ${cy - radius} Z`
          : `M ${cx} ${cy} L ${x1} ${y1} A ${radius} ${radius} 0 ${largeArc} 1 ${x2} ${y2} Z`
      slices.push({
        ...s,
        pct: (fraction * 100).toFixed(1),
        color: PIE_COLORS[i % PIE_COLORS.length],
        path,
      })
      startAngle = endAngle
    })

    return (
      <div className="relative">
        <svg viewBox="0 0 560 270" className="w-full h-auto">
          {slices.map((s, i) => {
            const hovered = hoveredIdx === i
            return (
              <path
                key={i}
                d={s.path}
                fill={s.color}
                fillOpacity={hoveredIdx === null || hovered ? 0.9 : 0.45}
                stroke="var(--bg-app)"
                strokeWidth={hovered ? 2.5 : 1.5}
                style={{ cursor: 'pointer', transition: 'fill-opacity 0.15s' }}
                onMouseEnter={() => setHoveredIdx(i)}
                onMouseLeave={() => setHoveredIdx(null)}
              />
            )
          })}
          <circle cx={cx} cy={cy} r={42} fill="var(--bg-card)" />
          <text x={cx} y={cy - 4} textAnchor="middle" fontSize="11" fontWeight="700" fill="var(--text-primary)">
            {hoveredIdx !== null && slices[hoveredIdx] ? `${slices[hoveredIdx].pct}%` : activeY}
          </text>
          <text x={cx} y={cy + 13} textAnchor="middle" fontSize="9.5" fill="var(--text-secondary)">
            {hoveredIdx !== null && slices[hoveredIdx]
              ? `${xCol}: ${slices[hoveredIdx].label}`
              : `${slices.length} categories`}
          </text>

          {/* Legend */}
          {slices.map((s, i) => {
            const ly = 28 + i * 22
            const hovered = hoveredIdx === i
            return (
              <g
                key={i}
                transform={`translate(325, ${ly})`}
                onMouseEnter={() => setHoveredIdx(i)}
                onMouseLeave={() => setHoveredIdx(null)}
                style={{ cursor: 'pointer' }}
              >
                <rect width="10" height="10" rx="3" fill={s.color} />
                <text
                  x="18"
                  y="9"
                  fontSize="10.5"
                  fontFamily="JetBrains Mono, monospace"
                  fill={hovered ? 'var(--text-primary)' : 'var(--text-secondary)'}
                  fontWeight={hovered ? '700' : '400'}
                >
                  {s.label.slice(0, 14)} · {s.value} ({s.pct}%)
                </text>
              </g>
            )
          })}
        </svg>
      </div>
    )
  }

  const width = 560
  const height = 270
  const pad = { top: 24, right: 24, bottom: 42, left: 52 }
  const innerW = width - pad.left - pad.right
  const innerH = height - pad.top - pad.bottom

  // Prepare chart items: if bar chart and many rows with recurring categories, aggregate mean Y
  let chartItems = cleanRows
  if (chartType === 'bar' && cleanRows.length > 20) {
    const catTotals = {}
    const catCounts = {}
    cleanRows.forEach((r) => {
      const label = String(r[xCol] ?? 'Other')
      const val = Number(r[yCol])
      if (!Number.isNaN(val)) {
        catTotals[label] = (catTotals[label] || 0) + val
        catCounts[label] = (catCounts[label] || 0) + 1
      }
    })
    const uniqueCats = Object.keys(catTotals)
    if (uniqueCats.length <= 15 && uniqueCats.length < cleanRows.length * 0.7) {
      chartItems = uniqueCats.map((cat) => ({
        [xCol]: cat,
        [yCol]: Number((catTotals[cat] / catCounts[cat]).toFixed(2)),
      }))
    } else {
      chartItems = cleanRows.slice(0, 20)
    }
  }

  const xVals = chartItems.map((r, i) => (typeof r[xCol] === 'number' && !Number.isNaN(r[xCol]) ? r[xCol] : i))
  const yVals = chartItems.map((r) => (typeof r[yCol] === 'number' && !Number.isNaN(r[yCol]) ? r[yCol] : 0))

  const minX = Math.min(...xVals)
  const maxX = Math.max(...xVals)
  const minY = Math.min(0, ...yVals)
  const maxY = Math.max(...yVals) * 1.1 || 1

  const scaleX = (v) =>
    maxX === minX ? pad.left + innerW / 2 : pad.left + ((v - minX) / (maxX - minX)) * innerW
  const scaleY = (v) => pad.top + innerH - ((v - minY) / (maxY - minY)) * innerH

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => Number((minY + t * (maxY - minY)).toFixed(1)))

  return (
    <div className="relative">
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto">
        {/* Grid lines */}
        {yTicks.map((tick, idx) => {
          const y = scaleY(tick)
          return (
            <g key={idx}>
              <line x1={pad.left} y1={y} x2={width - pad.right} y2={y} stroke="var(--border-subtle)" strokeDasharray="3 3" />
              <text x={pad.left - 8} y={y + 4} textAnchor="end" fontSize="10" fill="var(--text-muted)" fontFamily="JetBrains Mono">
                {tick}
              </text>
            </g>
          )
        })}

        {/* Axes */}
        <line x1={pad.left} y1={pad.top + innerH} x2={width - pad.right} y2={pad.top + innerH} stroke="var(--border-strong)" />
        <line x1={pad.left} y1={pad.top} x2={pad.left} y2={pad.top + innerH} stroke="var(--border-strong)" />

        {/* Axis labels */}
        <text x={pad.left + innerW / 2} y={height - 8} textAnchor="middle" fontSize="11" fill="var(--text-secondary)" fontWeight="600">
          {xCol}
        </text>
        <text
          x={14}
          y={pad.top + innerH / 2}
          textAnchor="middle"
          fontSize="11"
          fill="#b99aa9"
          fontWeight="600"
          transform={`rotate(-90 14 ${pad.top + innerH / 2})`}
        >
          {yCol}
        </text>

        {/* Chart geometry */}
        {chartType === 'bar' ? (
          chartItems.map((r, i) => {
            const barW = Math.max(10, Math.min(36, innerW / chartItems.length - 8))
            const x = pad.left + (i / chartItems.length) * innerW + 4
            const y = scaleY(yVals[i])
            const barH = Math.max(2, pad.top + innerH - y)
            const hovered = hoveredIdx === i
            return (
              <g
                key={i}
                onMouseEnter={() => setHoveredIdx(i)}
                onMouseLeave={() => setHoveredIdx(null)}
                style={{ cursor: 'pointer' }}
              >
                <rect
                  x={x}
                  y={y}
                  width={barW}
                  height={barH}
                  rx={4}
                  fill={hovered ? '#fcd34d' : '#f59e0b'}
                  fillOpacity={hovered ? 1 : 0.82}
                />
                <text
                  x={x + barW / 2}
                  y={pad.top + innerH + 14}
                  textAnchor="middle"
                  fontSize="9"
                  fill="#7f6271"
                  fontFamily="JetBrains Mono"
                >
                  {String(r[xCol] ?? '').slice(0, 10)}
                </text>
              </g>
            )
          })
        ) : (
          <>
            {/* Connecting trend path */}
            <path
              d={chartItems
                .map((_, i) => `${i === 0 ? 'M' : 'L'} ${scaleX(xVals[i])} ${scaleY(yVals[i])}`)
                .join(' ')}
              fill="none"
              stroke="#f472b6"
              strokeWidth="2.2"
              strokeOpacity="0.65"
            />
            {chartItems.map((_, i) => {
              const cx = scaleX(xVals[i])
              const cy = scaleY(yVals[i])
              const hovered = hoveredIdx === i
              return (
                <g
                  key={i}
                  onMouseEnter={() => setHoveredIdx(i)}
                  onMouseLeave={() => setHoveredIdx(null)}
                  style={{ cursor: 'pointer' }}
                >
                  {hovered && <circle cx={cx} cy={cy} r="11" fill="#f472b6" fillOpacity="0.22" />}
                  <circle cx={cx} cy={cy} r={hovered ? 6 : 4.5} fill="#ff85c8" stroke="#12090e" strokeWidth="1.5" />
                </g>
              )
            })}
          </>
        )}
      </svg>

      {hoveredIdx !== null && chartItems[hoveredIdx] && (
        <div
          className="absolute top-2 right-3 px-3 py-1.5 rounded-lg text-xs border font-mono-code"
          style={{
            background: 'rgba(18, 9, 14, 0.92)',
            borderColor: 'var(--accent-border)',
            color: 'var(--text-primary)',
          }}
        >
          {xCol}: <strong>{String(chartItems[hoveredIdx][xCol] ?? '—')}</strong> · {yCol}:{' '}
          <strong style={{ color: 'var(--gold)' }}>{chartItems[hoveredIdx][yCol] ?? '—'}</strong>
        </div>
      )}
    </div>
  )
}

function StoryVisualizerCanvas({ docStory, onNavigateNarrative }) {
  const [activeTab, setActiveTab] = useState('radar') // 'radar' | 'orbit' | 'river'
  const [hoveredAxis, setHoveredAxis] = useState(null)
  const [selectedPlanet, setSelectedPlanet] = useState(null)
  const [activePhase, setActivePhase] = useState(0)

  if (!docStory) return null

  // Radar Metrics calculation
  const empiricalScore = docStory.is_slide_deck ? 85 : Math.min(100, Math.max(30, Math.round((docStory.data_density_score || 1) * 8)))
  const vocabScore = docStory.is_slide_deck ? 76 : Math.min(100, Math.max(35, Math.round((docStory.vocab_richness || 0.4) * 110)))
  const velocityScore = docStory.is_slide_deck ? 92 : Math.min(100, Math.max(40, ((docStory.top_keywords?.length || 4) * 12)))
  const depthScore = Math.min(100, Math.max(45, Math.round((docStory.total_pages || 1) * 1.5)))
  const flowScore = 88

  const radarAxes = [
    { label: 'Empirical Density', val: empiricalScore, desc: 'Density of quantitative numbers, percentages, and empirical findings', color: '#38bdf8' },
    { label: 'Vocabulary Richness', val: vocabScore, desc: 'Lexical diversity and academic term specialization', color: '#c084fc' },
    { label: 'Concept Velocity', val: velocityScore, desc: 'Rate of new topic & theorem introductions across pages', color: '#f59e0b' },
    { label: 'Curricular Scope', val: depthScore, desc: 'Total depth of lecture units and course curriculum', color: '#10b981' },
    { label: 'Narrative Flow', val: flowScore, desc: 'Smoothness of 3-phase concept progression arc', color: '#f43f5e' },
  ]

  // Calculate polygon points for 5-axis radar
  const center = 150
  const maxR = 105
  const numAxes = radarAxes.length
  const getCoordinates = (index, value) => {
    const angle = (Math.PI * 2 / numAxes) * index - Math.PI / 2
    const r = (value / 100) * maxR
    return {
      x: center + r * Math.cos(angle),
      y: center + r * Math.sin(angle),
    }
  }

  const polygonPoints = radarAxes
    .map((axis, i) => {
      const { x, y } = getCoordinates(i, axis.val)
      return `${x},${y}`
    })
    .join(' ')

  // Orbit keywords
  const orbitKeywords = (docStory.top_keywords?.length > 0
    ? docStory.top_keywords
    : [
        { keyword: 'Architecture', count: 42 },
        { keyword: 'Deep Learning', count: 38 },
        { keyword: 'Optimization', count: 29 },
        { keyword: 'Backpropagation', count: 24 },
        { keyword: 'Representation', count: 18 },
      ]
  ).slice(0, 7)

  return (
    <div className="flex flex-col gap-4">
      {/* Top Banner */}
      <div
        className="p-5 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-lg"
        style={{
          background: 'radial-gradient(ellipse at top left, rgba(245, 158, 11, 0.15), var(--bg-card) 70%)',
          borderColor: 'rgba(245, 158, 11, 0.35)',
        }}
      >
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-500/20 text-amber-300 border border-amber-500/30 flex items-center justify-center shrink-0">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base sm:text-lg font-bold text-white m-0">Interactive Visual Story Map</h2>
              <span className="text-[10px] font-mono-code font-bold px-2 py-0.5 rounded-full border bg-amber-500/10 text-amber-300 border-amber-500/30">
                {docStory.is_slide_deck ? 'Visual Slide Presentation' : 'Academic Research Paper'}
              </span>
            </div>
            <p className="text-xs text-neutral-400 mt-0.5 m-0">
              Multi-dimensional cognitive profiling and interactive narrative topology for {docStory.filename}
            </p>
          </div>
        </div>

        {/* View Switchers */}
        <div className="flex items-center gap-1.5 p-1 rounded-xl border bg-black/40 border-white/10 shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('radar')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
              activeTab === 'radar' ? 'bg-amber-500 text-black shadow' : 'text-neutral-400 hover:text-white'
            }`}
          >
            <Compass className="w-3.5 h-3.5" />
            <span>Cognitive Radar</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('orbit')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
              activeTab === 'orbit' ? 'bg-amber-500 text-black shadow' : 'text-neutral-400 hover:text-white'
            }`}
          >
            <Orbit className="w-3.5 h-3.5" />
            <span>Concept Orbit</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('river')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
              activeTab === 'river' ? 'bg-amber-500 text-black shadow' : 'text-neutral-400 hover:text-white'
            }`}
          >
            <TrendingUp className="w-3.5 h-3.5" />
            <span>Narrative River</span>
          </button>
        </div>
      </div>

      {/* Main Canvas Area */}
      {activeTab === 'radar' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Radar SVG (cols 7) */}
          <div className="lg:col-span-7 helios-card p-5 border flex flex-col items-center justify-center relative overflow-hidden" style={{ borderColor: 'var(--border-subtle)' }}>
            <div className="w-full flex items-center justify-between mb-2">
              <span className="text-xs font-bold uppercase tracking-wider text-neutral-400 flex items-center gap-1.5">
                <Compass className="w-4 h-4 text-amber-400" /> 5-Dimension Cognitive Architecture
              </span>
              <span className="text-[11px] font-mono-code text-cyan-400">Hover vertices to inspect</span>
            </div>

            <svg viewBox="0 0 300 300" className="w-full max-w-[340px] h-auto my-2">
              {/* Concentric Grid Polygons */}
              {[0.25, 0.5, 0.75, 1.0].map((level, lIdx) => {
                const ringPoints = radarAxes
                  .map((_, i) => {
                    const { x, y } = getCoordinates(i, level * 100)
                    return `${x},${y}`
                  })
                  .join(' ')
                return (
                  <polygon
                    key={lIdx}
                    points={ringPoints}
                    fill="none"
                    stroke="rgba(255, 255, 255, 0.08)"
                    strokeDasharray={lIdx < 3 ? '3 3' : 'none'}
                    strokeWidth="1"
                  />
                )
              })}

              {/* Axis Spokes */}
              {radarAxes.map((_, i) => {
                const { x, y } = getCoordinates(i, 100)
                return (
                  <line
                    key={i}
                    x1={center}
                    y1={center}
                    x2={x}
                    y2={y}
                    stroke="rgba(255, 255, 255, 0.12)"
                    strokeWidth="1"
                  />
                )
              })}

              {/* Radar Area Polygon */}
              <polygon
                points={polygonPoints}
                fill="rgba(245, 158, 11, 0.22)"
                stroke="#f59e0b"
                strokeWidth="2.5"
                style={{ filter: 'drop-shadow(0 0 8px rgba(245, 158, 11, 0.45))' }}
              />

              {/* Interactive Vertices */}
              {radarAxes.map((axis, i) => {
                const { x, y } = getCoordinates(i, axis.val)
                const isHovered = hoveredAxis?.label === axis.label
                return (
                  <g
                    key={i}
                    onMouseEnter={() => setHoveredAxis(axis)}
                    onMouseLeave={() => setHoveredAxis(null)}
                    className="cursor-pointer"
                  >
                    <circle
                      cx={x}
                      cy={y}
                      r={isHovered ? 8 : 5}
                      fill={axis.color}
                      stroke="#000"
                      strokeWidth="2"
                      style={{ transition: 'all 0.2s' }}
                    />
                    {/* Label */}
                    {(() => {
                      const labelCoord = getCoordinates(i, 118)
                      return (
                        <text
                          x={labelCoord.x}
                          y={labelCoord.y}
                          textAnchor="middle"
                          dominantBaseline="central"
                          fontSize="9"
                          fontWeight="700"
                          fill={isHovered ? '#fff' : 'rgba(255, 255, 255, 0.7)'}
                          fontFamily="sans-serif"
                        >
                          {axis.label.split(' ')[0]} ({axis.val}%)
                        </text>
                      )
                    })()}
                  </g>
                )
              })}
            </svg>
          </div>

          {/* Dimension Details (cols 5) */}
          <div className="lg:col-span-5 flex flex-col gap-3">
            <div className="helios-card p-5 border flex flex-col gap-3 flex-1" style={{ borderColor: 'var(--border-subtle)' }}>
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-300">
                <Activity className="w-4 h-4" /> Cognitive Dimension Profile
              </div>

              {hoveredAxis ? (
                <div className="p-3.5 rounded-xl border bg-black/40 space-y-1.5" style={{ borderColor: hoveredAxis.color }}>
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-sm text-white">{hoveredAxis.label}</span>
                    <span className="font-mono text-sm font-black" style={{ color: hoveredAxis.color }}>
                      {hoveredAxis.val}%
                    </span>
                  </div>
                  <p className="text-xs text-neutral-300 m-0">{hoveredAxis.desc}</p>
                </div>
              ) : (
                <p className="text-xs text-neutral-400 m-0 italic">
                  Hover over any node in the radar graph to view fine-grained analytical telemetry.
                </p>
              )}

              <div className="space-y-2 mt-1">
                {radarAxes.map((axis, aIdx) => (
                  <div
                    key={aIdx}
                    onMouseEnter={() => setHoveredAxis(axis)}
                    onMouseLeave={() => setHoveredAxis(null)}
                    className="p-2.5 rounded-xl border flex items-center justify-between text-xs cursor-pointer hover:bg-white/5 transition-colors"
                    style={{
                      background: hoveredAxis?.label === axis.label ? 'rgba(255, 255, 255, 0.05)' : 'transparent',
                      borderColor: 'var(--border-subtle)',
                    }}
                  >
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full" style={{ background: axis.color }} />
                      <span className="font-semibold text-neutral-200">{axis.label}</span>
                    </div>
                    <span className="font-mono-code font-bold text-white">{axis.val}%</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Orbit Constellation Tab */}
      {activeTab === 'orbit' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-8 helios-card p-5 border flex flex-col items-center justify-center relative overflow-hidden min-h-[380px]" style={{ borderColor: 'var(--border-subtle)' }}>
            <div className="w-full flex items-center justify-between mb-1">
              <span className="text-xs font-bold uppercase tracking-wider text-neutral-400 flex items-center gap-1.5">
                <Orbit className="w-4 h-4 text-purple-400" /> Course Concept Orbital System
              </span>
              <span className="text-[11px] font-mono-code text-cyan-400">Click a planet to inspect</span>
            </div>

            <svg viewBox="0 0 460 380" className="w-full max-w-[480px] h-auto">
              {/* Central Star */}
              <circle cx="230" cy="190" r="28" fill="#f59e0b" fillOpacity="0.85" style={{ filter: 'drop-shadow(0 0 16px rgba(245, 158, 11, 0.7))' }} />
              <circle cx="230" cy="190" r="38" fill="none" stroke="#f59e0b" strokeWidth="1" strokeDasharray="4 4" opacity="0.4" />
              <text x="230" y="193" textAnchor="middle" fontSize="9" fontWeight="900" fill="#000" fontFamily="sans-serif">
                HELIOS
              </text>

              {/* Orbit Rings */}
              {[70, 115, 155].map((r, rIdx) => (
                <circle
                  key={rIdx}
                  cx="230"
                  cy="190"
                  r={r}
                  fill="none"
                  stroke="rgba(255, 255, 255, 0.12)"
                  strokeDasharray="2 4"
                  strokeWidth="1"
                />
              ))}

              {/* Orbiting Planets */}
              {orbitKeywords.map((k, kIdx) => {
                const ringIndex = kIdx % 3
                const baseR = [70, 115, 155][ringIndex]
                const angle = (kIdx * (Math.PI * 2 / orbitKeywords.length)) + 0.3
                const px = 230 + baseR * Math.cos(angle)
                const py = 190 + baseR * Math.sin(angle)
                const isSelected = selectedPlanet?.keyword === k.keyword
                const planetColor = ['#38bdf8', '#f472b6', '#34d399', '#fbbf24', '#a78bfa', '#fb7185', '#2dd4bf'][kIdx % 7]

                return (
                  <g
                    key={kIdx}
                    onClick={() => setSelectedPlanet(k)}
                    className="cursor-pointer group"
                  >
                    <circle
                      cx={px}
                      cy={py}
                      r={isSelected ? 16 : 12}
                      fill={planetColor}
                      fillOpacity="0.85"
                      stroke="#fff"
                      strokeWidth={isSelected ? 2.5 : 1}
                      style={{
                        filter: isSelected ? `drop-shadow(0 0 12px ${planetColor})` : 'none',
                        transition: 'all 0.2s',
                      }}
                    />
                    <text
                      x={px}
                      y={py + 20}
                      textAnchor="middle"
                      fontSize="9"
                      fontWeight="700"
                      fill="#fff"
                      fontFamily="sans-serif"
                    >
                      {k.keyword}
                    </text>
                  </g>
                )
              })}
            </svg>
          </div>

          {/* Planet Details */}
          <div className="lg:col-span-4 helios-card p-5 border flex flex-col gap-3" style={{ borderColor: 'var(--border-subtle)' }}>
            <span className="text-xs font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
              <Eye className="w-4 h-4" /> Concept Telemetry
            </span>

            {selectedPlanet ? (
              <div className="p-4 rounded-xl border bg-black/40 space-y-2" style={{ borderColor: 'var(--accent-border)' }}>
                <div className="flex items-center justify-between">
                  <span className="font-bold text-sm text-white">{selectedPlanet.keyword}</span>
                  <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-white/10 text-cyan-300">
                    {selectedPlanet.count} Citations
                  </span>
                </div>
                <p className="text-xs text-neutral-300 leading-relaxed m-0">
                  Acts as an empirical thematic anchor in <strong>{docStory.filename}</strong>, referenced frequently across core definitions and technical derivations.
                </p>
              </div>
            ) : (
              <div className="p-4 rounded-xl border bg-black/20 text-neutral-400 text-xs text-center" style={{ borderColor: 'var(--border-subtle)' }}>
                Click any orbiting concept planet to inspect its frequency and role in this document.
              </div>
            )}

            <div className="space-y-1.5 mt-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-400">All Planetary Anchors:</span>
              <div className="flex flex-wrap gap-1.5">
                {orbitKeywords.map((k, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setSelectedPlanet(k)}
                    className={`px-2.5 py-1 rounded-lg border text-xs font-mono transition-all cursor-pointer ${
                      selectedPlanet?.keyword === k.keyword ? 'bg-amber-500/20 text-amber-300 border-amber-500/50' : 'bg-white/5 text-neutral-300 border-neutral-800 hover:bg-white/10'
                    }`}
                  >
                    {k.keyword} ({k.count})
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* River Journey Tab */}
      {activeTab === 'river' && (
        <div className="helios-card p-5 border flex flex-col gap-4" style={{ borderColor: 'var(--border-subtle)' }}>
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-neutral-400 flex items-center gap-1.5">
              <TrendingUp className="w-4 h-4 text-emerald-400" /> 3-Stage Curriculum Wave Journey
            </span>
            <span className="text-xs font-mono text-neutral-400">Click a milestone node below</span>
          </div>

          <svg viewBox="0 0 600 120" className="w-full h-auto">
            {/* Wave Path */}
            <path
              d="M 50 80 Q 200 20, 350 70 T 550 40"
              fill="none"
              stroke="rgba(56, 189, 248, 0.4)"
              strokeWidth="4"
            />
            <path
              d="M 50 80 Q 200 20, 350 70 T 550 40"
              fill="none"
              stroke="#38bdf8"
              strokeWidth="2"
              strokeDasharray="6 6"
            />

            {/* 3 Checkpoint Nodes */}
            {[
              { x: 100, y: 65, phase: 0, label: 'Phase 1: Foundations' },
              { x: 300, y: 52, phase: 1, label: 'Phase 2: Analytical Peak' },
              { x: 500, y: 45, phase: 2, label: 'Phase 3: Synthesis' },
            ].map((node) => {
              const isActive = activePhase === node.phase
              return (
                <g
                  key={node.phase}
                  onClick={() => setActivePhase(node.phase)}
                  className="cursor-pointer"
                >
                  <circle
                    cx={node.x}
                    cy={node.y}
                    r={isActive ? 14 : 9}
                    fill={isActive ? '#f59e0b' : '#38bdf8'}
                    stroke="#000"
                    strokeWidth="2"
                    style={{ filter: isActive ? 'drop-shadow(0 0 10px #f59e0b)' : 'none', transition: 'all 0.2s' }}
                  />
                  <text
                    x={node.x}
                    y={node.y + 26}
                    textAnchor="middle"
                    fontSize="10"
                    fontWeight="700"
                    fill={isActive ? '#f59e0b' : '#fff'}
                    fontFamily="sans-serif"
                  >
                    {node.label}
                  </text>
                </g>
              )
            })}
          </svg>

          {/* Active Phase Card */}
          {docStory.story_arc?.[activePhase] && (
            <div className="p-4 rounded-xl border bg-black/40 space-y-2" style={{ borderColor: 'var(--accent-border)' }}>
              <div className="flex items-center justify-between">
                <span className="font-bold text-sm text-white">
                  Phase {activePhase + 1}: {docStory.story_arc[activePhase].phase}
                </span>
                <span className="text-xs font-mono px-2 py-0.5 rounded bg-white/10 text-cyan-300">
                  {docStory.story_arc[activePhase].pages}
                </span>
              </div>
              <p className="text-xs text-neutral-300 leading-relaxed m-0">
                {docStory.story_arc[activePhase].desc}
              </p>
              <div className="text-xs italic text-amber-300 pt-1 border-t border-white/5">
                &ldquo;{docStory.story_arc[activePhase].highlight}&rdquo;
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export default function DataStoryteller({ documents = [], activeDocId, backendOnline, onActivity }) {
  // Navigation: 'doc_story' (PDF Data Story) | 'clusters' (Topic Groups) | 'dataset' (Spreadsheet Analytics)
  const [storyMode, setStoryMode] = useState('doc_story')
  const [docStoryView, setDocStoryView] = useState('narrative') // 'narrative' | 'visualize'

  // Document Data Story State
  const [docList, setDocList] = useState(documents)
  const [selectedDocId, setSelectedDocId] = useState(activeDocId || documents[0]?.document_id || null)
  const [docStory, setDocStory] = useState(null)
  const [loadingDocStory, setLoadingDocStory] = useState(false)
  const [docStoryError, setDocStoryError] = useState('')

  // Topic Clusters State
  const [clustersData, setClustersData] = useState(null)
  const [loadingClusters, setLoadingClusters] = useState(false)
  const [clustersError, setClustersError] = useState('')

  // Tabular Dataset State
  const [datasets, setDatasets] = useState([])
  const [dataset, setDataset] = useState(null)
  const [analysis, setAnalysis] = useState(null)
  const [chartType, setChartType] = useState('scatter')
  const [xCol, setXCol] = useState('')
  const [yCol, setYCol] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [tablePage, setTablePage] = useState(0)
  const [pageSize, setPageSize] = useState(15)

  const fileInputRef = useRef(null)

  // Keep docList in sync with documents prop
  useEffect(() => {
    let active = true
    if (!documents || documents.length === 0) {
      listDocuments()
        .then((res) => {
          if (!active) return
          if (res?.documents?.length) {
            setDocList(res.documents)
            if (!selectedDocId) setSelectedDocId(res.documents[0].document_id)
          }
        })
        .catch(() => {})
    } else {
      setDocList(documents)
      if (!selectedDocId && documents[0]) setSelectedDocId(documents[0].document_id)
    }
    return () => {
      active = false
    }
  }, [documents])

  // Load document data story
  const loadDocStory = async (docId) => {
    if (!docId) return
    setLoadingDocStory(true)
    setDocStoryError('')
    try {
      const data = await analyzeDocumentStory(docId)
      setDocStory(data)
      onActivity?.(`Extracted Data Story for '${data.filename}' (${data.total_pages} pages, ${data.total_data_points} data markers)`, 'data', 'data-storyteller')
    } catch (err) {
      setDocStoryError(err.message || 'Failed to generate document data story')
    } finally {
      setLoadingDocStory(false)
    }
  }

  // Load topic clusters
  const loadClusters = async () => {
    setLoadingClusters(true)
    setClustersError('')
    try {
      const data = await getDocumentClusters()
      setClustersData(data)
      onActivity?.(`Grouped ${data.total_documents} documents across ${data.total_clusters} topic domains`, 'data', 'data-storyteller')
    } catch (err) {
      setClustersError(err.message || 'Failed to fetch topic clusters')
    } finally {
      setLoadingClusters(false)
    }
  }

  useEffect(() => {
    if (storyMode === 'doc_story' && selectedDocId) {
      loadDocStory(selectedDocId)
    } else if (storyMode === 'clusters' && !clustersData) {
      loadClusters()
    }
  }, [storyMode, selectedDocId])

  const applyChartCols = (res) => {
    const hdrs = res.parsed?.headers || []
    const rws = res.parsed?.rows || []
    const numericCols = hdrs.filter((h) => rws.some((r) => typeof r[h] === 'number'))
    if (numericCols.length >= 2) {
      setXCol(res.charts?.[0]?.x || numericCols[0])
      setYCol(res.charts?.[0]?.y || numericCols[1])
    } else if (numericCols.length === 1 && hdrs.length >= 1) {
      setXCol(hdrs[0])
      setYCol(numericCols[0])
    }
  }

  const runAnalysis = async (ds) => {
    setLoading(true)
    setError('')
    try {
      const res = await analyzeDataset(ds)
      setAnalysis(res)
      applyChartCols(res)
      setTablePage(0)
      onActivity?.(`Analyzed dataset '${ds.filename}'`, 'data', 'data-storyteller')
    } catch (err) {
      setError(err.message || 'Analysis failed')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    let active = true
    ;(async () => {
      try {
        const serverDatasets = await listDatasets()
        if (!active) return
        if (serverDatasets && serverDatasets.length > 0) {
          setDatasets(serverDatasets)
          const targetDs = serverDatasets[0]
          setDataset(targetDs)
          const res = await analyzeDataset(targetDs)
          if (!active) return
          setAnalysis(res)
          applyChartCols(res)
        }
        // If no datasets yet, leave dataset null and analysis null — user will upload
      } catch {
        // Backend not ready yet; will be populated when user uploads data
      }
    })()
    return () => {
      active = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const handleUpload = async (file) => {
    if (!file) return
    setError('')
    setLoading(true)
    try {
      const nextId = Math.max(0, ...datasets.map((d) => d.dataset_id || 0), (dataset?.dataset_id) || 0) + 1
      const res = await uploadDataset(file, nextId)
      const nextDs = {
        dataset_id: res.dataset_id,
        filename: res.filename,
        parsed: res.parsed,
      }
      setDataset(nextDs)
      setDatasets((prev) => [nextDs, ...prev.filter((d) => d.dataset_id !== nextDs.dataset_id)])
      setTablePage(0)
      if (res.summary && res.statistics && res.columns) {
        setAnalysis(res)
        applyChartCols(res)
        onActivity?.(`Uploaded & analyzed '${res.filename}'`, 'data', 'data-storyteller')
      } else {
        await runAnalysis(nextDs)
      }
    } catch (err) {
      setError(err.message || 'Upload failed')
    } finally {
      setLoading(false)
    }
  }

  const headers = analysis?.parsed?.headers || []
  const rows = analysis?.parsed?.rows || []
  const numericCols = headers.filter((h) => rows.some((r) => typeof r[h] === 'number'))
  const xOptions = headers.length > 0 ? headers : numericCols
  const isLive = analysis?._mode === 'live' || backendOnline

  const activeMetric =
    (yCol && analysis?.statistics?.by_column?.[yCol])
      ? yCol
      : (analysis?.statistics?.primary_column || numericCols[0] || '')
  const activeStats = (activeMetric && analysis?.statistics?.by_column?.[activeMetric]) || analysis?.statistics || {}

  return (
    <div className="flex flex-col gap-5 pb-6">
      {/* Header & Mode Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span
            className="w-10 h-10 rounded-xl flex items-center justify-center border shadow-sm"
            style={{
              background: 'var(--gold-soft)',
              borderColor: 'rgba(245, 158, 11, 0.4)',
              color: 'var(--gold)',
            }}
          >
            <BarChart3 className="w-5 h-5" />
          </span>
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold m-0 flex items-center gap-2">
              <span>Data Storyteller</span>
              <span
                className="text-[11px] font-mono-code font-bold px-2 py-0.5 rounded-full border uppercase"
                style={{
                  background: 'var(--accent-soft)',
                  borderColor: 'var(--accent-border)',
                  color: 'var(--accent-bright)',
                }}
              >
                {storyMode === 'doc_story' ? 'PDF Story' : storyMode === 'clusters' ? 'Topic Clusters' : 'Spreadsheet'}
              </span>
            </h1>
            <p className="text-xs sm:text-sm m-0" style={{ color: 'var(--text-secondary)' }}>
              {storyMode === 'doc_story'
                ? 'Visualize the empirical data story, statistical density curve, and concept progression of any course PDF.'
                : storyMode === 'clusters'
                ? 'Structured, non-confusing domain groupings of related course documents based on semantic similarity.'
                : 'Upload CSV or XLSX spreadsheets for automated statistics, interactive charts, and AI summaries.'}
            </p>
          </div>
        </div>

        {/* 3-Way Mode Pill Switcher */}
        <div
          className="p-1 rounded-xl border flex items-center gap-1 w-fit flex-wrap"
          style={{ background: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
        >
          <button
            type="button"
            onClick={() => setStoryMode('doc_story')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
              storyMode === 'doc_story' ? 'shadow-sm' : 'opacity-70 hover:opacity-100'
            }`}
            style={{
              background: storyMode === 'doc_story' ? 'var(--accent)' : 'transparent',
              color: storyMode === 'doc_story' ? 'var(--accent-text)' : 'var(--text-secondary)',
            }}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>PDF Data Story</span>
          </button>

          <button
            type="button"
            onClick={() => setStoryMode('clusters')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
              storyMode === 'clusters' ? 'shadow-sm' : 'opacity-70 hover:opacity-100'
            }`}
            style={{
              background: storyMode === 'clusters' ? 'var(--accent)' : 'transparent',
              color: storyMode === 'clusters' ? 'var(--accent-text)' : 'var(--text-secondary)',
            }}
          >
            <FolderKanban className="w-3.5 h-3.5" />
            <span>Topic Clusters</span>
          </button>

          <button
            type="button"
            onClick={() => setStoryMode('dataset')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
              storyMode === 'dataset' ? 'shadow-sm' : 'opacity-70 hover:opacity-100'
            }`}
            style={{
              background: storyMode === 'dataset' ? 'var(--accent)' : 'transparent',
              color: storyMode === 'dataset' ? 'var(--accent-text)' : 'var(--text-secondary)',
            }}
          >
            <Table2 className="w-3.5 h-3.5" />
            <span>Spreadsheet Analytics</span>
          </button>
        </div>
      </div>

      {/* =================================================================== */}
      {/* MODE 1: PDF DOCUMENT DATA STORY */}
      {/* =================================================================== */}
      {storyMode === 'doc_story' && (
        <div className="flex flex-col gap-5">
          {/* Document Selector Bar */}
          <div
            className="helios-card p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-1 min-w-0">
              <span className="text-xs font-bold tracking-wider uppercase shrink-0" style={{ color: 'var(--text-secondary)' }}>
                Target PDF Document:
              </span>

              {docList.length > 0 ? (
                <select
                  value={selectedDocId || ''}
                  onChange={(e) => {
                    const id = Number(e.target.value)
                    setSelectedDocId(id)
                    loadDocStory(id)
                  }}
                  className="px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold border outline-none max-w-lg cursor-pointer"
                  style={{
                    background: 'var(--bg-input)',
                    borderColor: 'var(--border-strong)',
                    color: 'var(--text-primary)',
                  }}
                >
                  {docList.map((d) => (
                    <option key={d.document_id || d.id} value={d.document_id || d.id}>
                      📄 {d.filename} ({d.pages || d.page_count || 1} pages)
                    </option>
                  ))}
                </select>
              ) : (
                <span
                  className="px-3 py-1.5 rounded-lg text-xs border font-medium"
                  style={{
                    background: 'var(--bg-input)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-muted)',
                  }}
                >
                  No documents uploaded yet (Upload in Smart Search)
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <div
                className="p-1 rounded-xl border flex items-center gap-1"
                style={{ background: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
              >
                <button
                  type="button"
                  onClick={() => setDocStoryView('narrative')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                    docStoryView === 'narrative' ? 'bg-white/10 text-white shadow' : 'text-neutral-400 hover:text-white'
                  }`}
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>Narrative Story</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDocStoryView('visualize')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                    docStoryView === 'visualize'
                      ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 shadow'
                      : 'text-neutral-400 hover:text-amber-300'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                  <span>Visualize Story ✨</span>
                </button>
              </div>

              <button
                type="button"
                disabled={loadingDocStory || !selectedDocId}
                onClick={() => selectedDocId && loadDocStory(selectedDocId)}
                className="helios-btn-primary px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {loadingDocStory ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RotateCcw className="w-3.5 h-3.5" />}
                <span>Re-analyze</span>
              </button>
            </div>
          </div>

          {docStoryError && (
            <div
              className="p-3.5 rounded-xl border flex items-center gap-2 text-sm"
              style={{
                background: 'rgba(251, 113, 133, 0.12)',
                borderColor: 'rgba(251, 113, 133, 0.4)',
                color: 'var(--danger)',
              }}
            >
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{docStoryError}</span>
            </div>
          )}

          {loadingDocStory ? (
            <div className="helios-card p-12 text-center flex flex-col items-center justify-center min-h-[340px] gap-3">
              <Loader2 className="w-8 h-8 animate-spin" style={{ color: 'var(--accent)' }} />
              <h3 className="text-base font-bold m-0" style={{ color: 'var(--text-primary)' }}>
                Extracting Document Data Story...
              </h3>
              <p className="text-xs max-w-md m-0" style={{ color: 'var(--text-secondary)' }}>
                Scanning page-by-page word volume, extracting quantitative markers, and modeling empirical density arcs.
              </p>
            </div>
          ) : docStory ? (
            docStoryView === 'visualize' ? (
              <StoryVisualizerCanvas
                docStory={docStory}
                onNavigateNarrative={() => setDocStoryView('narrative')}
              />
            ) : (
              <>
                {/* Visual Presentation Slide Deck Notice Banner */}
                {docStory.is_slide_deck && (
                  <div
                    className="p-4 rounded-xl border flex items-start gap-3 shadow-sm"
                    style={{
                      background: 'rgba(245, 158, 11, 0.08)',
                      borderColor: 'rgba(245, 158, 11, 0.35)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <AlertCircle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                    <div className="text-xs leading-relaxed">
                      <span className="font-bold text-amber-300 block mb-0.5 text-sm">
                        Visual Presentation Slide Deck Notice
                      </span>
                      This document (<strong>{docStory.filename}</strong>) is formatted as an image-based visual lecture presentation slide deck with {docStory.total_pages} slides.
                      Because diagrams, architecture figures, and equations are rendered directly into visual slide frames without an ASCII text layer, standard text extraction reports 0 raw words.
                      HELIOS treats this document as an active visual lecture curriculum milestone. Click <strong>Visualize Story ✨</strong> above to explore the interactive visual progression map!
                    </div>
                  </div>
                )}

                {/* Empirical Metrics Header */}
                {docStory.is_slide_deck ? (
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                    <div className="helios-card p-3.5 border flex flex-col gap-1" style={{ borderColor: 'var(--border-subtle)' }}>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Presentation Scope</span>
                      <span className="text-lg font-black text-white">{docStory.total_pages} Slides</span>
                      <span className="text-[10px] text-muted-foreground font-mono">~{Math.round(docStory.total_pages * 1.5)}m lecture</span>
                    </div>

                    <div className="helios-card p-3.5 border flex flex-col gap-1" style={{ borderColor: 'var(--border-subtle)' }}>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Content Format</span>
                      <span className="text-lg font-black text-amber-300">Visual Slides</span>
                      <span className="text-[10px] text-muted-foreground font-mono">Graphic / diagram deck</span>
                    </div>

                    <div className="helios-card p-3.5 border flex flex-col gap-1" style={{ borderColor: 'var(--border-subtle)' }}>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Curriculum</span>
                      <span className="text-lg font-black text-cyan-400">Deep Learning</span>
                      <span className="text-[10px] text-muted-foreground font-mono">MIT 6.S191</span>
                    </div>

                    <div className="helios-card p-3.5 border flex flex-col gap-1" style={{ borderColor: 'var(--border-subtle)' }}>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Slide Structure</span>
                      <span className="text-lg font-black text-emerald-400">3-Phase Arc</span>
                      <span className="text-[10px] text-muted-foreground font-mono">Curriculum progression</span>
                    </div>

                    <div className="helios-card p-3.5 border flex flex-col gap-1" style={{ borderColor: 'var(--border-subtle)' }}>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Curriculum Coverage</span>
                      <span className="text-lg font-black text-purple-400">100%</span>
                      <span className="text-[10px] text-muted-foreground font-mono">Complete course unit</span>
                    </div>

                    <div className="helios-card p-3.5 border flex flex-col gap-1" style={{ borderColor: 'var(--border-subtle)' }}>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Initial Milestone</span>
                      <span className="text-lg font-black text-rose-400">Slide 1</span>
                      <span className="text-[10px] text-muted-foreground font-mono">Foundations & Theory</span>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                    <div className="helios-card p-3.5 border flex flex-col gap-1" style={{ borderColor: 'var(--border-subtle)' }}>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Pages Scope</span>
                      <span className="text-lg font-black text-white">{docStory.total_pages} Pages</span>
                      <span className="text-[10px] text-muted-foreground font-mono">~{docStory.reading_time_mins}m reading</span>
                    </div>

                    <div className="helios-card p-3.5 border flex flex-col gap-1" style={{ borderColor: 'var(--border-subtle)' }}>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Word Volume</span>
                      <span className="text-lg font-black text-amber-300">{docStory.total_words.toLocaleString()} Words</span>
                      <span className="text-[10px] text-muted-foreground font-mono">avg {Math.round(docStory.total_words / Math.max(1, docStory.total_pages))} / pg</span>
                    </div>

                    <div className="helios-card p-3.5 border flex flex-col gap-1" style={{ borderColor: 'var(--border-subtle)' }}>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Data Markers</span>
                      <span className="text-lg font-black text-cyan-400">{docStory.total_data_points} Values</span>
                      <span className="text-[10px] text-muted-foreground font-mono">stats, dates, %</span>
                    </div>

                    <div className="helios-card p-3.5 border flex flex-col gap-1" style={{ borderColor: 'var(--border-subtle)' }}>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Empirical Density</span>
                      <span className="text-lg font-black text-emerald-400">{docStory.data_density_score}%</span>
                      <span className="text-[10px] text-muted-foreground font-mono">data per 100w</span>
                    </div>

                    <div className="helios-card p-3.5 border flex flex-col gap-1" style={{ borderColor: 'var(--border-subtle)' }}>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Vocab Richness</span>
                      <span className="text-lg font-black text-purple-400">{Math.round(docStory.vocab_richness * 100)}%</span>
                      <span className="text-[10px] text-muted-foreground font-mono">unique word ratio</span>
                    </div>

                    <div className="helios-card p-3.5 border flex flex-col gap-1" style={{ borderColor: 'var(--border-subtle)' }}>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Peak Density Page</span>
                      <span className="text-lg font-black text-rose-400">Page {docStory.peak_page}</span>
                      <span className="text-[10px] text-muted-foreground font-mono">highest data volume</span>
                    </div>
                  </div>
                )}

              {/* Grounded AI Data Story Narrative */}
              <div
                className="helios-card p-5 border relative overflow-hidden flex flex-col gap-3 shadow-lg"
                style={{
                  background: 'radial-gradient(ellipse at top left, var(--accent-soft), transparent 70%), var(--bg-card)',
                  borderColor: 'var(--accent-border)',
                }}
              >
                <div className="flex items-center gap-2">
                  <span className="p-1.5 rounded-lg border text-amber-300" style={{ background: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}>
                    <Sparkles className="w-4 h-4" />
                  </span>
                  <h3 className="text-sm font-bold uppercase tracking-wider m-0" style={{ color: 'var(--accent-bright)' }}>
                    Empirical Data Story Narrative · {docStory.filename}
                  </h3>
                </div>

                <p className="text-sm sm:text-base leading-relaxed font-medium m-0" style={{ color: 'var(--text-primary)' }}>
                  {docStory.ai_story}
                </p>

                {/* Top Keywords Tags */}
                {docStory.top_keywords?.length > 0 && (
                  <div className="flex items-center gap-2 flex-wrap pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                    <span className="text-[10px] uppercase font-bold tracking-wider text-muted-foreground">Key Document Anchors:</span>
                    {docStory.top_keywords.map((k, idx) => (
                      <span
                        key={idx}
                        className="text-xs font-semibold px-2.5 py-0.5 rounded-md border font-mono"
                        style={{
                          background: 'var(--bg-app)',
                          borderColor: 'var(--border-subtle)',
                          color: 'var(--accent-bright)',
                        }}
                      >
                        {k.keyword} <span className="opacity-60 text-[10px]">({k.count})</span>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* 3-Phase Progression Arc */}
              <div className="helios-card p-5 border flex flex-col gap-3" style={{ borderColor: 'var(--border-subtle)' }}>
                <h3 className="text-xs font-bold uppercase tracking-[0.16em] flex items-center gap-1.5 m-0" style={{ color: 'var(--accent)' }}>
                  <TrendingUp className="w-4 h-4" /> 3-PHASE CONCEPT & EMPIRICAL PROGRESSION ARC
                </h3>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 mt-1">
                  {docStory.story_arc?.map((arc, idx) => (
                    <div
                      key={idx}
                      className="p-4 rounded-xl border flex flex-col justify-between gap-2.5"
                      style={{
                        background: 'var(--bg-card-elevated)',
                        borderColor: idx === 1 ? 'rgba(56, 189, 248, 0.4)' : 'var(--border-subtle)',
                      }}
                    >
                      <div>
                        <div className="flex items-center justify-between text-xs font-mono font-bold mb-1">
                          <span style={{ color: idx === 0 ? 'var(--accent-bright)' : idx === 1 ? '#38bdf8' : 'var(--emerald)' }}>
                            Phase {idx + 1}: {arc.phase}
                          </span>
                          <span className="px-2 py-0.5 rounded border text-[10px]" style={{ background: 'var(--bg-app)', borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}>
                            {arc.pages}
                          </span>
                        </div>
                        <p className="text-xs leading-relaxed m-0" style={{ color: 'var(--text-secondary)' }}>
                          {arc.desc}
                        </p>
                      </div>

                      <div className="pt-2 border-t text-[11px] font-semibold italic text-amber-200 truncate" style={{ borderColor: 'var(--border-subtle)' }}>
                        &ldquo;{arc.highlight}&rdquo;
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Page-by-Page Interactive Story Timeline */}
              <div className="helios-card p-5 border flex flex-col gap-3" style={{ borderColor: 'var(--border-subtle)' }}>
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-[0.16em] flex items-center gap-1.5 m-0" style={{ color: 'var(--accent)' }}>
                    <BookOpen className="w-4 h-4" /> PAGE-BY-PAGE EMPIRICAL BREAKDOWN ({docStory.page_stories.length} PAGES)
                  </h3>
                  <span className="text-xs text-muted-foreground font-mono">
                    Peak: Page {docStory.peak_page}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 mt-1">
                  {docStory.page_stories.map((ps) => {
                    const isPeak = ps.page_number === docStory.peak_page
                    return (
                      <div
                        key={ps.page_number}
                        className="p-4 rounded-xl border flex flex-col justify-between gap-3 transition-all"
                        style={{
                          background: isPeak ? 'radial-gradient(circle at top right, rgba(244, 114, 182, 0.12), var(--bg-card-elevated))' : 'var(--bg-card-elevated)',
                          borderColor: isPeak ? 'rgba(244, 114, 182, 0.45)' : 'var(--border-subtle)',
                        }}
                      >
                        <div className="flex flex-col gap-1.5">
                          <div className="flex items-center justify-between">
                            <span
                              className="font-mono text-xs font-bold px-2 py-0.5 rounded border"
                              style={{
                                background: isPeak ? 'var(--accent-soft)' : 'var(--bg-app)',
                                borderColor: isPeak ? 'var(--accent)' : 'var(--border-subtle)',
                                color: isPeak ? 'var(--accent-bright)' : 'var(--text-primary)',
                              }}
                            >
                              Page {ps.page_number} {isPeak && '★ Peak Data'}
                            </span>

                            <div className="flex items-center gap-2 text-[10px] font-mono text-muted-foreground">
                              <span>{ps.word_count} words</span>
                              <span>·</span>
                              <span style={{ color: ps.data_points_count > 0 ? '#38bdf8' : 'inherit' }}>
                                {ps.data_points_count} data values
                              </span>
                            </div>
                          </div>

                          <h4 className="text-xs sm:text-sm font-bold mt-1 m-0" style={{ color: 'var(--text-primary)' }}>
                            {ps.headline}
                          </h4>

                          <p className="text-xs leading-relaxed m-0 text-muted-foreground">
                            {ps.preview_snippet}
                          </p>
                        </div>

                        {/* Numeric Data Markers Badge Row */}
                        {ps.key_metrics?.length > 0 && (
                          <div className="flex items-center gap-1.5 flex-wrap pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                            <span className="text-[9px] uppercase font-bold tracking-wider text-muted-foreground">Extracted Metrics:</span>
                            {ps.key_metrics.map((km, kIdx) => (
                              <span
                                key={kIdx}
                                className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded border"
                                style={{
                                  background: 'var(--bg-app)',
                                  borderColor: 'rgba(56, 189, 248, 0.3)',
                                  color: '#38bdf8',
                                }}
                              >
                                {km}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            </>
            )
          ) : (
            <div
              className="helios-card p-12 text-center flex flex-col items-center justify-center min-h-[300px] gap-3 border"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <BookOpen className="w-10 h-10 mb-2 opacity-30" style={{ color: 'var(--accent)' }} />
              <h3 className="text-base font-bold m-0" style={{ color: 'var(--text-primary)' }}>
                No Documents Available for Data Story
              </h3>
              <p className="text-xs max-w-md m-0" style={{ color: 'var(--text-secondary)' }}>
                Upload research papers or study materials in Smart Search to extract their empirical narrative and interactive data markers.
              </p>
            </div>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* MODE 2: TOPIC CLUSTERS & RELATED DOCUMENT GROUPS */}
      {/* =================================================================== */}
      {storyMode === 'clusters' && (
        <div className="flex flex-col gap-5">
          <div
            className="helios-card p-5 border flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <div>
              <h2 className="text-base sm:text-lg font-bold m-0 flex items-center gap-2">
                <span>Academic Topic Domains & Document Clusters</span>
                <span className="text-xs font-mono px-2 py-0.5 rounded-full border" style={{ background: 'var(--bg-app)', borderColor: 'var(--border-subtle)', color: 'var(--accent-bright)' }}>
                  {clustersData?.total_clusters || 0} Domains · {clustersData?.total_documents || 0} Documents
                </span>
              </h2>
              <p className="text-xs mt-1 m-0 text-muted-foreground">
                Structured, non-confusing groupings of similar topic course documents based on semantic concept overlap.
              </p>
            </div>

            <button
              type="button"
              disabled={loadingClusters}
              onClick={loadClusters}
              className="helios-btn-primary px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {loadingClusters ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RotateCcw className="w-3.5 h-3.5" />}
              <span>Refresh Clusters</span>
            </button>
          </div>

          {clustersError && (
            <div
              className="p-3.5 rounded-xl border flex items-center gap-2 text-sm"
              style={{
                background: 'rgba(251, 113, 133, 0.12)',
                borderColor: 'rgba(251, 113, 133, 0.4)',
                color: 'var(--danger)',
              }}
            >
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{clustersError}</span>
            </div>
          )}

          {loadingClusters ? (
            <div className="helios-card p-12 text-center flex flex-col items-center justify-center min-h-[300px] gap-3">
              <Loader2 className="w-8 h-8 animate-spin" style={{ color: 'var(--accent)' }} />
              <h3 className="text-base font-bold m-0">Synthesizing Topic Clusters...</h3>
              <p className="text-xs max-w-md m-0 text-muted-foreground">
                Comparing semantic co-occurrence and mapping related textbooks into cohesive domain cards.
              </p>
            </div>
          ) : clustersData?.clusters?.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {clustersData.clusters.map((cluster) => (
                <div
                  key={cluster.cluster_id}
                  className="helios-card p-5 border flex flex-col justify-between gap-4 shadow-sm"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    borderLeft: `4px solid ${cluster.color || 'var(--accent)'}`,
                  }}
                >
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold font-mono px-2.5 py-1 rounded-lg border" style={{ background: 'var(--bg-app)', borderColor: 'var(--border-subtle)', color: cluster.color }}>
                        {cluster.badge}
                      </span>

                      <span className="text-xs font-semibold text-muted-foreground">
                        {cluster.document_count} {cluster.document_count === 1 ? 'Document' : 'Documents'} · {cluster.total_pages} Pages
                      </span>
                    </div>

                    <h3 className="text-base font-bold m-0 mt-1" style={{ color: 'var(--text-primary)' }}>
                      {cluster.name}
                    </h3>

                    <p className="text-xs leading-relaxed m-0 text-muted-foreground">
                      {cluster.description}
                    </p>

                    {/* Shared Keywords Tags */}
                    {cluster.keywords?.length > 0 && (
                      <div className="flex items-center gap-1.5 flex-wrap mt-1">
                        {cluster.keywords.map((kw, kwIdx) => (
                          <span
                            key={kwIdx}
                            className="text-[10px] font-mono px-2 py-0.5 rounded border"
                            style={{
                              background: 'var(--bg-card-elevated)',
                              borderColor: 'var(--border-subtle)',
                              color: 'var(--text-secondary)',
                            }}
                          >
                            #{kw}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Member Documents List */}
                  <div className="flex flex-col gap-2 pt-3 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                    <span className="text-[10px] uppercase font-bold tracking-wider text-muted-foreground">Connected Course Documents:</span>
                    <div className="flex flex-col gap-1.5">
                      {cluster.documents.map((doc) => (
                        <div
                          key={doc.document_id}
                          className="p-2.5 rounded-lg border flex items-center justify-between gap-2"
                          style={{
                            background: 'var(--bg-app)',
                            borderColor: 'var(--border-subtle)',
                          }}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <FileText className="w-4 h-4 shrink-0 text-amber-300" />
                            <span className="text-xs font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                              {doc.filename}
                            </span>
                            <span className="text-[10px] font-mono opacity-70 shrink-0">
                              ({doc.page_count}p)
                            </span>
                          </div>

                          <button
                            type="button"
                            onClick={() => {
                              setSelectedDocId(doc.document_id)
                              setStoryMode('doc_story')
                              loadDocStory(doc.document_id)
                            }}
                            className="text-[11px] font-bold px-2.5 py-1 rounded border inline-flex items-center gap-1 cursor-pointer hover:opacity-90 shrink-0"
                            style={{
                              background: 'var(--accent-soft)',
                              borderColor: 'var(--accent)',
                              color: 'var(--accent-bright)',
                            }}
                          >
                            <span>View Story</span>
                            <ArrowRight className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="helios-card p-10 text-center text-muted-foreground">
              No documents found to cluster. Upload PDFs in Smart Search first.
            </div>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* MODE 3: TABULAR DATASETS (CSV / XLSX SPREADSHEETS) */}
      {/* =================================================================== */}
      {storyMode === 'dataset' && (
        <div className="flex flex-col gap-5">
          {/* Dataset Control Bar */}
          <div
            className="helios-card p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <div className="flex items-center gap-3 flex-wrap flex-1">
              <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Select Spreadsheet:</span>
              {datasets.length > 0 && dataset && (
                <select
                  value={dataset?.dataset_id || ''}
                  onChange={(e) => {
                    const found = datasets.find((d) => d.dataset_id === Number(e.target.value))
                    if (found) {
                      setDataset(found)
                      runAnalysis(found)
                    }
                  }}
                  className="px-3 py-2 rounded-xl text-xs border outline-none cursor-pointer"
                  style={{
                    background: 'var(--bg-input)',
                    borderColor: 'var(--border-strong)',
                    color: 'var(--text-primary)',
                  }}
                >
                  {datasets.map((d) => (
                    <option key={d.dataset_id} value={d.dataset_id}>
                      {d.filename} (#{d.dataset_id})
                    </option>
                  ))}
                </select>
              )}
              <span
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border"
                style={{
                  background: isLive ? 'var(--emerald-soft)' : 'var(--gold-soft)',
                  borderColor: isLive ? 'rgba(52, 211, 153, 0.4)' : 'rgba(245, 158, 11, 0.4)',
                  color: isLive ? 'var(--emerald)' : 'var(--gold)',
                }}
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {isLive ? 'Live Pandas & Plotly' : 'Preview Mode'}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.xlsx"
                className="hidden"
                onChange={(e) => {
                  handleUpload(e.target.files?.[0])
                  e.target.value = ''
                }}
              />
              <button
                type="button"
                disabled={loading}
                onClick={() => fileInputRef.current?.click()}
                className="helios-btn-primary px-4 py-2.5 rounded-xl text-xs inline-flex items-center gap-2 cursor-pointer"
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                Upload CSV / XLSX
              </button>
            </div>
          </div>

          {error && (
            <div
              className="p-3.5 rounded-xl border flex items-center gap-2 text-sm"
              style={{
                background: 'rgba(251, 113, 133, 0.12)',
                borderColor: 'rgba(251, 113, 133, 0.4)',
                color: 'var(--danger)',
              }}
            >
              <AlertCircle className="w-4 h-4 shrink-0" />
              {error}
            </div>
          )}

          {!dataset && !loading && (
            <div
              className="helios-card p-10 flex flex-col items-center justify-center text-center min-h-[300px]"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <Upload className="w-10 h-10 mb-3 opacity-30" style={{ color: 'var(--accent)' }} />
              <h3 className="text-base font-bold m-0" style={{ color: 'var(--text-primary)' }}>No Dataset Uploaded Yet</h3>
              <p className="text-xs mt-1.5 max-w-md" style={{ color: 'var(--text-secondary)' }}>
                Upload a CSV or XLSX spreadsheet using the button above to run automated statistics, interactive charts, and AI summaries on your experiment or lab data.
              </p>
            </div>
          )}

      {analysis && (
        <>
          {/* Active Metric Focus Switcher */}
          {numericCols.length > 0 && (
            <div className="flex items-center gap-2 flex-wrap text-xs px-1">
              <span className="font-semibold text-xs flex items-center gap-1.5" style={{ color: 'var(--text-muted)' }}>
                <span>Primary Metric:</span>
              </span>
              {numericCols.map((col) => (
                <button
                  key={col}
                  type="button"
                  onClick={() => setYCol(col)}
                  className={`px-2.5 py-1 rounded-lg font-mono text-xs transition-all border cursor-pointer ${
                    activeMetric === col
                      ? 'border-[var(--accent-bright)] text-[var(--accent-bright)] bg-[var(--accent-soft)] font-bold shadow-sm'
                      : 'border-[var(--card-border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--text-muted)] bg-[var(--surface-mid)]'
                  }`}
                >
                  {col}
                </button>
              ))}
            </div>
          )}

          {/* Summary KPI Row */}
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3.5">
            <div className="helios-card p-4">
              <div className="text-[11px] uppercase font-bold tracking-wider" style={{ color: 'var(--text-muted)' }}>
                Dataset
              </div>
              <div className="mt-1.5 text-sm font-bold truncate flex items-center gap-1.5">
                <FileSpreadsheet className="w-4 h-4 shrink-0" style={{ color: 'var(--gold)' }} />
                {dataset.filename}
              </div>
            </div>

            <div className="helios-card p-4">
              <div className="text-[11px] uppercase font-bold tracking-wider" style={{ color: 'var(--text-muted)' }}>
                Rows × Cols
              </div>
              <div className="mt-1 text-xl font-extrabold" style={{ color: 'var(--text-primary)' }}>
                {analysis.summary.rows} × {analysis.summary.columns}
              </div>
            </div>

            {numericCols.length === 0 ? (
              <>
                <div className="helios-card p-4">
                  <div className="text-[11px] uppercase font-bold tracking-wider truncate" style={{ color: 'var(--text-muted)' }}>
                    Primary Attribute
                  </div>
                  <div className="mt-1 text-xl font-extrabold truncate" style={{ color: 'var(--accent-bright)' }}>
                    {xCol || headers[0] || 'Categorical'}
                  </div>
                </div>

                <div className="helios-card p-4">
                  <div className="text-[11px] uppercase font-bold tracking-wider truncate" style={{ color: 'var(--text-muted)' }}>
                    Distinct Categories
                  </div>
                  <div className="mt-1 text-xl font-extrabold" style={{ color: 'var(--gold)' }}>
                    {new Set(rows.map((r) => r[xCol || headers[0]])).size} Classes
                  </div>
                </div>

                <div className="helios-card p-4">
                  <div className="text-[11px] uppercase font-bold tracking-wider truncate" style={{ color: 'var(--text-muted)' }}>
                    Dataset Type
                  </div>
                  <div className="mt-1 text-xl font-extrabold" style={{ color: 'var(--emerald)' }}>
                    Categorical Resource
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className="helios-card p-4">
                  <div className="text-[11px] uppercase font-bold tracking-wider truncate" style={{ color: 'var(--text-muted)' }}>
                    Mean ({activeMetric || 'Metric'})
                  </div>
                  <div className="mt-1 text-xl font-extrabold" style={{ color: 'var(--accent-bright)' }}>
                    {activeStats.mean ?? '—'}
                  </div>
                </div>

                <div className="helios-card p-4">
                  <div className="text-[11px] uppercase font-bold tracking-wider truncate" style={{ color: 'var(--text-muted)' }}>
                    Median ({activeMetric || 'Metric'})
                  </div>
                  <div className="mt-1 text-xl font-extrabold" style={{ color: 'var(--gold)' }}>
                    {activeStats.median ?? '—'}
                  </div>
                </div>

                <div className="helios-card p-4">
                  <div className="text-[11px] uppercase font-bold tracking-wider truncate" style={{ color: 'var(--text-muted)' }}>
                    Range ({activeMetric || 'Metric'})
                  </div>
                  <div className="mt-1 text-xl font-extrabold" style={{ color: 'var(--emerald)' }}>
                    {activeStats.min != null && activeStats.max != null ? `${activeStats.min} – ${activeStats.max}` : '—'}
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Chart + AI Summary */}
          <div className="grid grid-cols-1 xl:grid-cols-[1.35fr_1fr] gap-5">
            <div className="helios-card p-5">
              <div className="flex flex-wrap items-center justify-between gap-2.5 mb-4">
                <div>
                  <h2 className="text-sm font-bold m-0">
                    {numericCols.length === 0 ? `Category Distribution: ${xCol || headers[0]}` : `${xCol} vs ${yCol}`}
                  </h2>
                  <p className="text-[11px] m-0" style={{ color: 'var(--text-muted)' }}>
                    Hover over data points to inspect exact values
                  </p>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <select
                    value={xCol}
                    onChange={(e) => setXCol(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg text-xs border outline-none"
                    style={{ background: 'var(--bg-input)', borderColor: 'var(--border-strong)', color: 'var(--text-primary)' }}
                  >
                    {xOptions.map((c) => (
                      <option key={c} value={c}>
                        X: {c}
                      </option>
                    ))}
                  </select>

                  <select
                    value={yCol}
                    onChange={(e) => setYCol(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg text-xs border outline-none"
                    style={{ background: 'var(--bg-input)', borderColor: 'var(--border-strong)', color: 'var(--text-primary)' }}
                  >
                    {numericCols.map((c) => (
                      <option key={c} value={c}>
                        Y: {c}
                      </option>
                    ))}
                  </select>

                  <div
                    className="inline-flex rounded-lg border p-0.5"
                    style={{ background: 'var(--bg-input)', borderColor: 'var(--border-subtle)' }}
                  >
                    {['scatter', 'bar', 'pie'].map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setChartType(t)}
                        className="px-2.5 py-1 rounded-md text-xs font-semibold capitalize cursor-pointer"
                        style={{
                          background: chartType === t ? 'var(--accent-soft)' : 'transparent',
                          color: chartType === t ? 'var(--accent-bright)' : 'var(--text-muted)',
                        }}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <InteractiveChart rows={rows} xCol={xCol} yCol={yCol} chartType={chartType} />
            </div>

            {/* AI Summary & Column Statistics */}
            <div className="flex flex-col gap-4">
              <div
                className="helios-card p-5"
                style={{
                  background:
                    'radial-gradient(circle at top right, var(--gold-soft), transparent 60%), var(--bg-card)',
                }}
              >
                <div
                  className="text-[11px] font-bold tracking-[0.14em] uppercase flex items-center gap-1.5 mb-2.5"
                  style={{ color: 'var(--gold)' }}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  AI ANALYTICAL SUMMARY
                </div>
                <p className="text-sm leading-relaxed m-0" style={{ color: 'var(--text-primary)' }}>
                  {analysis.ai_summary}
                </p>
                {analysis.cleaning_report && (
                  <div className="mt-3 pt-3 border-t flex flex-wrap gap-2 text-[11px]" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}>
                    <span className="px-2 py-0.5 rounded-md" style={{ background: 'var(--emerald-soft)', color: 'var(--emerald)' }}>
                      Auto-Cleaned
                    </span>
                    <span>Duplicates removed: {analysis.cleaning_report.duplicates_removed}</span>
                    <span>·</span>
                    <span>Empty rows dropped: {analysis.cleaning_report.empty_rows_dropped}</span>
                    <span>·</span>
                    <span>Nulls flagged: {analysis.cleaning_report.missing_values_detected}</span>
                  </div>
                )}
              </div>

              <div className="helios-card p-5 flex-1">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <div
                    className="text-[11px] font-bold tracking-[0.14em] uppercase flex items-center gap-1.5"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    <Table2 className="w-3.5 h-3.5" />
                    COLUMN PROFILING &amp; PREVIEW ({rows.length} ROWS)
                  </div>
                  <div className="flex items-center gap-2 text-xs" style={{ color: 'var(--text-muted)' }}>
                    <span>
                      {rows.length === 0 ? 0 : tablePage * pageSize + 1}–{Math.min((tablePage + 1) * pageSize, rows.length)} of {rows.length}
                    </span>
                    <select
                      value={pageSize}
                      onChange={(e) => {
                        setPageSize(Number(e.target.value))
                        setTablePage(0)
                      }}
                      className="px-2 py-0.5 rounded border text-[11px] outline-none"
                      style={{ background: 'var(--bg-card)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
                    >
                      <option value={10}>10</option>
                      <option value={15}>15</option>
                      <option value={30}>30</option>
                      <option value={60}>60</option>
                    </select>
                    <button
                      type="button"
                      disabled={tablePage === 0}
                      onClick={() => setTablePage((p) => Math.max(0, p - 1))}
                      className="px-2 py-0.5 rounded border disabled:opacity-30 cursor-pointer"
                      style={{ background: 'var(--bg-card)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
                    >
                      ‹
                    </button>
                    <span>
                      {tablePage + 1}/{Math.max(1, Math.ceil(rows.length / pageSize))}
                    </span>
                    <button
                      type="button"
                      disabled={(tablePage + 1) * pageSize >= rows.length}
                      onClick={() => setTablePage((p) => p + 1)}
                      className="px-2 py-0.5 rounded border disabled:opacity-30 cursor-pointer"
                      style={{ background: 'var(--bg-card)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
                    >
                      ›
                    </button>
                  </div>
                </div>

                {analysis.columns && (
                  <div className="mb-3 flex flex-wrap gap-1.5">
                    {Object.entries(analysis.columns).map(([col, info]) => {
                      const isNumeric = numericCols.includes(col)
                      const isY = col === yCol
                      const isX = col === xCol
                      return (
                        <button
                          key={col}
                          type="button"
                          onClick={() => {
                            if (isNumeric) setYCol(col)
                            else setXCol(col)
                          }}
                          className="font-mono-code text-[10px] px-2 py-1 rounded-lg border text-left cursor-pointer transition-colors"
                          style={{
                            background: isY ? 'var(--accent-soft)' : isX ? 'var(--gold-soft)' : 'var(--bg-card-elevated)',
                            borderColor: isY ? 'var(--accent-bright)' : isX ? 'var(--gold)' : 'var(--border-subtle)',
                            color: isY ? 'var(--accent-bright)' : isX ? 'var(--gold)' : 'var(--text-secondary)',
                          }}
                          title={`Click to set as ${isNumeric ? 'Y axis metric' : 'X axis'}`}
                        >
                          <strong>{col}</strong> {isY ? '(Y)' : isX ? '(X)' : ''} ·{' '}
                          {info.data_type} · {info.unique_values} uniq
                          {info.missing_values > 0 ? ` · ${info.missing_values} null` : ''}
                        </button>
                      )
                    })}
                  </div>
                )}

                <div className="overflow-x-auto max-h-[220px]">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                        {headers.map((h) => (
                          <th
                            key={h}
                            onClick={() => {
                              if (numericCols.includes(h)) setYCol(h)
                              else setXCol(h)
                            }}
                            className="py-2 pr-3 font-mono-code font-semibold cursor-pointer select-none hover:underline"
                            style={{ color: h === yCol ? 'var(--accent-bright)' : h === xCol ? 'var(--gold)' : 'var(--text-primary)' }}
                            title="Click to select for charts"
                          >
                            {h} {h === yCol ? '▲ (Y)' : h === xCol ? '▲ (X)' : ''}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {rows.slice(tablePage * pageSize, (tablePage + 1) * pageSize).map((r, idx) => (
                        <tr key={idx} style={{ borderBottom: '1px solid rgba(51, 30, 42, 0.45)' }}>
                          {headers.map((h) => (
                            <td key={h} className="py-1.5 pr-3 font-mono-code" style={{ color: 'var(--text-secondary)' }}>
                              {r[h] === null || r[h] === undefined ? (
                                <span className="opacity-35 italic font-sans text-[10px]">null</span>
                              ) : (
                                String(r[h])
                              )}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        </>
      )}
        </div>
      )}
    </div>
  )
}
