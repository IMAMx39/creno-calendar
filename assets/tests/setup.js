import { beforeEach } from 'vitest';

beforeEach(() => {
    // The tests of pure functions run without a DOM
    globalThis.document?.body.replaceChildren();
});
