import { CLIENT_ID, signIn } from './account.ts';

/** As much of Google's sign-in as is used here. */
interface GoogleId {
  initialize(options: { client_id: string; callback(answer: { credential: string }): void }): void;
  renderButton(place: HTMLElement, look: Record<string, string | number>): void;
  disableAutoSelect(): void;
}
const id = () => (globalThis as { google?: { accounts: { id: GoogleId } } }).google?.accounts.id;

let loading: Promise<GoogleId> | null = null;
/** Google's script is only loaded once somebody has to sign in. */
const load = () =>
  (loading ??= new Promise<GoogleId>((done, failed) => {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.onload = () => {
      const google = id()!;
      google.initialize({ client_id: CLIENT_ID, callback: ({ credential }) => void signIn(credential) });
      done(google);
    };
    script.onerror = () => {
      loading = null;
      script.remove();
      failed(new Error('not loaded'));
    };
    document.head.append(script);
  }));

export async function drawButton(place: HTMLElement) {
  const google = await load();
  google.renderButton(place, { type: 'standard', theme: 'outline', size: 'large', text: 'signin_with', shape: 'pill', locale: 'zh_TW', width: 280 });
}
/** After signing out, Google is not to choose the same account again by itself. */
export const forgetChoice = () => id()?.disableAutoSelect();
