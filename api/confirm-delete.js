// API: Confirmer la suppression de compte
const SUPABASE_URL = 'https://jkianwwvbseovjyzocdt.supabase.co';
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImpraWFud3d2YnNlb3ZqeXpvY2R0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzc0NTE0MzQsImV4cCI6MjA5MzAyNzQzNH0.oWeAP61hMJjE7aZ17NOW7Txl1T9dQOmiSljLZv8CYmE';

export default async function handler(req, res) {
    if (req.method !== 'POST') {
        return res.status(405).json({ error: 'Méthode non autorisée' });
    }

    const origin = req.headers.origin || '';
    const allowedOrigins = ['https://mespass.vercel.app', 'http://localhost:8000', 'http://127.0.0.1:8000'];
    if (origin && !allowedOrigins.includes(origin)) {
        return res.status(403).json({ error: 'Origine non autorisée' });
    }
    if (!req.headers['content-type']?.includes('application/json')) {
        return res.status(415).json({ error: 'JSON requis' });
    }

    const { token } = req.body || {};
    if (!token) return res.status(400).json({ error: 'Token manquant' });

    try {
        // 1. Vérifier le token et l'intégrité de l'identité
        const checkResponse = await fetch(
            `${SUPABASE_URL}/rest/v1/deletion_requests?token=eq.${token}&status=eq.pending`,
            {
                headers: {
                    'apikey': SUPABASE_KEY,
                    'Authorization': `Bearer ${SUPABASE_KEY}`
                }
            }
        );

        const requests = await checkResponse.json();
        if (!requests || requests.length === 0) {
            return res.status(400).json({ error: 'Token invalide ou demande inexistante' });
        }

        const requestData = requests[0];
        
        // Anti-IDOR: validation supplémentaire du user_id
        if (!requestData.user_id || !/^[0-9a-f-]{36}$/i.test(requestData.user_id)) {
            return res.status(400).json({ error: 'Demande invalide' });
        }

        if (new Date(requestData.expires_at) < new Date()) {
            return res.status(400).json({ error: 'Token expiré' });
        }

        const userId = requestData.user_id;

        // 2. Supprimer les mots de passe (via service role)
        const deletePasswordsResponse = await fetch(
            `${SUPABASE_URL}/rest/v1/passwords?user_id=eq.${userId}`,
            {
                method: 'DELETE',
                headers: {
                    'apikey': process.env.SUPABASE_SERVICE_KEY,
                    'Authorization': `Bearer ${process.env.SUPABASE_SERVICE_KEY}`
                }
            }
        );

        if (!deletePasswordsResponse.ok) {
            return res.status(500).json({ error: 'Échec suppression données' });
        }

        // 3. Supprimer le compte via API Admin
        if (process.env.SUPABASE_SERVICE_KEY) {
            await fetch(`${SUPABASE_URL}/auth/v1/admin/users/${userId}`, {
                method: 'DELETE',
                headers: {
                    'apikey': process.env.SUPABASE_SERVICE_KEY,
                    'Authorization': `Bearer ${process.env.SUPABASE_SERVICE_KEY}`
                }
            });
        }

        return res.status(200).json({ success: true, message: 'Compte supprimé' });

    } catch (error) {
        return res.status(500).json({ error: 'Erreur serveur' });
    }
}
