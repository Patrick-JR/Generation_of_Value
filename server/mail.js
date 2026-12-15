export async function sendEmail(env, to, subject, text, idempotencyKey) {
  if (!env.RESEND_API_KEY || !env.EMAIL_FROM || !to) {
    throw new Error('Email delivery is not configured');
  }
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
      ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
    },
    body: JSON.stringify({ from: env.EMAIL_FROM, to: [to], subject, text }),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error(`Resend returned HTTP ${response.status}`);
  return (await response.json()).id;
}
