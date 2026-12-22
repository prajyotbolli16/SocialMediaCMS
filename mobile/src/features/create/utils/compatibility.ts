import type { ComposerMedia, Platform } from "../types";

const platformRules: Record<
  Platform,
  { captionLimit: number; mediaLimit: number; imagesAllowed: boolean }
> = {
  instagram: { captionLimit: 2200, mediaLimit: 10, imagesAllowed: true },
  linkedin: { captionLimit: 3000, mediaLimit: 9, imagesAllowed: true },
  tiktok: { captionLimit: 2200, mediaLimit: 1, imagesAllowed: false },
  youtube: { captionLimit: 5000, mediaLimit: 1, imagesAllowed: false },
};

export function getCompatibilityWarnings(
  platform: Platform,
  caption: string,
  media: ComposerMedia[],
) {
  const rules = platformRules[platform];
  const warnings: string[] = [];
  if (caption.length > rules.captionLimit) {
    warnings.push(`Caption exceeds the ${rules.captionLimit.toLocaleString()} character limit.`);
  }
  if (media.length > rules.mediaLimit) {
    warnings.push(`Choose no more than ${rules.mediaLimit} media item${rules.mediaLimit === 1 ? "" : "s"}.`);
  }
  if (!rules.imagesAllowed && media.some((item) => item.mediaType === "image")) {
    warnings.push("This channel accepts video only.");
  }
  return warnings;
}

export function formatFileSize(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatDuration(seconds: number | null) {
  if (seconds === null) return null;
  const wholeSeconds = Math.round(seconds);
  return `${Math.floor(wholeSeconds / 60)}:${String(wholeSeconds % 60).padStart(2, "0")}`;
}
