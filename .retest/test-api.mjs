// Re-test des handlers API (FIX-03/05/17) avec mocks req/res.
// Les handlers sont ESM (`export default`) ; on les importe comme modules data:URL
// pour ne pas modifier le package.json du repo (spéc FIX-22).
// Supabase : les requêtes anon (token inexistant) sont réelles -> 400.
// La clé service est absente -> les écritures sont fail-closed (500/400).
import { readFileSync } from 'node:fs';
import path from 'node:path';

let pass = 0, fail = 0;
const ok = (name, cond, extra='') => {
    if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  [' + extra + ']' : '')); }
    else { fail++; console.log('  FAIL  ' + name + (extra ? '  [' + extra + ']' : '')); }
};

// Supprimer les clés de service pour tester le fail-closed
delete process.env.SUPABASE_SERVICE_KEY;
delete process.env.RESEND_API_KEY;

// Mock res
function mockRes() {
    let code = null, body = null;
    const res = {
        status(c) { code = c; return this; },
        json(b) { body = b; return this; },
        send(b) { body = b; return this; },
        _result() { return { code, body }; }
    };
    return res;
}

// Importer un handler API comme module ESM via data:URL
async function importHandler(rel) {
    const src = readFileSync(path.join(process.cwd(), rel), 'utf8');
    const dataUrl = 'data:text/javascript,' + encodeURIComponent(src);
    const mod = await import(dataUrl);
    return mod.default;
}

// ---------- request-delete ----------
{
    const h = await importHandler('api/request-delete.js');
    // 1. Fail-closed : clés (Resend + service) absentes -> 500
    let res = mockRes();
    await h({ method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://mespass.vercel.app' }, body: { email: 'x@y.z', password: 'p' } }, res);
    ok('request-delete : config absente -> 500 fail-closed', res._result().code === 500, JSON.stringify(res._result().body));

    // 2. Méthode non autorisée
    res = mockRes();
    process.env.RESEND_API_KEY = 'dummy'; process.env.SUPABASE_SERVICE_KEY = 'dummy';
    await h({ method: 'GET', headers: {}, body: {} }, res);
    ok('request-delete : GET -> 405', res._result().code === 405, JSON.stringify(res._result().body));

    // 3. FIX-05 : le user_id fourni par le client est ignoré ; identité via session Bearer / vérif. password
    res = mockRes();
    await h({ method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://mespass.vercel.app' }, body: { user_id: 'aaaa-bbbb-cccc', email: 'x@y.z', password: 'password-trop-faux' } }, res);
    ok('request-delete : user_id client ignoré + password erroné -> 401', res._result().code === 401, JSON.stringify(res._result().body));
    delete process.env.RESEND_API_KEY; delete process.env.SUPABASE_SERVICE_KEY;
}

// ---------- confirm-delete ----------
{
    const h = await importHandler('api/confirm-delete.js');
    let res = mockRes();
    await h({ method: 'GET', headers: {}, body: {} }, res);
    ok('confirm-delete : GET -> 405', res._result().code === 405, JSON.stringify(res._result().body));

    res = mockRes();
    await h({ method: 'POST', headers: { 'content-type': 'text/plain' }, body: { token: 'x' } }, res);
    ok('confirm-delete : non-JSON -> 415', res._result().code === 415, JSON.stringify(res._result().body));

    res = mockRes();
    await h({ method: 'POST', headers: { 'content-type': 'application/json', origin: 'http://evil.example.com' }, body: { token: 'x' } }, res);
    ok('confirm-delete : origine non autorisée -> 403', res._result().code === 403, JSON.stringify(res._result().body));

    res = mockRes();
    await h({ method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://mespass.vercel.app' }, body: {} }, res);
    ok('confirm-delete : token manquant -> 400', res._result().code === 400, JSON.stringify(res._result().body));

    // Token inexistant : requête Supabase réelle -> aucune ligne -> 400
    res = mockRes();
    await h({ method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://mespass.vercel.app' }, body: { token: 'token-inexistant-0000' } }, res);
    ok('confirm-delete : token inexistant -> 400', res._result().code === 400, JSON.stringify(res._result().body));
}

// ---------- cancel-delete ----------
{
    const h = await importHandler('api/cancel-delete.js');
    let res = mockRes();
    await h({ method: 'GET', headers: {}, body: {} }, res);
    ok('cancel-delete : GET -> 405', res._result().code === 405, JSON.stringify(res._result().body));

    res = mockRes();
    await h({ method: 'POST', headers: { 'content-type': 'application/json', origin: 'http://evil.example.com' }, body: { token: 'x' } }, res);
    ok('cancel-delete : origine étrangère -> 403', res._result().code === 403, JSON.stringify(res._result().body));

    res = mockRes();
    await h({ method: 'POST', headers: { 'content-type': 'application/json', origin: 'http://127.0.0.1:8000' }, body: { token: 'token-inexistant-0000' } }, res);
    ok('cancel-delete : origine locale, token inexistant -> 400', res._result().code === 400, JSON.stringify(res._result().body));
}

console.log('\n' + '='.repeat(50));
console.log(`Re-test API : ${pass} PASS, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
