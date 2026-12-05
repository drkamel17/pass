// Index page initialization and event handlers
document.addEventListener('DOMContentLoaded', () => {
    // Check if URL has password reset token - redirect to reset-password.html
    const hashParams = new URLSearchParams(window.location.hash.substring(1));
    const type = hashParams.get('type');
    const accessToken = hashParams.get('access_token');
    
    if (type === 'recovery' && accessToken) {
        window.location.href = 'reset-password.html' + window.location.hash;
        return;
    }
    
    // Check if already logged in and keyring unlocked
    if (localStorage.getItem('user_id') && typeof Keyring !== 'undefined' && Keyring.isUnlocked()) {
        window.location.href = 'dashboard.html';
        return;
    }
    
    // Check for password reset success message
    const urlParams = new URLSearchParams(window.location.search);
    if (urlParams.get('message') === 'password_updated') {
        const successDiv = document.getElementById('successMessage');
        if (successDiv) {
            successDiv.textContent = '✓ Mot de passe mis à jour! Veuillez vous connecter avec votre nouveau mot de passe.';
            successDiv.classList.remove('hidden');
        }
        window.history.replaceState({}, document.title, window.location.pathname);
    }
    
    // Check for account deletion message
    if (urlParams.get('message') === 'compte_supprime') {
        const successDiv = document.getElementById('successMessage');
        if (successDiv) {
            successDiv.textContent = '✓ Votre compte et vos données ont été supprimés avec succès.';
            successDiv.classList.remove('hidden');
        }
        window.history.replaceState({}, document.title, window.location.pathname);
    }

    // Bind password visibility toggles
    document.querySelectorAll('.toggle-password').forEach(btn => {
        btn.addEventListener('click', (e) => {
            const input = btn.parentElement?.querySelector('input');
            if (input && typeof togglePasswordVisibility === 'function') {
                togglePasswordVisibility(input.id);
            }
        });
    });

    // Bind forgot password links
    document.getElementById('forgotPasswordLink')?.addEventListener('click', (e) => {
        e.preventDefault();
        if (typeof showForgotPassword === 'function') showForgotPassword();
    });

    document.getElementById('backToLoginBtn')?.addEventListener('click', (e) => {
        e.preventDefault();
        if (typeof showLoginForm === 'function') showLoginForm();
    });
});
