require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { getOttoOrder, cancelOttoOrder, refundOttoOrder } = require('./ottoApi');
const { getTrackingFromERP, getLiveStatusFrom17Track } = require('./trackingApi');
const { addInternalNote, solveTicketWithReply } = require('./zendeskApi');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

// Basic health check endpoint
app.get('/health', (req, res) => {
    res.json({ status: 'ok', message: 'OTTO & Tracking Zendesk Connector is running.' });
});

// OTTO ENDPOINTS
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

app.post('/api/otto/orders/:orderId/cancel', async (req, res) => {
    try {
        const { orderId } = req.params;
        const positionItems = req.body;
        const result = await cancelOttoOrder(orderId, positionItems);
        res.json(result);
    } catch (error) {
        console.error('Error canceling OTTO order:', error.message);
        res.status(500).json({ error: 'Failed to cancel order' });
    }
});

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

// TRACKING BOT WEBHOOK ENDPOINT
app.post('/api/webhooks/zendesk/tracking', async (req, res) => {
    // Acknowledge Zendesk webhook immediately to prevent retries
    res.status(200).send('Webhook received');

    try {
        const { ticket_id, description, subject } = req.body;
        
        if (!ticket_id) {
            console.error('Webhook missing ticket_id');
            return;
        }

        // Combine subject and description to search for order number
        const fullText = `${subject || ''} ${description || ''}`;
        
        // Match standard order numbers (e.g., 5 digits, or SO-12345)
        const orderMatch = fullText.match(/(?:order|bestellung|#)\s*[:\-]?\s*([A-Za-z0-9\-]{5,30})/i) || fullText.match(/\b\d{5,8}\b/);
        const orderNumber = orderMatch ? orderMatch[1] || orderMatch[0] : null;

        if (!orderNumber) {
            await addInternalNote(ticket_id, "Tracking Bot Error: Could not find a valid order number in the ticket subject or body.");
            return;
        }

        // Fetch from ERP
        let erpData;
        try {
            erpData = await getTrackingFromERP(orderNumber);
        } catch (e) {
            await addInternalNote(ticket_id, `Tracking Bot Error: Failed to find Order #${orderNumber} in ERP.`);
            return;
        }

        const shipments = erpData.shipments || [];
        const allParcels = [];
        
        shipments.forEach(shipment => {
            const carrier = shipment.carrier || "Unknown";
            const parcels = shipment.parcels || [];
            
            // If shipment has no parcels but has a tracking number directly
            if (parcels.length === 0 && shipment.tracking_number) {
                allParcels.push({ trackingNumber: shipment.tracking_number, carrier });
            } else {
                parcels.forEach(p => {
                    if (p.tracking_number) {
                        allParcels.push({ trackingNumber: p.tracking_number, carrier });
                    }
                });
            }
        });

        if (allParcels.length === 0) {
            await addInternalNote(ticket_id, `Tracking Bot: Order #${orderNumber} found in ERP, but it has not been shipped yet (no tracking numbers found).`);
            return;
        }

        let internalNoteContent = `🤖 Tracking Bot Automaton Complete:\n- Order: ${orderNumber}\n\n`;
        let publicReplyContent = `Hello,\n\nThank you for reaching out about your order! I have checked our system and your package is on its way.\n\nHere are your tracking details:\n`;

        for (let i = 0; i < allParcels.length; i++) {
            const { trackingNumber, carrier } = allParcels[i];
            const liveStatus = await getLiveStatusFrom17Track(trackingNumber);
            
            const statusStr = liveStatus?.track_info?.latest_status?.status || 'Unknown';
            const locationStr = liveStatus?.track_info?.latest_event?.location || 'Unknown';
            
            internalNoteContent += `📦 Shipment ${i + 1}:\n- Carrier: ${carrier}\n- Tracking Number: ${trackingNumber}\n- 17Track Status: ${statusStr}\n- Location: ${locationStr}\n\n`;
            
            publicReplyContent += `\n📦 Package ${i + 1} (${carrier})\nTracking Number: ${trackingNumber}\nCurrent Status: ${statusStr === 'Unknown' ? 'In Transit' : statusStr}\n`;
        }

        await addInternalNote(ticket_id, internalNoteContent.trim());

        publicReplyContent += `\nYou can track your package(s) closely by entering your tracking number(s) on the carrier's website. If the status hasn't updated in a few days, please let us know!\n\nBest regards,\nSolarway Automated Support`;

        await solveTicketWithReply(ticket_id, publicReplyContent);

    } catch (error) {
        console.error('Tracking Bot Webhook Error:', error);
    }
});

app.listen(PORT, () => {
    console.log(`Server listening on port ${PORT}`);
});
