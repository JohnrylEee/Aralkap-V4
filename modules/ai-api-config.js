const DEFAULT_AI_API_BASE_URL =
  "https://introduction-mechanisms-faster-aging.trycloudflare.com";
const configuredApiBaseUrl =
  typeof window.ARALKAP_GATEWAY_BASE_URL === "string"
    ? window.ARALKAP_GATEWAY_BASE_URL.trim()
    : "";

export const AI_API_BASE_URL = (
  configuredApiBaseUrl || DEFAULT_AI_API_BASE_URL
).replace(/\/+$/, "");
