// Dashboard functionality

let passwordsList = [];
let editingId = null;
const modal = document.getElementById('modal');

// Inactivity logout configuration
const INACTIVITY_TIMEOUT = 300; // 5 minutes
const WARNING_TIME = 30; // seconds before logout to show warning

let inactivityTimer = null;
let warningTimer = null;

// Initialize dashboard
async function initDashboard() {
    // Check session authentication (VULN-15)
    try {
        await auth.getUser();
    } catch (e) {
        performLogout();
        return;
    }

    if (!Keyring.isUnlocked()) {
        // FIX-04 : le mot de passe maître est RAM-only. Au rechargement, on le resaisit.
        try {
            await promptMasterPassword();
        } catch (e) {
            // Annulation : la session reste valide mais le coffre reste verrouillé -> déconnexion
            performLogout();
            return;
        }
    }

    // Set user email
    const email = localStorage.getItem('email') || 'Utilisateur';
    const emailEl = document.getElementById('userEmail');
    if (emailEl) emailEl.textContent = email;

    // Load passwords
    await loadPasswords();

    // Setup inactivity detection
    setupInactivityListeners();
    startInactivityTimer();
}

// Inactivity timer functions
function startInactivityTimer() {
    clearTimers();

    warningTimer = setTimeout(() => {
        showInactivityWarning();
    }, (INACTIVITY_TIMEOUT - WARNING_TIME) * 1000);

    inactivityTimer = setTimeout(() => {
        performLogout();
    }, INACTIVITY_TIMEOUT * 1000);
}

function clearTimers() {
    if (inactivityTimer) {
        clearTimeout(inactivityTimer);
        inactivityTimer = null;
    }
    if (warningTimer) {
        clearTimeout(warningTimer);
        warningTimer = null;
    }
    const warningEl = document.getElementById('inactivityWarning');
    if (warningEl) {
        warningEl.remove();
    }
}

function resetInactivityTimer() {
    if (localStorage.getItem('user_id') && Keyring.isUnlocked()) {
        startInactivityTimer();
    }
}

function showInactivityWarning() {
    const existing = document.getElementById('inactivityWarning');
    if (existing) existing.remove();

    const warning = document.createElement('div');
    warning.id = 'inactivityWarning';
    warning.className = 'inactivity-warning';
    warning.innerHTML = `
        <div class="inactivity-warning-content">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <circle cx="12" cy="12" r="10"/>
                <line x1="12" y1="8" x2="12" y2="12"/>
                <line x1="12" y1="16" x2="12.01" y2="16"/>
            </svg>
            <div>
                <strong>Session inactive</strong>
                <p>Déconnexion dans ${WARNING_TIME} secondes. Cliquez pour rester connecté.</p>
            </div>
        </div>
    `;

    warning.style.cssText = `
        position: fixed;
        top: 70px;
        left: 50%;
        transform: translateX(-50%);
        background: #fff3cd;
        border: 1px solid #ffc107;
        border-radius: 12px;
        padding: 15px 20px;
        box-shadow: 0 4px 20px rgba(0,0,0,0.2);
        z-index: 9999;
        display: flex;
        align-items: center;
        gap: 15px;
        max-width: 90%;
        animation: slideDown 0.3s ease;
    `;

    document.body.appendChild(warning);
    warning.addEventListener('click', resetInactivityTimer);
}

// Nettoyage complet de session lors de la déconnexion (FIX-16)
async function performLogout() {
    clearTimers();
    passwordsList = [];
    const container = document.getElementById('passwordsList');
    if (container) container.innerHTML = '';

    // auth.signOut() : révocation serveur + nettoyage complet (Keyring, sessionStorage, tokens)
    await auth.signOut();

    window.location.href = 'index.html';
}

function setupInactivityListeners() {
    const events = ['mousedown', 'mousemove', 'keydown', 'touchstart', 'scroll', 'click'];
    events.forEach(event => {
        document.addEventListener(event, resetInactivityTimer, { passive: true });
    });
}

