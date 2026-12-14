/**
 * WhatsApp Web.js Adapter
 * CAMADA: 3 (Channel Adapter)
 *
 * O QUE FAZ: Adapter para comunicação com WhatsApp via whatsapp-web.js
 *            rodando como serviço separado em localhost:3001.
 * ENTRADA: phone, message, mediaUrl (opcional)
 * SAÍDA: { success, messageId, error? }
 *
 * EDGE CASES:
 *   - Serviço offline → erro de conexão
 *   - Número inválido → rejeitado pela API
 *   - Media URL inacessível → download falha, envia só texto
 */

const BASE_URL = process.env.WHATSAPP_WEBJS_URL || 'http://localhost:3001';

/**
 * Envia mensagem de texto ou mídia via WhatsApp Web.js.
 * @param {object} params
 * @param {string} params.phone - número no formato 5511999998888@c.us
 * @param {string} params.message - texto da mensagem
 * @param {string} [params.mediaUrl] - URL opcional de mídia para enviar
 * @returns {Promise<{success: boolean, messageId?: string, error?: string}>}
 */
async function sendMessage({ phone, message, mediaUrl }) {
  if (!phone || !message) {
    return { success: false, error: 'phone e message são obrigatórios' };
  }

  try {
    const endpoint = mediaUrl ? `${BASE_URL}/send-media` : `${BASE_URL}/send-message`;
    const body = mediaUrl ? { phone, message, mediaUrl } : { phone, message };

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const errText = await response.text();
      return { success: false, error: `HTTP ${response.status}: ${errText}` };
    }

    const data = await response.json();
    return { success: true, messageId: data.messageId || data.id || 'sent' };
  } catch (err) {
    return { success: false, error: `Conexão falhou: ${err.message}` };
  }
}

/**
 * Baixa mídia de uma mensagem recebida.
 * @param {string} messageId - ID da mensagem contendo mídia
 * @returns {Promise<{success: boolean, buffer?: Buffer, mimetype?: string, error?: string}>}
 */
async function downloadMedia(messageId) {
  if (!messageId) {
    return { success: false, error: 'messageId é obrigatório' };
  }

  try {
    const response = await fetch(`${BASE_URL}/download-media`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messageId }),
    });

    if (!response.ok) {
      const errText = await response.text();
      return { success: false, error: `HTTP ${response.status}: ${errText}` };
    }

    const contentType = response.headers.get('content-type') || 'application/octet-stream';
    const arrayBuffer = await response.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    return { success: true, buffer, mimetype: contentType };
  } catch (err) {
    return { success: false, error: `Download falhou: ${err.message}` };
  }
}

module.exports = {
  sendMessage,
  downloadMedia,
  BASE_URL,
};
