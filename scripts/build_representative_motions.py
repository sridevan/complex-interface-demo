#!/usr/bin/env python3
"""Rigid regions and relative placement for the Kir2.2 representative comparisons (#kir22-motions).

Input:  ICARUS2 v2.21.0 `multimer --json` results of the Phase 1 investigation (outside this repo), and
        the assembly CIFs the page already ships. Output: one compact JSON per ordered pair, in
        data/processed/PDB-CPX-119152/representative_motions/<coloured>__<neutral>.json

What is taken from ICARUS2: which residues form each rigid region. What is recomputed here: every
transformation and measurement, by least-squares fit (Kabsch) on CA atoms of the SHIPPED files. Two reasons:
  * frame: the shipped files already sit on a common reference, so a matrix fitted on them applies
    to them directly;
  * chain pairing: Kir2.2 is a four-fold tetramer, so ICARUS2, US-align and the page overlay may each
    pair the chains one or more steps round the ring. Applying ICARUS2's own matrices would spin the
    molecule by 90 degrees. The pairing used is the one the page overlay shows (nearest chains).

Residue pairs with different author numbers are left out. The sequence is the same, so they are
alignment slips beside the disordered gap (1 to 3 per chain).

A region is EXCLUDED when, carried by region I, it lies on the same residues of a neighbouring chain
instead of its own: the chain label differs, not the position. No motion is written for it.

DERIVED regions. Where ICARUS2 finds a single region, the regions of the pair with the most reliable
ones (3spg_1 / 3jyc_1) are applied by residue number, so the same two parts can be measured in every
comparison. They are that pair's result, not an independent definition, and are not written for it.

NAMES. Regions are numbered. A Pfam domain (PDBe SIFTS mapping, cached in pfam_domains.json; refresh
with --refresh-domains) is attached only when at least 90% of the region lies in Pfam domains. Each
domain is then given as "X domain" if the region covers at least 90% of its annotated range, else as
"part of X domain". The cut-off is ours, not Pfam's.
"""
import argparse, hashlib, json, os, urllib.request
from itertools import permutations
import gemmi
import numpy as np

CX = "PDB-CPX-119152"
PAIRS = [("3spg_1", "3spc_1"), ("3spg_1", "3jyc_1"), ("3spc_1", "3jyc_1")]
GROUP = {"3spg_1": 1, "3spc_1": 2, "3jyc_1": 3}
ROMAN = ["I", "II", "III", "IV", "V", "VI"]
NAMED = 0.9         # share of the region in domains, and of a domain in the region, to use its name
SLIVER = 0.1        # a domain holding less of the region than this is not mentioned
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PHASE1 = os.path.expanduser("~/Documents/complexes_pairwise_similarity/icarus2_demo_phase1/results/raw")


def ca(path):
    out = {}
    for ch in gemmi.read_structure(path)[0]:
        for r in ch:
            at = [a for a in r if a.name == "CA"]
            if at:
                out[(ch.name, str(r.seqid).strip())] = np.array(max(at, key=lambda a: a.occ).pos.tolist())
    return out


def kabsch(P, Q):
    p, q = P.mean(0), Q.mean(0)
    U, _, Vt = np.linalg.svd((P - p).T @ (Q - q))
    R = Vt.T @ np.diag([1, 1, np.sign(np.linalg.det(Vt.T @ U.T))]) @ U.T
    return R, q - R @ p


def app(T, X): return X @ T[0].T + T[1]
def rmsd(P, Q): return float(np.sqrt(((P - Q) ** 2).sum(1).mean()))


