const axios = require('axios');
const dotenv = require('dotenv');

dotenv.config();

function getZendeskClient() {
    const subdomain = process.env.ZENDESK_SUBDOMAIN;
    const email = process.env.ZENDESK_EMAIL;
    const token = process.env.ZENDESK_API_TOKEN;

    if (!subdomain || !email || !token) {
        throw new Error('Missing Zendesk API credentials');
    }

    const auth = Buffer.from(`${email}/token:${token}`).toString('base64');
    
    return axios.create({
        baseURL: `https://${subdomain}.zendesk.com/api/v2`,
        headers: {
            'Authorization': `Basic ${auth}`,
            'Content-Type': 'application/json'
        }
    });
}

async function addInternalNote(ticketId, noteBody) {
    const client = getZendeskClient();
    try {
        await client.put(`/tickets/${ticketId}.json`, {
            ticket: {
                comment: {
                    body: noteBody,
                    public: false
                }
            }
        });
    } catch (error) {
        console.error(`Failed to add internal note to ticket ${ticketId}:`, error.response?.data || error.message);
    }
}

async function solveTicketWithReply(ticketId, replyBody) {
    const client = getZendeskClient();
    try {
        await client.put(`/tickets/${ticketId}.json`, {
            ticket: {
                status: 'solved',
                comment: {
                    body: replyBody,
                    public: true
                }
            }
        });
    } catch (error) {
        console.error(`Failed to solve ticket ${ticketId}:`, error.response?.data || error.message);
    }
}

module.exports = {
    addInternalNote,
    solveTicketWithReply
};
