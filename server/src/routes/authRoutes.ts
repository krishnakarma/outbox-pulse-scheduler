import { Router } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import {
  clearSlackConnection,
  getUserById,
  saveSlackConnection,
  upsertGoogleUser,
} from '../db/queries.js';
import { AuthenticatedRequest, requireAuth } from '../middleware/authGuard.js';
import {
  buildGoogleAuthUrl,
  buildSlackAuthUrl,
  exchangeGoogleCode,
  exchangeSlackCode,
  signSessionToken,
} from '../services/oauthService.js';

export const authRouter = Router();
const isProd = env.clientUrl.startsWith('https://');

authRouter.get('/google', (_req, res) => {
  res.redirect(buildGoogleAuthUrl());
});

authRouter.get('/google/callback', async (req, res) => {
  const code = String(req.query.code || '');
  if (!code) {
    res.status(400).send('Missing authorization code');
    return;
  }

  try {
    const profile = await exchangeGoogleCode(code);
    const user = await upsertGoogleUser(profile);
    const sessionJwt = signSessionToken({ userId: user.id, email: user.email });

    res.cookie('outbox_session', sessionJwt, {
      httpOnly: true,
      sameSite: isProd ? 'none' : 'lax',
      secure: isProd,
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    res.redirect(`${env.clientUrl}/`);
  } catch (err) {
    console.error('[Auth] Google callback error:', (err as Error).message);
    res.redirect(`${env.clientUrl}/?auth_error=google_failed`);
  }
});

authRouter.get('/me', requireAuth, async (req: AuthenticatedRequest, res) => {
  const user = await getUserById(req.user!.userId);
  if (!user) {
    res.status(404).json({ error: 'User not found' });
    return;
  }

  res.json({
    id: user.id,
    email: user.email,
    name: user.name,
    avatarUrl: user.avatar_url,
    slackConnected: Boolean(user.slack_access_token && user.slack_channel_id),
    slackTeamName: user.slack_team_name,
  });
});

authRouter.post('/logout', (_req, res) => {
  res.clearCookie('outbox_session', {
      httpOnly: true,
      sameSite: isProd ? 'none' : 'lax',
      secure: isProd,
  }); 
  res.json({ ok: true });
});

authRouter.get('/slack', requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({ url: buildSlackAuthUrl(req.user!.userId) });
});

authRouter.get('/slack/callback', async (req, res) => {
  const code = String(req.query.code || '');
  const state = String(req.query.state || '');

  if (!code || !state) {
    res.redirect(`${env.clientUrl}/?slack_error=missing_params`);
    return;
  }

  try {
    const decoded = jwt.verify(state, env.jwtSecret) as { userId: string };
    const slackInfo = await exchangeSlackCode(code);
    await saveSlackConnection(
      decoded.userId,
      slackInfo.accessToken,
      slackInfo.channelId,
      slackInfo.teamName
    );
    res.redirect(`${env.clientUrl}/?slack=connected`);
  } catch (err) {
    console.error('[Auth] Slack callback error:', (err as Error).message);
    res.redirect(`${env.clientUrl}/?slack_error=oauth_failed`);
  }
});

authRouter.post('/slack/disconnect', requireAuth, async (req: AuthenticatedRequest, res) => {
  await clearSlackConnection(req.user!.userId);
  res.json({ ok: true });
});