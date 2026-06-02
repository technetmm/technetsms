import {
  isValidIanaTimeZone as serviceIsValidIanaTimeZone,
  normalizeTimeZone as serviceNormalizeTimeZone,
  resolveEffectiveTimeZone as serviceResolveEffectiveTimeZone,
} from "@/lib/modules/timezone/timezone.service";

export function isValidIanaTimeZone(value: string | null | undefined) {
  return serviceIsValidIanaTimeZone(value);
}

export function normalizeTimeZone(value: string | null | undefined) {
  return serviceNormalizeTimeZone(value);
}

export function resolveEffectiveTimeZone(value: string | null | undefined) {
  return serviceResolveEffectiveTimeZone(value);
}