// Load passwords from Supabase and perform transparent migration for legacy entries
async function loadPasswords() {
    const userId = localStorage.getItem('user_id');
    const masterKey = Keyring.get();

    if (!userId || !masterKey) return;

    try {
        passwordsList = await passwords.getAll();
        const countEl = document.getElementById('passwordCount');
        if (countEl) countEl.textContent = passwordsList.length;

        // Migrer de manière transparente les entrées legacy vers le format v1 (600k + AAD)
        for (const entry of passwordsList) {
            if (isLegacyBlob(entry.encrypted_password)) {
                try {
                    const plain = await decryptData(entry.encrypted_password, masterKey, userId);
                    if (plain) {
                        const newEncrypted = await encryptData(plain, masterKey, userId);
                        await passwords.update(entry.id, {
                            site_name: entry.site_name,
                            site_url: entry.site_url || '',
                            username: entry.username || '',
                            encrypted_password: newEncrypted
                        });
                        entry.encrypted_password = newEncrypted;
                    }
                } catch (e) {
                    // Ignorer les erreurs de migration sur une entrée individuelle
                }
            }
        }

        renderPasswords();
    } catch (error) {
        showToast('Erreur lors du chargement des mots de passe');
    }
}

// Render passwords to the grid
function renderPasswords() {
    const container = document.getElementById('passwordsList');
    const emptyState = document.getElementById('emptyState');
    if (!container) return;

    if (passwordsList.length === 0) {
        container.innerHTML = '';
        if (emptyState) emptyState.classList.remove('hidden');
        return;
    }

    if (emptyState) emptyState.classList.add('hidden');

    container.innerHTML = passwordsList.map(p => `
        <div class="password-card" data-id="${p.id}">
            <div class="password-card-header">
                <div class="password-icon">${escapeHtml((p.site_name || '?')[0].toUpperCase())}</div>
                <div class="password-card-info">
                    <h4>${escapeHtml(p.site_name || '')}</h4>
                    <small>${escapeHtml(p.username || '')}</small>
                </div>
            </div>
            <div class="password-card-actions">
                <button class="btn-action btn-copy" data-action="copy" data-id="${p.id}" title="Copier">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <rect x="9" y="9" width="13" height="13" rx="2" ry="2"/>
                        <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>
                    </svg>
                </button>
                <button class="btn-action btn-edit" data-action="edit" data-id="${p.id}" title="Modifier">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
                        <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
                    </svg>
                </button>
                <button class="btn-action btn-delete" data-action="delete" data-id="${p.id}" title="Supprimer">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <polyline points="3,6 5,6 21,6"/>
                        <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
                    </svg>
                </button>
            </div>
        </div>
    `).join('');
}

// Délégation d'événements sur les cartes (remplace les onclick inline — CSP)
document.getElementById('passwordsList')?.addEventListener('click', (e) => {
    const btn = e.target.closest('.btn-action');
    if (!btn) return;
    const card = btn.closest('.password-card');
    if (!card) return;
    const id = card.dataset.id;
    const action = btn.dataset.action;
    if (action === 'copy') copyPassword(id);
    else if (action === 'edit') editPassword(id);
    else if (action === 'delete') deletePassword(id);
});

// Search functionality
document.getElementById('searchInput')?.addEventListener('input', (e) => {
    const query = e.target.value.toLowerCase();

    document.querySelectorAll('.password-card').forEach(card => {
        const site = card.querySelector('h4')?.textContent.toLowerCase() || '';
        const user = card.querySelector('small')?.textContent.toLowerCase() || '';

        if (site.includes(query) || user.includes(query)) {
            card.style.display = '';
        } else {
            card.style.display = 'none';
        }
    });
});

// Open and Close Modal
function openModal() {
    if (!modal) return;
    document.getElementById('modalTitle').textContent = 'Ajouter un mot de passe';
    document.getElementById('passwordForm').reset();
    document.getElementById('password').required = true;
    modal.classList.remove('hidden');
}

function closeModal() {
    if (!modal) return;
    modal.classList.add('hidden');
    document.getElementById('passwordForm').reset();
    editingId = null;
}

function togglePassword() {
    togglePasswordVisibility('password');
}

function generatePassword() {
    const pwdInput = document.getElementById('password');
    if (pwdInput) {
        pwdInput.value = generateStrongPassword(16);
        pwdInput.type = 'text';
    }
}

