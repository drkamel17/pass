// API: Annuler la demande de suppression de compte
const SUPABASE_URL = 'https://jkianwwvbseovjyzocdt.supabase.co';
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImpraWFud3d2YnNlb3ZqeXpvY2R0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzc0NTE0MzQsImV4cCI6MjA5MzAyNzQzNH0.oWeAP61hMJjE7aZ17NOW7Txl1T9dQOmiSljLZv8CYmE';

export default async function handler(req, res) {
    if (req.method !== 'POST') {
        return res.status(405).json({ error: 'Méthode non autorisée' });
    }

    // Défense CSRF : même origine + JSON uniquement
    const origin = req.headers.origin || '';
    const allowedOrigins = ['https://mespass.vercel.app', 'http://localhost:8000', 'http://127.0.0.1:8000'];
    if (origin && !allowedOrigins.includes(origin)) {
        return res.status(403).json({ error: 'Origine non autorisée' });
    }
    if (!req.headers['content-type']?.includes('application/json')) {
        return res.status(415).json({ error: 'JSON requis' });
    }

    const { token } = req.body || {};
    if (!token) {
        return res.status(400).json({ error: 'Token manquant' });
    }

    try {
        // 1. Vérifier le token dans la BDD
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

        // Anti-IDOR : le user_id doit être un UUID valide
        if (!requestData.user_id || !/^[0-9a-f-]{36}$/i.test(requestData.user_id)) {
            return res.status(400).json({ error: 'Demande invalide' });
        }

        // 2. Mettre à jour le statut à 'cancelled' (service role uniquement)
        const updateResponse = await fetch(
            `${SUPABASE_URL}/rest/v1/deletion_requests?id=eq.${requestData.id}`,
            {
                method: 'PATCH',
                headers: {
                    'apikey': process.env.SUPABASE_SERVICE_KEY,
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${process.env.SUPABASE_SERVICE_KEY}`
                },
                body: JSON.stringify({
                    status: 'cancelled',
                    cancelled_at: new Date().toISOString()
                })
            }
        );

        if (!updateResponse.ok) {
            return res.status(500).json({ error: 'Échec de l\'annulation' });
        }

        // 200 JSON — le client gère la navigation
        return res.status(200).json({ success: true, message: 'Suppression annulée' });

    } catch (error) {
        return res.status(500).json({ error: 'Erreur serveur' });
    }
}
