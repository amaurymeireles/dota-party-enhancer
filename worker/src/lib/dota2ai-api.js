const DOTA2AI_BASE_URL = 'https://dota2.ai/api/agent/';

export async function fetchFromDota2Ai(usage, path, requestInit) {
  let response;
  usage.d2ai++;
  try {
    response = await fetch(DOTA2AI_BASE_URL + path, {
      ...requestInit,
      headers: {
        accept: 'application/json',
        ...(requestInit && requestInit.body ? { 'content-type': 'application/json' } : {})
      }
    });
  } catch (e) {
    return { status: 502, body: { error: 'O dota2.ai não respondeu.' } };
  }
  const body = await response.json().catch(() => null);
  const retryAfter = response.headers.get('retry-after');
  if (response.status === 429) usage.d2lim++;
  if (response.status === 429) {
    return { status: 429, body: { error: 'Limite de análises do dota2.ai atingido.', retry_after: retryAfter ? Number(retryAfter) || null : null } };
  }
  if (!body) {
    return { status: 502, body: { error: `O dota2.ai respondeu ${response.status} sem dados.` } };
  }
  return { status: response.status, body };
}