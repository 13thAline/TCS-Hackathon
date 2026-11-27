"""Stage a weekly ReStockly candidate without modifying the published model."""
import argparse
import csv
import json
import math
import subprocess
import sys
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent


def run(script, *args, workdir):
    subprocess.run([sys.executable, str(ROOT / script), *map(str, args)], cwd=workdir, check=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', type=Path, default=ROOT / 'FMCG_2022_2024.csv')
    parser.add_argument('--out', type=Path, required=True)
    parser.add_argument('--force', action='store_true', help='Train with the existing cutoff for a dry run.')
    args = parser.parse_args()
    workdir = args.out.resolve()
    workdir.mkdir(parents=True, exist_ok=False)
    data = workdir / 'stocksense_data'
    results = workdir / 'xgboost_results'
    current = json.loads((ROOT / 'xgboost_results/report.json').read_text())
    run('enrich_fmcg.py', args.source.resolve(), '--out', data, workdir=workdir)
    quality = json.loads((data / 'data_quality.json').read_text())
    source_date = date.fromisoformat(quality['as_of_date'])
    published_date = date.fromisoformat(current['test_end'])
    summary = {'source_cutoff': source_date.isoformat(), 'published_cutoff': published_date.isoformat()}

    def record(status, **details):
        report = {'status': status, **summary, **details}
        (workdir / 'weekly-training.json').write_text(json.dumps(report, indent=2) + '\n')
        print(json.dumps(report), flush=True)

    if source_date < published_date or (source_date == published_date and not args.force):
        record('skipped', reason='No newer valid sales observations')
        return

    run('xgboost_hybrid.py', '--data', data, '--out', results, '--holdout-days', 56, workdir=workdir)
    report = json.loads((results / 'report.json').read_text())
    metrics_path = results / 'weekly_metrics.csv'
    with metrics_path.open() as handle:
        metrics = {row['model']: row for row in csv.DictReader(handle)}
    candidate, baseline = (float(metrics[name]['WAPE_pct']) for name in ('hybrid', 'manual'))
    reasons = []
    if not math.isfinite(candidate) or not math.isfinite(baseline) or candidate > baseline:
        reasons.append('Candidate weekly WAPE must be finite and at least as good as the statistical baseline')
    if int(metrics['hybrid']['rows']) < 30:
        reasons.append('Fewer than 30 complete scored series-weeks')
    if report['tested_series'] != report['all_series'] or report['future_series'] != report['all_series']:
        reasons.append('Test or forecast coverage is incomplete')
    if reasons:
        record('rejected', weekly_wape=candidate if math.isfinite(candidate) else None, reasons=reasons)
        return

    run('build_advisor_data.py', workdir=workdir)
    bundle = json.loads((workdir / 'public/data/advisor.json').read_text())
    if bundle['origin'] != report['test_end'] or len(bundle['products']) != report['all_series']:
        raise ValueError('Candidate browser bundle does not match the training report')
    if not all(len(product['forecast']) == 7 for product in bundle['products']):
        raise ValueError('Candidate is missing daily forecasts')
    record('candidate-ready', model_version=bundle['version'], weekly_wape=candidate,
           baseline_weekly_wape=baseline, tested_series=report['tested_series'], dry_run=args.force)


if __name__ == '__main__':
    main()
