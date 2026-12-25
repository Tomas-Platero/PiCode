/** What this check needs from a verified Firebase ID token. */
export interface SignIn {
  readonly auth_time: number;
  readonly firebase: { readonly sign_in_provider: string };
}

/**
 * Whether the token belongs to a browser that was signed out from the account page. The website
 * records those sign-ins by `auth_time` in `users/{uid}/signedOutSessions`, and a browser keeps
 * that date in every token it renews.
 *
 * Editors sign in with a custom token of their own, so they are never on that list and `isListed`
 * (one database read) is not called for them: they are nearly all of this API's traffic.
 */
export async function isSignedOutBrowser(token: SignIn, isListed: (authTime: number) => Promise<boolean>): Promise<boolean> {
  return token.firebase.sign_in_provider !== "custom" && (await isListed(token.auth_time));
}
