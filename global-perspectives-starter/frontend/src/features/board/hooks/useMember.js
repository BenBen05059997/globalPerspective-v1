import { useAuth } from '@/shared/contexts/AuthContext';
import { devMember } from '@/features/board/lib/boardApi.js';

export function useMember() {
  const { user, loading } = useAuth();
  if (devMember()) return { signedIn: true, loading: false };
  return { signedIn: !!user && !user.isAnonymous, loading };
}
