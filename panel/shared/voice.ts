export type VoiceStatus = { installed: boolean; voices: { id: string; label: string; license: string; installed: boolean }[] };
export type VoiceSession = { name: string; created: number };
export type VoicePart = { voice: string; session?: VoiceSession; turn?: string; part: number };

export const EDGE_VOICES = [
  { id: 'es-ES-ElviraNeural', label: 'Elvira' },
  { id: 'es-ES-AlvaroNeural', label: 'Álvaro' },
  { id: 'es-ES-XimenaNeural', label: 'Ximena' },
] as const;

export function edgeServerVoice(uri: string) {
  return EDGE_VOICES.find(v => uri === 'server:' + v.id);
}
