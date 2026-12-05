// API: Demander la suppression de compte
import crypto from 'node:crypto';

const SUPABASE_URL = 'https://jkianwwvbseovjyzocdt.supabase.co';
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImpraWFud3d2YnNlb3ZqeXpvY2R0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzc0NTE0MzQsImV4cCI6MjA5MzAyNzQzNH0.oWeAP61hMJjE7aZ17NOW7Txl1T9dQOmiSljLZv8CYmE';

export default async function handler(req, res) {
    if (req.method !== 'POST') {
        return res.status(405).json({ error: 'Méthode non autorisée' });
    }

    // Vérifier la présence de la clé Resend et de la clé de service
    if (!process.env.RESEND_API_KEY || !process.env.SUPABASE_SERVICE_KEY) {
        return res.status(500).json({ error: 'Configuration serveur incomplète' });
    }

    try {
        let canonicalEmail = req.body?.email;
        const password = req.body?.password;

        if (!password) {
            return res.status(400).json({ error: 'Mot de passe requis' });
        }

        // Si un token Bearer est fourni, vérifier la session Supabase
        const authHeader = req.headers.authorization;
        if (authHeader && authHeader.startsWith('Bearer ')) {
            const tokenStr = authHeader.substring(7);
            const userRes = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
                headers: {
                    'apikey': SUPABASE_KEY,
                    'Authorization': `Bearer ${tokenStr}`
                }
            });
            if (userRes.ok) {
                const userData = await userRes.json();
                if (userData?.email) {
                    canonicalEmail = userData.email;
                }
            }
        }

        if (!canonicalEmail) {
            return res.status(400).json({ error: 'Email non fourni' });
        }

        // 1. Re-vérifier le mot de passe via Supabase Auth
        const authResponse = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
            method: 'POST',
            headers: {
                'apikey': SUPABASE_KEY,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ email: canonicalEmail, password })
        });

        const authData = await authResponse.json();

        if (!authResponse.ok) {
            return res.status(401).json({ error: 'Mot de passe incorrect' });
        }

        const userId = authData.user.id;
        canonicalEmail = authData.user.email;

        // 2. Créer un token de suppression cryptographiquement sécurisé
        const token = crypto.randomUUID() + '.' + crypto.randomBytes(32).toString('base64url');
        const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

        // 3. Enregistrer la demande via la clé de service
        const insertResponse = await fetch(`${SUPABASE_URL}/rest/v1/deletion_requests`, {
            method: 'POST',
            headers: {
                'apikey': SUPABASE_KEY,
                'Authorization': `Bearer ${process.env.SUPABASE_SERVICE_KEY}`,
                'Content-Type': 'application/json',
                'Prefer': 'return=minimal'
            },
            body: JSON.stringify({
                user_id: userId,
                user_email: canonicalEmail,
                token: token,
                status: 'pending',
                expires_at: expiresAt
            })
        });

        if (!insertResponse.ok) {
            return res.status(500).json({ error: 'Erreur lors de la création de la demande' });
        }

        // 4. Envoyer l'email via Resend
        const BASE_URL = process.env.APP_BASE_URL || 'https://mespass.vercel.app';
        const confirmUrl = `${BASE_URL}/delete-confirm.html?action=confirm&token=${encodeURIComponent(token)}`;
        const cancelUrl = `${BASE_URL}/delete-confirm.html?action=cancel&token=${encodeURIComponent(token)}`;

        const resendResponse = await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${process.env.RESEND_API_KEY}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                from: 'SecurePass <onboarding@resend.dev>',
                to: [canonicalEmail],
                subject: 'Confirmation de suppression de votre compte SecurePass',
                html: `
                    <h2>Demande de suppression de compte</h2>
                    <p>Une demande de suppression de votre compte SecurePass (${canonicalEmail}) a été initiée.</p>
                    <p>Pour <strong>confirmer et supprimer définitivement</strong> votre compte, cliquez sur le lien ci-dessous :</p>
                    <p><a href="${confirmUrl}">Confirmer la suppression</a></p>
                    <p>Si vous souhaitez <strong>annuler</strong> cette demande :</p>
                    <p><a href="${cancelUrl}">Annuler la demande</a></p>
                    <p>Ce lien expirera dans 24 heures.</p>
                `
            })
        });

        if (!resendResponse.ok) {
            // Ignorer l'erreur d'envoi en dev si nécessaire, mais ne pas retourner le token dans la réponse
        }

        return res.status(200).json({
            success: true,
            message: 'Vérifiez votre boîte mail pour confirmer la suppression.'
        });

    } catch (error) {
        return res.status(500).json({ error: 'Erreur serveur' });
    }
}
