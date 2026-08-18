#!/usr/bin/env bash
set -euo pipefail

ENV_FILE="${1:-/opt/kicklens/env/backend.env}"
test -r "$ENV_FILE" || { echo "MISSING: backend environment file" >&2; exit 1; }
required=(NODE_ENV DATABASE_URL JWT_SECRET PUBLIC_APP_URL FRONTEND_URLS SMS_PROVIDER ALIYUN_ACCESS_KEY_ID ALIYUN_ACCESS_KEY_SECRET ALIYUN_SMS_SIGN_NAME ALIYUN_SMS_TEMPLATE_CODE PAYMENT_MODE PAID_BETA_ENABLED PAID_BETA_MAX_USERS AUTO_PAYMENT_CONFIRM AUTO_EXECUTION)
failed=0
value_of(){ awk -F= -v key="$1" '$1==key {sub(/^[^=]*=/,""); print; exit}' "$ENV_FILE"; }
for key in "${required[@]}"; do
  value="$(value_of "$key")"
  if [[ -z "$value" || "$value" =~ CONFIGURE_ON_SERVER|SERVER_SECRET|GENERATE_ ]]; then echo "$key=MISSING"; failed=1; else echo "$key=CONFIGURED"; fi
done
declare -A expected=([NODE_ENV]=production [SMS_PROVIDER]=ALIYUN_PNVS [PAYMENT_MODE]=ALIPAY_MANUAL [PAID_BETA_ENABLED]=true [PAID_BETA_MAX_USERS]=20 [AUTO_PAYMENT_CONFIRM]=false [AUTO_EXECUTION]=false)
for key in "${!expected[@]}"; do [[ "$(value_of "$key")" == "${expected[$key]}" ]] || { echo "$key=MISMATCH" >&2; failed=1; }; done
[[ "$(value_of PUBLIC_APP_URL)" =~ ^https:// ]] || { echo "PUBLIC_APP_URL=UNSAFE" >&2; failed=1; }
[[ "$(value_of FRONTEND_URLS)" != *localhost* ]] || { echo "FRONTEND_URLS=UNSAFE" >&2; failed=1; }
jwt_value="$(value_of JWT_SECRET)"
(( ${#jwt_value} >= 32 )) || { echo "JWT_SECRET=TOO_SHORT" >&2; failed=1; }
exit "$failed"
