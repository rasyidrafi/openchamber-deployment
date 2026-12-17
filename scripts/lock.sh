# Parent commands keep this advisory lock while calling the other deployment scripts.
if [[ -z ${OPENCHAMBER_DEPLOY_LOCK_HELD:-} ]]; then
  exec 9<.
  flock -n 9 || { echo "Another OpenChamber deployment command is using this checkout." >&2; exit 1; }
  export OPENCHAMBER_DEPLOY_LOCK_HELD=1
fi
