'use strict';

const SEND_TIMEOUT_MS = 20000;

async function sendEmail({ apiKey, from, to, subject, text, html, replyTo, headers }) {
  const key = apiKey || process.env.RESEND_API_KEY;
  if (!key) throw new Error('RESEND_API_KEY missing');
  if (!from) throw new Error('from address missing');
  const recipients = (Array.isArray(to) ? to : [to]).filter(Boolean);
  if (!recipients.length) throw new Error('to address missing');
  if (!subject) throw new Error('subject missing');

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from,
      to: recipients,
      subject,
      ...(text ? { text } : {}),
      ...(html ? { html } : {}),
      ...(replyTo ? { reply_to: replyTo } : {}),
      ...(headers && Object.keys(headers).length ? { headers } : {}),
    }),
    signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
  });

  const raw = await res.text();
  let parsed = null;
  try { parsed = JSON.parse(raw); } catch { /* leave raw */ }
  if (!res.ok) {
    throw new Error(`Resend send failed (${res.status}): ${raw}`);
  }
  return { id: parsed?.id || null, status: res.status };
}

module.exports = { sendEmail };
