#!/bin/bash
# Makes an AWS key that can do one thing: start your voice engine's server. Saves it in .env without showing it.
# Usage: npm run aws-key -- <instance id> [region]
set -euo pipefail
cd "$(dirname "$0")/.."

id=${1:-}
region=${2:-us-east-1}
user=spoken-consent-wake
[[ $id =~ ^i-[0-9a-f]+$ ]] || { echo "Give the server's instance ID, such as i-0abc123." >&2; exit 1; }
if grep -qE '^ENGINE_AWS_SECRET_ACCESS_KEY=.+' .env 2>/dev/null; then echo ".env already has an AWS key."; exit 0; fi

account=$(aws sts get-caller-identity --query Account --output text)
aws iam get-user --user-name "$user" >/dev/null 2>&1 || aws iam create-user --user-name "$user" >/dev/null
aws iam put-user-policy --user-name "$user" --policy-name start-engine --policy-document \
  "{\"Version\":\"2012-10-17\",\"Statement\":[{\"Effect\":\"Allow\",\"Action\":\"ec2:StartInstances\",\"Resource\":\"arn:aws:ec2:$region:$account:instance/$id\"}]}"
read -r key secret < <(aws iam create-access-key --user-name "$user" --query 'AccessKey.[AccessKeyId,SecretAccessKey]' --output text)
[[ -n ${secret:-} ]] || { echo "AWS didn't make a key. Nothing was saved." >&2; exit 1; }

umask 077
touch .env && chmod 600 .env
rest=$(grep -v '^ENGINE_AWS_' .env || true)
printf '%s\n' "$rest" "ENGINE_AWS_INSTANCE_ID=$id" "ENGINE_AWS_REGION=$region" "ENGINE_AWS_ACCESS_KEY_ID=$key" "ENGINE_AWS_SECRET_ACCESS_KEY=$secret" > .env
echo "Saved in .env. This key can only start $id."
