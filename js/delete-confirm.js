// Confirmation ou annulation de suppression de compte par token
document.addEventListener('DOMContentLoaded', async () => {
    const params = new URLSearchParams(window.location.search);
    const action = params.get('action');
    const token = params.get('token');
    const messageBox = document.getElementById('messageBox');
    const subtitle = document.getElementById('subtitle');

    if (!token) {
        if (messageBox) {
            messageBox.className = 'alert error';
            messageBox.textContent = 'Jeton de confirmation manquant ou invalide.';
        }
        if (subtitle) subtitle.textContent = 'Erreur de demande';
        return;
    }

    const endpoint = (action === 'cancel') ? '/api/cancel-delete' : '/api/confirm-delete';

    try {
        const response = await fetch(endpoint, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ token })
        });

        const data = await response.json();

        if (response.ok && data.success) {
            if (action === 'cancel') {
                if (subtitle) subtitle.textContent = 'Suppression annulée';
                if (messageBox) {
                    messageBox.className = 'alert success';
                    messageBox.textContent = data.message || 'La demande de suppression a été annulée avec succès.';
                }
            } else {
                if (subtitle) subtitle.textContent = 'Compte supprimé';
                if (messageBox) {
                    messageBox.className = 'alert success';
                    messageBox.textContent = data.message || 'Votre compte et toutes vos données ont été supprimés définitvement.';
                }
                // Nettoyer toute session locale restante
                localStorage.clear();
                sessionStorage.clear();
            }
        } else {
            if (subtitle) subtitle.textContent = 'Échec de l\'opération';
            if (messageBox) {
                messageBox.className = 'alert error';
                messageBox.textContent = data.error || 'Erreur lors du traitement de votre demande.';
            }
        }
    } catch (err) {
        if (subtitle) subtitle.textContent = 'Erreur réseau';
        if (messageBox) {
            messageBox.className = 'alert error';
            messageBox.textContent = 'Impossible de contacter le serveur.';
        }
    }
});
