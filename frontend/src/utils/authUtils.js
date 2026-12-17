const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeAppPath(pathname) {
  if (!pathname || typeof pathname !== 'string') {
    return '/';
  }
  const clean = pathname.replace(/\/+$/, '') || '/';
  if (['/login', '/register', '/history', '/'].includes(clean)) {
    return clean;
  }
  return '/';
}

export function validateLoginInputs({ username, password }) {
  const errors = {};
  if (!username || !username.trim()) {
    errors.username = 'Username is required.';
  }
  if (!password) {
    errors.password = 'Password is required.';
  }
  return Object.keys(errors).length > 0 ? errors : null;
}

export function validateRegisterInputs({ username, email, password, confirmPassword }) {
  const errors = {};
  const cleanUsername = (username || '').trim();
  const cleanEmail = (email || '').trim();

  if (!cleanUsername) {
    errors.username = 'Username is required.';
  } else if (cleanUsername.length < 3) {
    errors.username = 'Username must be at least 3 characters.';
  }

  if (!cleanEmail) {
    errors.email = 'Email address is required.';
  } else if (!EMAIL_REGEX.test(cleanEmail)) {
    errors.email = 'Enter a valid email address.';
  }

  if (!password) {
    errors.password = 'Password is required.';
  } else if (password.length < 8) {
    errors.password = 'Password must be at least 8 characters.';
  }

  if (!confirmPassword) {
    errors.confirm_password = 'Please confirm your password.';
  } else if (password !== confirmPassword) {
    errors.confirm_password = 'Passwords do not match.';
  }

  return Object.keys(errors).length > 0 ? errors : null;
}

export function extractFieldErrors(apiError) {
  const details = apiError?.payload?.details;
  if (!details || typeof details !== 'object') {
    return {};
  }
  const out = {};
  for (const [key, val] of Object.entries(details)) {
    if (Array.isArray(val) && val.length > 0) {
      out[key] = String(val[0]);
    } else if (typeof val === 'string' && val) {
      out[key] = val;
    }
  }
  return out;
}
