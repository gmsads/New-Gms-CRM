// The server answers 403 { code: 'PASSWORD_CHANGE_REQUIRED' } while a user still has a
// temporary password (set by HR or an admin). Any API helper that sees it calls
// flagPasswordChange(); AuthContext listens and shows the "set your password" screen.
export const PASSWORD_CHANGE_EVENT = 'gms:password-change-required';

export const flagPasswordChange = (data) => {
  if (data?.code !== 'PASSWORD_CHANGE_REQUIRED') return false;
  window.dispatchEvent(new Event(PASSWORD_CHANGE_EVENT));
  return true;
};
