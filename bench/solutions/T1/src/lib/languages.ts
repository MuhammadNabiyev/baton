import { ValidationError } from "./errors";

export const SUPPORTED_LANGUAGES = ["en", "az", "ru", "tr", "de", "fr", "es", "ar"] as const;

export const DEFAULT_LANGUAGE = "en";

export function normalizeLanguage(value: string | undefined): string {
  const code = (value ?? DEFAULT_LANGUAGE).trim().toLowerCase();
  if (!(SUPPORTED_LANGUAGES as readonly string[]).includes(code)) {
    throw new ValidationError("language", `Unsupported language: ${value}`);
  }
  return code;
}
