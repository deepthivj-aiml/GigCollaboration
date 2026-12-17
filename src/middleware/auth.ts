import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';
import { getOrCreateProfileFromAuth } from '../db/profiles.ts';
import type { OwnProfile } from '../lib/profile-validation.ts';

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  profile?: OwnProfile;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: Missing token' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Unauthorized: Empty token' });
    return;
  }

  try {
    req.user = await adminAuth.verifyIdToken(token);
    next();
    return;
  } catch (error) {
    console.error('Error verifying Firebase ID token:', error);
    res.status(401).json({ error: 'Unauthorized: Invalid token' });
    return;
  }
};

export const requireActiveProfile = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ error: 'Unauthorized: Missing user session' });
    return;
  }

  try {
    const profile = await getOrCreateProfileFromAuth({
      uid: req.user.uid,
      email: req.user.email ?? '',
      name: typeof req.user.name === 'string' ? req.user.name : undefined,
      picture: typeof req.user.picture === 'string' ? req.user.picture : undefined,
    });

    if (profile.isSuspended) {
      res.status(403).json({ error: 'Account is currently suspended.' });
      return;
    }

    req.profile = profile;
    next();
  } catch (error) {
    console.error('Failed to resolve active profile:', error);
    res.status(500).json({ error: 'Could not verify your account status.' });
  }
};

export const requireAdmin = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  if (!req.profile) {
    res.status(401).json({ error: 'Unauthorized: Missing profile' });
    return;
  }
  if (req.profile.role !== 'admin') {
    res.status(403).json({ error: 'Forbidden: Moderator access required.' });
    return;
  }
  next();
};

export const optionalAuth = async (
  req: AuthRequest,
  _res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    next();
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    next();
    return;
  }

  try {
    req.user = await adminAuth.verifyIdToken(token);
    req.profile = await getOrCreateProfileFromAuth({
      uid: req.user.uid,
      email: req.user.email ?? '',
      name: typeof req.user.name === 'string' ? req.user.name : undefined,
      picture: typeof req.user.picture === 'string' ? req.user.picture : undefined,
    });
  } catch {
    // Ignore invalid optional token on public browse endpoints
  }
  next();
};
