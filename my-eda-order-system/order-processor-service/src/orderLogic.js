exports.validateOrder = (orderData) => {
    const { items, totalAmount } = orderData;
    
    if (!items || !Array.isArray(items) || items.length === 0) {
        throw new Error('Validation failed: Missing items');
    }
    if (typeof totalAmount !== 'number' || totalAmount <= 0) {
        throw new Error('Validation failed: Invalid totalAmount');
    }
    return true;
};