// Save password (add or edit)
document.getElementById('passwordForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();

    const siteName = document.getElementById('siteName').value;
    const siteUrl = document.getElementById('siteUrl').value;
    const username = document.getElementById('username').value;
    const password = document.getElementById('password').value;
    const masterKey = Keyring.get();
    const userId = localStorage.getItem('user_id');

    if (!masterKey || !userId) {
        showToast('Session expirée, veuillez vous reconnecter');
        performLogout();
        return;
    }

    if (!siteName || !password) {
        showToast('Veuillez remplir le nom du site et le mot de passe');
        return;
    }

    try {
        const encryptedPassword = await encryptData(password, masterKey, userId);

        const data = {
            site_name: siteName,
            site_url: siteUrl || '',
            username: username || '',
            encrypted_password: encryptedPassword
        };

        if (editingId) {
            await passwords.update(editingId, data);
            showToast('Mot de passe mis à jour');
        } else {
            await passwords.create(data);
            showToast('Mot de passe enregistré');
        }

        closeModal();
        await loadPasswords();
    } catch (error) {
        showToast('Erreur lors de la sauvegarde');
    }
});

// Edit password
async function editPassword(id) {
    const entry = passwordsList.find(p => p.id === id);
    if (!entry) return;

    const masterKey = Keyring.get();
    const userId = localStorage.getItem('user_id');
    if (!masterKey || !userId) {
        showToast('Session expirée');
        return;
    }

    try {
        const decryptedPassword = await decryptData(entry.encrypted_password, masterKey, userId);

        editingId = id;
        document.getElementById('modalTitle').textContent = 'Modifier le mot de passe';
        document.getElementById('siteName').value = entry.site_name || '';
        document.getElementById('siteUrl').value = entry.site_url || '';
        document.getElementById('username').value = entry.username || '';
        document.getElementById('password').value = decryptedPassword || '';
        document.getElementById('password').required = false;

        modal.classList.remove('hidden');
    } catch (error) {
        showToast('Erreur de déchiffrement');
    }
}

// Copy password
async function copyPassword(id) {
    const entry = passwordsList.find(p => p.id === id);
    if (!entry) return;

    const masterKey = Keyring.get();
    const userId = localStorage.getItem('user_id');
    if (!masterKey || !userId) {
        showToast('Session expirée');
        return;
    }

    try {
        const decrypted = await decryptData(entry.encrypted_password, masterKey, userId);
        if (decrypted) {
            await navigator.clipboard.writeText(decrypted);
            showToast('Mot de passe copié!');
        } else {
            showToast('Erreur de déchiffrement');
        }
    } catch (error) {
        showToast('Erreur lors de la copie');
    }
}

// Delete password
async function deletePassword(id) {
    if (!confirm('Êtes-vous sûr de vouloir supprimer ce mot de passe?')) return;

    try {
        await passwords.delete(id);
        showToast('Mot de passe supprimé');
        await loadPasswords();
    } catch (error) {
        showToast('Erreur lors de la suppression');
    }
}

// Show toast notification
function showToast(message) {
    const toast = document.getElementById('toast');
    const toastMsg = document.getElementById('toastMessage');
    if (toast && toastMsg) {
        toastMsg.textContent = message;
        toast.classList.remove('hidden');

        setTimeout(() => {
            toast.classList.add('hidden');
        }, 3000);
    }
}

