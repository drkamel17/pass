// Supabase Configuration
const SUPABASE_URL = 'https://jkianwwvbseovjyzocdt.supabase.co';
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImpraWFud3d2YnNlb3ZqeXpvY2R0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzc0NTE0MzQsImV4cCI6MjA5MzAyNzQzNH0.oWeAP61hMJjE7aZ17NOW7Txl1T9dQOmiSljLZv8CYmE';

// Helper function to make requests
async function supabaseFetch(endpoint, options = {}) {
    const url = `${SUPABASE_URL}/rest/v1/${endpoint.replace(/^\//, '')}`;
    
    const headers = {
        'apikey': SUPABASE_KEY,
        'Content-Type': 'application/json',
        'Prefer': options.prefer || 'return=minimal',
        ...options.headers
    };
    
    // Add authorization if we have a session token
    const sessionToken = localStorage.getItem('access_token');
    if (sessionToken) {
        headers['Authorization'] = `Bearer ${sessionToken}`;
    }
    
    try {
        const response = await fetch(url, {
            method: options.method || 'GET',
            headers: headers,
            body: options.body ? JSON.stringify(options.body) : undefined
        });
        
        const data = await response.text();
        
        if (!response.ok) {
            try {
                const error = JSON.parse(data);
                throw new Error(error.message || `Request failed (${response.status})`);
            } catch (e) {
                if (e instanceof SyntaxError) {
                    throw new Error(`Request failed (${response.status})`);
                }
                throw e;
            }
        }
        
        return data ? JSON.parse(data) : null;
    } catch (error) {
        throw error;
    }
}

// Auth functions
const auth = {
    async signIn(email, password) {
        const response = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
            method: 'POST',
            headers: {
                'apikey': SUPABASE_KEY,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ email, password })
        });
        
        const data = await response.json();
        
        if (!response.ok) {
            throw new Error(data.msg || 'Erreur de connexion');
        }
        
        // Store tokens
        localStorage.setItem('access_token', data.access_token);
        localStorage.setItem('refresh_token', data.refresh_token);
        localStorage.setItem('user_id', data.user.id);
        localStorage.setItem('email', email);
        
        // Confirm session token validity
        await auth.getUser();
        
        return data;
    },
    
    async signUp(email, password) {
        const response = await fetch(`${SUPABASE_URL}/auth/v1/signup`, {
            method: 'POST',
            headers: {
                'apikey': SUPABASE_KEY,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ email, password })
        });
        
        const data = await response.json();
        
        if (!response.ok) {
            throw new Error(data.msg || 'Erreur lors de l\'inscription');
        }
        
        return data;
    },
    
    async recoverPassword(email) {
        // Get the base URL for redirect
        const baseUrl = window.location.origin + window.location.pathname.replace(/\/[^\/]*$/, '');
        
        const response = await fetch(`${SUPABASE_URL}/auth/v1/recover`, {
            method: 'POST',
            headers: {
                'apikey': SUPABASE_KEY,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ 
                email,
                redirect_to: baseUrl + '/reset-password.html'
            })
        });
        
        return { success: true, message: 'Si ce compte existe, un email de réinitialisation a été envoyé.' };
    },
    
    async signOut() {
        try {
            await fetch(`${SUPABASE_URL}/auth/v1/logout`, {
                method: 'POST',
                headers: {
                    'apikey': SUPABASE_KEY,
                    'Authorization': `Bearer ${localStorage.getItem('access_token')}`
                }
            });
        } catch (e) {
            // Silence network error on logout
        }
        
        // Clear local session storage completely (FIX-16)
        if (typeof Keyring !== 'undefined') Keyring.lock();
        sessionStorage.clear();
        ['access_token', 'refresh_token', 'user_id', 'email'].forEach(k => localStorage.removeItem(k));
        
        return true;
    },
    
    async getUser() {
        const response = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
            headers: {
                'apikey': SUPABASE_KEY,
                'Authorization': `Bearer ${localStorage.getItem('access_token')}`
            }
        });
        
        if (!response.ok) {
            throw new Error('Not authenticated');
        }
        
        return await response.json();
    }
};

// Password functions
const passwords = {
    async getAll() {
        const userId = localStorage.getItem('user_id');
        if (!userId) return [];
        
        // Order alphabetically by site_name
        return await supabaseFetch(`passwords?user_id=eq.${userId}&order=site_name.asc`);
    },
    
    async create(data) {
        const userId = localStorage.getItem('user_id');
        if (!userId) throw new Error('Not authenticated');
        
        return await supabaseFetch('passwords', {
            method: 'POST',
            body: {
                user_id: userId,
                site_name: data.site_name,
                site_url: data.site_url || '',
                username: data.username,
                encrypted_password: data.encrypted_password
            }
        });
    },
    
    async update(id, data) {
        return await supabaseFetch(`passwords?id=eq.${id}`, {
            method: 'PATCH',
            body: {
                site_name: data.site_name,
                site_url: data.site_url || '',
                username: data.username,
                encrypted_password: data.encrypted_password
            }
        });
    },
    
    async delete(id) {
        return await supabaseFetch(`passwords?id=eq.${id}`, {
            method: 'DELETE'
        });
    }
};
