import { BadRequestException } from '@nestjs/common';

export function validatePasswordStrength(password: string): void {
  if (!password || password.length < 6) {
    throw new BadRequestException('Password must be at least 6 characters long');
  }
  if (password.length > 128) {
    throw new BadRequestException('Password must be at most 128 characters long');
  }
  if (!/[A-Z]/.test(password)) {
    throw new BadRequestException('Password must contain at least one uppercase letter');
  }
  if (!/[a-z]/.test(password)) {
    throw new BadRequestException('Password must contain at least one lowercase letter');
  }
  if (!/[0-9]/.test(password)) {
    throw new BadRequestException('Password must contain at least one number');
  }
  if (!/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(password)) {
    throw new BadRequestException('Password must contain at least one special character');
  }
  const commonPasswords = [
    'password123', 'admin123456', 'welcome12345', 'qwerty123456',
    '123456789012', 'password1234', 'admin1234567',
  ];
  if (commonPasswords.some(weak => password.toLowerCase().includes(weak))) {
    throw new BadRequestException('Password is too common. Please choose a stronger password.');
  }
}
