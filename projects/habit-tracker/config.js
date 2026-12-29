const PRODUCTION_API_URL = 'https://dikesh-web-saff.vercel.app/api';

const getApiUrl = () => {
    // Check if running in browser environment
    if (typeof window === 'undefined') {
        // Node.js environment
        return process.env.API_URL || `http://localhost:${process.env.PORT || 3000}/api`;
    }

    // Browser environment
    // 1. Check for environment variable (if built with build tool that supports it)
    if (typeof VITE_API_URL !== 'undefined') {
        return VITE_API_URL;
    }

    const { hostname, origin } = window.location;
    if (hostname === 'localhost' || hostname === '127.0.0.1') {
        return `http://${hostname}:3000/api`;
    }

    return PRODUCTION_API_URL || `${origin}/api`;
};

const API_URL = getApiUrl();

// Export for both CommonJS and ES modules
if (typeof module !== 'undefined' && module.exports) {
    module.exports = { API_URL, getApiUrl };
}
