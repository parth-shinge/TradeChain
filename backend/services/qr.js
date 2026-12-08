const QRCode = require("qrcode");

/**
 * Build the QR payload JSON for an order.
 * @param {object} order - Order data
 * @param {Array} items - Array of order items
 * @returns {object} QR payload
 */
function buildQRPayload(order) {
  return {
    order_code: order.order_code,
  };
}

/**
 * Generate QR code as PNG buffer from order data.
 * @param {object} order - Order data
 * @param {Array} items - Array of order items
 * @returns {Promise<Buffer>} PNG buffer
 */
async function generateQR(order, items) {
  const payload = buildQRPayload(order, items);
  const jsonStr = JSON.stringify(payload);
  const buffer = await QRCode.toBuffer(jsonStr, {
    type: "png",
    width: 400,
    margin: 2,
    errorCorrectionLevel: "M",
  });
  return buffer;
}

/**
 * Generate QR code as data URL string.
 * @param {object} order - Order data
 * @param {Array} items - Array of order items
 * @returns {Promise<string>} Data URL
 */
async function generateQRDataURL(order, items) {
  const payload = buildQRPayload(order, items);
  const jsonStr = JSON.stringify(payload);
  return QRCode.toDataURL(jsonStr, {
    width: 400,
    margin: 2,
    errorCorrectionLevel: "M",
  });
}

module.exports = { buildQRPayload, generateQR, generateQRDataURL };
