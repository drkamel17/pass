// Keyring : stockage en mémoire (RAM) du mot de passe maître
// Correction VULN-04 : la clé maître n'est plus persistée dans localStorage.
// Elle est conservée en RAM uniquement et effacée à la fermeture/rechargement.
const Keyring = (() => {
    let keyMaterial = null;

    return {
        // Déverrouiller le coffre avec le mot de passe maître saisi
        unlock(masterPassword) {
            keyMaterial = masterPassword;
        },

        // Vérifier si le coffre est déverrouillé (sans exposer la clé)
        isUnlocked() {
            return keyMaterial !== null;
        },

        // Récupérer la clé (usage interne aux modules de chiffrement)
        get() {
            return keyMaterial;
        },

        // Verrouiller et effacer la clé de la mémoire
        lock() {
            keyMaterial = null;
        }
    };
})();

// Effacer la clé de la mémoire à la fermeture du navigateur
window.addEventListener('beforeunload', () => Keyring.lock());
