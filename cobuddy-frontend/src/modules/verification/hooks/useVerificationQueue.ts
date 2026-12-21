import { useQuery } from '@tanstack/react-query';
import { verificationApi } from '../api';
import type { VerificationFilter } from '../types';

export const useVerificationQueue = ({
  status,
  applicantType,
  page = 1,
  pageSize = 20,
  enabled = true,
}: {
  applicantType?: string;
  status?: VerificationFilter;
  page?: number;
  pageSize?: number;
  enabled?: boolean;
} = {}) => {
  const query = useQuery({
    queryKey: ['verification-cases', status, page, pageSize, applicantType],
    queryFn: () => verificationApi.getCases(status, page, pageSize, applicantType),
    enabled,
  });

  return {
    ...query,
    cases: query.data?.data ?? [],
    meta: query.data?.meta,
  };
};
