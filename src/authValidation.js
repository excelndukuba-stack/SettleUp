export function getSignUpValidationError({ name, password, confirmPassword }) {
  if (password !== confirmPassword) return 'Those passwords do not match.';
  if (password.length < 8) return 'Use a password with at least 8 characters.';
  if (!name.trim()) return 'Enter your name.';
  return '';
}
