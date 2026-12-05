// Cryptographie AES-256-GCM avec Web Crypto API
// Le mot de passe maître ne quitte jamais le navigateur
//
// Formats de blob :
//   v1 (actuel) : préfixe "v1:", base64(salt[16] | iv[12] | ciphertext),
//     PBKDF2-SHA256 à 600 000 itérations + AAD = user_id (liaison d'intégrité).
//   legacy (lecture seule) : base64(salt[16] | iv[12] | ciphertext),
//     PBKDF2-SHA256 à 100 000 itérations, sans AAD.
// Les lignes legacy sont rechiffrées au format v1 à la première lecture réussie.

const SALT_LENGTH = 16;
const IV_LENGTH = 12;
const ITERATIONS_LEGACY = 100000;
const ITERATIONS_V1 = 600000; // OWASP 2023 : minimum 600 000 pour PBKDF2-SHA256
const VERSION_PREFIX = 'v1:';

// Conversion base64 (par blocs, sans limite de spread)
function toBase64(bytes) {
    let binary = '';
    const CHUNK = 0x8000;
    for (let i = 0; i < bytes.length; i += CHUNK) {
        binary += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
    }
    return btoa(binary);
}

function fromBase64(b64) {
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
}

// Dériver la clé à partir du mot de passe maître
// aad : chaîne optionnelle utilisée comme Additional Authenticated Data
async function deriveKey(masterPassword, salt, iterations, aad) {
    const encoder = new TextEncoder();
    const passwordKey = await crypto.subtle.importKey(
        'raw',
        encoder.encode(masterPassword),
        'PBKDF2',
        false,
        ['deriveKey']
    );

    const params = {
        name: 'PBKDF2',
        salt: salt,
        iterations: iterations,
        hash: 'SHA-256'
    };
    if (aad !== undefined && aad !== null) {
        params.info = encoder.encode(aad);
    }

    return await crypto.subtle.deriveKey(
        params,
        passwordKey,
        { name: 'AES-GCM', length: 256 },
        false,
        ['encrypt', 'decrypt']
    );
}

// Vérifier si un blob est au format legacy (sans préfixe de version)
function isLegacyBlob(blob) {
    return typeof blob === 'string' && blob.length > 0 && !blob.startsWith(VERSION_PREFIX);
}

// Chiffrer des données (format v1 : 600k itérations + AAD user_id)
async function encryptData(plaintext, masterPassword, userId) {
    const encoder = new TextEncoder();
    const salt = crypto.getRandomValues(new Uint8Array(SALT_LENGTH));
    const iv = crypto.getRandomValues(new Uint8Array(IV_LENGTH));
    const aad = userId ? String(userId) : null;

    const key = await deriveKey(masterPassword, salt, ITERATIONS_V1, aad);

    const encryptParams = { name: 'AES-GCM', iv: iv };
    if (aad) encryptParams.additionalData = encoder.encode(aad);

    const encrypted = await crypto.subtle.encrypt(
        encryptParams,
        key,
        encoder.encode(plaintext)
    );

    // Combiner salt + iv + données chiffrées
    const combined = new Uint8Array(SALT_LENGTH + IV_LENGTH + encrypted.byteLength);
    combined.set(salt, 0);
    combined.set(iv, SALT_LENGTH);
    combined.set(new Uint8Array(encrypted), SALT_LENGTH + IV_LENGTH);

    // Convertir en base64 et préfixer la version
    return VERSION_PREFIX + toBase64(combined);
}

// Déchiffrer un blob legacy (100k itérations, sans AAD) — lecture seule
async function decryptDataLegacy(encryptedData, masterPassword) {
    const combined = fromBase64(encryptedData);

    // Extraire salt, iv et données chiffrées
    const salt = combined.slice(0, SALT_LENGTH);
    const iv = combined.slice(SALT_LENGTH, SALT_LENGTH + IV_LENGTH);
    const encrypted = combined.slice(SALT_LENGTH + IV_LENGTH);

    const key = await deriveKey(masterPassword, salt, ITERATIONS_LEGACY, null);

    const decrypted = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: iv },
        key,
        encrypted
    );

    return new TextDecoder().decode(decrypted);
}

// Déchiffrer des données (v1 ou legacy).
// Lève DECRYPTION_FAILED en cas d'échec (mauvaise clé, blob corrompu ou falsifié).
async function decryptData(encryptedData, masterPassword, userId) {
    try {
        if (typeof encryptedData !== 'string' || encryptedData.length === 0) {
            throw new Error('Blob vide');
        }

        if (encryptedData.startsWith(VERSION_PREFIX)) {
            // Format v1 : 600k itérations + AAD user_id
            const combined = fromBase64(encryptedData.slice(VERSION_PREFIX.length));
            const salt = combined.slice(0, SALT_LENGTH);
            const iv = combined.slice(SALT_LENGTH, SALT_LENGTH + IV_LENGTH);
            const encrypted = combined.slice(SALT_LENGTH + IV_LENGTH);

            const aad = userId ? String(userId) : null;
            const key = await deriveKey(masterPassword, salt, ITERATIONS_V1, aad);

            const decryptParams = { name: 'AES-GCM', iv: iv };
            if (aad) decryptParams.additionalData = new TextEncoder().encode(aad);

            const decrypted = await crypto.subtle.decrypt(decryptParams, key, encrypted);
            return new TextDecoder().decode(decrypted);
        }

        // Format legacy (sans préfixe) : anciennes itérations, sans AAD
        return await decryptDataLegacy(encryptedData, masterPassword);

    } catch (error) {
        // Ne jamais journaliser la clé ni les données ; ne pas distinguer les causes
        throw new Error('DECRYPTION_FAILED');
    }
}

// Générer un mot de passe aléatoire sécurisé
// Échantillonnage par rejet (pas de biais de modulo) + garantie d'au moins
// un caractère de chaque classe (minuscule, majuscule, chiffre, symbole).
function randomInt(max) {
    const limit = Math.floor(0x100000000 / max) * max;
    const buf = new Uint32Array(1);
    do {
        crypto.getRandomValues(buf);
    } while (buf[0] >= limit);
    return buf[0] % max;
}

function generateStrongPassword(length = 16) {
    const lower = 'abcdefghijklmnopqrstuvwxyz';
    const upper = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    const digits = '0123456789';
    const symbols = '!@#$%^&*()_+-=';
    const all = lower + upper + digits + symbols;
    const classes = [lower, upper, digits, symbols];

    const size = Math.max(length, classes.length);
    const chars = [];

    // Garantir au moins un caractère de chaque classe
    for (const c of classes) {
        chars.push(c[randomInt(c.length)]);
    }

    // Compléter avec le jeu de caractères complet
    while (chars.length < size) {
        chars.push(all[randomInt(all.length)]);
    }

    // Mélange de Fisher-Yates (CSPRNG) pour éviter la position prévisible
    for (let i = chars.length - 1; i > 0; i--) {
        const j = randomInt(i + 1);
        [chars[i], chars[j]] = [chars[j], chars[i]];
    }

    return chars.join('');
}
