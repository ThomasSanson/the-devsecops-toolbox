#!/usr/bin/env bash
set -euo pipefail

# -------------------------------------------------------------------
# Release protection of the default branch, changed in place
#
#   release-protection.sh open <project path> <branch>   push: Maintainers
#   release-protection.sh lock <project path> <branch>   push: No one
#
# Merge stays Maintainers, force push stays off. Reads the token from
# TASK_DEVSECOPS_RELEASE_PUSH_TOKEN and the API from
# TASK_DEVSECOPS_RELEASE_GITLAB_API_URL: the token never shows in `ps`.
#
# The rule is never deleted. GitLab CE has no REST call that changes who can
# push on an existing rule (PATCH takes allow_force_push only, POST on an
# existing rule answers 409), so the release used to delete the rule and
# create it again. In that gap GitLab saw the branch unprotected: a pipeline
# born then ran without its protected variables, and GitLab cached the answer
# "not protected" for up to a day (issue #295).
#
# The GraphQL mutation branchRuleUpdate (GitLab 17.0 and later, CE included)
# replaces the push and merge levels of the existing rule in one transaction.
# Like the delete did, it drops every level missing from the new list: a user,
# a group or a deploy key left on the rule.
#
# A rule that already has exactly the levels asked for is left untouched. A
# missing rule is created. Every refused call exits non-zero: the job goes red.
# -------------------------------------------------------------------

ACTION="${1:-}"
PROJECT_PATH="${2:-}"
BRANCH="${3:-}"
TOKEN="${TASK_DEVSECOPS_RELEASE_PUSH_TOKEN:-}"
API_URL="${TASK_DEVSECOPS_RELEASE_GITLAB_API_URL:-}"
MERGE_LEVEL=40

case "$ACTION" in
open) PUSH_LEVEL=40 ;;
lock) PUSH_LEVEL=0 ;;
*)
  echo "Usage: $0 open|lock <project path> <branch>" >&2
  exit 2
  ;;
esac

for name in PROJECT_PATH BRANCH TOKEN API_URL; do
  if [ -z "${!name}" ]; then
    echo "❌ release-protection.sh: ${name} is empty." >&2
    exit 2
  fi
done

PROJECT_ENCODED=$(printf '%s' "$PROJECT_PATH" | jq -sRr @uri)
BRANCH_ENCODED=$(printf '%s' "$BRANCH" | jq -sRr @uri)
RULES_URL="${API_URL}/projects/${PROJECT_ENCODED}/protected_branches"
GRAPHQL_URL="${API_URL%/api/v4}/api/graphql"

BODY=$(mktemp)
trap 'rm -f "$BODY"' EXIT

# call <method> <url> [json]: the body lands in $BODY, the HTTP code on stdout.
# curl reads the token from its standard input, not from its arguments.
call() {
  local method="$1" url="$2" data="${3:-}"
  local args=(--silent --show-error --request "$method" --output "$BODY" --write-out '%{http_code}' --config -)
  if [ -n "$data" ]; then
    args+=(--header 'Content-Type: application/json' --data-binary "$data")
  fi
  printf 'header = "PRIVATE-TOKEN: %s"\n' "$TOKEN" | curl "${args[@]}" "$url"
}

# The rule as asked: these push and merge role levels and nothing else.
is_as_asked() {
  jq -e --argjson push "$PUSH_LEVEL" --argjson merge "$MERGE_LEVEL" '
    def roles: map({level: .access_level, owner: (.user_id // .group_id // .deploy_key_id)});
    (.push_access_levels | roles) == [{level: $push, owner: null}]
    and (.merge_access_levels | roles) == [{level: $merge, owner: null}]
    and (.allow_force_push // false) == false
  ' "$BODY" >/dev/null 2>&1
}

status=$(call GET "${RULES_URL}/${BRANCH_ENCODED}")
case "$status" in
2??) RULE_ID=$(jq -r '.id // empty' "$BODY" 2>/dev/null || true) ;;
404) RULE_ID="" ;;
*)
  echo "❌ GitLab answered HTTP ${status} when reading the protection of ${BRANCH}." >&2
  exit 1
  ;;
esac

# Only the lock speaks: the release prints its own line before it opens.
restored() {
  if [ "$ACTION" = "lock" ]; then
    echo "✅ Default branch protection restored (push=No one)."
  fi
}

if [ -z "$RULE_ID" ]; then
  status=$(call POST "${RULES_URL}?name=${BRANCH_ENCODED}&merge_access_level=${MERGE_LEVEL}&push_access_level=${PUSH_LEVEL}")
  if [ "${status#2}" = "$status" ]; then
    echo "❌ GitLab answered HTTP ${status} when protecting ${BRANCH}." >&2
    exit 1
  fi
  restored
  exit 0
fi

if is_as_asked; then
  if [ "$ACTION" = "lock" ]; then
    echo "✅ Default branch protection already strict (push=No one): nothing written."
  fi
  exit 0
fi

# gitlab.com turns code owner approval on when the mutation does not name it:
# send the value the rule has. GitLab CE neither returns nor accepts it.
CODE_OWNER=$(jq -r 'if has("code_owner_approval_required") then (.code_owner_approval_required | tostring) else "" end' "$BODY")
PAYLOAD=$(jq -cn \
  --arg id "gid://gitlab/Projects::BranchRule/${RULE_ID}" \
  --arg name "$BRANCH" \
  --argjson push "$PUSH_LEVEL" \
  --argjson merge "$MERGE_LEVEL" \
  --arg codeOwner "$CODE_OWNER" '
  {
    query: "mutation($input: BranchRuleUpdateInput!) { branchRuleUpdate(input: $input) { errors } }",
    variables: {input: {
      id: $id,
      name: $name,
      branchProtection: (
        {pushAccessLevels: [{accessLevel: $push}], mergeAccessLevels: [{accessLevel: $merge}], allowForcePush: false}
        + (if $codeOwner == "" then {} else {codeOwnerApprovalRequired: ($codeOwner == "true")} end)
      )
    }}
  }')

status=$(call POST "$GRAPHQL_URL" "$PAYLOAD")
if [ "${status#2}" = "$status" ] || ! jq -e '(.errors // []) == [] and .data.branchRuleUpdate.errors == []' "$BODY" >/dev/null 2>&1; then
  echo "❌ GitLab refused to change who can push on ${BRANCH} (HTTP ${status}): $(jq -c '.errors // .data.branchRuleUpdate.errors' "$BODY" 2>/dev/null || true)" >&2
  echo "   The rule is left as it was. branchRuleUpdate needs GitLab 17.0 or later." >&2
  exit 1
fi
restored
