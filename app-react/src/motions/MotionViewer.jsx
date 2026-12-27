import React, { useEffect, useRef, useState } from 'react'
import { caCoords, fit, principalRotation, rotateCif } from '../states/SuperpositionViewer.jsx'
import { atomKey } from './motionData'

// Two structures, painted residue by residue, the coloured one optionally carried as a WHOLE by one
// rigid transformation. There is deliberately no way to move part of a structure: every picture is
// two experimental assemblies in their deposited shape.
//
// Separate from SuperpositionViewer because its contract differs: that one reframes whenever its
// entries change, this one never moves the camera except when asked to (focus, centre).

const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]

// x -> O.R (M x + t - O.centre), in the { R, centre } form rotateCif takes.
function placed(orient, m) {
  const M = [m.slice(0, 3), m.slice(3, 6), m.slice(6, 9)]
  const d = [0, 1, 2].map((i) => orient.centre[i] - m[9 + i])
  return { R: orient.R.map((r) => [0, 1, 2].map((j) => r[0] * M[0][j] + r[1] * M[1][j] + r[2] * M[2][j])),
           centre: [0, 1, 2].map((j) => M[0][j] * d[0] + M[1][j] * d[1] + M[2][j] * d[2]) }
}
const point = (o, p) => {
  const d = p.map((x, i) => x - o.centre[i])
  const [x, y, z] = o.R.map((r) => r[0] * d[0] + r[1] * d[1] + r[2] * d[2])
  return { x, y, z }
}

