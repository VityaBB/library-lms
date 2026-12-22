import type { AuthData, Envelope, LoginInput, RegisterInput, User } from '../types/api';
import { apiRequest } from './http';

export async function login(input: LoginInput): Promise<AuthData> {
  const response = await apiRequest<Envelope<AuthData>>('/auth/login', {
    method: 'POST',
    body: input,
    skipAuthRefresh: true,
  });
  return response.data;
}

export async function register(input: RegisterInput): Promise<User> {
  const response = await apiRequest<Envelope<User>>('/auth/register', {
    method: 'POST',
    body: input,
    skipAuthRefresh: true,
  });
  return response.data;
}

export async function logout(): Promise<void> {
  await apiRequest<void>('/auth/logout', {
    method: 'POST',
    skipAuthRefresh: true,
  });
}
