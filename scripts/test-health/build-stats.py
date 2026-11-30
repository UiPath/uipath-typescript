"""Builds the stats shown by the internal SDK Test Health app.

Usage: SINCE=<yyyy-mm-dd> build-stats.py <data-dir> <out-file>     (REPO=<owner/name> is optional)

Inputs in <data-dir> (fetched by refresh-data.sh with the GitHub CLI, from SINCE on):
  pr_runs.tsv, main_runs.tsv     runs of "PR Checks" and of the scheduled coverage run on main
  jobs/, all_jobs.jsonl          the jobs of each run; together, without the copies a re-run carries over
  logs/                          log of each failed "coverage / integration (pat|user)" job
  scopelogs/                     the "scope=" line of each run's integration-scope job
  merged_prs.json, checks/       PRs merged into main and every check run on their head commit

An attempt is one execution of a credential leg (PAT or user token) of the integration job.
Two kinds of failed attempt count in the totals and are left out of the per-service numbers: an
incident (30 or more failing tests) and an attempt whose log names no failing test.
A PR is force-merged when the required check, test-and-build, had not passed on its head commit by
the time it was merged.
A user-token leg whose token could not be minted skips every suite and passes. Nothing fetched here
tells it apart, so it counts as a passed attempt.
A few items GitHub would not serve are left out and counted in the output; past a small share of any
kind the script stops instead of writing numbers built on gaps.
"""
import collections
import datetime
import glob
import json
import os
import re
import sys

import vitest_log

SUITES = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'tests', 'integration', 'shared')
DATA, OUT = sys.argv[1], os.path.abspath(sys.argv[2])
SINCE = os.environ['SINCE']
REPO = os.environ.get('REPO', 'UiPath/uipath-typescript')
FIX = '2026-11-26T10:21'  # PR #882 merged: the four tests that failed on every run were fixed
INCIDENT_AT = 30
GATE = 'test-and-build'
INTEGRATION = 'coverage / integration'
SCOPE_JOB = 'coverage / integration-scope'

SERVICES = [  # id, name, scope folders, file prefixes, user-token only
    ('data-fabric', 'Data Fabric', ['data-fabric'], ['data-fabric/'], False),
    ('maestro-cases', 'Maestro Cases', ['maestro'], ['maestro/case', 'maestro/business-apps'], False),
    ('maestro-processes', 'Maestro Processes', ['maestro'], ['maestro/process'], False),
    ('agents', 'Agents', ['agents'], ['agents/'], False),
    ('observability', 'Traces and Decisions', ['observability'], ['observability/'], False),
    ('orchestrator', 'Orchestrator', ['orchestrator'], ['orchestrator/'], False),
    ('action-center', 'Action Center', ['action-center'], ['action-center/'], False),
    ('platform', 'Platform (identity and access)', ['platform'], ['platform/'], False),
    ('document-understanding', 'Document Understanding', ['document-understanding'], ['document-understanding/'], False),
    ('ontology', 'Ontologies', ['ontology'], ['ontology/'], True),
    ('integration-service', 'Integration Service', ['integration-service'], ['integration-service/'], True),
    ('agenthub', 'AgentHub', ['agenthub'], ['agenthub/'], True),
    ('notification', 'Notifications', ['notification'], ['notification/'], True),
    ('conversational-agent', 'Conversational Agent', ['conversational-agent'], ['conversational-agent/'], True),
    ('governance', 'Governance', ['governance'], ['governance/'], True),
    ('core', 'Core (smoke, HTTP, auth errors)', ['*'], ['smoke', 'http/', 'auth-errors'], False),
]
# A suite folder without a row above still gets one, so a new service cannot drop out of the report.
for folder in sorted(os.listdir(SUITES)):
    listed = any(prefix.startswith(folder + '/') for service in SERVICES for prefix in service[3])
    if os.path.isdir(os.path.join(SUITES, folder)) and not listed:
        SERVICES.append((folder, folder.replace('-', ' ').title(), [folder], [folder + '/'], False))
SERVICES.append(('other', 'Other', ['*'], [], False))  # failures in a file none of the rows claims
NAMES = {service[0]: service[1] for service in SERVICES}

os.chdir(DATA)


def monday(ts):
    d = datetime.date.fromisoformat(ts[:10])
    return d - datetime.timedelta(days=d.weekday())


def pct(part, whole):
    return round(100 * part / whole) if whole else 0


