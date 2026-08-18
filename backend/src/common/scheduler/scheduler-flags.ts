export function externalSchedulersDisabled() {
  return process.env.DISABLE_EXTERNAL_SCHEDULERS?.trim().toLowerCase() !== "false";
}

/** Safe batch-only Live Status V2 opt-in. Legacy external schedulers remain disabled. */
export function liveStatusV2CronEnabled() {
  return process.env.LIVE_STATUS_V2_CRON_ENABLED?.trim().toLowerCase() === "true" && externalSchedulersDisabled();
}

export function sportterySchedulerDisabled() {
  return process.env.DISABLE_SPORTTERY_SCHEDULER?.trim().toLowerCase() !== "false";
}

/** Sporttery Odds V2 is opt-in and independent from the legacy scheduler switch. */
export function sportteryOddsCronEnabled() {
  return process.env.SPORTTERY_ODDS_CRON_ENABLED?.trim().toLowerCase() === "true";
}

export function oddsPrematchCronRequested() {
  return process.env.ODDS_PREMATCH_CRON_ENABLED?.trim().toLowerCase() === "true";
}

/** PREMATCH is independent from Sporttery; the external master still keeps legacy schedulers off. */
export function oddsPrematchCronEnabled() {
  return oddsPrematchCronRequested() && externalSchedulersDisabled();
}

/** Team Intelligence switches are explicit and independent from every legacy/master scheduler flag. */
export function teamStandingsCronEnabled() {
  return process.env.TEAM_STANDINGS_CRON_ENABLED?.trim().toLowerCase() === "true";
}

export function teamAvailabilityCronEnabled() {
  return process.env.TEAM_AVAILABILITY_CRON_ENABLED?.trim().toLowerCase() === "true";
}

/** Daily bootstrap is explicit and never follows the legacy global scheduler switch. */
export function dailyOfficialBootstrapEnabled() {
  return process.env.DAILY_OFFICIAL_BOOTSTRAP_ENABLED?.trim().toLowerCase() === "true";
}
