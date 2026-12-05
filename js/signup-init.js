// Signup page initialization and handlers
document.addEventListener('DOMContentLoaded', () => {
    // Check if already logged in and unlocked
    if (localStorage.getItem('user_id') && typeof Keyring !== 'undefined' && Keyring.isUnlocked()) {
        window.location.href = 'dashboard.html';
        return;
    }

    // Bind password visibility toggles
    document.querySelectorAll('.toggle-password').forEach(btn => {
        btn.addEventListener('click', () => {
            const input = btn.parentElement?.querySelector('input');
            if (input && typeof togglePasswordVisibility === 'function') {
                togglePasswordVisibility(input.id);
            }
        });
    });
});
