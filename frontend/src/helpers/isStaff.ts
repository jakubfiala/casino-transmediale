// Admins and active moderators. The server checks again.
export const isStaff = (usertype?: string | null, moderatorStatus?: string | null) =>
  usertype === 'ADMIN' || (usertype === 'MODERATOR' && moderatorStatus === 'active');