def screw(Tg, Tref, X):
    """Rotation and translation taking region X from where Tref puts it to where Tg puts it."""
    R = Tg[0] @ Tref[0].T
    t = Tg[1] - R @ Tref[1]
    c0, c1 = app(Tref, X).mean(0), app(Tg, X).mean(0)
    ang = np.degrees(np.arccos(np.clip((np.trace(R) - 1) / 2, -1, 1)))
    ax = np.array([R[2, 1] - R[1, 2], R[0, 2] - R[2, 0], R[1, 0] - R[0, 1]])
    ax /= np.linalg.norm(ax)
    along = float(ax @ t)
    u = t - along * ax
    p = 0.5 * (u + np.cross(ax, u) / np.tan(np.radians(ang) / 2))
    return dict(turn=ang, axial=along, shift=float(np.linalg.norm(c1 - c0)), axis=ax,
                point=p + (ax @ (c0 - p)) * ax, start=c0, end=c1)


def fourfold(Y):
    """The tetramer's own symmetry axis, from superposing it on itself one chain round."""
    C = sorted({c for c, _ in Y})
    for p in permutations(C):
        m = dict(zip(C, p))
        k = [(c, r) for c, r in Y if (m[c], r) in Y]
        P, Q = np.array([Y[i] for i in k]), np.array([Y[(m[c], r)] for c, r in k])
        T = kabsch(P, Q)
        ang = np.degrees(np.arccos(np.clip((np.trace(T[0]) - 1) / 2, -1, 1)))
        if abs(ang - 90) < 2 and rmsd(app(T, P), Q) < 1:
            return screw(T, (np.eye(3), np.zeros(3)), P)["axis"]
    raise SystemExit("no four-fold axis found")


def segments(keys, order, cm):
    """Runs of consecutive modelled residues: [chain, first, last, partner chain, n]."""
    out, prev = [], None
    for c, r in sorted(keys, key=lambda k: order[k]):
        if prev == (c, order[(c, r)] - 1):
            out[-1][2], out[-1][4] = r, out[-1][4] + 1
        else:
            out.append([c, r, r, cm[c], 1])
        prev = (c, order[(c, r)])
    return out


def pfam_domains(path, refresh):
    """Pfam ranges in author numbering; the three entries must agree, or one table would not do."""
    if refresh or not os.path.exists(path):
        seen = {}
        for e in sorted({a[:4] for a in GROUP}):
            url = f"https://www.ebi.ac.uk/pdbe/api/mappings/pfam/{e}"
            with urllib.request.urlopen(url, timeout=30) as fh:
                got = json.load(fh)[e]["Pfam"]
            seen[e] = sorted((acc, v["name"], v["identifier"], m["start"]["author_residue_number"], m["end"]["author_residue_number"])
                             for acc, v in got.items() for m in v["mappings"])
        first = next(iter(seen.values()))
        assert all(v == first for v in seen.values()) and all(None not in d for d in first), seen
        with open(path, "w") as fh:
            json.dump(dict(source="Pfam, from the PDBe SIFTS mappings", entries=sorted(seen),
                           domains=[dict(accession=a, name=n, title=t, first=i, last=j) for a, n, t, i, j in first]), fh, indent=1)
    return json.load(open(path))


