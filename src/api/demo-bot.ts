import { api } from './client';

export interface DemoBotStatus {
  enabled: boolean;
  delaySeconds: number;
  botUserId?: string | null;
  botName: string;
  botPhone: string;
}

export const getDemoBotStatus = () => api<DemoBotStatus>('/demo-bot/status');

export const toggleDemoBot = (enabled?: boolean, delaySeconds?: number) =>
  api<DemoBotStatus>('/demo-bot/toggle', {
    method: 'POST',
    body: enabled !== undefined || delaySeconds !== undefined ? { enabled, delaySeconds } : {},
  });
