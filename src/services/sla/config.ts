export function getBusinessTimeZone(): string {
  return process.env.BUSINESS_TIMEZONE ?? "Asia/Kolkata";
}
