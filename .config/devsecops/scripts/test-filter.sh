#!/usr/bin/env bash
#
# ============================================================================
# Test filter — one tag, said to each test runner in its own words
# ============================================================================
#
# DESCRIPTION:
#   The TDD cycle runs `task test -- --grep "@tag"` at every step. Task hands
#   those words to every task of the run, so every test runner of the project
#   receives the same `--grep "@tag"`. Each runner understands a filter of its
#   own, and a runner that has no test for the tag has nothing to run.
#
#   This script reads the words given after `--` and prints what one runner
#   needs:
#
#     codeceptjs  every word unchanged, --shard and --steps included, quoted
#                 for the shell of the line that starts CodeceptJS. A --grep
#                 that is not one tag, a regular expression such as
#                 '^(?![\s\S]*@slow)', passes unchanged too: CodeceptJS reads
#                 it.
#     pytest      -k test_<tag> alone, when a Python file under the tests folder
#                 defines that test. A Python test carries a tag by its name:
#                 @date-figee is test_date_figee. Without --grep, nothing.
#
#   When the --grep is one tag and no test of that runner carries it, it
#   prints SKIP: the runner has nothing to run, and the caller starts nothing.
#   pytest has no word for a regular expression: it prints SKIP for one.
#   `tag` prints the tag alone, for the caller's message.
#
#   A tests folder that does not exist holds no answer: the script stops with
#   an error that names it, and the task fails.
#
# ENVIRONMENT:
#   TESTS_COMPOSE_COMMAND  codeceptjs only: the compose command that copies the
#                          tests folder. When it starts with `cd <directory>`,
#                          compose reads the folder from that directory, and so
#                          does this script.
#
# USAGE:
#   bash .config/devsecops/scripts/test-filter.sh codeceptjs project/tests/e2e {{.CLI_ARGS}}
#   bash .config/devsecops/scripts/test-filter.sh pytest project/tests/pytest {{.CLI_ARGS}}
#
# EXIT CODES:
#   0  The filter, or SKIP, is printed
#   2  Unknown runner, no tests folder given, or a tests folder that does not
#      exist
#
# ============================================================================

set -euo pipefail

RUNNER="${1:-}"
TESTS="${2:-}"
if [ -z "${RUNNER}" ] || [ -z "${TESTS}" ]; then
  echo "Usage: test-filter.sh <codeceptjs|pytest|tag> <tests folder> [words given after --]" >&2
  exit 2
fi
shift 2

words=("$@")
tag=''
while [ "$#" -gt 0 ]; do
  case "$1" in
  --grep)
    tag="${2:-}"
    shift 2 || shift
    ;;
  --grep=*)
    tag="${1#--grep=}"
    shift
    ;;
  *)
    shift
    ;;
  esac
done

# One tag is @ and a word with no space and no regular-expression character:
# @date-figee is one, '@smoke|@fast' and '^(?!.*@slow)' are expressions.
one_tag='^@[^][\.*^$+?(){}|/[:space:]]+$'

# The words, each quoted for the shell when it holds more than letters,
# digits and @%+=:,./_- : the caller pastes them into a command line.
quote_words() {
  local line='' word
  for word in "$@"; do
    if [[ "${word}" =~ ^[A-Za-z0-9@%+=:,./_-]+$ ]]; then
      line+="${word} "
    else
      line+="'${word//\'/\'\\\'\'}' "
    fi
  done
  printf '%s\n' "${line% }"
}

# The tests folder codeceptjs:docker copies, from the root of the repository:
# with `cd project && docker compose`, tests is project/tests.
compose_tests_folder() {
  local moves="^[[:space:]]*cd[[:space:]]+(\"[^\"]+\"|'[^']+'|[^[:space:]&;|]+)[[:space:]]*(&&|;)"
  if [[ "${TESTS}" != /* ]] && [[ "${TESTS_COMPOSE_COMMAND:-}" =~ ${moves} ]]; then
    printf '%s/%s\n' "$(printf '%s' "${BASH_REMATCH[1]}" | tr -d "\"'")" "${TESTS}"
  else
    printf '%s\n' "${TESTS}"
  fi
}

require_tests_folder() {
  if [ ! -d "${TESTS}" ]; then
    echo "No tests folder at ${TESTS}: check the tests path given to this task." >&2
    exit 2
  fi
}

# A tag ends where its word ends: @greeting names a scenario tagged
# @greeting, not one tagged @greeting-text.
case "${RUNNER}" in
codeceptjs)
  if [[ "${tag}" =~ ${one_tag} ]]; then
    TESTS="$(compose_tests_folder)"
    require_tests_folder
    if ! grep -rqE --include='*.feature' "(^|[[:space:]])${tag}([[:space:]]|\$)" "${TESTS}" 2>/dev/null; then
      echo SKIP
      exit 0
    fi
  fi
  quote_words "${words[@]}"
  ;;
pytest)
  if [ -z "${tag}" ]; then
    echo ''
    exit 0
  fi
  require_tests_folder
  if ! [[ "${tag}" =~ ${one_tag} ]]; then
    echo SKIP
    exit 0
  fi
  name="test_$(printf '%s' "${tag#@}" | tr -- '-' '_')"
  # pytest's -k matches a part of the name: test_date_figee_late is the
  # test of another tag, @date-figee-late, so it is left out.
  if grep -rqE --include='*.py' "def ${name}\(" "${TESTS}" 2>/dev/null; then
    printf -- '-k "%s and not %s_"\n' "${name}" "${name}"
  else
    echo SKIP
  fi
  ;;
tag)
  # The tag alone, for a runner's own message.
  printf '%s\n' "${tag}"
  ;;
*)
  echo "Unknown runner: ${RUNNER} (codeceptjs or pytest)" >&2
  exit 2
  ;;
esac
