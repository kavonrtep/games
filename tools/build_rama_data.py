"""Regenerate js/ramaData.js from the Richardson Lab reference data (CC BY 4.0).

Download into one directory, from https://github.com/rlabduke/reference_data :
  Top8000/Top8000_ramachandran_pct_contour_grids/rama8000-general-noGPIVpreP.data
  Top8000/Top8000_ramachandran_pct_contour_grids/rama8000-gly-sym.data
  Top8000/Top8000_ramachandran_pct_contour_grids/rama8000-transpro.data
  Top500/top500-angles/srcdata/rama500-general-noGPpreP.tab
  Top500/top500-angles/srcdata/rama500-gly-nosym.tab
  Top500/top500-angles/srcdata/rama500-pro.tab
then:  python3 tools/build_rama_data.py <that directory> js/ramaData.js
"""
import sys, re, json
src, out = sys.argv[1], sys.argv[2]
def grid(fn, allowed):
    g = [[0]*180 for _ in range(180)]
    for line in open(f"{src}/{fn}"):
        if line.startswith('#') or not line.strip(): continue
        phi, psi, v = map(float, line.split())
        i, j = int(round((phi + 179) / 2)), int(round((psi + 179) / 2))
        g[i][j] = 2 if v >= 0.02 else 1 if v >= allowed else 0
    flat = [g[i][j] for i in range(180) for j in range(180)]
    rle, k = [], 0
    while k < len(flat):
        m = k
        while m < len(flat) and flat[m] == flat[k]: m += 1
        rle += [flat[k], m - k]; k = m
    return rle, [flat.count(c) for c in (0, 1, 2)]
def sample(pts, cap=2500):
    pts = [p for p in pts if -180 <= p[0] <= 180 and -180 <= p[1] <= 180]
    n = len(pts)
    if n > cap: pts = [pts[int(k * n / cap)] for k in range(cap)]
    return n, [round(x) for p in pts for x in p]
ala = []
for line in open(f"{src}/rama500-general-noGPpreP.tab"):
    if line.startswith('#'): continue
    f = line.split(':')
    if not f[0].rstrip().endswith('ALA'): continue
    try: ala.append((float(f[1]), float(f[2])))
    except ValueError: pass
def tab(fn):
    r = []
    for line in open(f"{src}/{fn}"):
        if line.startswith('#'): continue
        f = line.split(':')
        try: r.append((float(f[1]), float(f[2])))
        except (ValueError, IndexError): pass
    return r
data = {}
for key, pts, gfn, allowed, gname in [
    ('ala', ala, 'rama8000-general-noGPIVpreP.data', 0.0005, 'general case (no Gly, Pro, Ile, Val, pre-Pro)'),
    ('gly', tab('rama500-gly-nosym.tab'), 'rama8000-gly-sym.data', 0.001, 'glycine, symmetrised'),
    ('pro', tab('rama500-pro.tab'), 'rama8000-transpro.data', 0.001, 'trans-proline')]:
    total, flat = sample(pts)
    rle, counts = grid(gfn, allowed)
    print(key, 'points', total, '->', len(flat)//2, 'cells', counts, 'rle', len(rle)//2, file=sys.stderr)
    data[key] = {'total': total, 'points': flat, 'gridName': gname, 'allowedCutoff': allowed, 'favouredCutoff': 0.02, 'rle': rle}
js = '''/**
 * RAMACHANDRAN DATA – observed conformations
 * ==========================================
 * Generated file (do not edit by hand). Source: Richardson Lab reference data,
 * https://github.com/rlabduke/reference_data, licence CC BY 4.0.
 *
 *  points – phi, psi pairs (whole degrees) of residues with main-chain B < 30 from the Top500 set
 *           of high-resolution structures (Lovell et al. 2003, Proteins 50:437), at most 2500 per
 *           residue type, evenly subsampled; `total` is the number before subsampling.
 *  rle    – MolProbity Top8000 contour grid, 2° cells (180 × 180, phi outer index, psi inner, cell
 *           centres -179 … 179), as run-length pairs [class, count, …]: 2 = favoured (98 % contour),
 *           1 = allowed, 0 = outlier.
 */
const RamaData = ''' + json.dumps(data, separators=(',', ':')).replace('"ala":', '\n"ala":').replace('"gly":', '\n"gly":').replace('"pro":', '\n"pro":').replace('}}', '}\n}') + ''';

if (typeof module !== 'undefined' && module.exports) module.exports = RamaData;
'''
open(out, 'w').write(js)
