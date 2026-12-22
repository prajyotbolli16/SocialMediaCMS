export type YoutubeOAuthCallbackResult = "connected" | "error";

type CreateUrl = (path: string, options?: { scheme?: string }) => string;
type AuthSessionResult = { type: string; url?: string };
type OpenAuthSession = (
  authorizationUrl: string,
  redirectUri: string,
) => Promise<AuthSessionResult>;

export type YoutubeOAuthSessionOutcome =
  | "callback"
  | "cancelled"
  | "dismissed"
  | "failed";

export type YoutubeOAuthCallbackGate = {
  handle: (url: string) => boolean;
  isHandled: () => boolean;
  reset: () => void;
};

export function createYoutubeOAuthRedirectUri(
  isExpoGo: boolean,
  defaultRedirectUri: string,
  createUrl: CreateUrl,
) {
  return isExpoGo
    ? createUrl("create", { scheme: "exp" })
    : defaultRedirectUri;
}

export function parseYoutubeOAuthCallback(url: string): YoutubeOAuthCallbackResult | null {
  let callback: URL;
  try {
    callback = new URL(url);
  } catch {
    return null;
  }

  const isCreateRoute =
    (callback.protocol === "socialmediacms:" &&
      (callback.hostname === "create" || callback.hostname === "youtube-callback") &&
      !callback.pathname) ||
    (callback.protocol === "exp:" && callback.pathname === "/--/create");
  if (!isCreateRoute) return null;

  if (callback.searchParams.get("connected") === "1") return "connected";
  if (callback.searchParams.has("error")) return "error";
  return null;
}

export function createYoutubeOAuthCallbackGate(
  onCallback: (result: YoutubeOAuthCallbackResult) => void,
): YoutubeOAuthCallbackGate {
  let handled = false;
  return {
    handle(url) {
      if (handled) return false;
      const result = parseYoutubeOAuthCallback(url);
      if (!result) return false;
      handled = true;
      onCallback(result);
      return true;
    },
    isHandled() {
      return handled;
    },
    reset() {
      handled = false;
    },
  };
}

export async function awaitYoutubeOAuthSession(
  authorizationUrl: string,
  redirectUri: string,
  openAuthSession: OpenAuthSession,
  onCallback: (url: string) => void,
): Promise<YoutubeOAuthSessionOutcome> {
  const result = await openAuthSession(authorizationUrl, redirectUri);
  if (result.type === "success" && result.url) {
    onCallback(result.url);
    return "callback";
  }
  if (result.type === "cancel") return "cancelled";
  if (result.type === "dismiss") return "dismissed";
  return "failed";
}
