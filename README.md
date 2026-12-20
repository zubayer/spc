# SPC Studio

A free, browser-only tool for Statistical Process Control (SPC). Load a CSV file (or use a built-in sample), pick a column and subgroup size, and SPC Studio draws control charts, flags out-of-control signals and works out process capability. Nothing is uploaded: all the math runs in your browser.

**Live app:** https://zubayer.github.io/spc/

## What it does

- **Control charts:** X-bar and R (subgroup averages and ranges), I-MR (Individuals and Moving Range), and p chart (fraction defective).
- **Signal rules:** Western Electric rules 1 to 4 (a point beyond 3 sigma, 2 of 3 beyond 2 sigma, 4 of 5 beyond 1 sigma, 8 in a row on one side of the center line).
- **Capability:** Cp, Cpk, Pp, Ppk and Cpm (Taguchi), with a histogram showing the lower and upper spec limits (LSL, USL), target, mean, shaded out-of-spec area and optional normal curves.
- **Expected defects:** z values and expected parts per million (ppm) below and above each limit, for within and overall sigma, next to the observed count.
- **Check the math:** a panel that shows every step (control limit constants, sigma estimates, each side of Cpk and Ppk), so you can follow and verify the numbers.

## How to use it

1. Open the live app.
2. Load a CSV file, paste data, or pick a sample (shaft diameters for X-bar and R, defectives for the p chart).
3. Choose the chart type, the data column and the subgroup size.
4. Enter the spec limits (LSL, USL) and an optional target to see capability.
5. Open **Check the math** to see how each figure was calculated.

## How the math is checked

- `test/gen_and_check.py` derives the control chart constants (d2, d3, A2, D3, D4) numerically and compares them with the published table (`test/constants_check.txt`).
- `test/ref.py` (Python) and `test/run_core.js` (JavaScript) compute 18 chart figures independently; `test/compare.txt` shows they all match.
- `test/cap_ref.py` and `test/cap_js.js` compare 60 capability figures across 5 cases; all 60 match (`test/cap_compare.txt`).

Run the JavaScript checks with `node test/run_core.js`.

## Project layout

- `index.html`: the built single-file app that GitHub Pages serves.
- `src/core.js`: the statistics, with no dependencies (runs in Node and the browser).
- `src/app.html`: the page template.
- `build.py`: `python3 build.py` puts `core.js` and the sample data into `index.html`.
- `test/`: reference checks and sample CSV files.

## Status

Prototype v0.1. Feedback and issue reports are welcome.
