# CLAUDE.md

Guidance for Claude Code when working in this repository.

## What this is

A set of static, dependency-free web apps (plain HTML/CSS/JS, no build step)
for teaching bioinformatics students pairwise alignment, dotplots, BLAST, HMMs,
genome assembly, protein backbone geometry and X-ray crystallography. It is hosted on GitHub Pages, so everything must run in the
browser: no server, no bundler, no npm packages. `index.html` is the portal.

## Apps

| Page | Purpose | Main JS |
|---|---|---|
| `needleman-wunsch.html` | Global alignment trainer (editor, target score, DP matrix with step/fill modes, linear/affine gaps, BLOSUM62) | `alignTrainer.js` (`data-mode="global"`) |
| `smith-waterman.html` | Local alignment trainer, same code base (`data-mode="local"`) | `alignTrainer.js` |
| `alignment-quiz.html` | Seeded self-assessment on alignment (13 question types, 6 levels) | `alignQuiz.js`, `alignQuizGenerators.js` |
| `msa.html` | MSA workbench: multi-row gap editor, progressive alignment with stepper, consensus, PSSM, sequence logo, PSSM scan | `msaController.js`, `msaEngine.js`, `msaEditor.js`, `msaLogo.js` |
| `dotplot.html` | Dotplot trainer with examples, quiz questions and "name the event" game | `dotplotController.js` |
| `dotplot-quiz.html` | Seeded self-assessment on dotplots (16 question types) | `dotplotQuiz.js`, `dotplotQuizGenerators.js` |
| `blast.html` | BLAST Explorer: faithful small-scale pipeline (words/neighbourhoods, scan, two-hit, X-drop, gapped, Karlin–Altschul statistics) on databases with planted homologs, plus experiments (word size, translated search, E-value vs database size, masking, BLAST vs SW) and quiz | `blastLab.js`, `blastEngine.js` |
| `hmm.html` | HMM Explorer, three tabs + quiz: HMM basics (CpG islands / casino: generating, one path, Viterbi, Forward, posterior, counting and Baum–Welch), pair HMM (alignment as a path, Viterbi = Gotoh with log-odds scores, Forward, posterior heat map), profile HMM (Plan7 from an MSA, counting with pseudocounts, generator + HMMER file, Viterbi trellis, bit scores and simulated E-values, PSSM vs HMM, HMMER vs BLAST on a synthetic family) | `hmmBasics.js`, `hmmPair.js`, `hmmProfile.js`, `hmmQuiz.js`, `hmmApp.js`, `hmmViews.js` |
| `kmer-spectrum.html` | k-mer Spectrum Lab: the method in 7 steps (counting k-mers on a tiny genome, histogram and C_k, genome size from the peak, errors and cut-off, heterozygous peaks and r, repeat peaks and divergence, GenomeScope-like model fit) and a free genome lab (ploidy, heterozygosity, repeats, coverage, errors, k; truth colouring, peak picking, compare k) + GenomeScope tab (GenomeScope 2.0 on the student's own `jellyfish histo` file, pasted data, the practical's example or the lab spectrum: the four GenomeScope plots, summary.txt, truth for lab data) + quiz | `kmerController.js`, `kmerViews.js`, `kmerQuiz.js`, `genomeScopeTab.js` |
| `olc.html` | OLC Assembly Lab: drag-and-flip assembly puzzle (4 levels: forward, both strands, errors, repeat), the algorithm in 5 steps (overlap matrix and pair view, orientation, overlap graph with transitive reduction, layout/unitigs, consensus), repeats (unitigs vs greedy misassembly, dotplots, mate pairs and scaffold), Lander–Waterman and N50/L50, quiz | `olcController.js`, `olcViews.js`, `olcQuiz.js` |
| `bwt.html` | Genome Index Lab: k-mer index (seeds, voting, pigeonhole), suffix trie / suffix tree / suffix array with pattern search and binary-search trace, BWT from sorted rotations and inversion by LF-mapping, FM-index backward search step by step (C, Occ), read mapping with backtracking mismatches on both strands (unique / multi / unmapped, search cost) + quiz. Texts: DNA, BANANA$ or own | `bwtController.js`, `bwtViews.js`, `bwtQuiz.js` |
| `minimizers.html` | Minimizer Mapping Lab (long reads, minimap2-style): (w,k)-minimizers with window stepper, density vs 2/(w+1), alphabetical vs hash order, w+k−1 guarantee; minimizer index and anchors dotplot with frequency filter; chaining DP with minimap2 gap cost and base-level alignment (AlignEngine, CIGAR); repeats and MAPQ; mapping lab with MAPQ calibration + quiz | `minimizerController.js`, `minimizerViews.js`, `minimizerQuiz.js` |
| `assembly.html` | Assembly Explorer: building a de Bruijn graph step by step (reads → k-mers → graph → contigs, clickable k-mers), repeats (k ≥ R + 2, contigs-vs-k sweep), sequencing errors (tips/bubbles, k-mer count histogram, coverage threshold), quiz. Genome, reads, graph and contigs share one horizontal scale | `assemblyController.js`, `assemblyGraphVisualizer.js`, `assemblyQuiz.js`, `assemblyExamples.js` |
| `ramachandran.html` | Ramachandran Explorer, two tabs sharing one φ/ψ state. One residue: a peptide fragment (Ala / Gly / Pro) in a WebGL view linked both ways to a φ/ψ plot; sliders, presets, dragging on the plot; hard-sphere clashes listed and drawn; plot layers: student's trail, computed hard-sphere map, observed residues (Top500) and MolProbity Top8000 contours. A whole chain: poly-Ala with the same φ/ψ in every residue (helix axis kept vertical), DSSP hydrogen bonds coloured by i → i+k, residues per turn / rise / radius / handedness, self-collisions, map of where each bond type forms, table of reference structures computed by the engine | `ramaController.js`, `ramaViews.js`, `ramaGL.js` |
| `xray.html` | X-ray Crystallography Toy on a 2D toy crystal (flat tryptophan and simpler molecules in a square p1 cell), three tabs: crystal and diffraction (1–6 × 1–6 unit cells, cell edge, B factor, draggable atoms; pattern of the finite crystal), phases and resolution (map from chosen amplitudes × phases: true, related model, different molecule, random, zero; resolution cut-off), model with R and R-free (click/drag atoms into 2Fo−Fc and Fo−Fc maps, refine, add atom at the highest difference peak, R history chart, noise, true atoms as the answer) | `xrayController.js`, `xrayViews.js`, `xrayEngine.js` |