// coloured, neutral: { structure, paint(key) -> colour, or null to hide }
// paintKey: changes whenever either paint function would answer differently
// shapes: [{ kind: 'axis' | 'arrow', from, to, color, label, beside(key)? }], in the page's frame
// focus: { seq, has(key) }; seq increases with every request
export default function MotionViewer({ coloured, neutral, matrix, paintKey, shapes, focus,
                                       orientBy, legend }) {
  const hostRef = useRef(null), frameRef = useRef(null)
  const ref = useRef(null)            // { viewer, models: {coloured, neutral}, framed }
  const [err, setErr] = useState(null)
  const [isFull, setIsFull] = useState(false)
  const orient = orientBy ? principalRotationOf(orientBy) : null

  useEffect(() => {
    if (!window.$3Dmol) { setErr('3Dmol failed to load from CDN (needs internet).'); return undefined }
    const host = hostRef.current
    const viewer = window.$3Dmol.createViewer(host, { backgroundColor: 'white' })
    ref.current = { viewer, models: {}, framed: false }
    let frame = null
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => { viewer.resize(); viewer.render() })
    })
    ro.observe(host)
    return () => {
      ro.disconnect(); cancelAnimationFrame(frame)
      const c = host.querySelector('canvas')
      const gl = c && (c.getContext('webgl2') || c.getContext('webgl'))
      host.replaceChildren()
      gl?.getExtension('WEBGL_lose_context')?.loseContext()
      ref.current = null
    }
  }, [])

  // One effect, so the picture is only ever drawn complete: right coordinates, right colours and
  // the shapes that belong to them, in a single render.
  const shapeKey = JSON.stringify(shapes)
  useEffect(() => {
    const s = ref.current
    if (!s || !orient) return
    const v = s.viewer
    try {
      const load = (slot, structure, m) => {
        const key = `${structure.id}:${m.join()}`
        if (s.models[slot]?.key === key) return
        if (s.models[slot]) v.removeModel(s.models[slot].model)
        s.models[slot] = { key, model: v.addModel(rotateCif(structure.text, placed(orient, m)), 'cif') }
      }
      load('neutral', neutral.structure, IDENTITY)
      load('coloured', coloured.structure, matrix || IDENTITY)
      for (const [slot, { paint }] of [['neutral', neutral], ['coloured', coloured]]) {
        const model = s.models[slot].model
        model.setStyle({}, {})
        // The page's own backbone tube (see SuperpositionViewer), coloured per residue.
        model.setStyle({ predicate: (a) => paint(atomKey(a)) != null }, {
          cartoon: { colorfunc: (a) => paint(atomKey(a)) || '#ffffff', style: 'oval', ribbon: true,
                     arrows: false, thickness: 0.4, width: 0.4 } })
      }
      v.removeAllShapes(); v.removeAllLabels()
      for (const h of shapes) {
        let start = point(orient, h.from), end = point(orient, h.to)
        // The centre of a region is buried in the protein, so an arrow is drawn beside the region:
        // same length, same direction, moved sideways past the region's outermost atom.
        if (h.beside) {
          const u = [end.x - start.x, end.y - start.y, end.z - start.z], n = Math.hypot(...u)
          const side = [1 - (u[0] / n) ** 2, -(u[0] * u[1]) / n ** 2, -(u[0] * u[2]) / n ** 2]
          const k = Math.hypot(...side)
          const out = 8 + Math.max(...s.models.coloured.model.selectedAtoms({ atom: 'CA', predicate: (a) => h.beside(atomKey(a)) })
            .map((a) => ((a.x - start.x) * side[0] + (a.y - start.y) * side[1] + (a.z - start.z) * side[2]) / k))
          const mv = (q) => ({ x: q.x + (out * side[0]) / k, y: q.y + (out * side[1]) / k, z: q.z + (out * side[2]) / k })
          start = mv(start); end = mv(end)
        }
        if (h.kind === 'axis') v.addCylinder({ start, end, radius: 0.4, color: h.color, fromCap: 1, toCap: 1 })
        else v.addArrow({ start, end, radius: 0.9, radiusRatio: 2.2, mid: 0.55, color: h.color })
        if (h.label) {
          v.addLabel(h.label, { position: end, alignment: 'centerLeft', screenOffset: { x: 14, y: 0 },
            inFront: true, fontSize: 13, fontColor: '#1c2430', backgroundColor: 'white',
            backgroundOpacity: 0.9, borderThickness: 1, borderColor: '#6b7480' })
        }
      }
      if (!s.framed) { v.resize(); fit(v); s.framed = true }
      v.render()
      setErr(null)
    } catch (e) { setErr(String(e)) }
  }, [coloured.structure, neutral.structure, matrix, paintKey, shapeKey, orient])   // eslint-disable-line

  useEffect(() => {
    const s = ref.current
    if (!s || !focus?.seq || !s.models.coloured) return
    s.viewer.zoomTo({ model: s.models.coloured.model, predicate: (a) => focus.has(atomKey(a)) })
    s.viewer.zoom(0.82); s.viewer.render()
  }, [focus?.seq])   // eslint-disable-line

  useEffect(() => {
    const on = () => {
      setIsFull(document.fullscreenElement === frameRef.current)
      setTimeout(() => { const v = ref.current?.viewer; if (v) { v.resize(); v.render() } }, 80)
    }
    document.addEventListener('fullscreenchange', on)
    return () => document.removeEventListener('fullscreenchange', on)
  }, [])

  // Back to the opening view, rotation included: the button undoes whatever dragging has done.
  const reset = () => {
    const v = ref.current?.viewer
    if (!v) return
    const [, , , z] = v.getView()
    v.setView([0, 0, 0, z, 0, 0, 0, 1]); v.resize(); fit(v); v.render()
  }
  return (
    <>
      <div className="viewer-wrap mo-viewer" ref={frameRef}>
        <div ref={hostRef} className="viewer" />
        <div className="viewer-btns">
          <button type="button" className="viewer-btn"
                  onClick={() => (document.fullscreenElement ? document.exitFullscreen?.()
                                                             : frameRef.current?.requestFullscreen?.())}>
            {isFull ? 'Exit fullscreen' : 'Fullscreen'}
          </button>
          <button type="button" className="viewer-btn" onClick={reset}
                  title="Return to the opening orientation and zoom">Reset view</button>
        </div>
        <div className="viewer-legend cs-legend mo-legend">{legend}</div>
      </div>
      {err && <p className="note" style={{ color: '#b1442f' }}>{err}</p>}
    </>
  )
}

// The page's opening orientation, from the same structure the group view takes it from.
const orients = new Map()
function principalRotationOf(structure) {
  if (!orients.has(structure.id)) orients.set(structure.id, principalRotation(caCoords(structure.text)))
  return orients.get(structure.id)
}
