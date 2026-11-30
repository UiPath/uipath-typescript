"""Reads the failing tests and the totals out of the log of a vitest job on GitHub Actions."""
import re

ANSI = re.compile(r'\x1b\[[0-9;]*m')
TIMESTAMP = re.compile(r'^\d{4}-\d{2}-\d{2}T[\d:.]+Z ')
BYTE_ORDER_MARK = chr(0xFEFF)
SECTION = re.compile(r'^⎯+ (Failed Suites|Failed Tests|Unhandled)')
SEPARATOR = re.compile(r'^⎯+\[\d+/\d+\]⎯')
FAIL = ' FAIL '
NOT_LOADED = re.compile(r'\s+\[ \S+ \]$')  # "<file> [ <file> ]": the test file itself could not be loaded
TEST_FILE = re.compile(r'(\S+\.test\.ts)\s*$')
SUITE_ROOT = re.compile(r'^tests/integration/(shared/)?')
CELL = re.compile(r'\s*\[(v0|v1)\]\[(pat|user|any)\]|\s*\[(v0|v1)\]')  # the init-mode and credential cell of a suite name
TOTALS = re.compile(r'^\s*Tests\s+(.*)\((\d+)\)\s*$')
ERROR = re.compile(r'^\w*(Error|Exception)\b')
NOT_AN_ERROR = ('Test Files', 'Tests ', 'Start at', 'Duration', '##[', '❯')


def clean(lines):
    """Log lines without the runner's timestamps and the colour codes."""
    return [TIMESTAMP.sub('', ANSI.sub('', line.rstrip('\n').lstrip(BYTE_ORDER_MARK))) for line in lines]


def read(path):
    with open(path, errors='replace') as log:
        return clean(log)


def failures(lines):
    """One {'file', 'test', 'error'} per failed test or suite, from the summary vitest prints at the end."""
    found = []
    i, n, in_summary = 0, len(lines), False
    while i < n:
        section = SECTION.match(lines[i])
        if section:
            in_summary = section.group(1) != 'Unhandled'
        if not (in_summary and lines[i].startswith(FAIL)):
            i += 1
            continue
        heads = []
        while i < n and lines[i].startswith(FAIL):
            heads.append(lines[i][len(FAIL):].strip())
            i += 1
        said = []
        while i < n and not (lines[i].startswith(FAIL) or SEPARATOR.match(lines[i]) or SECTION.match(lines[i])):
            text = lines[i].strip()
            if text and not text.startswith(NOT_AN_ERROR):
                said.append(text)
            i += 1
        # The line that names the error; other output of the run can come before it.
        error = next((text for text in said if ERROR.match(text)), said[0] if said else '')
        for head in heads:
            # "<project> <file> > <suite> > <test>"; the project label is worded differently without colour.
            head, not_loaded = NOT_LOADED.subn('', head)
            parts = [part.strip() for part in head.split(' > ')]
            file = TEST_FILE.search(parts[0])
            file = file.group(1) if file else parts[0].split()[-1]
            if len(parts) > 2:
                test = ' > '.join(CELL.sub('', part) for part in parts[2:])
            elif not_loaded:
                test = '(file failed to load)'
            else:
                test = ' '.join([CELL.sub('', part) for part in parts[1:]] + ['(suite setup)'])
            found.append({'file': SUITE_ROOT.sub('', file).replace('.integration.test.ts', ''), 'test': test, 'error': error})
    return found


def totals(lines):
    """{'failed', 'passed', 'skipped', 'total'} from the "Tests" line; None when the run never printed one."""
    for line in reversed(lines):
        match = TOTALS.match(line)
        if match:
            counts = {name: int(count) for count, name in re.findall(r'(\d+) (\w+)', match.group(1))}
            return {'failed': counts.get('failed', 0), 'passed': counts.get('passed', 0),
                    'skipped': counts.get('skipped', 0) + counts.get('todo', 0), 'total': int(match.group(2))}
    return None
