export const saveAuthSession = (data) => {
  if (
    !data ||
    typeof data.token !== 'string' ||
    !data.token ||
    !data.user ||
    typeof data.user !== 'object' ||
    Array.isArray(data.user)
  ) {
    throw new Error('The authentication API did not return a token and user profile. Check that the backend auth controller is implemented.');
  }

  const user = { ...data.user };
  delete user.password;
  if (user.role === 'member') user.role = 'customer';

  localStorage.setItem('susu_token', data.token);
  localStorage.setItem('susu_user', JSON.stringify(user));
  return user;
};

export const dashboardPathFor = (user) => {
  const role = typeof user.role === 'string' ? user.role.toLowerCase() : '';
  switch (role) {
    case 'admin':
      return '/admin/dashboard';
    case 'collector':
      return '/collector/dashboard';
    case 'customer':
    case 'member':
      return '/customer/dashboard';
    default:
      return '/dashboard';
  }
};
