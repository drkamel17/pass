// Re-test crypto.js (FIX-04/06/07/14/18) avec le vrai WebCrypto de Node >= 19
// Charge js/crypto.js (script classique) dans une fonction isolée.
import { readFileSync } from 'node:fs';
import path from 'node:path';

const code = readFileSync(path.join(process.cwd(), 'js', 'crypto.js'), 'utf8');
const load = new Function(
    code + '\nreturn { encryptData, decryptData, deriveKey, generateStrongPassword, randomInt, VERSION_PREFIX, ITERATIONS_V1, ITERATIONS_LEGACY };'
);
const api = load();
const { encryptData, decryptData, deriveKey, generateStrongPassword, randomInt } = api;

let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name); } };

const MP = 'Master123!';
const MP_WRONG = 'OtherPass1!';
const U1 = '11111111-1111-1111-1111-111111111111';
const U2 = '22222222-2222-2222-2222-222222222222';

console.log('— FIX-06 v1 (600k + AAD user_id) —');
{
    const blob = await encryptData('mon secret', MP, U1);
    ok('blob préfixé v1:', blob.startsWith('v1:'));
    const pt = await decryptData(blob, MP, U1);
    ok('round-trip v1 (bon mp, bon user_id):', pt === 'mon secret');
    let thrown = false;
    try { await decryptData(blob, MP_WRONG, U1); } catch (e) { thrown = e.message === 'DECRYPTION_FAILED'; }
    ok('mauvais mot de passe -> DECRYPTION_FAILED:', thrown);
    thrown = false;
    try { await decryptData(blob, MP, U2); } catch (e) { thrown = e.message === 'DECRYPTION_FAILED'; }
    ok('autre user_id (ligne déplacée / IDOR) -> DECRYPTION_FAILED:', thrown);
    // Sans user_id (AAD null) le blob v1 encrypté avec user_id doit échouer
    thrown = false;
    try { await decryptData(blob, MP, null); } catch (e) { thrown = e.message === 'DECRYPTION_FAILED'; }
    ok('AAD manquant -> DECRYPTION_FAILED:', thrown);
}

console.log('— FIX-07 legacy (100k, sans AAD) lecture seule —');
{
    // Fabriquer un blob legacy avec le même algorithme (100 000 itérations, sans AAD)
    const SALT = 16, IV = 12;
    const salt = crypto.getRandomValues(new Uint8Array(SALT));
    const iv = crypto.getRandomValues(new Uint8Array(IV));
    const encoder = new TextEncoder();
    const key = await deriveKey(MP, salt, 100000, null);
    const enc = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoder.encode('legacy-secret'));
    const combined = new Uint8Array(SALT + IV + enc.byteLength);
    combined.set(salt, 0); combined.set(iv, SALT); combined.set(new Uint8Array(enc), SALT + IV);
    let b64 = '';
    for (let i = 0; i < combined.length; i++) b64 += String.fromCharCode(combined[i]);
    const legacyBlob = Buffer.from(b64, 'binary').toString('base64');
    ok('blob legacy sans préfixe:', !legacyBlob.startsWith('v1:'));
    const pt = await decryptData(legacyBlob, MP, U1); // userId ignoré en legacy
    ok('déchiffrement legacy auto-détecté:', pt === 'legacy-secret');
    let thrown = false;
    try { await decryptData(legacyBlob, MP_WRONG, U1); } catch (e) { thrown = e.message === 'DECRYPTION_FAILED'; }
    ok('legacy + mauvais mp -> DECRYPTION_FAILED:', thrown);
}

console.log('— FIX-18 générateur (rejet + classes) —');
{
    const lower = /[a-z]/, upper = /[A-Z]/, digit = /\d/, sym = /[!@#$%^&*()_+=-]/;
    let allClasses = true, lenOk = true;
    for (let i = 0; i < 5000; i++) {
        const p = generateStrongPassword(8);
        if (p.length !== 8) lenOk = false;
        if (!lower.test(p) || !upper.test(p) || !digit.test(p) || !sym.test(p)) allClasses = false;
    }
    ok('longueur exacte (5000 échantillons):', lenOk);
    ok('4 classes garanties sur chaque mot de passe:', allClasses);
    // Uniformité de randomInt (échantillonnage par rejet)
    const N = 760000;
    let chi2 = 0;
    {
        // randomInt(76) : 76 divise mal 2^32, le rejet est nécessaire
        const M = 76;
        const counts = new Array(M).fill(0);
        for (let i = 0; i < N; i++) counts[randomInt(M)]++;
        const expected = N / M;
        for (const c of counts) chi2 += Math.pow(c - expected, 2) / expected;
        console.log('  chi2 randomInt(76) (df=75) =', chi2.toFixed(1), '(critique p=0.05 ≈ 96.3)');
        ok('randomInt(76) uniforme (chi2 < 96.3):', chi2 < 96.3);
    }
    {
        // randomInt(3) : 3 ne divise pas 2^32, biais de modulo marqué si absent
        const M = 3;
        const counts = new Array(M).fill(0);
        for (let i = 0; i < N; i++) counts[randomInt(M)]++;
        const expected = N / M;
        let chi2_3 = 0;
        for (const c of counts) chi2_3 += Math.pow(c - expected, 2) / expected;
        console.log('  chi2 randomInt(3) (df=2) =', chi2_3.toFixed(1), '(critique p=0.05 ≈ 5.99)');
        ok('randomInt(3) uniforme (chi2 < 5.99):', chi2_3 < 5.99);
    }
}

console.log(`\nRésultat : ${pass} passés, ${fail} échoués.`);
process.exit(fail ? 1 : 0);
