const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const vm = require('node:vm');

const source = readFileSync(require.resolve('../google-sign-in.js'), 'utf8');

async function loadSignIn(post) {
    const classes = new Set();
    const status = { textContent: '' };
    const error = {
        textContent: '',
        classList: { add: value => classes.add(value), remove: value => classes.delete(value) }
    };
    const button = { hidden: false, clientWidth: 350 };
    const submit = { disabled: false };
    const container = { hidden: true, querySelector: () => status };
    const elements = { googleSignIn: container, googleButton: button, errorMessage: error };
    const storage = new Map();
    let configuration;
    let options;
    const window = { location: { href: 'login.html' } };

    await vm.runInNewContext(source, {
        API_URL: 'https://example.com/api',
        AbortSignal,
        localStorage: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) },
        window,
        document: {
            getElementById: id => elements[id],
            querySelector: () => submit,
            createElement: () => ({}),
            head: { appendChild: script => script.onload() }
        },
        fetch: async (url, request) => request ? post(request) : {
            ok: true, json: async () => ({ clientId: 'test-client-id' })
        },
        google: { accounts: { id: {
            initialize: value => { configuration = value; },
            renderButton: (element, value) => { options = value; }
        } } }
    });

    return { configuration, options, status, error, classes, button, submit, storage, window };
}

test('Google click shows browser guidance without blocking password login', async () => {
    const ui = await loadSignIn(() => { throw new Error('Click must not submit a credential'); });
    ui.options.click_listener();

    assert.match(ui.status.textContent, /allow popups for this site/);
    assert.equal(ui.submit.disabled, false);
});

test('Google credential completes sign-in even while password login is pending', async () => {
    const ui = await loadSignIn(async request => {
        assert.equal(JSON.parse(request.body).credential, 'google-credential');
        assert.ok(request.signal instanceof AbortSignal);
        return { ok: true, json: async () => ({ token: 'app-token', user: { id: 42 } }) };
    });
    ui.submit.disabled = true;
    await ui.configuration.callback({ credential: 'google-credential' });

    assert.equal(ui.storage.get('token'), 'app-token');
    assert.equal(ui.window.location.href, 'tracker.html');
});

test('failed Google request shows an error and permits retry', async () => {
    let attempts = 0;
    const ui = await loadSignIn(async () => {
        attempts += 1;
        if (attempts === 1) throw new DOMException('Request timed out', 'TimeoutError');
        return { ok: true, json: async () => ({ token: 'retry-token', user: { id: 42 } }) };
    });
    await ui.configuration.callback({ credential: 'google-credential' });

    assert.ok(ui.classes.has('show'));
    assert.match(ui.error.textContent, /Could not finish Google sign-in/);
    assert.equal(ui.submit.disabled, false);
    assert.equal(ui.button.hidden, false);

    await ui.configuration.callback({ credential: 'google-credential' });
    assert.equal(ui.storage.get('token'), 'retry-token');
    assert.equal(ui.window.location.href, 'tracker.html');
});
