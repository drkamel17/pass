// Reset password handler (FIX-07)
document.addEventListener('DOMContentLoaded', () => {
    // Check hash parameters first (Supabase uses hash for access_token)
    let hashParams = new URLSearchParams(window.location.hash.substring(1));
    let accessToken = hashParams.get('access_token');
    let type = hashParams.get('type');
    
    // If not in hash, check query parameters
    if (!accessToken) {
        const queryParams = new URLSearchParams(window.location.search);
        accessToken = queryParams.get('access_token') || queryParams.get('token') || queryParams.get('hash_token');
        type = queryParams.get('type');
    }
    
    // Check for error parameters in URL
    const urlParams = new URLSearchParams(window.location.search);
    const error = urlParams.get('error');
    const errorDescription = urlParams.get('error_description');
    
    if (error) {
        showError(decodeURIComponent(errorDescription || 'Lien invalide ou expiré'));
        document.getElementById('resetPasswordForm')?.classList.add('hidden');
        return;
    }
    
    if (!accessToken) {
        showError('Lien de réinitialisation invalide ou expiré. Veuillez demander un nouveau lien.');
        document.getElementById('resetPasswordForm')?.classList.add('hidden');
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

    // Handle form submit
    const form = document.getElementById('resetPasswordForm');
    form?.addEventListener('submit', async (e) => {
        e.preventDefault();
        
        const newPassword = document.getElementById('newPassword').value;
        const confirmPassword = document.getElementById('confirmPassword').value;
        const submitBtn = document.getElementById('submitBtn');
        
        if (newPassword !== confirmPassword) {
            showError('Les mots de passe ne correspondent pas');
            return;
        }
        
        if (newPassword.length < 12) {
            showError('Le mot de passe doit contenir au moins 12 caractères');
            return;
        }
        
        submitBtn.disabled = true;
        submitBtn.textContent = 'Mise à jour...';
        hideError();
        
        try {
            const response = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
                method: 'PUT',
                headers: {
                    'apikey': SUPABASE_KEY,
                    'Authorization': `Bearer ${accessToken}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ password: newPassword })
            });
            
            if (response.ok) {
                showSuccess('Mot de passe mis à jour avec succès! Redirection...');
                setTimeout(() => {
                    window.location.href = 'index.html?message=password_updated';
                }, 2000);
            } else {
                const errData = await response.json();
                throw new Error(errData.msg || errData.message || 'Erreur lors de la mise à jour');
            }
        } catch (err) {
            showError(err.message || 'Erreur lors de la mise à jour du mot de passe');
        } finally {
            submitBtn.disabled = false;
            submitBtn.textContent = 'Mettre à jour le mot de passe';
        }
    });
});

function showError(message) {
    const errorDiv = document.getElementById('error');
    if (errorDiv) {
        errorDiv.textContent = message;
        errorDiv.classList.remove('hidden');
    }
    const successDiv = document.getElementById('success');
    if (successDiv) successDiv.classList.add('hidden');
}

function hideError() {
    const errorDiv = document.getElementById('error');
    if (errorDiv) errorDiv.classList.add('hidden');
}

function showSuccess(message) {
    const successDiv = document.getElementById('success');
    if (successDiv) {
        successDiv.textContent = message;
        successDiv.classList.remove('hidden');
    }
    const errorDiv = document.getElementById('error');
    if (errorDiv) errorDiv.classList.add('hidden');
}
