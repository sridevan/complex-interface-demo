// Data access for the representative comparison with rigid regions.
import { cifUrl } from '../states/SuperpositionViewer.jsx'

const BASE = import.meta.env.BASE_URL || '/'
const once = new Map()
const cached = (url, read) => {
  if (!once.has(url)) {
    once.set(url, fetch(url).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r })
      .then(read).catch((e) => { once.delete(url); throw e }))
  }
  return once.get(url)
}

// One file per ORDERED pair. The page clusters in the browser, so the file is checked against the
// representatives actually on screen rather than trusted by name (a dev server answers a missing
// file with the index page, which fails to parse and lands in the same place).
export const loadMotion = (coloured, neutral) =>
  cached(`${BASE}kir22-motions/${coloured}__${neutral}.json`, (r) => r.json()).then((d) => {
    if (d.comparison.coloured !== coloured || d.comparison.neutral !== neutral) {
      throw new Error('the file describes another pair')
    }
    return d
  })

// A structure: its text, and the modelled residues of each chain in file order. A residue is keyed
// by author number plus insertion code, never by number alone.
export const loadStructure = (basePath, asm) => cached(cifUrl(basePath, asm), (r) => r.text().then((text) => {
  const cols = [], chains = {}
  for (const line of text.split('\n')) {
    if (line.startsWith('_atom_site.')) { cols.push(line.trim().slice(11)); continue }
    if (!line.startsWith('ATOM')) continue
    const f = line.split(/\s+/)
    if (f[cols.indexOf('label_atom_id')] !== 'CA') continue
    const ins = f[cols.indexOf('pdbx_PDB_ins_code')]
    const key = f[cols.indexOf('auth_seq_id')] + (ins === '?' || ins === '.' ? '' : ins)
    const c = (chains[f[cols.indexOf('auth_asym_id')]] ??= [])
    if (c[c.length - 1] !== key) c.push(key)
  }
  return { id: asm, text, chains }
}))

export const atomKey = (a) => `${a.chain}|${a.resi}${(a.icode || '').trim()}`
export const EXCLUDED = 'excluded'

// Region of every residue, in both structures. Segments name the first and last residue and the
// partner chain; positions in the file decide what lies between, so gaps and insertion codes are
// handled without arithmetic on residue numbers.
export function membership(block, excluded, structure) {
  const coloured = new Map(), neutral = new Map()
  const add = (segs, id) => {
    for (const [c, first, last, partner] of segs) {
      const keys = structure.chains[c]
      for (let i = keys.indexOf(first); i <= keys.indexOf(last); i++) {
        coloured.set(`${c}|${keys[i]}`, id)
        neutral.set(`${partner}|${keys[i]}`, id)
      }
    }
  }
  for (const r of block.regions) add(r.segments, r.id)
  for (const e of excluded) add(e.segments, EXCLUDED)
  return { coloured, neutral }
}

// PDBe names symmetry copies A-2; the coordinate server writes A_2. The page shows PDBe's names.
export const chainName = (c) => c.replace('_', '-')

// "All 4 chains: 192-372", or one entry per distinct set of ranges when chains differ.
export function describeSegments(segments, nChains) {
  const by = new Map()
  for (const [c, a, b] of segments) by.set(c, [...(by.get(c) || []), a === b ? a : `${a}-${b}`])
  const sets = new Map()
  for (const [c, r] of by) sets.set(r.join(', '), [...(sets.get(r.join(', ')) || []), chainName(c)])
  return [...sets].map(([ranges, cs]) => ({
    ranges, list: cs.join(', '), chains: cs.length === nChains ? `All ${nChains}` : cs.join(', ') }))
}
