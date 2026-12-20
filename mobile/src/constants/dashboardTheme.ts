import { theme } from "./theme";

export const dashboardTheme = {
  background: "#F7F7F8",
  surface: theme.colors.white,
  charcoal: "#252525",
  text: theme.colors.primary,
  secondaryText: theme.colors.secondaryText,
  muted: "#B7B7BC",
  border: "#ECECEF",
  soft: theme.colors.secondaryBackground,
  success: "#56836D",
  successSoft: "#EAF2ED",
} as const;

export const dashboardSpacing = {
  page: 22,
  section: 27,
} as const;
