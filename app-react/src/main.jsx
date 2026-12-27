import React, { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import Landing from './Landing.jsx'
import ComplexInterfaceApp from './complex/ComplexInterfaceApp.jsx'
import ConformationalStatesApp from './states/ConformationalStatesApp.jsx'
import StructuralGroupsApp from './groups/StructuralGroupsApp.jsx'
import MotionComparison from './motions/MotionComparison.jsx'
import './styles.css'

function BackLink() {
  return <a href="#" className="back-link">← All complexes</a>
}

function Root() {
  const [route, setRoute] = useState(window.location.hash)
  useEffect(() => {
    const h = () => setRoute(window.location.hash)
    window.addEventListener('hashchange', h)
    return () => window.removeEventListener('hashchange', h)
  }, [])
  if (route === '#spike') return <><BackLink /><App /></>
  // Generic interface-conservation view; the horse-hemoglobin dataset is just one basePath.
  if (route === '#hemoglobin') return <><BackLink /><ComplexInterfaceApp config={{ basePath: 'hemoglobin' }} /></>
  // CCT assemblies are fetched on demand from RCSB (see remoteCif/cifSrc), so its CIFs aren't bundled.
  if (route === '#cct') return <><BackLink /><ComplexInterfaceApp config={{ basePath: 'cct', remoteCif: true }} /></>
  if (route === '#arp23') return <><BackLink /><ComplexInterfaceApp config={{ basePath: 'arp23' }} /></>
  // Homodimer with 227 assemblies; CIFs (276MB) are fetched from RCSB at runtime (see remoteCif).
  if (route === '#pygm') return <><BackLink /><ComplexInterfaceApp config={{ basePath: 'pygm', remoteCif: true }} /></>
  // Pairwise global-shape similarity between the assembly instances of one complex, with a
  // build-time superposition onto one representative assembly.
  if (route === '#hemoglobin-similarity') return <><BackLink /><ConformationalStatesApp config={{
    basePath: 'hemoglobin-similarity', complexId: 'PDB-CPX-131443',
    title: 'Horse haemoglobin',
    organism: 'Equus caballus',
  }} /></>
  if (route === '#rnr-similarity') return <><BackLink /><ConformationalStatesApp config={{
    basePath: 'rnr-similarity', complexId: 'PDB-CPX-151210',
    title: 'Ribonucleotide reductase',
    organism: 'Bacillus subtilis',
  }} /></>
  if (route === '#kir22-similarity') return <><BackLink /><ConformationalStatesApp config={{
    basePath: 'kir22-similarity', complexId: 'PDB-CPX-119152',
    title: 'Kir2.2 potassium channel',
    organism: 'Gallus gallus',
  }} /></>
  // PROTOTYPE, for comparison with '#kir22-similarity' above, which it does not replace: the same
  // dataset organised by computed structural groups. The grouping configuration is a temporary
  // choice for the prototype, not a recommendation.
  if (route === '#kir22-groups') return <><BackLink /><StructuralGroupsApp config={{
    basePath: 'kir22-similarity', complexId: 'PDB-CPX-119152',
    title: 'Kir2.2 potassium channel',
    organism: 'Gallus gallus',
    similarityHash: '#kir22-similarity',
    grouping: { method: 'Agglomerative hierarchical clustering', linkage: 'Average', nGroups: 3 },
  }} /></>
  // PROTOTYPE: '#kir22-groups' with an extended representative comparison (rigid regions and
  // relative placement, from ICARUS2). Same data, clustering and representatives; only what the
  // comparison shows differs. Kir2.2 only: the precomputed files exist for no other complex.
  if (route === '#kir22-motions') return <><BackLink /><StructuralGroupsApp key="kir22-motions" ComparisonView={MotionComparison} config={{
    basePath: 'kir22-similarity', complexId: 'PDB-CPX-119152',
    title: 'Kir2.2 potassium channel',
    organism: 'Gallus gallus',
    similarityHash: '#kir22-similarity', originalHash: '#kir22-groups',
    grouping: { method: 'Agglomerative hierarchical clustering', linkage: 'Average', nGroups: 3 },
  }} /></>
  // The prototype on the set with the cleanest ground truth: the depositors labelled three
  // rotary states in the entry titles, and three groups recover them exactly (7, 5 and 4
  // assemblies). The tree says three plainly: the top two merges are at 0.043 and 0.042, the
  // next at 0.012.
  if (route === '#atpsynthase-groups') return <><BackLink /><StructuralGroupsApp config={{
    basePath: 'atpsynthase-similarity', complexId: 'PDB-CPX-106364',
    title: 'F-ATP synthase',
    organism: 'Polytomella sp.',
    similarityHash: '#atpsynthase-similarity',
    grouping: { method: 'Agglomerative hierarchical clustering', linkage: 'Average', nGroups: 3 },
  }} /></>
  // The same prototype on a complex far too large to draw leaf by leaf: 341 assemblies, so the
  // tree is collapsed to a wedge per group. Six groups because, with average linkage, the first
  // five cuts only peel off outliers (337/3/1, then 335/3/1/1/1) and the sixth is the first to
  // divide the main population (174/161).
  if (route === '#human-hb-groups') return <><BackLink /><StructuralGroupsApp config={{
    basePath: 'human-hb-similarity', complexId: 'PDB-CPX-154652',
    title: 'Human haemoglobin',
    organism: 'Homo sapiens',
    similarityHash: '#human-hb-similarity',
    grouping: { method: 'Agglomerative hierarchical clustering', linkage: 'Average', nGroups: 6 },
  }} /></>
  // The prototype on a complex just past the instance-level limit: 58 assemblies, so the whole
  // set opens on the group overview, while both of its groups (39 and 19) are small enough to
  // open in full in the group-only view. Two groups, because the tree says so plainly: the top
  // merge is at 0.135 and the next at 0.037, and a third cut only detaches a single assembly.
  if (route === '#atcase-groups') return <><BackLink /><StructuralGroupsApp config={{
    basePath: 'atcase-similarity', complexId: 'PDB-CPX-137391',
    title: 'Aspartate carbamoyltransferase',
    organism: 'Escherichia coli',
    similarityHash: '#atcase-similarity',
    grouping: { method: 'Agglomerative hierarchical clustering', linkage: 'Average', nGroups: 2 },
  }} /></>
  // Exception to the usual size limits: 58 instances and a 12-chain assembly, kept because its
  // scores track measured structural difference better than any other complex here.
  if (route === '#atcase-similarity') return <><BackLink /><ConformationalStatesApp config={{
    basePath: 'atcase-similarity', complexId: 'PDB-CPX-137391',
    title: 'Aspartate carbamoyltransferase',
    organism: 'Escherichia coli',
  }} /></>
  if (route === '#ldh-similarity') return <><BackLink /><ConformationalStatesApp config={{
    basePath: 'ldh-similarity', complexId: 'PDB-CPX-129047',
    title: 'L-lactate dehydrogenase',
    organism: 'Lacticaseibacillus casei',
  }} /></>
  if (route === '#enolase-similarity') return <><BackLink /><ConformationalStatesApp config={{
    basePath: 'enolase-similarity', complexId: 'PDB-CPX-130018',
    title: 'Enolase 1',
    organism: 'Saccharomyces cerevisiae',
  }} /></>
  // 341 assemblies — an order of magnitude past the other sets, and the case the view has to
  // survive. Note this is HUMAN haemoglobin; '#hemoglobin-similarity' above is the horse one.
  if (route === '#human-hb-similarity') return <><BackLink /><ConformationalStatesApp config={{
    basePath: 'human-hb-similarity', complexId: 'PDB-CPX-154652',
    title: 'Human haemoglobin',
    organism: 'Homo sapiens',
  }} /></>
  // Thermus V/A-ATPase: two independent studies label the same three rotational states, so the
  // matrix can be checked for agreement BETWEEN reconstructions. TM-score passes (d 1.86); the
  // shape score instead separates the two studies (d 2.02) because they sit at different
  // resolutions. The clearest case here of the shape measure reading provenance.
  if (route === '#vatpase-similarity') return <><BackLink /><ConformationalStatesApp config={{
    basePath: 'vatpase-similarity', complexId: 'PDB-CPX-128088',
    title: 'V/A-type ATPase',
    organism: 'Thermus thermophilus',
  }} /></>
  // RNA polymerase II: near-copies rather than states, and the clearest demonstration here of
  // what one genuine outlier does to a linear colour scale.
  if (route === '#polii-similarity') return <><BackLink /><ConformationalStatesApp config={{
    basePath: 'polii-similarity', complexId: 'PDB-CPX-133430',
    title: 'RNA polymerase II',
    organism: 'Saccharomyces cerevisiae',
  }} /></>
  // Respiratory complex I: the depositors varied conformation and sample condition
  // independently, so this set carries its own negative control. The matrix separates
  // conformation (Cohen's d 1.42) and is blind to condition (-0.15) and detergent (0.26).
  if (route === '#complex1-similarity') return <><BackLink /><ConformationalStatesApp config={{
    basePath: 'complex1-similarity', complexId: 'PDB-CPX-138641',
    title: 'Respiratory complex I',
    organism: 'Escherichia coli',
  }} /></>
  // Rotary F-ATP synthase: the depositors labelled three primary rotary states and their
  // substates in the entry titles, so this set has an independent ground truth to check the view
  // against. TM-score separates the three states with no overlap at all (Cohen's d 6.98, every
  // within-state pair closer than every between-state pair), which is the cleanest recovery of any
  // set here.
  if (route === '#atpsynthase-similarity') return <><BackLink /><ConformationalStatesApp config={{
    basePath: 'atpsynthase-similarity', complexId: 'PDB-CPX-106364',
    title: 'F-ATP synthase',
    organism: 'Polytomella sp.',
  }} /></>
  // Only the largest packing group is built for rhodopsin; see the subset note on the page.
  if (route === '#rhodopsin-similarity') return <><BackLink /><ConformationalStatesApp config={{
    basePath: 'rhodopsin-similarity', complexId: 'PDB-CPX-132237',
    title: 'Rhodopsin',
    organism: 'Bos taurus',
  }} /></>
  return <Landing />
}

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <Root />
  </React.StrictMode>,
)
