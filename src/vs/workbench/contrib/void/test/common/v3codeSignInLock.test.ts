/*--------------------------------------------------------------------------------------
 *  Copyright 2025 V3Code / Glass Devtools. All rights reserved.
 *  Licensed under the Apache License, Version 2.0.
 *--------------------------------------------------------------------------------------*/

import * as assert from 'assert';
import { checkSignInLock, createSignInLock, lockedHandoffPath, parseSignInLock, s256Challenge, SIGN_IN_LOCK_TTL_MS } from '../../common/v3codeSignInLock.js';

suite('V3Code sign-in lock', () => {
	test('the challenge is what the hub computes (Node: sha256(verifier) as base64url)', async () => {
		assert.strictEqual(await s256Challenge('dBjftJeZ4CVP-mJ0kSGQJRsYXNBTrZlPRENV8pIkhN4'), 'uHY6pFHbgw1BnUQM3U5CXJuu_V2u5wv5h9GoS9sRCb0');
	});

	test('a lock has a 43-character verifier and challenge, and the hand-off path carries the challenge and state', async () => {
		const lock = await createSignInLock(1000);
		assert.strictEqual(lock.verifier.length, 43);
		assert.match(lock.challenge, /^[A-Za-z0-9_-]{43}$/);
		assert.match(lock.state, /^[A-Za-z0-9_-]{32}$/);
		const path = new URL(lockedHandoffPath('/editor/handoff', lock), 'https://x.invalid');
		assert.strictEqual(path.pathname, '/editor/handoff');
		assert.strictEqual(path.searchParams.get('code_challenge'), lock.challenge);
		assert.strictEqual(path.searchParams.get('state'), lock.state);
		assert.ok(!path.search.includes(lock.verifier));
		assert.strictEqual(path.searchParams.get('tier'), null);
		const withTier = new URL(lockedHandoffPath('/editor/handoff', lock, 'pro'), 'https://x.invalid');
		assert.strictEqual(withTier.searchParams.get('tier'), 'pro', 'a plan card keeps its checkout after sign-in');
		assert.strictEqual(withTier.searchParams.get('state'), lock.state);
	});

	test('a callback opens only with the state this editor made', async () => {
		const lock = await createSignInLock(1000);
		assert.deepStrictEqual(checkSignInLock(lock, lock.state, 2000), { kind: 'locked', verifier: lock.verifier });
		assert.deepStrictEqual(checkSignInLock(lock, 'someone-elses-state', 2000), { kind: 'refused' });
		assert.deepStrictEqual(checkSignInLock(undefined, lock.state, 2000), { kind: 'refused' });
		assert.deepStrictEqual(checkSignInLock(lock, lock.state, 1000 + SIGN_IN_LOCK_TTL_MS + 1), { kind: 'refused' });
		assert.deepStrictEqual(checkSignInLock(lock, null, 2000), { kind: 'refused' }, 'a link with no state was not started here');
		assert.deepStrictEqual(parseSignInLock(JSON.stringify(lock)), lock);
		assert.strictEqual(parseSignInLock('{bad'), undefined);
	});
});
