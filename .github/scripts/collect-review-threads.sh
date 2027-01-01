#!/usr/bin/env bash
# Prints the review threads and comments of the given pull requests as JSON, for the Claude workflows.
# Anyone can comment on a pull request of a public repository, so only comments of people who can push
# to it are kept, plus those of the review bots.
# Usage: collect-review-threads.sh <pr-number>...   (needs GH_TOKEN and GITHUB_REPOSITORY)
set -euo pipefail

REVIEW_BOTS='["claude","github-actions"]'
QUERY='query($owner: String!, $repo: String!, $num: Int!) {
  repository(owner: $owner, name: $repo) {
    pullRequest(number: $num) {
      number title mergedAt author { __typename login }
      reviewThreads(first: 100) {
        nodes {
          isResolved isOutdated path line
          comments(first: 30) { nodes { author { __typename login } body createdAt } }
        }
      }
      comments(first: 100) { nodes { author { __typename login } body createdAt } }
    }
  }
}'

raw=$(for num in "$@"; do
  gh api graphql -f query="$QUERY" -F owner="${GITHUB_REPOSITORY%/*}" -F repo="${GITHUB_REPOSITORY#*/}" -F num="$num" \
    --jq '.data.repository.pullRequest' || exit 1 # set -e does not reach into $(...)
done | jq -s '.')

# Someone who can push could change the code itself, so their comments add no risk. A 404 is an account
# that no longer exists; any other failure stops the run, so that no comment is dropped silently.
writers='[]'
while read -r login; do
  if permission=$(gh api "repos/$GITHUB_REPOSITORY/collaborators/$login/permission" --jq .permission 2>&1); then
    if [ "$permission" = admin ] || [ "$permission" = write ]; then
      writers=$(jq -c --arg login "$login" '. + [$login]' <<<"$writers")
    fi
  elif [[ $permission != *"(HTTP 404)"* ]]; then
    echo "::error::Could not read the permission of $login: $permission" >&2
    exit 1
  fi
done < <(jq -r '[.[] | (., .reviewThreads.nodes[].comments.nodes[], .comments.nodes[]) | .author
                | select(.__typename? == "User") | .login] | unique[]' <<<"$raw")

# A PR title is its author's text, so it follows the same rule.
jq --argjson writers "$writers" --argjson bots "$REVIEW_BOTS" '
  def trusted: . != null and (.login as $who | if .__typename == "Bot" then $who | IN($bots[]) else $who | IN($writers[]) end);
  def kept: [.[] | select(.author | trusted) | {author: .author.login, body, createdAt}];
  map({number, title: (if .author | trusted then .title else null end), mergedAt, author: .author.login,
       threads: [.reviewThreads.nodes[] | .comments = (.comments.nodes | kept) | select(.comments | length > 0)],
       comments: (.comments.nodes | kept)})' <<<"$raw"
