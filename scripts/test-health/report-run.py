"""Posts the result of a coverage run to a Slack channel.

Usage: report-run.py     (run by weekly-coverage.yml once the coverage jobs are done)

Environment: GITHUB_REPOSITORY, GITHUB_RUN_ID and GITHUB_RUN_ATTEMPT (set by GitHub Actions), GH_TOKEN
for the `gh` CLI (actions: read), SLACK_BOT_TOKEN (a bot that is a member of the channel) and
SLACK_CHANNEL_ID. With DRY_RUN=true the message is printed, the Slack settings are checked and
nothing is posted.
"""
import collections
import json
import os
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request

import vitest_log

REPO = os.environ['GITHUB_REPOSITORY']
RUN = os.environ['GITHUB_RUN_ID']
ATTEMPT = os.environ.get('GITHUB_RUN_ATTEMPT', '1')
LEGS = {'pat': 'PAT', 'user': 'user token'}  # the credential legs of the integration job
INTEGRATION = 'coverage / integration ('
MAX_LISTED = 15  # more failing tests than this are counted, not named
MAX_FILES = 5  # then the files with the most failures are named instead


def gh(path, *flags):
    """One GitHub API call; a download that stalls or fails is tried a second time."""
    for last in (False, True):
        try:
            return subprocess.run(['gh', 'api', *flags, path], check=True, capture_output=True, timeout=120).stdout.decode(errors='replace')
        except (subprocess.CalledProcessError, subprocess.TimeoutExpired) as error:
            if last:
                print(f'gh api {path} failed: {(error.stderr or b"").decode(errors="replace").strip()[:300] or error}', file=sys.stderr)
                raise


