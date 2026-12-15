import axios from 'axios';
import type {
  DispatchRecord,
  ScheduleBatchPayload,
  ScheduleBatchResponse,
  SenderIdentity,
  UserProfile,
} from '../types/dispatch';

const API_BASE = import.meta.env.VITE_API_URL
  ? `${import.meta.env.VITE_API_URL.replace(/\/$/, '')}/api`
  : '/api';

export const GOOGLE_AUTH_URL = `${API_BASE}/auth/google`;

export const api = axios.create({
  baseURL: API_BASE,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

export async function getMe(): Promise<UserProfile | null> {
  try {
    const { data } = await api.get<UserProfile>('/auth/me');
    return data;
  } catch {
    return null;
  }
}

export async function logoutUser(): Promise<void> {
  await api.post('/auth/logout');
}

export async function getSlackAuthUrl(): Promise<string> {
  const { data } = await api.get<{ url: string }>('/auth/slack');
  return data.url;
}

export async function disconnectSlack(): Promise<void> {
  await api.post('/auth/slack/disconnect');
}

export async function listSenders(): Promise<SenderIdentity[]> {
  const { data } = await api.get<SenderIdentity[]>('/senders');
  return data;
}

export async function provisionEtherealSender(label?: string): Promise<SenderIdentity> {
  const { data } = await api.post<SenderIdentity>('/senders/ethereal', { label });
  return data;
}

export async function createCustomSender(payload: {
  label: string;
  smtpHost: string;
  smtpPort: number;
  smtpUser: string;
  smtpPass: string;
  hourlyLimit: number;
  minDelayMs: number;
}): Promise<SenderIdentity> {
  const { data } = await api.post<SenderIdentity>('/senders', payload);
  return data;
}

export async function listDispatches(tab: 'scheduled' | 'sent'): Promise<DispatchRecord[]> {
  const { data } = await api.get<DispatchRecord[]>('/dispatches', { params: { tab } });
  return data;
}

export async function searchDispatches(q: string, status: string): Promise<DispatchRecord[]> {
  const { data } = await api.get<DispatchRecord[]>('/dispatches/search', {
    params: { q, status },
  });
  return data;
}

export async function scheduleBatchDispatch(
  payload: ScheduleBatchPayload
): Promise<ScheduleBatchResponse> {
  const { data } = await api.post<ScheduleBatchResponse>('/dispatches/schedule', payload);
  return data;
}