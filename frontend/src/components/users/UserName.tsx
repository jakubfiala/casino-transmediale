import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Avatar } from '../ui/Market';
import { publicNameQuery } from '../../api/publicNames';

// Shows a user's display name for a username. The username itself is never shown, even while
// loading, because it is the user's login name.
export const usePublicName = (username: string | null | undefined) => useQuery(publicNameQuery(username));

const UserName = ({ username, fallback = 'Unknown player' }: { username?: string | null; fallback?: string }) => {
  const { data, isPending } = usePublicName(username);
  if (!username) return <>{fallback}</>;
  if (isPending) return <span className='text-fg-muted' aria-label='Loading name'>…</span>;
  return <span className='username'>{data?.displayName || fallback}</span>;
};

export default UserName;

// A user's emoji avatar, labelled with their display name.
export const UserAvatar = ({ username, size = 24, className = '' }: { username?: string | null; size?: number; className?: string }) => {
  const { data } = usePublicName(username);
  return <Avatar emoji={data?.personalEmoji} name={data?.displayName} size={size} className={className} />;
};
