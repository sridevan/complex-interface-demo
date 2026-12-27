import React, { useEffect, useMemo, useState } from 'react'
import Hint, { helpHint } from '../components/Hint.jsx'
import MotionViewer from './MotionViewer.jsx'
import { EXCLUDED, chainName, describeSegments, loadMotion, loadStructure, membership } from './motionData'
import './motions.css'

// The extended representative comparison: the global superposition as before, plus two views of where
// the difference lies. ICARUS2 supplies the rigid regions; every similarity figure stays US-align's.
//
// Terminology is load-bearing. "Structural group" (1, 2, 3) is a set of assemblies; "rigid region"
// (I, II) is a set of residues, found for one pair. Differences are differences between two
// experimental structures: nothing here says that anything moved, opened or was activated.

// Regions are numbered, never named after a function: coordinates cannot say what a region is. A Pfam
// domain is attached beside the number when the data script finds enough overlap (see name_region).
//
// Regions found for the pair, and those carried over from another pair, never share a colour or a view. None is a
// structural-group colour. Checked with the dataviz validator on white, all pairs: blue/amber and
// teal/violet both clear the colour-vision floor; amber is under 3:1, so every use is labelled.
const COLORS = { automatic: ['#0072B2', '#E69F00'], derived: ['#00806A', '#7A4FB5'] }
const NEUTRAL = '#c3c9d0'         // the other structure
const UNASSIGNED = '#6b7480'      // residues of the coloured structure outside every region
const MIN_TURN = 5                // degrees; below this the turn is "<5°" and no axis is drawn

const VIEWS = [['global', 'Global superposition'], ['regions', 'Rigid regions'],
               ['placement', 'Relative placement']]
const T = {
  region: 'Residues that fit the other structure well with one shared superposition. Found by ICARUS2 '
    + 'separately for each pair of structures and numbered by size. Not necessarily a protein domain.',
  overlay: 'Backbone fit of this region in the global superposition.',
  alone: 'Backbone fit of this region when it is superposed by itself. Much lower than in the overlay '
    + 'means the region keeps its shape but is placed differently.',
  hold: 'Superposes the two assemblies on this region only. Both keep their experimental shape.',
  turn: 'Rotation that would bring the region onto its counterpart once the held region is superposed. '
    + 'Below 5° it is given as <5° and no axis is drawn.',
  axial: 'Part of the displacement that runs along the rotation axis. For this channel the axis is the '
    + 'four-fold symmetry axis, so the value is meaningful even for a very small rotation.',
  shift: 'Distance between the two positions of the region\'s centre (mean of its Cα atoms).',
}
const HELP = {
  global: [['What you see', 'The two representatives, each in its structural group\'s colour, as placed '
    + 'on this page\'s common reference.'],
    ['Figures', 'From the pairwise US-align comparison the matrix shows.']],
  regions: [['Rigid region', T.region],
    ['What you see', 'The selected group\'s representative coloured by region, the other in light grey, '
      + 'in the global superposition. Dark grey residues belong to no region.'],
    ['Exploring', 'Hover a row or a track to highlight a region, click to keep it. Focus zooms to it, '
      + 'Isolate hides the rest.']],
  placement: [['Relative placement', 'How the other regions sit when one region is held fixed. A '
    + 'difference between two experimental structures, not a path or a direction of motion.'],
    ['Hold fixed', T.hold],
    ['Arrow', 'The centre shift, from the coloured structure to the grey one. Drawn beside the region, '
      + 'at true length and direction, because the centre itself is buried.']],
}
const deg = (t) => (t < MIN_TURN ? '<5°' : `${Math.round(t)}°`)
const A = (x, n = 1) => `${x.toFixed(n)} Å`
// Hovering repaints two structures, so a pointer crossing the table should not repaint for each row.
function useDebounced(value, ms) {
  const [v, set] = useState(value)
  useEffect(() => { const t = setTimeout(() => set(value), ms); return () => clearTimeout(t) }, [value, ms])
  return v
}
const mix = (hex) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * 0.22 + 255 * 0.78)
  .toString(16).padStart(2, '0')).join('')

