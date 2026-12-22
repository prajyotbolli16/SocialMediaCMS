import { getSupabaseClient } from "./supabase";

const configuredBaseUrl = process.env.EXPO_PUBLIC_API_URL?.trim();
const apiBaseUrl = configuredBaseUrl?.replace(/\/+$/, "");

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly payload: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

type ApiRequestOptions = Omit<RequestInit, "headers"> & {
  headers?: Record<string, string>;
};

export async function apiRequest(
  path: string,
  options: ApiRequestOptions = {},
): Promise<unknown> {
  if (!apiBaseUrl) {
    throw new Error("Set EXPO_PUBLIC_API_URL before making API requests.");
  }

  const authorization = await getAuthorizationHeader();
  let response: Response;
  try {
    response = await fetch(`${apiBaseUrl}${path}`, {
      ...options,
      headers: {
        Accept: "application/json",
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...options.headers,
        Authorization: authorization,
      },
    });
  } catch (error) {
    if (error instanceof TypeError) {
      throw new Error(
        "Could not reach the API. On a physical phone, set EXPO_PUBLIC_API_URL to your laptop's LAN IPv4 address, not localhost.",
      );
    }
    throw error;
  }

  const payload: unknown = response.status === 204 ? null : await response.json();

  if (!response.ok) {
    const message = getErrorMessage(payload) ?? `API request failed with status ${response.status}.`;

    throw new ApiError(message, response.status, payload);
  }

  return payload;
}

function getErrorMessage(payload: unknown) {
  if (typeof payload !== "object" || payload === null) return undefined;
  if ("error" in payload && typeof payload.error === "object" && payload.error !== null) {
    const error = payload.error;
    if ("message" in error && typeof error.message === "string") return error.message;
  }
  if ("message" in payload && typeof payload.message === "string") return payload.message;
  return undefined;
}

async function getAuthorizationHeader() {
  const { data, error } = await getSupabaseClient().auth.getSession();
  if (error) throw new Error(`Could not read the active session: ${error.message}`);
  if (!data.session?.access_token) {
    throw new Error("Sign in before using the Create module.");
  }
  return `Bearer ${data.session.access_token}`;
}
