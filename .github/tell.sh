#!/usr/bin/env bash
# Opens an issue, or adds to the open one with the same title: TITLE, LABELS (with commas), GH_TOKEN; the text on stdin. For the workflows
set -euo pipefail
body=$(cat) R=repos/$GITHUB_REPOSITORY
open=$(gh api "$R/issues?state=open&labels=$LABELS&per_page=100" --jq '[.[]|select(.title==env.TITLE).number][0]//empty')
if [ -n "$open" ]; then gh api "$R/issues/$open/comments" -f body="$body" --jq .html_url
else gh api "$R/issues" -f title="$TITLE" -f body="$body" $(printf -- '-f labels[]=%s ' ${LABELS//,/ }) --jq .html_url; fi
