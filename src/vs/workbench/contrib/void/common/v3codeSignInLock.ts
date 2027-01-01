/*--------------------------------------------------------------------------------------
 *  Copyright 2025 V3Code / Glass Devtools. All rights reserved.
 *  Licensed under the Apache License, Version 2.0.
 *--------------------------------------------------------------------------------------*/
/* Part of V3Code, distributed by KandD Labs LLC.
 * Existing copyright and license notices remain applicable.
 */

/**
 * The lock on the editor's web sign-in (PKCE, RFC 7636, the way Nock's desktop signs in; hub
 * services/editorSignIn.ts). signIn() makes a verifier and a state; the login link carries the
 * S256 challenge and the state; the hub's one-time code only opens with the verifier; and a
 * v3code://auth/callback whose state this editor did not make is refused. Before, any program
 * that claimed v3code:// got the account, and a link someone sent could sign the editor into
 * another person's account.
 */

/** How long a started sign-in waits for its callback. */
export const SIGN_IN_LOCK_TTL_MS = 15 * 60 * 1000;

export interface IV3CodeSignInLock {
	readonly verifier: string;
	readonly challenge: string;
	readonly state: string;
	readonly createdAt: number;
}

function base64url(bytes: Uint8Array): string {
	let s = '';
	for (const b of bytes) { s += String.fromCharCode(b); }
	return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function randomPart(length: number): string {
	const bytes = new Uint8Array(length);
	crypto.getRandomValues(bytes);
	return base64url(bytes);
}

export async function s256Challenge(verifier: string): Promise<string> {
	const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
	return base64url(new Uint8Array(digest));
}

export async function createSignInLock(now: number = Date.now()): Promise<IV3CodeSignInLock> {
	const verifier = randomPart(32); // 43 characters
	return { verifier, challenge: await s256Challenge(verifier), state: randomPart(24), createdAt: now };
}

/**
 * The hub hand-off path with the lock on it (the web keeps it through login and sign-up). A plan card's tier goes
 * in the path too: the login page adds `tier` to `next` only when `next` is the bare hand-off, so without it a
 * signed-out Upgrade lost its checkout after sign-in (hub apps/web/src/app/login/page.tsx).
 */
export function lockedHandoffPath(handoffPath: string, lock: IV3CodeSignInLock, tier?: string): string {
	const q = new URLSearchParams({ code_challenge: lock.challenge, state: lock.state });
	if (tier) { q.set('tier', tier); }
	return `${handoffPath}?${q.toString()}`;
}

export type SignInLockCheck =
	| { readonly kind: 'locked'; readonly verifier: string }
	| { readonly kind: 'refused' };

/**
 * What to do with a callback's state, given the sign-in this editor started (if any). A callback with no state is
 * refused too: this editor always puts a lock on its sign-in, and the hub's page gives the state back whenever the
 * link had one, so a callback without it is a link this editor didn't start (while the hub still mints plain codes
 * for older editors, EDITOR_LEGACY_HANDOFF, such a link could sign this editor into somebody else's account).
 */
export function checkSignInLock(pending: IV3CodeSignInLock | undefined, state: string | null, now: number = Date.now()): SignInLockCheck {
	if (!state) { return { kind: 'refused' }; }
	if (!pending || now - pending.createdAt > SIGN_IN_LOCK_TTL_MS || pending.state !== state) { return { kind: 'refused' }; }
	return { kind: 'locked', verifier: pending.verifier };
}

/** The stored form; anything unreadable is no pending sign-in. */
export function parseSignInLock(raw: string | undefined): IV3CodeSignInLock | undefined {
	if (!raw) { return undefined; }
	try {
		const v = JSON.parse(raw) as Partial<IV3CodeSignInLock>;
		if (typeof v.verifier === 'string' && typeof v.challenge === 'string' && typeof v.state === 'string' && typeof v.createdAt === 'number') {
			return { verifier: v.verifier, challenge: v.challenge, state: v.state, createdAt: v.createdAt };
		}
	} catch { /* fall through */ }
	return undefined;
}