`advanced-global-alignment.html`, `dotplot-demo.html`, `dotplot-explorer.html` and
`blast-demo.html` are redirects kept for old links.

## Shared modules

- `js/alignEngine.js` – pure pairwise-alignment computations (NW linear with
  all tied traceback arrows and optimal-path counting, Gotoh affine global and
  local, free end gaps, BLOSUM62, alignment scoring). No DOM.
- `js/alignEditor.js` – keyboard/mouse gap editor; `js/alignMatrixView.js` –
  DP matrix as an HTML table (values, arrows, paths, step-by-step and
  fill-it-yourself modes).
- `js/dotplotEngine.js` – dotplot computation (run-length and window/threshold
  modes, expected chance hits). `js/dotplotCanvas.js` – canvas renderer.
- `js/blastEngine.js` – BLAST pipeline, scenario generator, statistics,
  masking, six-frame translation. Builds on `alignEngine.js`.
- `js/hmmEngine.js` – general discrete HMM (sample, Viterbi, Forward/Backward,
  posterior, estimation, Baum–Welch), pair HMM (Durbin ch. 4; log-odds scores
  equal to Gotoh), Plan7 profile HMM (build from MSA, Viterbi/Forward in bits
  with N/C flanks and local/glocal modes, sampling, E-values with λ = ln 2),
  synthetic protein family generator. Examples in `js/hmmExamples.js`.
- `js/deBruijnAlgorithm.js` (`DeBruijn`) – seeded genome with planted repeats
  (flanking bases forced to differ, so k ≥ R + 2 resolves a repeat), tiled
  reads with substitution errors, de Bruijn graph with repeat/chance/error
  classification, unitigs with coverage threshold, contig placement in the
  genome (repeat / error / chimeric), k sweep, k-mer count spectrum.
- `js/kmerEngine.js` – diploid genome simulator (SNPs, repeat families with
  diverged copies), reads from both strands with errors, canonical k-mer
  counting in a typed-array hash (k ≤ 26 as exact numbers; the app offers
  9–25), histogram split by true copy number, peak/valley helpers and a
  ploidy-aware Poisson/NB mixture fit (genome size, heterozygosity, repeats).
- `js/genomeScopeEngine.js` (`GenomeScope`) – port of GenomeScope 2.0 (R
  genomescope2 2.1.0) for ploidy 1–2: NB mixture on n·h(n), four trimming
  rounds, model choice by score, error k-mers from residuals, summary.txt
  (min/max = ± 2 SE), R's `dnbinom` (Loader saddle point) and R's row-index
  semantics. Fits with `js/lmdif.js` (`Lmdif`), a port of MINPACK lmdif as
  used by minpack.lm's `nlsLM` (bound clamping, maxiter per Jacobian).
  Example histogram in `js/genomeScopeExamples.js`. Test against saved R
  output: `node test/genomescope/compare.js` (exercise histogram identical,
  the rest within ~0.2 % for the genome length); re-run it after any change.