// Escape HTML to prevent XSS
function escapeHtml(text) {
    if (!text) return '';
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// Close modal when clicking outside
if (modal) {
    modal.addEventListener('click', (e) => {
        if (e.target === modal) {
            closeModal();
        }
    });
}

// Account Deletion Modal and Request (FIX-03)
function openDeleteAccountModal() {
    const deleteModal = document.getElementById('deleteAccountModal');
    if (deleteModal) {
        deleteModal.classList.remove('hidden');
        const pwd = document.getElementById('deletePassword');
        if (pwd) pwd.value = '';
        const errDiv = document.getElementById('deleteError');
        if (errDiv) errDiv.classList.add('hidden');
    }
}

function closeDeleteAccountModal() {
    const deleteModal = document.getElementById('deleteAccountModal');
    if (deleteModal) {
        deleteModal.classList.add('hidden');
        const pwd = document.getElementById('deletePassword');
        if (pwd) pwd.value = '';
        const errDiv = document.getElementById('deleteError');
        if (errDiv) errDiv.classList.add('hidden');
    }
}

async function requestAccountDeletion() {
    const password = document.getElementById('deletePassword').value;
    const errorDiv = document.getElementById('deleteError');

    if (!password) {
        if (errorDiv) {
            errorDiv.textContent = 'Veuillez entrer votre mot de passe';
            errorDiv.classList.remove('hidden');
        }
        return;
    }

    try {
        if (errorDiv) errorDiv.classList.add('hidden');

        const response = await fetch('/api/request-delete', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${localStorage.getItem('access_token')}`
            },
            body: JSON.stringify({ password })
        });

        const result = await response.json();

        if (response.ok && result.success) {
            closeDeleteAccountModal();
            showToast('Email de confirmation envoyé. Vérifiez votre boîte mail.', 'success');
        } else {
            if (errorDiv) {
                errorDiv.textContent = result.error || 'Erreur lors de la demande';
                errorDiv.classList.remove('hidden');
            }
        }

    } catch (error) {
        if (errorDiv) {
            errorDiv.textContent = 'Erreur de connexion';
            errorDiv.classList.remove('hidden');
        }
    }
}

// FIX-04 : resaisie du mot de passe maître au rechargement (coffre verrouillé, session valide)
// Vérification : on tente de déchiffrer la première entrée existante (échec AES-GCM si mot de passe faux).
// Limite documentée : compte sans aucune entrée, n'importe quel mot de passe maître est accepté.
function promptMasterPassword() {
    return new Promise((resolve, reject) => {
        const modalEl = document.getElementById('unlockModal');
        const input = document.getElementById('masterPasswordUnlock');
        const errorDiv = document.getElementById('unlockError');
        const submitBtn = document.getElementById('btnUnlockSubmit');
        const cancelBtn = document.getElementById('btnUnlockCancel');
        const toggleBtn = document.getElementById('btnToggleUnlockPassword');
        if (!modalEl || !input || !submitBtn || !cancelBtn || !toggleBtn) { reject(new Error('UI manquante')); return; }

        const cleanup = () => {
            submitBtn.removeEventListener('click', onSubmit);
            cancelBtn.removeEventListener('click', onCancel);
            toggleBtn.removeEventListener('click', onToggle);
            input.removeEventListener('keydown', onKey);
            input.value = '';
        };

        const showErr = (msg) => { if (errorDiv) { errorDiv.textContent = msg; errorDiv.classList.remove('hidden'); } };
        const hideErr = () => { if (errorDiv) errorDiv.classList.add('hidden'); };

        const onSubmit = async () => {
            const mp = input.value;
            if (!mp) { showErr('Veuillez saisir votre mot de passe maître'); return; }

            submitBtn.disabled = true;
            hideErr();

            try {
                const userId = localStorage.getItem('user_id');
                const entries = await passwords.getAll();
                if (entries.length > 0) {
                    // Vérifie que le mot de passe maître est le bon
                    await decryptData(entries[0].encrypted_password, mp, userId);
                }

                Keyring.unlock(mp);
                sessionStorage.setItem('vault_unlocked', '1');
                cleanup();
                modalEl.classList.add('hidden');
                resolve(mp);
            } catch (err) {
                Keyring.lock();
                showErr('Mot de passe maître incorrect.');
                submitBtn.disabled = false;
                input.focus();
                input.select();
            }
        };

        const onCancel = () => {
            cleanup();
            modalEl.classList.add('hidden');
            reject(new Error('annulé'));
        };

        const onToggle = () => togglePasswordVisibility('masterPasswordUnlock');

        const onKey = (e) => { if (e.key === 'Enter') { e.preventDefault(); onSubmit(); } };

        submitBtn.addEventListener('click', onSubmit);
        cancelBtn.addEventListener('click', onCancel);
        toggleBtn.addEventListener('click', onToggle);
        input.addEventListener('keydown', onKey);

        modalEl.classList.remove('hidden');
        input.focus();
    });
}

// Make functions globally available
window.openModal = openModal;
window.closeModal = closeModal;
window.togglePassword = togglePassword;
window.generatePassword = generatePassword;
window.editPassword = editPassword;
window.copyPassword = copyPassword;
window.deletePassword = deletePassword;
window.initDashboard = initDashboard;
window.openDeleteAccountModal = openDeleteAccountModal;
window.closeDeleteAccountModal = closeDeleteAccountModal;
window.requestAccountDeletion = requestAccountDeletion;
