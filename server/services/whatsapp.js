const { formatDisplayDate } = require('../utils/dates');

/**
 * Strips non-digits and prepends +91 country code for 10-digit Indian numbers.
 */
function normalizePhoneDigits(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length === 10) {
    return `91${digits}`;
  }
  return digits;
}

function buildWaMeLink(phone, message) {
  const digits = normalizePhoneDigits(phone);
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

function renderTemplate(template, vars) {
  let result = String(template || '');
  for (const [key, value] of Object.entries(vars)) {
    result = result.replaceAll(`{${key}}`, value != null ? String(value) : '');
  }
  return result;
}

function buildMemberTemplateVars(member, settings, daysRemaining) {
  return {
    name: member.full_name,
    phone: member.whatsapp_number,
    end_date: formatDisplayDate(member.end_date),
    days: daysRemaining,
    remaining: Math.round(member.remaining_fee || 0),
    total_fee: Math.round(member.total_fee || 0),
    plan: member.plan_name,
    gym_name: settings.gym_name || 'GymDesk',
  };
}

async function sendViaCloudApi(toPhone, message) {
  const token = process.env.WHATSAPP_API_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const apiVersion = process.env.WHATSAPP_API_VERSION || 'v21.0';

  if (!token || !phoneNumberId) {
    return {
      ok: false,
      status: 'failed',
      error: 'WHATSAPP_API_TOKEN or WHATSAPP_PHONE_NUMBER_ID is not configured in .env',
    };
  }

  const to = normalizePhoneDigits(toPhone);
  const url = `https://graph.facebook.com/${apiVersion}/${phoneNumberId}/messages`;

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to,
        type: 'text',
        text: {
          preview_url: false,
          body: message,
        },
      }),
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      return {
        ok: false,
        status: 'failed',
        error: data?.error?.message || `HTTP ${response.status}`,
      };
    }

    return {
      ok: true,
      status: 'sent',
      messageId: data?.messages?.[0]?.id || null,
    };
  } catch (err) {
    return {
      ok: false,
      status: 'failed',
      error: err.message || 'Network error calling WhatsApp Cloud API',
    };
  }
}

async function sendWhatsAppMessage({ to, message, mode }) {
  if (mode === 'cloud_api') {
    return sendViaCloudApi(to, message);
  }
  return {
    ok: true,
    status: 'queued_click_to_send',
    waMeLink: buildWaMeLink(to, message),
  };
}

module.exports = {
  normalizePhoneDigits,
  buildWaMeLink,
  renderTemplate,
  buildMemberTemplateVars,
  sendViaCloudApi,
  sendWhatsAppMessage,
};
