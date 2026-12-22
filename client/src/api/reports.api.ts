import type { Envelope, ReportSummary } from '../types/api';
import { apiRequest } from './http';

export async function getSummary(): Promise<ReportSummary> {
  const response = await apiRequest<Envelope<ReportSummary>>('/reports/summary');
  return response.data;
}
