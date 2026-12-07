import { Platform } from 'react-native';

import { VOICE_MAX_BYTES } from '@/lib/api/types';

/** The server accepts these audio types. Phone recordings are .m4a, sent as audio/mp4. */
function mimeFor(uri: string): { mime: string; extension: string } {
  const extension = /\.([a-z0-9]{2,5})(?:[?#].*)?$/i.exec(uri)?.[1]?.toLowerCase() ?? 'm4a';
  switch (extension) {
    case 'wav':
      return { mime: 'audio/wav', extension };
    case 'aac':
      return { mime: 'audio/aac', extension };
    case 'mp3':
      return { mime: 'audio/mpeg', extension };
    case 'ogg':
      return { mime: 'audio/ogg', extension };
    case 'webm':
      return { mime: 'audio/webm', extension };
    default:
      return { mime: 'audio/mp4', extension: 'm4a' };
  }
}

export interface VoiceFormInput {
  uri?: string;
  title?: string;
  durationMs?: number;
  scheduleId?: string;
}

/** Builds the multipart form for POST /patients/:id/voice and PATCH /voice/:id. */
export async function buildVoiceForm(input: VoiceFormInput): Promise<FormData> {
  const form = new FormData();
  if (input.title !== undefined) form.append('title', input.title.trim());
  if (input.durationMs !== undefined) form.append('durationSec', (input.durationMs / 1000).toFixed(2));
  if (input.scheduleId) form.append('scheduleId', input.scheduleId);

  if (input.uri) {
    if (Platform.OS === 'web') {
      const blob = await (await fetch(input.uri)).blob();
      if (blob.size > VOICE_MAX_BYTES) throw new Error('This recording is too large. Please keep it under 30 seconds.');
      const type = blob.type.split(';')[0] || 'audio/webm';
      form.append('file', new Blob([blob], { type }), `voice.${type.split('/')[1] ?? 'webm'}`);
    } else {
      const { mime, extension } = mimeFor(input.uri);
      // React Native sends this file object as a real file part, read from the phone's storage.
      form.append('file', { uri: input.uri, name: `voice.${extension}`, type: mime } as unknown as Blob);
    }
  }
  return form;
}
