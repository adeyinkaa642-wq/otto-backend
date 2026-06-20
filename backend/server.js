require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { getOttoOrder, cancelOttoOrder, refundOttoOrder } = require('./ottoApi');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

// Basic health check endpoint
app.get('/health', (req, res) => {
    res.json({ status: 'ok', message: 'OTTO Zendesk Connector is running.' });
});

// Endpoint to fetch order details (called by Zendesk Sidebar app)
// In production, you would validate the Zendesk JWT here.
app.get('/api/otto/orders/:orderId', async (req, res) => {
    try {
        const { orderId } = req.params;
        const orderData = await getOttoOrder(orderId);
        res.json(orderData);
    } catch (error) {
        console.error('Error fetching OTTO order:', error.message);
        res.status(500).json({ error: 'Failed to fetch order from OTTO' });
    }
});

// Endpoint to cancel an order
app.post('/api/otto/orders/:orderId/cancel', async (req, res) => {
    try {
        const { orderId } = req.params;
        const positionItems = req.body; // Expects array of items to cancel
        const result = await cancelOttoOrder(orderId, positionItems);
        res.json(result);
    } catch (error) {
        console.error('Error canceling OTTO order:', error.message);
        res.status(500).json({ error: 'Failed to cancel order' });
    }
});

// Endpoint to refund an order
app.post('/api/otto/orders/:orderId/refund', async (req, res) => {
    try {
        const refundData = req.body;
        const result = await refundOttoOrder(refundData);
        res.json(result);
    } catch (error) {
        console.error('Error refunding OTTO order:', error.message);
        res.status(500).json({ error: 'Failed to submit refund' });
    }
});

// Start the server
app.listen(PORT, () => {
    console.log(`Server listening on port ${PORT}`);
});
