import type { ApiVoice } from '@/lib/api/types';
import { voicePlayback } from '@/services/audio/voicePlayback';
import { playableVoiceUri } from '@/services/live/voiceCache';

/** Plays or pauses a recording stored on the Yakap server, downloading it the first time. */
export function toggleLiveVoice(voice: ApiVoice) {
  return voicePlayback.toggleRemote(voice.id, Math.round((voice.durationSec ?? 0) * 1000), () => playableVoiceUri(voice));
}
