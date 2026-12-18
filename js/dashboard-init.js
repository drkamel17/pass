// Dashboard init and static button bindings (CSP: no inline handlers)
document.addEventListener('DOMContentLoaded', () => {
    // Check if not logged in
    if (!localStorage.getItem('user_id')) {
        window.location.href = 'index.html';
        return;
    }
    
    // Start automatic token refresh to prevent session expiry during inactivity
    if (typeof auth !== 'undefined' && auth.startTokenRefresh) {
        auth.startTokenRefresh();
    }
    
    // Initialize (server-gated via auth.getUser() + Keyring)
    if (typeof initDashboard === 'function') {
        initDashboard();
    }

    const bind = (id, fn) => {
        const el = document.getElementById(id);
        if (el && typeof fn === 'function') el.addEventListener('click', fn);
    };

    // Navbar
    bind('btnLogout', logout);

    // Sidebar
    bind('btnAdd', openModal);
    bind('btnExport', openExportModal);
    bind('btnDeleteAccount', openDeleteAccountModal);

    // Add/edit modal
    bind('btnCloseModal', closeModal);
    bind('btnCancelModal', closeModal);
    bind('btnTogglePassword', togglePassword);
    bind('btnGeneratePassword', generatePassword);

    // Export modal
    bind('btnCloseExportModal', closeExportModal);
    bind('btnCancelExportModal', closeExportModal);
    bind('confirmExportBtn', () => {
        const format = document.querySelector('input[name="format"]:checked')?.value || 'txt';
        handleExport(format);
    });

    // Delete account modal
    bind('btnCloseDeleteAccountModal', closeDeleteAccountModal);
    bind('btnCancelDeleteAccountModal', closeDeleteAccountModal);
    bind('btnToggleDeletePassword', () => togglePasswordVisibility('deletePassword'));
    bind('confirmDeleteBtn', requestAccountDeletion);
});
