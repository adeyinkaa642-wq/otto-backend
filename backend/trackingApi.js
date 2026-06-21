const axios = require('axios');
const dotenv = require('dotenv');

dotenv.config();

const ERP_BASE_URL = 'https://solarway.tracking.delivery/api/order';
const TRACK17_API_BASE = 'https://api.17track.net/track/v2.2';

async function getTrackingFromERP(orderNumber) {
    try {
        const response = await axios.get(`${ERP_BASE_URL}/${encodeURIComponent(orderNumber)}`, {
            headers: {
                'Accept': 'application/json',
                'Authorization': `Bearer ${process.env.ERP_BEARER_TOKEN}`
            },
            timeout: 10000
        });
        
        return response.data;
    } catch (error) {
        console.error(`ERP Error for order ${orderNumber}:`, error.response?.data || error.message);
        throw new Error('Failed to fetch from ERP');
    }
}

async function getLiveStatusFrom17Track(trackingNumber, carrierCode = null) {
    const item = { number: trackingNumber };
    if (carrierCode) {
        item.carrier = carrierCode;
    } else {
        item.auto_detection = true;
    }

    try {
        // Step 1: Query existing info
        let response = await axios.post(`${TRACK17_API_BASE}/gettrackinfo`, [item], {
            headers: {
                '17token': process.env.TRACK17_API_KEY,
                'Content-Type': 'application/json'
            },
            timeout: 10000
        });

        let data = response.data?.data?.accepted?.[0];

        // Step 2: If not found, register it
        if (!data || !data.track_info) {
            await axios.post(`${TRACK17_API_BASE}/register`, [item], {
                headers: {
                    '17token': process.env.TRACK17_API_KEY,
                    'Content-Type': 'application/json'
                },
                timeout: 10000
            });
            
            // Try querying again after registration
            response = await axios.post(`${TRACK17_API_BASE}/gettrackinfo`, [item], {
                headers: {
                    '17token': process.env.TRACK17_API_KEY,
                    'Content-Type': 'application/json'
                },
                timeout: 10000
            });
            
            data = response.data?.data?.accepted?.[0];
        }

        return data || null;
    } catch (error) {
        console.error(`17Track Error for ${trackingNumber}:`, error.response?.data || error.message);
        throw new Error('Failed to fetch from 17Track');
    }
}

module.exports = {
    getTrackingFromERP,
    getLiveStatusFrom17Track
};
