import { ApiError, apiUrl, rawFetch } from '@/lib/api/client';
import type { ApiVoice } from '@/lib/api/types';

/** Browser preview only. The phone app uses voiceCache.ts. */
const urls = new Map<string, string>();

export async function playableVoiceUri(voice: ApiVoice): Promise<string> {
  const key = `${voice.id}-${voice.updatedAt}`;
  const cached = urls.get(key);
  if (cached) return cached;
  const response = await rawFetch(apiUrl(voice.audioUrl), { method: 'GET' });
  if (!response.ok) throw new ApiError(response.status, 'AUDIO_UNAVAILABLE', 'This recording could not be loaded.');
  const url = URL.createObjectURL(await response.blob());
  urls.set(key, url);
  return url;
}

export function clearVoiceCache() {
  urls.forEach((url) => URL.revokeObjectURL(url));
  urls.clear();
}
