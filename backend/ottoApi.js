const axios = require('axios');

// Cache the token to reuse it until it expires
let ottoTokenCache = {
    token: null,
    expiresAt: null
};

// Base URL for the OTTO API (assuming production here, there's also a sandbox API)
const OTTO_API_BASE_URL = 'https://api.otto.market';

/**
 * Retrieves an OAuth token from OTTO Marketplace API
 * Handles caching the token so we don't request a new one for every API call.
 */
async function getOttoToken() {
    // Return cached token if it's still valid
    if (ottoTokenCache.token && ottoTokenCache.expiresAt > Date.now()) {
        return ottoTokenCache.token;
    }

    const clientId = process.env.OTTO_CLIENT_ID;
    const clientSecret = process.env.OTTO_CLIENT_SECRET;

    if (!clientId || !clientSecret) {
        throw new Error('OTTO Client ID or Secret is missing in environment variables.');
    }

    try {
        const response = await axios.post(
            `${OTTO_API_BASE_URL}/v1/token`,
            `grant_type=client_credentials&client_id=${clientId}&client_secret=${clientSecret}&scope=orders receipts returns`,
            {
                headers: {
                    'Content-Type': 'application/x-www-form-urlencoded'
                }
            }
        );

        const { access_token, expires_in } = response.data;

        // Cache the token, setting expiry a few seconds early to be safe
        ottoTokenCache.token = access_token;
        ottoTokenCache.expiresAt = Date.now() + (expires_in - 10) * 1000;

        return access_token;
    } catch (error) {
        console.error('Failed to authenticate with OTTO API:', error.response ? error.response.data : error.message);
        throw new Error('OTTO API Authentication Failed');
    }
}

/**
 * Fetches order details from OTTO API
 * @param {string} orderId The receipt number / order ID
 */
async function getOttoOrder(orderId) {
    const token = await getOttoToken();

    try {
        // The correct endpoint for viewing orders is under the Orders-V4 tag.
        const response = await axios.get(`${OTTO_API_BASE_URL}/v4/orders/${orderId}`, {
            headers: {
                'Authorization': `Bearer ${token}`,
                'Accept': 'application/json'
            }
        });

        return response.data;
    } catch (error) {
        console.error(`Failed to fetch order ${orderId} from OTTO:`, error.response ? error.response.data : error.message);
        throw error;
    }
}

/**
 * Cancels items in an order
 */
async function cancelOttoOrder(orderId, positionItems) {
    const token = await getOttoToken();
    try {
        const response = await axios.delete(`${OTTO_API_BASE_URL}/v4/orders/${orderId}/positionItems`, {
            headers: {
                'Authorization': `Bearer ${token}`,
                'Content-Type': 'application/json'
            },
            data: positionItems // Body data for DELETE in axios
        });
        return response.data;
    } catch (error) {
        console.error(`Failed to cancel order ${orderId}:`, error.response ? error.response.data : error.message);
        throw error;
    }
}

/**
 * Submits a refund / price reduction
 */
async function refundOttoOrder(refundData) {
    const token = await getOttoToken();
    try {
        const response = await axios.post(`${OTTO_API_BASE_URL}/v1/price-reductions`, refundData, {
            headers: {
                'Authorization': `Bearer ${token}`,
                'Content-Type': 'application/json'
            }
        });
        return response.data;
    } catch (error) {
        console.error(`Failed to submit refund:`, error.response ? error.response.data : error.message);
        throw error;
    }
}

module.exports = {
    getOttoToken,
    getOttoOrder,
    cancelOttoOrder,
    refundOttoOrder
};
