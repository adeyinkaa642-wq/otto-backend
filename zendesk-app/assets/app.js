// Initialize the Zendesk App Client
const client = ZAFClient.init();

// The URL where our Node.js backend is hosted
// REPLACE THIS WITH YOUR REAL DEPLOYED URL (e.g., Render, Heroku)
const BACKEND_URL = 'https://api.solarway.shop';

// Store the fetched order globally so we can access its items for cancellation/refunds
let currentOrderData = null;

client.on('app.registered', init);

async function init() {
  client.invoke('resize', { width: '100%', height: '350px' });
  
  const ticketData = await client.get('ticket.subject');
  const subject = ticketData['ticket.subject'];
  
  // Regex to extract OTTO order ID from ticket subject
  // Matches numeric order IDs or UUIDs, ignoring words like "Bestellung"
  const orderIdMatch = subject.match(/\b([0-9]{8,}|[a-f0-9-]{32,})\b/i);
  
  if (orderIdMatch && orderIdMatch[1]) {
    fetchOrderDetails(orderIdMatch[1]);
  } else {
    showView('no-order');
  }
}

async function fetchOrderDetails(orderId) {
  showView('loading');
  try {
    const response = await fetch(`${BACKEND_URL}/api/otto/orders/${orderId}`);
    if (!response.ok) throw new Error(`Server returned ${response.status}`);
    
    const data = await response.json();
    renderOrderDetails(orderId, data);
  } catch (err) {
    document.getElementById('error-message').textContent = err.message || 'Could not fetch order data.';
    showView('error');
  }
}

function renderOrderDetails(orderId, data) {
  // Store globally
  currentOrderData = data;

  document.getElementById('display-order-id').textContent = orderId;
  document.getElementById('display-order-status').textContent = data.orderLifecycleStatus || data.status || 'PROCESSING';
  
  // Parse amount 
  const amount = data.amount ? `${data.amount.amount} ${data.amount.currency}` : 'N/A';
  document.getElementById('display-order-amount').textContent = amount;
  
  // Parse items and populate Refund Item dropdown
  const itemsList = document.getElementById('display-order-items');
  const refundItemDropdown = document.getElementById('refund-item');
  itemsList.innerHTML = '';
  refundItemDropdown.innerHTML = '';
  
  if (data.positionItems && data.positionItems.length > 0) {
    data.positionItems.forEach(item => {
      // Add to list
      const li = document.createElement('li');
      li.className = 'c-list__item';
      li.textContent = `1x ${item.itemTitle} (Item ID: ${item.positionItemId})`;
      itemsList.appendChild(li);

      // Add to dropdown
      const option = document.createElement('option');
      option.value = item.positionItemId;
      option.textContent = `${item.itemTitle} - ${item.itemValue.amount} ${item.itemValue.currency}`;
      option.dataset.amount = item.itemValue.amount;
      refundItemDropdown.appendChild(option);
    });
  } else {
    itemsList.innerHTML = '<li class="c-list__item u-color-grey-500">No items found</li>';
    refundItemDropdown.innerHTML = '<option disabled>No items available</option>';
  }
  
  // Update OTTO portal link
  document.getElementById('btn-open-otto').href = `https://portal.otto.market/orders/${orderId}`;
  
  showView('order-details');
}

function showView(viewId) {
  ['loading', 'error', 'order-details', 'no-order'].forEach(id => {
    document.getElementById(id).classList.add('u-display-none');
  });
  document.getElementById(viewId).classList.remove('u-display-none');
}

// Action button listeners
document.getElementById('btn-cancel').addEventListener('click', () => {
  if (!currentOrderData || !currentOrderData.positionItems) return;
  document.getElementById('cancel-form').classList.remove('u-display-none');
});

document.getElementById('btn-submit-cancel').addEventListener('click', async () => {
  if (!currentOrderData || !currentOrderData.positionItems) return;
  
  const orderId = document.getElementById('display-order-id').textContent;
  const reasonValue = document.getElementById('cancel-reason').value;
  
  const positionItemsToCancel = currentOrderData.positionItems.map(item => ({
    positionItemId: item.positionItemId,
    reason: reasonValue
  }));

  try {
    const res = await fetch(`${BACKEND_URL}/api/otto/orders/${orderId}/cancel`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(positionItemsToCancel) 
    });
    if (!res.ok) throw new Error('Cancel failed');
    client.invoke('notify', 'Cancel request sent successfully', 'success');
    document.getElementById('cancel-form').classList.add('u-display-none');
  } catch (err) {
    client.invoke('notify', 'Failed to cancel order: ' + err.message, 'error');
  }
});

document.getElementById('btn-refund').addEventListener('click', () => {
  if (!currentOrderData || !currentOrderData.positionItems) return;
  
  // Set default amount based on currently selected item in dropdown
  const dropdown = document.getElementById('refund-item');
  if(dropdown.options.length > 0 && dropdown.options[0].dataset.amount) {
    document.getElementById('refund-amount').value = dropdown.options[dropdown.selectedIndex].dataset.amount;
  }
  document.getElementById('refund-form').classList.remove('u-display-none');
});

// Auto-update amount field if user picks a different item from dropdown
document.getElementById('refund-item').addEventListener('change', (e) => {
  document.getElementById('refund-amount').value = e.target.options[e.target.selectedIndex].dataset.amount || 0;
});

document.getElementById('btn-submit-refund').addEventListener('click', async () => {
  if (!currentOrderData || !currentOrderData.positionItems) return;

  const orderId = document.getElementById('display-order-id').textContent;
  const selectedItemId = document.getElementById('refund-item').value;
  const amountValue = document.getElementById('refund-amount').value;
  const reasonValue = document.getElementById('refund-reason').value;
  
  // Find original item to grab its currency
  const originalItem = currentOrderData.positionItems.find(i => i.positionItemId === selectedItemId) || currentOrderData.positionItems[0];
  
  const refundData = {
    positionItemId: selectedItemId, 
    amount: {
      amount: parseFloat(amountValue),
      currency: originalItem.itemValue.currency
    },
    reason: reasonValue
  };

  try {
    const res = await fetch(`${BACKEND_URL}/api/otto/orders/${orderId}/refund`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify([refundData]) 
    });
    if (!res.ok) throw new Error('Refund failed');
    client.invoke('notify', 'Refund request sent successfully', 'success');
    document.getElementById('refund-form').classList.add('u-display-none');
  } catch (err) {
    client.invoke('notify', 'Failed to refund order: ' + err.message, 'error');
  }
});
