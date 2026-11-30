#!/bin/bash
# Pulls the last 30 days of CI history for this repository with the GitHub CLI and
# builds the stats file for the internal SDK Test Health app.
#
# Usage: refresh-data.sh <work-dir>     (writes <work-dir>/stats.json)
# Needs `gh` with read access to actions, checks and pull requests (GH_TOKEN in CI).
set -euo pipefail

WORK=${1:?usage: refresh-data.sh <work-dir>}
REPO=${GITHUB_REPOSITORY:-UiPath/uipath-typescript}
HERE=$(cd "$(dirname "$0")" && pwd)
SINCE=$(python3 -c "import datetime; print((datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(days=30)).strftime('%Y-%m-%d'))")
# From 2.97 on the GitHub CLI refuses to print a response that holds terminal escape sequences
# unless told to, and job logs are coloured. Older versions do not know the flag.
LOG_FLAG=$(gh api --help 2>/dev/null | grep -o -m1 -- '--allow-escape-sequences' || true)
export REPO SINCE LOG_FLAG
MAX_RUNS=1000   # GitHub lists at most this many runs for a `created` filter
MAX_PRS=300

mkdir -p "$WORK"
WORK=$(cd "$WORK" && pwd)
DATA="$WORK/data"
rm -rf "$DATA"
mkdir -p "$DATA/jobs" "$DATA/logs" "$DATA/scopelogs" "$DATA/checks"
cd "$DATA"

runs() {  # runs <workflow file> [extra filter]
  gh api -X GET "repos/$REPO/actions/workflows/$1/runs" -f created=">=$SINCE" ${2:+-f "$2"} -f per_page=100 --paginate \
    --jq '.workflow_runs[] | [.id, .run_attempt, .status, .conclusion, .event, .head_branch, .created_at, (.pull_requests[0].number // ""), .head_sha] | @tsv'
}
runs pr-checks.yml > pr_runs.tsv
runs weekly-coverage.yml branch=main > main_runs.tsv   # the daily full run; a dispatch from another branch is not one
for list in pr_runs.tsv main_runs.tsv; do
  if [ "$(wc -l < "$list")" -ge "$MAX_RUNS" ]; then
    echo "$list reached the $MAX_RUNS-run limit of the listing; the stats would be missing runs" >&2
    exit 1
  fi
done

# One request per run, job or pull request, each tried up to three times. An item GitHub
# still does not serve is left out; build-stats.py counts those and stops when there are too many.
fetch() {  # fetch <file> <gh api arguments>
  local file=$1
  shift
  for pause in 0 2 5; do
    sleep "$pause"
    gh api "$@" > "$file" 2>/dev/null && return
  done
  rm -f "$file"
  return 1
}
fetch_jobs() {
  fetch "jobs/$1.jsonl" -X GET "repos/$REPO/actions/runs/$1/jobs" -f filter=all -f per_page=100 --paginate \
    --jq '.jobs[] | {run_id, id, name, status, conclusion, run_attempt, started_at, completed_at} | @json' || true
}
fetch_log() { fetch "logs/$1.log" $LOG_FLAG "repos/$REPO/actions/jobs/$1/logs" || true; }
fetch_scope() {
  if fetch "scopelogs/$1.log" $LOG_FLAG "repos/$REPO/actions/jobs/$2/logs"; then
    grep -E "scope=" "scopelogs/$1.log" > "scopelogs/$1.txt" || true
    rm -f "scopelogs/$1.log"
  fi
}
fetch_checks() {
  fetch "checks/$1.jsonl" -X GET "repos/$REPO/commits/$2/check-runs" -f filter=all -f per_page=100 --paginate \
    --jq '.check_runs[] | {name, status, conclusion, started_at, completed_at} | @json' || true
}
export -f fetch fetch_jobs fetch_log fetch_scope fetch_checks

cut -f1 pr_runs.tsv main_runs.tsv | sort -u | xargs -r -P 6 -I{} bash -c 'fetch_jobs {}'

python3 - <<'PY'
import glob, json
# A re-run of some jobs copies the others into the new attempt under a new id, with their old
# timestamps and conclusion. Keep the execution itself: the copy with the lowest attempt number.
executed = {}
for path in glob.glob('jobs/*.jsonl'):
    for line in open(path):
        if line.strip():
            job = json.loads(line)
            key = (job['run_id'], job['name'], job['started_at'])
            if key not in executed or job['run_attempt'] < executed[key]['run_attempt']:
                executed[key] = job
jobs = list(executed.values())
open('all_jobs.jsonl', 'w').write(''.join(json.dumps(job) + '\n' for job in jobs))
failed = [j['id'] for j in jobs if j['name'].startswith('coverage / integration (') and j['conclusion'] == 'failure']
open('failed.txt', 'w').write(''.join(f'{i}\n' for i in failed))
scope = {}
for j in jobs:
    if j['name'] == 'coverage / integration-scope' and j['conclusion'] == 'success':
        if j['run_id'] not in scope or j['run_attempt'] < scope[j['run_id']][1]:
            scope[j['run_id']] = (j['id'], j['run_attempt'])
open('scope.txt', 'w').write(''.join(f'{run} {job[0]}\n' for run, job in scope.items()))
PY

xargs -r -P 6 -I{} bash -c 'fetch_log {}' < failed.txt
xargs -r -P 6 -L1 bash -c 'fetch_scope "$0" "$1"' < scope.txt

gh pr list --repo "$REPO" --state merged --search "merged:>=$SINCE base:main" --limit "$MAX_PRS" \
  --json number,title,mergedAt,headRefOid,headRefName,author,mergedBy > merged_prs.json
python3 - "$MAX_PRS" <<'PY' > merged.txt
import json, sys
merged = json.load(open('merged_prs.json'))
if len(merged) >= int(sys.argv[1]):
    sys.exit(f'{len(merged)} merged pull requests reached the limit of the listing; the stats would be missing some')
for pr in merged:
    print(pr['number'], pr['headRefOid'])
PY
xargs -r -P 6 -L1 bash -c 'fetch_checks "$0" "$1"' < merged.txt

python3 "$HERE/build-stats.py" "$DATA" "$WORK/stats.json"