- `js/olcEngine.js` – genome with a repeat, reads from both strands with
  substitution errors, dovetail overlaps (both orientations) and containment,
  orientation by spanning tree, overlap graph, transitive reduction, node-based
  unitigs (never jump between repeat copies), greedy layout, consensus,
  placement/correctness against the genome, mate pairs and scaffolding,
  Lander–Waterman, N50/L50.
- `js/bwtEngine.js` – k-mer index and seed voting, suffix trie/tree, suffix
  array with search trace, BWT, FM-index (C, Occ, LF, inversion, backward
  search), backtracking approximate search, small genome/read simulation and
  read mapping on both strands.
- `js/minimizerEngine.js` – minimizers (lexicographic or invertible hash order,
  window trace), minimizer index, anchors on both strands with frequency
  filter, minimap2-style chaining and MAPQ, reference with repeat families and
  long-read simulation (substitutions/insertions/deletions), CIGAR.
- `js/ramaEngine.js` (`RamaEngine`) – peptide fragment built from internal
  coordinates for any φ/ψ (Pauling–Corey geometry, τ = 110°, trans peptides;
  Ala, Gly, Pro with ring closure), contact test with the Ramachandran &
  Sasisekharan (1968) normal/outer limits over the atom pairs whose distance
  depends on φ or ψ, whole-map computation (2° grid, cached). Regular chains:
  capped poly-Ala with uniform φ/ψ, DSSP hydrogen-bond energy, helix
  parameters from four Cα atoms, self-collisions, hydrogen-bond type map.
  Check after a change: torsions measured on the built coordinates must equal
  the input, and the α / 3₁₀ presets must give i → i+4 / i → i+3 bonds.
  `js/ramaData.js` is generated by `tools/build_rama_data.py` (Richardson Lab reference_data, CC BY 4.0:
  Top500 φ/ψ points, Top8000 contour classes as run lengths); keep the
  attribution on the page. `js/ramaGL.js` (`RamaGL`) is a small WebGL mesh
  renderer (spheres, cylinders, quads, 2D label overlay), no library.
- `js/xrayEngine.js` (`XrayEngine`) – 2D crystal of Gaussian atoms (weight =
  electrons, B factor): unique reflections to a resolution limit, structure
  factors, Fourier synthesis by FFT (density in e/Å²), map correlation and
  peaks, simulated measurement (noise, 10 % free set), R-work / R-free with
  the scale fitted on the working set, 2Fo−Fc / Fo−Fc coefficients without the
  free reflections, least-squares target with analytic gradient and steepest-
  descent refinement of x, y and weight, intensity of a crystal of n × n cells.
  Check after a change: FFT map equals the direct sum, R = 0 for the true
  model without noise, analytic gradient equals the numeric one.
- `js/msaEngine.js` – FASTA parsing, UPGMA guide tree, profile–profile
  progressive alignment, column statistics (entropy, information, PSSM,
  consensus) and PSSM scanning; `js/msaLogo.js` renders SVG logos.
- Example sets: `js/alignmentExamples.js`, `js/dotplotExamples.js`,
  `js/msaExamples.js` (real UniProt sequences from the course exercises). Quiz
  answers in the examples are functions of the engine result, never literals.

## Conventions

- Engines are DOM-free and export via `module.exports` when available, so they
  can be tested in Node: `node -e 'const E=require("./js/alignEngine.js"); …'`.
  When changing an engine, re-run a brute-force comparison on short random
  sequences (see the git history of the engines for the harness).
- Quiz generators are seeded (`Rng` class in the generator files) and must
  validate their own output with the engine; regenerate rather than ship an
  ambiguous question.
- Matrix orientation everywhere: Sequence 1 horizontal (i, columns), Sequence 2
  vertical (j, rows). Coordinates shown to students are 1-based.
- Shared CSS lives in `styles.css`; page-specific rules are appended in
  labelled sections. Do not inject CSS from JS.
- Keep sequences short enough to be readable (≤ 60 residues for the matrix
  view, ≤ 500 bp for dotplots).

## Development

Serve the directory with any static server, e.g. `python3 -m http.server 8765`,
and open `http://localhost:8765/`. Browsers cache the JS aggressively; hard-reload
after edits.
