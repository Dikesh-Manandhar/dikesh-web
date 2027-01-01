(async () => {
    if (localStorage.getItem('token')) return;

    const endpoint = `${API_URL}/auth/google`;
    const container = document.getElementById('googleSignIn');
    const button = document.getElementById('googleButton');
    const status = container.querySelector('[role="status"]');
    const error = document.getElementById('errorMessage');
    const submit = document.querySelector('.auth-button');
    let signingIn = false;

    function showError(message) {
        error.textContent = message;
        error.classList.add('show');
    }

    async function signIn({ credential }) {
        if (signingIn) return;
        signingIn = true;
        submit.disabled = true;
        button.hidden = true;
        status.textContent = 'Signing in with Google...';
        error.classList.remove('show');
        try {
            const response = await fetch(endpoint, {
                method: 'POST',
                credentials: 'include',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ credential }),
                signal: AbortSignal.timeout(20000)
            });
            const data = await response.json();
            if (response.ok && data.token && data.user) {
                localStorage.setItem('token', data.token);
                localStorage.setItem('user', JSON.stringify(data.user));
                window.location.href = 'tracker.html';
                return;
            }
            showError(data.error || 'Google sign-in failed. Please try again.');
        } catch {
            showError('Could not finish Google sign-in. Check your connection and try again.');
        }
        signingIn = false;
        submit.disabled = false;
        button.hidden = false;
        status.textContent = '';
    }

    try {
        const response = await fetch(endpoint);
        if (!response.ok) throw new Error(`Google configuration request failed: ${response.status}`);
        const { clientId } = await response.json();
        if (!clientId) return;

        container.hidden = false;
        status.textContent = 'Loading Google sign-in...';
        await new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = 'https://accounts.google.com/gsi/client';
            script.async = true;
            script.onload = resolve;
            script.onerror = reject;
            document.head.appendChild(script);
        });
        google.accounts.id.initialize({
            client_id: clientId,
            callback: signIn,
            use_fedcm_for_button: true
        });
        google.accounts.id.renderButton(button, {
            type: 'standard',
            text: 'continue_with',
            size: 'large',
            width: Math.min(400, button.clientWidth),
            click_listener: () => {
                if (signingIn) return;
                error.classList.remove('show');
                status.textContent = 'Complete Google sign-in in your browser. If nothing opens, allow popups for this site, then try again.';
            }
        });
        status.textContent = '';
    } catch {
        container.hidden = true;
        showError('Google sign-in is unavailable. Reload the page to try again.');
    }
})();