def name_region(keys, domains, n_chains):
    nums, hits = [int(r) for _, r in keys], []
    for d in domains:
        n = sum(d["first"] <= x <= d["last"] for x in nums)
        if n / len(nums) >= SLIVER:
            hits.append(dict(d, of_region=round(n / len(nums), 3),
                             of_domain=round(n / (n_chains * (d["last"] - d["first"] + 1)), 3)))
    if sum(h["of_region"] for h in hits) < NAMED:
        return dict(name=None, domains=hits)
    text = " + ".join(("" if h["of_domain"] >= NAMED else "part of ") + h["name"] + " domain" for h in hits)
    return dict(name=text, domains=hits)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--icarus-dir", default=PHASE1)
    ap.add_argument("--refresh-domains", action="store_true", help="fetch the Pfam mapping again")
    a = ap.parse_args()
    src = os.path.join(HERE, "data", "processed", CX)
    out = os.path.join(src, "representative_motions")
    os.makedirs(out, exist_ok=True)
    data = json.load(open(os.path.join(src, "instance_similarity.json")))
    hm = data["heatmap"]
    at = {l: i for i, l in enumerate(hm["labels"])}
    X = {s: ca(os.path.join(src, "assemblies", f"{s}.cif")) for s in GROUP}
    ru = lambda c: c.replace("-", "_")                    # PDBe A-2 -> shipped A_2
    f = lambda v, n: [round(float(x), n) + 0.0 for x in np.ravel(v)]

    pfam = pfam_domains(os.path.join(src, "pfam_domains.json"), a.refresh_domains)

    def regions(p, q):
        """ICARUS2's regions of a pair on the shipped files: reliable, excluded, and what goes with them."""
        raw = os.path.join(a.icarus_dir, CX, f"{p}__{q}", "out.json")
        blob = open(raw, "rb").read()
        doc = json.loads(blob)
        assert doc["icarus"] == "2.21.0" and doc["complex1"]["name"].startswith(p[:4]) and doc["complex2"]["name"].startswith(q[:4])
        A, B = X[p], X[q]
        C = sorted({c for c, _ in A})
        cen = lambda S, c: np.mean([v for (k, _), v in S.items() if k == c], 0)
        cm = {c: min(C, key=lambda d: np.linalg.norm(cen(A, c) - cen(B, d))) for c in C}
        assert len(set(cm.values())) == 4
        member, slips = {}, 0
        for cp in doc["flex"]["chain_pairs"]:
            for (c1, r1), (_, r2), g in cp["pairs"]:
                if r1 == r2:
                    member.setdefault(g, []).append((ru(c1), r1))
                else:
                    slips += 1
        fit = lambda keys: (np.array([A[k] for k in keys]), np.array([B[(cm[k[0]], k[1])] for k in keys]))
        ref = kabsch(*fit(member[1]))
        good, bad = [], []
        for g in sorted(member):
            P, Q = fit(member[g])
            own = rmsd(app(ref, P), Q)
            alt = min((rmsd(app(ref, P), np.array([B[(m[c], r)] for c, r in member[g]]))
                       for m in (dict(zip(C, z)) for z in permutations(C)) if all(m[c] != cm[c] for c in C)))
            (bad if g > 1 and alt < 3.5 and alt < 0.4 * own else good).append((g, own, alt))
        autos = [(ROMAN[i], member[g]) for i, (g, _, _) in enumerate(good)]
        return dict(blob=blob, doc=doc, cm=cm, fit=fit, member=member, slips=slips, good=good, bad=bad, autos=autos)

    found = {pq: regions(*pq) for pq in PAIRS}
    most = max(len(v["autos"]) for v in found.values())
    donor, = [pq for pq, v in found.items() if len(v["autos"]) == most]      # must be unambiguous
    ranges = []
    for i, keys in found[donor]["autos"]:
        per = {c: sorted({int(r) for k, r in keys if k == c}) for c, _ in keys}
        assert len(per) == 4 and len({tuple(v) for v in per.values()}) == 1  # same residues in every chain
        ranges.append((i, set(next(iter(per.values())))))

    for p, q in PAIRS:
        blob, doc, cm, fit, member, slips, good, bad, autos = found[(p, q)].values()
        A, B = X[p], X[q]
        derived = None if (p, q) == donor else [
            (i, [k for k in A if int(k[1]) in rs and (cm[k[0]], k[1]) in B]) for i, rs in ranges]
        # overlay fit over every residue pair US-align's one-body alignment would use, excluded ones aside
        K = [k for g, _, _ in good for k in member[g]]
        P, Q = fit(K)
        overlay = dict(rmsd=round(rmsd(P, Q), 2), best=round(rmsd(app(kabsch(P, Q), P), Q), 2), n=len(K))

        for mob, fix, fwd in ((p, q, True), (q, p, False)):
            S, F = X[mob], X[fix]
            m = cm if fwd else {v: k for k, v in cm.items()}
            order = {k: i for i, k in enumerate(S)}
            c4 = fourfold(F)

            def block(sets):
                R, T, XX = [], {}, {}
                for i, keys in sets:
                    ks = keys if fwd else [(cm[c], r) for c, r in keys]
                    P, Q = np.array([S[k] for k in ks]), np.array([F[(m[c], r)] for c, r in ks])
                    T[i], XX[i] = kabsch(P, Q), P
                    R.append(dict(id=i, **name_region(ks, pfam["domains"], len(m)), n=len(ks), rmsd=round(rmsd(app(T[i], P), Q), 2),
                                  rmsd_overlay=round(rmsd(P, Q), 2), matrix=f(T[i][0], 6) + f(T[i][1], 3),
                                  segments=segments(ks, order, m)))
                M = {}
                for i in T:
                    for j in T:
                        if i != j:
                            s = screw(T[j], T[i], XX[j])
                            M[f"{i}>{j}"] = dict(
                                turn=round(s["turn"], 2), axial=round(abs(s["axial"]), 2), shift=round(s["shift"], 2),
                                axis_to_fourfold=round(float(np.degrees(np.arccos(min(1, abs(s["axis"] @ c4))))), 2),
                                axis=f(s["axis"], 4), point=f(s["point"], 2), start=f(s["start"], 3), end=f(s["end"], 3))
                sep = None
                if len(T) == 2:
                    i, j = T
                    y = {k: app(T[k], XX[k]).mean(0) for k in T}
                    sep = [round(float(np.linalg.norm(XX[i].mean(0) - XX[j].mean(0))), 1), round(float(np.linalg.norm(y[i] - y[j])), 1)]
                return dict(regions=R, motions=M, separation=sep)

            ij = at[mob], at[fix]
            def gap(seg):
                """Unmodelled stretch directly after an excluded segment, in either structure."""
                for nm, St, c in ((mob, S, seg[0]), (fix, F, seg[3])):
                    nums = [int(r) for k, r in St if k == c]
                    end = int(seg[2])
                    if end + 1 not in nums:
                        return [nm, end + 1, min(x for x in nums if x > end) - 1]
            ex = [(o, n, segments(member[g] if fwd else [(cm[c], r) for c, r in member[g]], order, m)) for g, o, n in bad]
            rec = dict(
                schema="representative-motion/0.2", complex_id=CX,
                comparison=dict(coloured=mob, neutral=fix, groups=[GROUP[mob], GROUP[fix]]),
                provenance=dict(program="ICARUS2", version=doc["icarus"], commit="8fa62446", source=f"{p}__{q}/out.json",
                                source_sha256=hashlib.sha256(blob).hexdigest(), residues="ICARUS2 region membership",
                                fits="CA least squares on the shipped files, in the page's chain pairing",
                                script="scripts/build_representative_motions.py", slipped_pairs_omitted=slips),
                stored_rmsd=hm["rmsd"]["matrix"][ij[0]][ij[1]], overlay=overlay, chain_pairs=m,
                domains=dict(source=pfam["source"], threshold=NAMED),
                automatic=block(autos), derived=derived and dict(block(derived), source_pair=list(donor)),
                excluded=[dict(reason="chain-labelling", own=round(o, 1), neighbour=round(n, 1), gap=gap(sg[0]), segments=sg)
                          for o, n, sg in ex])
            path = os.path.join(out, f"{mob}__{fix}.json")
            with open(path, "w") as fh:
                json.dump(rec, fh, separators=(",", ":"))
            print(os.path.basename(path), os.path.getsize(path), "bytes | stored", rec["stored_rmsd"], "overlay", overlay, "slips", slips,
                  "| excluded", [(e["own"], e["neighbour"]) for e in rec["excluded"]])
            for nm in ("automatic", "derived"):
                b = rec[nm]
                if not b:
                    continue
                print("   ", nm, [(r["id"], r["name"], [(d["of_region"], d["of_domain"]) for d in r["domains"]], r["n"], r["rmsd"], r["rmsd_overlay"], r["segments"][:3 if len(r["segments"]) > 4 else 1]) for r in b["regions"]],
                      {k: (v["turn"], v["axial"], v["shift"], v["axis_to_fourfold"]) for k, v in b["motions"].items()}, b["separation"])


if __name__ == "__main__":
    main()
