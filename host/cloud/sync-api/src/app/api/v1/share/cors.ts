/** The editor calls these routes from its renderer, so CORS applies. Auth is the Bearer token, never a cookie. */
export function shareCors(methods: string): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, content-type, x-client-name, x-client-version, x-account-type, x-file-name",
    "Access-Control-Allow-Methods": `${methods}, OPTIONS`,
  };
}