export default function MotionComparison({ basePath, selected, other, others, comparison,
                                           orientBy, onWith, onSwap, onExit }) {
  const a = selected.representative, b = other.representative
  const [loaded, setLoaded] = useState(null)       // the last complete pair; kept while the next loads
  const [error, setError] = useState(null)
  const [wanted, setWanted] = useState('global')   // the view asked for; a pair may not offer it
  const [wantedSource, setSource] = useState('automatic')   // or 'derived'
  const [held, setHeld] = useState(null)
  const [pinned, setPinned] = useState(null)
  const [hovered, setHovered] = useState(null)
  const [isolated, setIsolated] = useState(null)
  const [arrow, setArrow] = useState(true)
  const [axis, setAxis] = useState(true)
  const [focus, setFocus] = useState({ seq: 0, id: null })
  const lit = useDebounced(hovered, 70) ?? pinned

  useEffect(() => {
    let off = false
    setError(null)
    Promise.all([loadStructure(basePath, a), loadStructure(basePath, b), loadStructure(basePath, orientBy),
                 loadMotion(a, b).catch((e) => ({ failed: String(e.message || e) }))])
      .then(([sa, sb, so, motion]) => { if (!off) setLoaded({ a, b, sa, sb, so, motion }) })
      .catch((e) => { if (!off) setError(String(e)) })
    return () => { off = true }
  }, [a, b, basePath, orientBy])
  useEffect(() => { setPinned(null); setHovered(null); setIsolated(null); setHeld(null) }, [a, b, wantedSource])

  const ready = loaded && loaded.a === a && loaded.b === b
  const motion = ready && !loaded.motion.failed ? loaded.motion : null
  const source = motion?.derived ? wantedSource : 'automatic'
  const donor = motion?.derived?.source_pair.join(' / ')
  const block = motion ? motion[source] : null
  const excluded = motion && source === 'automatic' ? motion.excluded : []
  const canPlace = !!block && Object.keys(block.motions).length > 0
  const view = !motion ? 'global' : wanted === 'placement' && !canPlace ? 'regions' : wanted
  const regions = block ? block.regions.map((r, i) => ({ ...r, color: COLORS[source][i] || UNASSIGNED })) : []
  const hold = view === 'placement' ? regions.find((r) => r.id === held) || regions[0] : null
  const member = useMemo(() => (block ? membership(block, excluded, loaded.sa) : null), [block, loaded])   // eslint-disable-line

  // --- what is drawn ------------------------------------------------------------------------------
  const colorOf = Object.fromEntries(regions.map((r) => [r.id, r.color]))
  const paintKey = [a, b, view, source, view === 'global' ? '' : `${lit}|${isolated}`,
                    ...comparison.entries.map((e) => e.color)].join(':')
  const paintColoured = (key) => {
    if (view === 'global') return comparison.entries[0].color
    const id = member.coloured.get(key)
    if (isolated && id !== isolated) return null
    const c = colorOf[id] || UNASSIGNED
    return lit && id !== lit ? mix(c) : c
  }
  const paintNeutral = (key) => {
    if (view === 'global') return comparison.entries[1].color
    const id = member.neutral.get(key)
    if (isolated && id !== isolated) return null
    return lit && id !== lit ? mix(NEUTRAL) : NEUTRAL
  }
  const compared = hold ? regions.filter((r) => r.id !== hold.id)
    .map((r) => ({ ...r, m: block.motions[`${hold.id}>${r.id}`] })) : []
  const anyAxis = compared.some((r) => r.m.turn >= MIN_TURN)
  const shapes = compared.filter((r) => !isolated || isolated === r.id).flatMap((r) => {
    const { m } = r, out = []
    if (arrow) out.push({ kind: 'arrow', from: m.start, to: m.end, color: '#15191f', label: A(m.shift),
                         beside: (k) => member.coloured.get(k) === r.id })
    if (axis && m.turn >= MIN_TURN) {
      out.push({ kind: 'axis', color: r.color, from: m.point.map((p, i) => p - 45 * m.axis[i]),
                 to: m.point.map((p, i) => p + 45 * m.axis[i]) })
    }
    return out
  })
  const focusOn = (id) => { setPinned(id); setFocus((f) => ({ seq: f.seq + 1, id })) }
  const nm = (r) => `Region ${r.id}`
  const Name = ({ r }) => <><span className="cs-swatch" style={{ background: r.color }} />{nm(r)}</>
  const pct = (x) => `${Math.round(100 * x)}%`
  const Domain = ({ r }) => r.name && (
    <div className="mo-domain">{r.name} <Hint width={310} text={'Overlap with Pfam domains, in PDBe\'s mapping. '
      + r.domains.map((d) => `${d.name} (${d.accession}, "${d.title}"), residues ${d.first}-${d.last}: holds ${pct(d.of_region)} of the region, `
        + `and the region covers ${pct(d.of_domain)} of it.`).join(' ')
      + ` "Part of" is used when less than ${pct(motion.domains.threshold)} of the domain is covered, a cut-off chosen for this page.`} /></div>
  )
  const row = (r) => ({
    className: [pinned === r.id && 'on', lit && lit !== r.id && 'dim'].filter(Boolean).join(' ') || undefined,
    onMouseEnter: () => setHovered(r.id), onMouseLeave: () => setHovered(null) })
  const actions = (r) => (
    <td className="mo-actions">
      <button type="button" className="cs-linkbtn" onClick={() => focusOn(r.id)}>Focus</button>
      <button type="button" className="cs-linkbtn" aria-pressed={isolated === r.id}
              onClick={() => setIsolated(isolated === r.id ? null : r.id)}>
        {isolated === r.id ? 'Show all' : 'Isolate'}
      </button>
    </td>
  )
  const pick = (r) => (
    <button type="button" className="mo-pick" aria-pressed={pinned === r.id}
            title={pinned === r.id ? 'Click to release' : 'Click to keep highlighted'}
            onClick={() => setPinned(pinned === r.id ? null : r.id)}
            onFocus={() => setHovered(r.id)} onBlur={() => setHovered(null)}><Name r={r} /></button>
  )

  const nChains = ready ? Object.keys(loaded.sa.chains).length : 0
  const one = source === 'automatic' && regions.length === 1

  return (
    <>
      <div className="card cs-viewer mo-card">
        <h2>Representative comparison {helpHint(HELP[view])}</h2>
        <p className="note">{selected.label} vs {other.name}</p>
        <div className="mo-extras">
          <div className="sg-compare on">
            <div className="sg-compare-reps">
              {[[selected, comparison.entries[0]], [other, comparison.entries[1]]].map(([g, e], i) => (
                <div key={i} className="sg-compare-rep">
                  <span className="sg-dot" style={{ '--g': e.color }} />
                  {i === 0 ? <span>{g.label}</span> : (
                    <select aria-label="Compare with" value={other.id} onChange={(ev) => onWith(Number(ev.target.value))}>
                      {others.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                    </select>
                  )}
                  <b className="mono">{e.assembly_id}</b>
                  {view !== 'global' && <span className="mo-role">{i === 0 ? 'coloured' : 'light grey'}</span>}
                </div>
              ))}
            </div>
            {view === 'global' && (
              <div className="sg-compare-metrics">
                <span><i>TM-score</i><b>{comparison.tm.toFixed(3)}</b></span>
                <span><i>1 − TM-score</i><b>{comparison.dissimilarity.toFixed(3)}</b></span>
                {comparison.rmsd != null && <span><i>RMSD</i><b>{A(comparison.rmsd, 2)}</b></span>}
                <Hint width={300} text={'US-align, between these two representatives. TM-score is averaged '
                  + 'over both directions. RMSD is over the aligned backbone.'
                  + (motion ? ` The structures are drawn on the page's common reference, where the fit is `
                    + `${A(motion.overlay.rmsd)}; the best possible for this pair is ${A(motion.overlay.best)}.` : '')} />
              </div>
            )}
            <span className="mo-nav">
              <button type="button" className="sg-compare-back" onClick={onSwap}
                      title={`Select ${other.name} and colour its representative instead`}>Swap</button>
              <button type="button" className="sg-compare-back" onClick={onExit}>← Back to group view</button>
            </span>
          </div>
          <div className="mo-tabs" role="tablist" aria-label="Comparison view">
            {VIEWS.map(([k, label]) => {
              const off = k !== 'global' && (!motion || (k === 'placement' && !canPlace))
              return (
                <button key={k} type="button" role="tab" aria-selected={view === k} disabled={off}
                        title={off && motion ? 'Needs at least two rigid regions. Regions from another pair can be used instead.' : undefined}
                        onClick={() => setWanted(k)}>{label}</button>
              )
            })}
          </div>
          {hold && (
            <div className="mo-controls">
              <span className="mo-seg" role="radiogroup" aria-label="Hold fixed">
                <span className="mo-lab">Hold fixed <Hint text={T.hold} /></span>
                {regions.map((r) => (
                  <button key={r.id} type="button" role="radio" aria-checked={hold.id === r.id}
                          onClick={() => setHeld(r.id)}><Name r={r} /></button>
                ))}
              </span>
              <label><input type="checkbox" checked={arrow} onChange={(e) => setArrow(e.target.checked)} /> Displacement arrow</label>
              <label className={anyAxis ? undefined : 'off'}
                     title={anyAxis ? undefined : 'Not drawn: every rotation here is below 5°'}>
                <input type="checkbox" checked={axis && anyAxis} disabled={!anyAxis}
                       onChange={(e) => setAxis(e.target.checked)} /> Rotation axis</label>
              <button type="button" className="cs-linkbtn" onClick={() => setWanted('global')}>Restore global superposition</button>
            </div>
          )}
          {ready && loaded.motion.failed && (
            <p className="cs-notice">Rigid regions are not available for this pair.</p>
          )}
        </div>
        {error && <p className="note" style={{ color: '#b1442f' }}>{error}</p>}
        {ready ? (
          <MotionViewer coloured={{ structure: loaded.sa, paint: paintColoured }}
                        neutral={{ structure: loaded.sb, paint: paintNeutral }}
                        matrix={hold ? hold.matrix : null} paintKey={paintKey} shapes={shapes}
                        orientBy={loaded.so}
                        focus={{ seq: focus.seq, has: (k) => member?.coloured.get(k) === focus.id }}
                        legend={view === 'global' ? comparison.entries.map((e) => (
                          <div key={e.assembly_id} className="vl-row"><span className="cs-swatch" style={{ background: e.color }} />{e.assembly_id}</div>
                        )) : (
                          <>
                            {regions.map((r) => <div key={r.id} className="vl-row"><Name r={r} />{r.name ? ` · ${r.name}` : ''}{hold?.id === r.id ? ' (held fixed)' : ''}</div>)}
                            <div className="vl-row"><span className="cs-swatch" style={{ background: UNASSIGNED }} />{a}, not in a region</div>
                            <div className="vl-row"><span className="cs-swatch" style={{ background: NEUTRAL }} />{b}</div>
                          </>
                        )} />
        ) : <div className="mo-wait">Loading…</div>}
      </div>

      {view !== 'global' && motion && (
        <div className="card mo-details">
          <div className="mo-head">
            <h2>{view === 'regions' ? 'Rigid regions' : 'Relative placement'}{' '}
              <Hint text={T.region} width={300} /></h2>
            {motion.derived && <span className="mo-seg" role="radiogroup" aria-label="Regions shown">
              {[['automatic', 'Found for this pair'], ['derived', `Regions from ${donor}`]].map(([k, l]) => (
                <button key={k} type="button" role="radio" aria-checked={source === k} onClick={() => setSource(k)}>{l}</button>
              ))}
            </span>}
          </div>
          {source === 'derived' && (
            <p className="note">The regions ICARUS2 found between {donor}, applied to this pair by residue number. For this pair itself it found one region.</p>
          )}
          {one && (
            <p className="mo-msg">One rigid region was identified. Smaller structural rearrangements may still be present.{' '}
              <button type="button" className="cs-linkbtn" onClick={() => { setSource('derived'); setWanted('placement') }}>
                Compare the regions from {donor}</button></p>
          )}
          <div className="mo-cols">
            <div className="mo-scroll">
              {view === 'regions' ? (
                <table className="cs-tbl mo-tbl">
                  <thead><tr>
                    <th>Region</th><th>Chains</th><th>Residues</th>
                    <th className="num">Number</th>
                    <th className="num">RMSD in overlay <Hint text={T.overlay} /></th>
                    <th className="num">RMSD fitted alone <Hint text={T.alone} /></th><th />
                  </tr></thead>
                  <tbody>
                    {regions.map((r) => {
                      const d = describeSegments(r.segments, nChains)
                      return (
                        <tr key={r.id} {...row(r)}>
                          <td>{pick(r)}<Domain r={r} /></td>
                          <td>{d.map((x) => <div key={x.ranges} title={x.list}>{x.chains}</div>)}</td>
                          <td>{d.map((x) => <div key={x.ranges}>{x.ranges}</div>)}</td>
                          <td className="num">{r.n}</td>
                          <td className="num">{A(r.rmsd_overlay)}</td><td className="num">{A(r.rmsd)}</td>
                          {actions(r)}
                        </tr>
                      )
                    })}
                    {excluded.map((e, i) => {
                      const d = describeSegments(e.segments, nChains)[0]
                      return (
                        <tr key={i} className={'mo-ex' + (lit && lit !== EXCLUDED ? ' dim' : '')}
                            onMouseEnter={() => setHovered(EXCLUDED)} onMouseLeave={() => setHovered(null)}>
                          <td><span className="cs-swatch" style={{ background: UNASSIGNED }} />Excluded</td>
                          <td title={d.list}>{d.chains}</td><td>{d.ranges}</td>
                          <td className="num">{e.segments.reduce((s, x) => s + x[4], 0)}</td>
                          <td colSpan={3}>chain assignment uncertain</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              ) : (
                <table className="cs-tbl mo-tbl">
                  <thead><tr>
                    <th>Relative to {nm(hold)}</th>
                    <th className="num">Rotation <Hint text={T.turn} /></th>
                    <th className="num">Translation along axis <Hint text={T.axial} /></th>
                    <th className="num">Centre shift <Hint text={T.shift} /></th><th />
                  </tr></thead>
                  <tbody>
                    {compared.map((r) => (
                      <tr key={r.id} {...row(r)}>
                        <td>{pick(r)}<Domain r={r} /></td><td className="num">{deg(r.m.turn)}</td>
                        <td className="num">{r.m.turn >= MIN_TURN || r.m.axis_to_fourfold < 1 ? A(r.m.axial) : 'n/a'}</td>
                        <td className="num">{A(r.m.shift)}</td>{actions(r)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              {view === 'placement' && block.separation && (
                <p className="mo-fact">
                  With {nm(hold)} superposed, the centre of {nm(compared[0])} is {A(compared[0].m.shift)} apart
                  in the two structures{compared[0].m.axis_to_fourfold < 1 && compared[0].m.shift - compared[0].m.axial < 0.1
                    ? ', along the four-fold axis' : ''}. The two region centres are {A(block.separation[0])} apart
                  in {a} and {A(block.separation[1])} in {b}.
                </p>
              )}
              {excluded.map((e, i) => (
                <p key={i} className="mo-msg">
                  Residues {describeSegments(e.segments, nChains)[0].ranges} are excluded. In {a} and {b} the same
                  stretch is assigned to different neighbouring chains: superposed on Region I, it lies{' '}
                  {A(e.neighbour)} from the neighbour's residues and {A(e.own)} from its own chain's.
                  {e.gap && ` Residues ${e.gap[1]}-${e.gap[2]} next to it are not modelled in ${e.gap[0]}, so the chain it belongs to is uncertain.`}
                  {' '}This is not a movement.
                </p>
              ))}
            </div>
            <Tracks structure={loaded.sa} partner={loaded.sb} chainPairs={motion.chain_pairs} member={member} regions={regions} nm={nm}
                    lit={lit} onHover={setHovered} onPick={(id) => setPinned(pinned === id ? null : id)} />
          </div>
          <p className="mo-src">Regions: ICARUS2 v{motion.provenance.version}{source === 'derived' && `, from ${donor}`}. Domain names: Pfam.
            Fits: Cα least squares on the structures shown.</p>
        </div>
      )}
    </>
  )
}

// One bar per chain of the coloured structure. Positions are residue numbers, so an unmodelled
// stretch is a real gap in the bar, distinct from a modelled residue that belongs to no region.
function Tracks({ structure, partner, chainPairs, member, regions, nm, lit, onHover, onPick }) {
  const chains = Object.entries(structure.chains)
  const num = (k) => parseInt(k, 10)
  const all = chains.flatMap(([, ks]) => ks.map(num))
  const lo = Math.min(...all), hi = Math.max(...all), W = hi - lo + 1
  const by = Object.fromEntries(regions.map((r) => [r.id, r]))
  const runs = (c, keys) => {
    const out = []
    for (const k of keys) {
      const id = member.coloured.get(`${c}|${k}`) ?? null, last = out[out.length - 1]
      if (last && last.id === id && num(k) - num(last.to) <= 1) last.to = k
      else out.push({ id, from: k, to: k })
    }
    return out
  }
  const why = (c, r) => {
    if (r.id === EXCLUDED) return 'excluded, chain assignment uncertain'
    if (r.id) return nm(by[r.id])
    const there = new Set(partner.chains[chainPairs[c]])
    return there.has(r.from) && there.has(r.to) ? 'not in a region' : `not in a region, no counterpart modelled in ${partner.id}`
  }
  return (
    <div className="mo-tracks">
      <h3>Regions along the sequence of {structure.id}</h3>
      {chains.map(([c, keys]) => (
        <div key={c} className="mo-track">
          <span className="mono">{chainName(c)}</span>
          <div className="mo-bar">
            {runs(c, keys).map((r) => (
              <i key={r.from} title={`Chain ${chainName(c)}, ${r.from}-${r.to}: ${why(c, r)}`}
                 style={{ left: `${100 * (num(r.from) - lo) / W}%`, width: `${100 * (num(r.to) - num(r.from) + 1) / W}%`,
                          background: (lit && lit !== r.id ? mix : String)(by[r.id]?.color || UNASSIGNED), cursor: by[r.id] ? 'pointer' : 'default' }}
                 onMouseEnter={() => r.id && onHover(r.id)} onMouseLeave={() => onHover(null)}
                 onClick={() => by[r.id] && onPick(r.id)} />
            ))}
          </div>
        </div>
      ))}
      <div className="mo-track mo-scale"><span /><div><span>{lo}</span><span>{hi}</span></div></div>
      <p className="mo-key"><i style={{ background: UNASSIGNED }} />not in a region <i className="gap" />not modelled</p>
    </div>
  )
}