def escape(text):
    """Slack reads &, < and > as markup; a backtick would end the code span the text sits in."""
    return text.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;').replace('`', "'")


def log_flags():
    """From 2.97 on the GitHub CLI refuses to print a response that holds terminal escape sequences
    unless told to, and job logs are coloured. Older versions do not know the flag."""
    usage = subprocess.run(['gh', 'api', '--help'], capture_output=True, text=True).stdout
    return ['--allow-escape-sequences'] if '--allow-escape-sequences' in usage else []


def log_of(job, flags):
    try:
        return vitest_log.clean(gh(f"repos/{REPO}/actions/jobs/{job['id']}/logs", *flags).splitlines())
    except (subprocess.CalledProcessError, subprocess.TimeoutExpired):
        return None


def build_message():
    jobs = json.loads(gh(f'repos/{REPO}/actions/runs/{RUN}/attempts/{ATTEMPT}/jobs?per_page=100'))['jobs']
    done = [job for job in jobs if job['conclusion']]  # the job running this script has none yet
    legs = {job['name'][len(INTEGRATION):].rstrip(')'): job for job in done if job['name'].startswith(INTEGRATION)}

    flags = log_flags()
    failing = collections.defaultdict(list)  # (file, test) -> the legs it failed on
    leg_lines, idle = [], []
    for leg, label in LEGS.items():
        job = legs.get(leg)
        if not job or job['conclusion'] == 'skipped':
            leg_lines.append(f'Integration tests, {label}: did not run')
            continue
        lines = log_of(job, flags)
        counts = vitest_log.totals(lines or [])
        if counts:
            result = f"{counts['passed']} passed, {counts['failed']} failed, {counts['skipped']} skipped"
            if not counts['passed'] and not counts['failed']:
                idle.append(label)  # e.g. the user token could not be minted and every suite skipped
        elif lines is None:
            result = f"{job['conclusion']}, but its log could not be read"
        else:
            result = 'passed' if job['conclusion'] == 'success' else 'stopped before the tests finished'
        leg_lines.append(f'Integration tests, {label}: {result}')
        for failure in vitest_log.failures(lines or []):
            if label not in failing[(failure['file'], failure['test'])]:
                failing[(failure['file'], failure['test'])].append(label)

    failed = [job for job in done if job['conclusion'] in ('failure', 'timed_out')]
    if failed:
        verdict, icon = 'failed', ':red_circle:'
    elif any(job['conclusion'] == 'cancelled' for job in done):
        verdict, icon = 'was cancelled', ':white_circle:'
    elif idle:
        verdict, icon = f"passed, but the {' and the '.join(idle)} leg ran no tests", ':large_yellow_circle:'
    else:
        verdict, icon = 'passed', ':large_green_circle:'
    url = f"{os.environ.get('GITHUB_SERVER_URL', 'https://github.com')}/{REPO}/actions/runs/{RUN}"
    rerun = '' if ATTEMPT == '1' else f' (attempt {ATTEMPT})'
    if rerun:
        url += f'/attempts/{ATTEMPT}'

    message = [f'{icon} *TypeScript SDK daily run on main {verdict}*{rerun}  <{url}|View run>', *leg_lines]
    others = [job['name'].replace('coverage / ', '') for job in failed if not job['name'].startswith(INTEGRATION)]
    if others:
        message.append('Also failed: ' + ', '.join(others))
    if len(failing) > MAX_LISTED:
        files = collections.Counter(file for file, _ in failing).most_common(MAX_FILES)
        message += ['', f'*{len(failing)} tests failed*, too many to list. Most are in '
                    + ', '.join(f'`{escape(file)}` ({count})' for file, count in files) + '.']
    elif failing:
        message += ['', f'*Failing tests ({len(failing)})*']
        for (file, test), labels in sorted(failing.items()):
            message.append(f"• `{escape(file)}: {escape(test)}` ({', '.join(labels)})")
    return '\n'.join(message)


def slack(method, **params):
    """One Slack Web API call. Slack answers 200 either way; "ok" and "error" in the reply say how it went."""
    request = urllib.request.Request(f'https://slack.com/api/{method}', data=urllib.parse.urlencode(params).encode(),
                                     headers={'Authorization': 'Bearer ' + os.environ['SLACK_BOT_TOKEN']})
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            return json.loads(response.read().decode())
    except urllib.error.URLError as error:
        sys.exit(f'Could not reach Slack: {error.reason}')


def check(token, channel):
    """What a dry run can tell without posting: whether the settings are there, the token works and
    the bot is in the channel."""
    problems = [f'{name} is not set' for name, value in (('SLACK_BOT_TOKEN', token), ('SLACK_CHANNEL_ID', channel)) if not value]
    if token:
        auth = slack('auth.test')
        print('Slack token:', 'accepted' if auth.get('ok') else f"rejected ({auth.get('error')})")
        if not auth.get('ok'):
            problems.append('the token is rejected')
        elif channel:
            info = slack('conversations.info', channel=channel)  # the bot may lack the scope to read this
            member = info['channel']['is_member'] if info.get('ok') else None
            print('Bot is a member of the channel:', f"unknown ({info.get('error')})" if member is None else member)
            if member is False:
                problems.append('the bot is not in the channel')
    if problems:
        sys.exit('The report cannot be posted yet: ' + ', '.join(problems))


def main():
    text = build_message()
    print(text + '\n', flush=True)
    token, channel = os.environ.get('SLACK_BOT_TOKEN'), os.environ.get('SLACK_CHANNEL_ID')
    if os.environ.get('DRY_RUN') == 'true':
        check(token, channel)
        print('DRY_RUN is set: nothing was posted')
        return
    if not token or not channel:
        sys.exit('SLACK_BOT_TOKEN and SLACK_CHANNEL_ID have to be set to post the report')
    reply = slack('chat.postMessage', channel=channel, text=text, unfurl_links='false', unfurl_media='false')
    if not reply.get('ok'):
        sys.exit(f"Slack did not accept the message: {reply.get('error')}")
    print('Posted to Slack')


if __name__ == '__main__':
    main()
