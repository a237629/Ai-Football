#!/usr/bin/env bash
set -euo pipefail

failed=0
while IFS= read -r tracked_file; do
  if [[ "$tracked_file" =~ (^|/)(\.env|\.env\.(local|production)|.*\.(pem|key|p12|dump|sql\.gz))$ ]]; then
    echo "Tracked secret/backup filename detected" >&2
    failed=1
    break
  fi
done < <(git ls-files)
if git grep -IqE 'BEGIN (RSA |OPENSSH |EC )?PRIVATE KEY|AKID[A-Za-z0-9]{12,}|sk-[A-Za-z0-9_-]{20,}' -- ':!package-lock.json'; then echo "Potential private key or live credential detected" >&2; failed=1; fi
if git grep -IqE '(JWT_SECRET|ALIYUN_ACCESS_KEY_SECRET|DATABASE_URL)=[^[:space:]]+' -- ':!*.example' ':!docs/**' ':!scripts/scan-tracked-secrets.sh' ':!scripts/validate-production-env.sh'; then echo "Potential assigned secret detected in tracked source" >&2; failed=1; fi
if (( failed )); then exit 1; fi
echo "Tracked-secret scan PASS"