def left_out(what, missing, total):
    if missing > max(2, total // 50):
        sys.exit(f'{missing} of {total} {what} could not be fetched; not building stats from that')
    return f'{missing} {what}'


def is_integ(j):
    return j['name'].startswith(INTEGRATION) and 'scope' not in j['name']


def leg(j):
    return 'user' if 'user' in j['name'] else ('pat' if 'pat' in j['name'] else None)


def service_of(path):
    for sid, _, _, prefixes, _ in SERVICES:
        if any(path.startswith(p) for p in prefixes):
            return sid
    return 'other'


jobs = [json.loads(l) for l in open('all_jobs.jsonl') if l.strip()]
jobs = [j for j in jobs if j.get('started_at')]
by_id = {j['id']: j for j in jobs}
jobs_of = collections.defaultdict(list)
for j in jobs:
    jobs_of[j['run_id']].append(j)
runs = {}
for name in ('pr_runs.tsv', 'main_runs.tsv'):
    for line in open(name):
        p = line.rstrip('\n').split('\t')
        runs[int(p[0])] = {'created': p[6], 'sha': p[8]}
scope = {}
for f in glob.glob('scopelogs/*.txt'):
    m = re.search(r'scope=(\S*)', open(f).read())
    scope[int(os.path.basename(f)[:-4])] = m.group(1) if m else ''
# A download that failed leaves no file; a run that never started a job leaves an empty one.
no_jobs = [rid for rid in runs if not os.path.exists(f'jobs/{rid}.jsonl')]
no_scope = [rid for rid, js in jobs_of.items()
            if rid not in scope and any(j['name'] == SCOPE_JOB and j['conclusion'] == 'success' for j in js)]
gaps = [left_out('runs without their jobs', len(no_jobs), len(runs)),
        left_out('runs without their scope', len(no_scope), len(jobs_of))]


def after_fix(j):
    """By the run's creation time: a re-run of an older run still tests the commit from before the fix."""
    return runs[j['run_id']]['created'] >= FIX


# ---- failing tests from each failed job's log ---------------------------------
recs = []
nfail = collections.Counter()
have_log = set()
for path in glob.glob('logs/*.log'):
    jid = int(os.path.basename(path)[:-4])
    j = by_id.get(jid)
    if not j:
        continue
    have_log.add(jid)
    for failure in vitest_log.failures(vitest_log.read(path)):
        recs.append({'job': jid, **failure})
        nfail[jid] += 1
incident = {jid for jid, c in nfail.items() if c >= INCIDENT_AT}

# ---- attempts -----------------------------------------------------------------
attempts = [j for j in jobs if is_integ(j) and leg(j) and j['conclusion'] in ('success', 'failure')]
failed_ids = [j['id'] for j in attempts if j['conclusion'] == 'failure']
unparsed = {jid for jid in failed_ids if not nfail[jid]}
gaps.append(left_out('failed attempts without a log', sum(jid not in have_log for jid in failed_ids), len(failed_ids)))
weeks = sorted({monday(j['started_at']) for j in attempts})
W = {w: collections.Counter() for w in weeks}
for j in attempts:
    w = W[monday(j['started_at'])]
    w['attempts'] += 1
    w['failed' if j['conclusion'] == 'failure' else 'passed'] += 1

# first attempt of full-suite runs
first = collections.defaultdict(dict)
for j in jobs:
    if is_integ(j) and leg(j) and j['run_attempt'] == 1 and j['conclusion'] in ('success', 'failure', 'cancelled'):
        first[j['run_id']][leg(j)] = j['conclusion']
full = collections.Counter()
for rid, legs in first.items():
    vals = list(legs.values())
    # No verdict yet: a leg is still running, or the run was cancelled before one failed.
    undecided = 'failure' not in vals and (len(vals) < 2 or 'cancelled' in vals)
    if scope.get(rid) != 'all' or undecided:
        continue
    after = runs[rid]['created'] >= FIX
    ok = len(vals) == 2 and all(v == 'success' for v in vals)
    full['runs'] += 1
    full['green'] += ok
    full['runs_after'] += after
    full['green_after'] += ok and after

# ---- services -----------------------------------------------------------------
def ran(service, j):
    sid, _, folders, _, user_only = service
    sc = scope.get(j['run_id'], '')
    if not sc or sc == 'none':
        return False
    if user_only and leg(j) != 'user':
        return False
    if sid == 'observability' and leg(j) == 'pat' and after_fix(j):
        return False
    return sc == 'all' or folders == ['*'] or any(f in sc.split(',') for f in folders)


by_job = collections.defaultdict(list)
for r in recs:
    by_job[r['job']].append(r)
services = []
for service in SERVICES:
    sid, name = service[0], service[1]
    ran_n = failed_n = ran_fix = failed_fix = 0
    tests = collections.defaultdict(lambda: {'jobs': set(), 'fix': set(), 'last': '', 'errs': collections.Counter()})
    for j in attempts:
        if j['id'] in incident or j['id'] in unparsed or not ran(service, j):
            continue
        ran_n += 1
        hit = [r for r in by_job.get(j['id'], []) if service_of(r['file']) == sid]
        failed_n += bool(hit)
        if after_fix(j):
            ran_fix += 1
            failed_fix += bool(hit)
        for r in hit:
            label = r['file'].split('/', 1)[-1] + ': ' + r['test']
            t = tests[label]
            t['jobs'].add(r['job'])
            if after_fix(j):
                t['fix'].add(r['job'])
            t['last'] = max(t['last'], runs[j['run_id']]['created'][:10])
            t['errs'][re.sub(r'\s+', ' ', r['error'])[:90]] += 1
    top = sorted(tests.items(), key=lambda kv: (-len(kv[1]['jobs']), kv[0]))
    rows = [{'name': k, 'failed': len(v['jobs']), 'sinceFix': len(v['fix']), 'lastSeen': v['last'],
             'error': v['errs'].most_common(1)[0][0]}
            for k, v in top if len(v['jobs']) >= 2][:5]
    services.append({'id': sid, 'name': name, 'ran': ran_n, 'failed': failed_n, 'failPct': pct(failed_n, ran_n),
                     'sinceFix': {'ran': ran_fix, 'failed': failed_fix},
                     'distinctTests': len(tests), 'tests': rows})
services = [s for s in services if s['ran'] and (s['id'] != 'other' or s['failed'])]
services.sort(key=lambda s: (-s['failPct'], -s['failed']))

# ---- merges -------------------------------------------------------------------
runs_by_sha = collections.defaultdict(list)
for rid, r in runs.items():
    runs_by_sha[r['sha']].append(rid)
people = collections.defaultdict(lambda: {'merged': 0, 'forced': 0, 'name': ''})
forced = []
merged_n = unchecked = 0
merged_prs = json.load(open('merged_prs.json'))
for pr in merged_prs:
    path = 'checks/%d.jsonl' % pr['number']
    if not os.path.exists(path):  # the download failed: leave the PR out rather than guess
        unchecked += 1
        continue
    # What each check said when the PR was merged: its last run completed by then.
    at_merge = {}
    for c in sorted((json.loads(l) for l in open(path) if l.strip()), key=lambda c: c['completed_at'] or ''):
        if c['completed_at'] and c['completed_at'] <= pr['mergedAt']:
            at_merge[c['name']] = c['conclusion']
    merged_n += 1
    who = pr['mergedBy'] or {}
    login = who.get('login', 'unknown')
    people[login]['merged'] += 1
    people[login]['name'] = who.get('name') or login
    week = W.setdefault(monday(pr['mergedAt']), collections.Counter())
    week['merged'] += 1
    if at_merge.get(GATE) == 'success':
        continue
    people[login]['forced'] += 1
    week['forced'] += 1
    blocked = collections.Counter()
    for rid in runs_by_sha.get(pr['headRefOid'], []):
        last = {}  # each leg's last execution that started before the merge
        for j in sorted(jobs_of[rid], key=lambda j: j['started_at']):
            if is_integ(j) and leg(j) and j['started_at'] <= pr['mergedAt']:
                last[leg(j)] = j['id']
        for jid in last.values():
            for r in by_job.get(jid, []):
                blocked[service_of(r['file'])] += 1
    failing = sorted(name for name, conclusion in at_merge.items() if conclusion == 'failure' and name != GATE)
    reasons = [NAMES[sid] for sid, _ in blocked.most_common(3)]
    if not reasons and any(name.startswith(INTEGRATION) for name in failing):
        reasons = ['Integration tests']
    reasons = reasons or [name for name in failing if not name.startswith(INTEGRATION)] or ['Checks not finished']
    forced.append({'number': pr['number'], 'title': pr['title'][:90], 'mergedAt': pr['mergedAt'][:10],
                   'mergedBy': who.get('name') or login, 'login': login,
                   'author': (pr['author'] or {}).get('login', ''), 'blockedBy': reasons})
forced.sort(key=lambda r: r['mergedAt'], reverse=True)
gaps.append(left_out('merged PRs without their check runs', unchecked, len(merged_prs)))
by_person = sorted(({'login': k, 'name': v['name'], 'merged': v['merged'], 'forced': v['forced']}
                    for k, v in people.items() if v['forced']), key=lambda r: -r['forced'])

a_n = len(attempts)
after = [j for j in attempts if after_fix(j)]
after_f = sum(1 for j in after if j['conclusion'] == 'failure')
stats = {
    'meta': {'repo': REPO, 'from': SINCE, 'to': max((j['started_at'][:10] for j in jobs), default=SINCE),
             'generatedAt': datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%MZ'),
             'runs': len(runs), 'fixDate': FIX[:10]},
    'headline': {
        'attempts': a_n, 'failed': len(failed_ids), 'failPct': pct(len(failed_ids), a_n),
        'fullRuns': full['runs'], 'fullGreen': full['green'],
        'merged': merged_n, 'forced': len(forced), 'forcedPct': pct(len(forced), merged_n),
        'incidentAttempts': len(incident), 'unparsedAttempts': len(unparsed),
        'sinceFix': {'attempts': len(after), 'failed': after_f, 'failPct': pct(after_f, len(after)),
                     'fullRuns': full['runs_after'], 'fullGreen': full['green_after']},
    },
    'weeks': [{'week': w.isoformat(), 'attempts': W[w]['attempts'], 'passed': W[w]['passed'], 'failed': W[w]['failed'],
               'merged': W[w]['merged'], 'forced': W[w]['forced']} for w in sorted(W)],
    'forceMerges': {'byPerson': by_person, 'prs': forced},
    'services': services,
}
json.dump(stats, open(OUT, 'w'), separators=(',', ':'))
print(json.dumps(stats['headline']))
print('services:', ', '.join(f"{s['name']} {s['failPct']}%" for s in services))
print('left out:', ', '.join(gaps))
print('bytes:', os.path.getsize(OUT))
