#!/usr/bin/env bash
#
# ============================================================================
# Storyboard warning: a yellow light, never a red one
# ============================================================================
#
# DESCRIPTION:
#   A project built on the toolbox proves what its users see with storyboards:
#   Gherkin scenarios under project/ and the reference images they capture.
#   Nothing reminded anyone when a merge request changed the product and
#   brought neither: the pipeline stayed green and the missing card came up at
#   review, after the code.
#
#   This guard reads the merge request's diff and exits 2 when files under
#   project/ changed and no `.feature` file and no reference image moved with
#   them. Its job allows exit code 2 only, so the pipeline stays green and the
#   job turns yellow. It cannot tell a visible change from an invisible one,
#   which is why it warns and never blocks.
#
#   Product = project/** except Markdown and the proof itself
#   Proof   = project/**.feature, project/**/screenshots/base/**.{png,webp}
#
# USAGE:
#   BASE=origin/main bash check-storyboard-warning.sh      # local
#   (CI passes CI_MERGE_REQUEST_DIFF_BASE_SHA automatically)
#
# EXIT CODES:
#   0  No product change, or a scenario or a reference image came with it
#   2  Product changed with neither, or the diff could not be computed
#
# ============================================================================

set -euo pipefail

# shellcheck source=.config/devsecops/scripts/diff-base.sh
source "$(dirname "${BASH_SOURCE[0]}")/diff-base.sh"

GREEN='\033[0;32m'
BLUE='\033[0;34m'
YELLOW='\033[0;33m'
NC='\033[0m'

# The job allows this exit code and no other: yellow, never red.
WARN=2

PRODUCT_RE='^project/'
PROOF_RE='^project/(.+/)?([^/]+\.feature|screenshots/base/.+\.(png|webp))$'
DOC_RE='\.md$'

BASE="$(resolve_diff_base)"

echo -e "${BLUE}🎬 Storyboard warning (base: ${BASE})...${NC}"

# A diff that cannot be computed must not read as "nothing changed".
if ! diff_output="$(git diff --name-only --diff-filter=ACMR "${BASE}...HEAD")"; then
  echo -e "${YELLOW}⚠️  Cannot compute the diff against ${BASE}: this check could not look at the change.${NC}"
  exit "${WARN}"
fi

product=()
proof=()
while IFS= read -r f; do
  [ -n "$f" ] || continue
  if [[ "$f" =~ $PROOF_RE ]]; then
    proof+=("$f")
  elif [[ "$f" =~ $PRODUCT_RE ]] && ! [[ "$f" =~ $DOC_RE ]]; then
    product+=("$f")
  fi
done <<< "${diff_output}"

if [ "${#product[@]}" -eq 0 ]; then
  echo -e "${GREEN}✅ Nothing changed under project/, nothing to show.${NC}"
  exit 0
fi

if [ "${#proof[@]}" -gt 0 ]; then
  echo -e "${GREEN}✅ The product changed and a storyboard came with it:${NC}"
  printf '   ~ %s\n' "${proof[@]}"
  exit 0
fi

echo -e "${YELLOW}⚠️  The product changed and no storyboard came with it:${NC}"
printf "   ${YELLOW}~${NC} %s\n" "${product[@]}"
cat <<'MSG'

If this change shows something new to the people who use the product, add a
sentence to a scenario under project/ (a .feature file) and commit the
reference image it captures. If nobody can see the change, you can ignore this
warning: it never blocks the merge request.
MSG
exit "${WARN}"
