import type {
  ChangePasswordInput,
  CreateUserInput,
  Envelope,
  Paginated,
  UpdateMeInput,
  UpdateUserInput,
  User,
  UserDetails,
  UsersQuery,
} from '../types/api';
import { apiRequest, toQueryString } from './http';

export async function getMe(): Promise<User> {
  const response = await apiRequest<Envelope<User>>('/users/me');
  return response.data;
}

export async function updateMe(input: UpdateMeInput): Promise<User> {
  const response = await apiRequest<Envelope<User>>('/users/me', {
    method: 'PATCH',
    body: input,
  });
  return response.data;
}

export async function changePassword(input: ChangePasswordInput): Promise<void> {
  await apiRequest<void>('/users/me/password', {
    method: 'POST',
    body: input,
  });
}

export function listUsers(params: UsersQuery = {}): Promise<Paginated<User>> {
  return apiRequest<Paginated<User>>(`/users${toQueryString({ ...params })}`);
}

export async function createUser(input: CreateUserInput): Promise<User> {
  const response = await apiRequest<Envelope<User>>('/users', {
    method: 'POST',
    body: input,
  });
  return response.data;
}

export async function getUserDetails(id: string): Promise<UserDetails> {
  const response = await apiRequest<Envelope<UserDetails>>(`/users/${encodeURIComponent(id)}`);
  return response.data;
}

export async function updateUser(id: string, input: UpdateUserInput): Promise<User> {
  const response = await apiRequest<Envelope<User>>(`/users/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: input,
  });
  return response.data;
}
