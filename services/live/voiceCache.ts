import { Directory, File, Paths } from 'expo-file-system';

import { ApiError, apiUrl, rawFetch } from '@/lib/api/client';
import type { ApiVoice } from '@/lib/api/types';

const FOLDER = 'yakap-voice';

const EXTENSIONS: Record<string, string> = {
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/mp4': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/aac': 'aac',
  'audio/mpeg': 'mp3',
  'audio/ogg': 'ogg',
  'audio/webm': 'webm',
};

function cacheFolder(): Directory {
  const folder = new Directory(Paths.cache, FOLDER);
  if (!folder.exists) folder.create({ intermediates: true, idempotent: true });
  return folder;
}

function cacheFile(voice: ApiVoice): File {
  const version = Date.parse(voice.updatedAt) || 0;
  const extension = EXTENSIONS[voice.mimeType.split(';')[0].trim().toLowerCase()] ?? 'audio';
  return new File(cacheFolder(), `${voice.id}-${version}.${extension}`);
}

/**
 * Returns a local file for a server recording. Audio players on the phone do not send the
 * session cookie, so the file is downloaded with the app's signed-in fetch and played locally.
 */
export async function playableVoiceUri(voice: ApiVoice): Promise<string> {
  const file = cacheFile(voice);
  if (file.exists && (file.size ?? 0) > 0) return file.uri;

  const response = await rawFetch(apiUrl(voice.audioUrl), { method: 'GET' });
  if (!response.ok) {
    throw new ApiError(
      response.status,
      'AUDIO_UNAVAILABLE',
      response.status === 401 ? 'Please sign in again to play this message.' : 'This recording could not be loaded.',
    );
  }
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.byteLength === 0) throw new ApiError(0, 'AUDIO_EMPTY', 'This recording is empty.');
  file.create({ overwrite: true });
  file.write(bytes);
  return file.uri;
}

/** Clears downloaded recordings, for example after signing out. */
export function clearVoiceCache() {
  try {
    const folder = new Directory(Paths.cache, FOLDER);
    if (folder.exists) folder.delete();
  } catch {
    // Nothing cached.
  }
}
