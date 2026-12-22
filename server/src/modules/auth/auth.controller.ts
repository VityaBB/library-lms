import type { Request, Response } from 'express';
import { getValidated } from '../../middleware/validate.js';
import { clearRefreshCookie, getRefreshToken, setRefreshCookie } from '../../shared/cookies.js';
import type { LoginInput, RegisterInput } from './auth.schemas.js';
import { loginUser, logoutSession, refreshSession, registerUser } from './auth.service.js';

export async function register(req: Request, res: Response): Promise<void> {
  const body = getValidated<RegisterInput>(req, 'body');
  const user = await registerUser(body);
  res.status(201).json({ data: user });
}

export async function login(req: Request, res: Response): Promise<void> {
  const body = getValidated<LoginInput>(req, 'body');
  const result = await loginUser(body);
  setRefreshCookie(res, req, result.refreshToken);
  res.status(200).json({
    data: { accessToken: result.accessToken, user: result.user },
  });
}

export async function refresh(req: Request, res: Response): Promise<void> {
  const currentToken = getRefreshToken(req);
  const result = await refreshSession(currentToken);
  setRefreshCookie(res, req, result.refreshToken);
  res.status(200).json({ data: { accessToken: result.accessToken } });
}

export async function logout(req: Request, res: Response): Promise<void> {
  await logoutSession(getRefreshToken(req));
  clearRefreshCookie(res, req);
  res.status(204).send();
}
