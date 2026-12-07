import { jsonResponse } from '../infrastructure/cors.js';

export async function getGameCoordinatorStatus(usage) {
  const startTime = Date.now();
  usage.steam++;
  try {
    const response = await fetch('https://api.steampowered.com/IGCVersion_570/GetServerVersion/v1/', {
      signal: AbortSignal.timeout(6000),
      cf: { cacheTtl: 30 }
    });
    const data = response.ok ? await response.json().catch(() => null) : null;
    const result = data && data.result;
    return jsonResponse({
      gc: result ? result.success === true : null,
      version: result && result.active_version || null,
      ms: Date.now() - startTime,
      http: response.status,
      at: Date.now()
    });
  } catch (error) {
    return jsonResponse({
      gc: null,
      version: null,
      ms: Date.now() - startTime,
      error: error.name === 'TimeoutError' ? 'A Valve não respondeu em 6 s' : error.message,
      at: Date.now()
    });
  }
}