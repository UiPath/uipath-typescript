"""Stores the stats file in the Orchestrator text asset the SDK Test Health app reads.

Usage: publish-asset.py <stats-file>

Environment: UIPATH_BASE_URL, UIPATH_ORG_NAME, UIPATH_TENANT_NAME, UIPATH_SECRET (a token that can
edit assets in the folder), TEST_HEALTH_FOLDER_ID (numeric folder id) and, optionally,
TEST_HEALTH_ASSET_NAME.
"""
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request

ASSET = os.environ.get('TEST_HEALTH_ASSET_NAME', 'SdkTestHealthStats')
MAX_CHARS = 1_000_000  # Orchestrator's limit for a text asset

base = '{}/{}/{}/orchestrator_/odata/Assets'.format(
    os.environ['UIPATH_BASE_URL'].rstrip('/'), os.environ['UIPATH_ORG_NAME'], os.environ['UIPATH_TENANT_NAME'])
headers = {
    'Authorization': 'Bearer ' + os.environ['UIPATH_SECRET'],
    'X-UIPATH-OrganizationUnitId': os.environ['TEST_HEALTH_FOLDER_ID'],
    'Content-Type': 'application/json',
    'User-Agent': 'uipath-typescript-ci',  # the gateway rejects the default urllib agent
}


def call(method, url, body=None):
    data = None if body is None else json.dumps(body).encode()
    try:
        with urllib.request.urlopen(urllib.request.Request(url, data=data, headers=headers, method=method), timeout=60) as response:
            text = response.read().decode()
    except urllib.error.HTTPError as error:
        sys.exit(f'{method} on the asset failed: HTTP {error.code} {error.read().decode(errors="replace")[:300]}')
    return json.loads(text) if text else None


value = open(sys.argv[1]).read().strip()
json.loads(value)  # refuse to publish anything that is not JSON
if len(value) > MAX_CHARS:
    sys.exit(f'{sys.argv[1]} is {len(value)} characters; a text asset holds at most {MAX_CHARS}')

query = urllib.parse.urlencode({'$filter': f"Name eq '{ASSET}'", '$top': '1'})
found = call('GET', f'{base}?{query}')['value']
if not found:
    sys.exit(f"Asset '{ASSET}' was not found in folder {os.environ['TEST_HEALTH_FOLDER_ID']}; create it once as a text asset")
asset = found[0]
if asset['ValueType'] != 'Text':
    sys.exit(f"Asset '{ASSET}' is a {asset['ValueType']} asset; it has to be a text asset")
call('PUT', f"{base}({asset['Id']})", {
    'Id': asset['Id'], 'Name': asset['Name'], 'ValueScope': asset['ValueScope'], 'ValueType': asset['ValueType'],
    'Description': asset.get('Description'), 'StringValue': value,
})
print(f"Updated asset '{ASSET}' ({len(value)} characters)")
