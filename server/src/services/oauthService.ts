import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

export interface SessionPayload {
  userId: string;
  email: string;
}

export function signSessionToken(payload: SessionPayload): string {
  return jwt.sign(payload, env.jwtSecret, { expiresIn: '7d' });
}

export function verifySessionToken(token: string): SessionPayload | null {
  try {
    return jwt.verify(token, env.jwtSecret) as SessionPayload;
  } catch {
    return null;
  }
}

export function buildGoogleAuthUrl(): string {
  const params = new URLSearchParams({
    client_id: env.googleClientId,
    redirect_uri: env.googleRedirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    access_type: 'offline',
    prompt: 'consent',
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

export async function exchangeGoogleCode(code: string): Promise<{
  googleId: string;
  email: string;
  name: string;
  avatarUrl: string | null;
}> {
  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: env.googleClientId,
      client_secret: env.googleClientSecret,
      redirect_uri: env.googleRedirectUri,
      grant_type: 'authorization_code',
    }),
  });

  if (!tokenRes.ok) {
    throw new Error(`Google token exchange failed: ${await tokenRes.text()}`);
  }

  const tokenData = (await tokenRes.json()) as { access_token: string };
  const profileRes = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
    headers: { Authorization: `Bearer ${tokenData.access_token}` },
  });

  if (!profileRes.ok) {
    throw new Error('Failed to fetch Google user profile');
  }

  const profile = (await profileRes.json()) as {
    id: string;
    email: string;
    name: string;
    picture?: string;
  };

  return {
    googleId: profile.id,
    email: profile.email,
    name: profile.name || profile.email.split('@')[0],
    avatarUrl: profile.picture || null,
  };
}

export function buildSlackAuthUrl(userId: string): string {
  const state = jwt.sign({ userId }, env.jwtSecret, { expiresIn: '10m' });
  const params = new URLSearchParams({
    client_id: env.slackClientId,
    scope: 'chat:write,channels:read,groups:read',
    redirect_uri: env.slackRedirectUri,
    state,
  });
  return `https://slack.com/oauth/v2/authorize?${params.toString()}`;
}

export async function exchangeSlackCode(code: string): Promise<{
  accessToken: string;
  channelId: string;
  teamName: string;
}> {
  const res = await fetch('https://slack.com/api/oauth.v2.access', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: env.slackClientId,
      client_secret: env.slackClientSecret,
      redirect_uri: env.slackRedirectUri,
    }),
  });

  const data = (await res.json()) as {
    ok: boolean;
    error?: string;
    access_token?: string;
    team?: { name: string };
    incoming_webhook?: { channel_id: string };
  };

  if (!data.ok || !data.access_token) {
    throw new Error(`Slack OAuth failed: ${data.error || 'unknown error'}`);
  }

  let channelId = data.incoming_webhook?.channel_id || '';
  if (!channelId) {
    const chRes = await fetch('https://slack.com/api/conversations.list?types=public_channel&limit=20', {
      headers: { Authorization: `Bearer ${data.access_token}` },
    });
    const chData = (await chRes.json()) as {
      ok: boolean;
      channels?: Array<{ id: string; name: string }>;
    };
    const general = chData.channels?.find((c) => c.name === 'general') || chData.channels?.[0];
    channelId = general?.id || '';
  }

  if (!channelId) {
    throw new Error('No accessible Slack channel found for bot');
  }

  return {
    accessToken: data.access_token,
    channelId,
    teamName: data.team?.name || 'Slack Workspace',
  };
}