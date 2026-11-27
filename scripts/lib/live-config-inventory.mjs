// Report names and presence only. Never return credentials, hostnames or signed URLs.
export function settingState(value) {
  if (typeof value !== 'string' || !value.trim()) return 'MISSING';
  if (
    /change[-_ ]?me|change-this|your[-_ ]|placeholder|replace[-_ ]|example\.(com|org|net|test)|^<.*>$|^test[-_]|^dummy/i.test(
      value
    )
  )
    return 'PLACEHOLDER';
  return 'PRESENT_UNVERIFIED';
}

export function configInventory(env) {
  const groups = {
    'HTTPS deployment': ['PUBLIC_ORIGIN', 'PUBLIC_HOSTNAME', 'TLS_CONTACT_EMAIL'],
    'Database and Redis': ['DB_PASSWORD', 'REDIS_PASSWORD'],
    'Session and encryption': [
      'JWT_SECRET',
      'JWT_REFRESH_SECRET',
      'ENCRYPTION_MASTER_KEY',
      'ENCRYPTION_SALT',
      'ENCRYPTION_KEY',
    ],
    'Recovery email': ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS', 'EMAIL_FROM'],
    'Private media storage': ['S3_ENDPOINT', 'S3_BUCKET', 'S3_ACCESS_KEY', 'S3_SECRET_KEY'],
    'Offsite backups': [
      'BACKUP_S3_ENDPOINT',
      'BACKUP_S3_BUCKET',
      'BACKUP_S3_ACCESS_KEY',
      'BACKUP_S3_SECRET_KEY',
    ],
    'SMS delivery': ['SMS_API_KEY', 'SMS_USERNAME'],
    'WhatsApp Meta configuration': ['META_WHATSAPP_ACCESS_TOKEN', 'META_WHATSAPP_PHONE_NUMBER_ID', 'META_WHATSAPP_API_VERSION', 'META_WHATSAPP_VERIFY_TOKEN'],
    'WhatsApp Gupshup configuration': ['GUPSHUP_API_KEY', 'GUPSHUP_APP_NAME', 'GUPSHUP_SOURCE_NUMBER'],
    'WhatsApp Twilio configuration': ['TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'TWILIO_WHATSAPP_NUMBER'],
    'TURN relay': ['WEBRTC_TURN_URLS', 'WEBRTC_TURN_SECRET'],
    'Background Web Push': ['WEB_PUSH_PUBLIC_KEY', 'WEB_PUSH_PRIVATE_KEY', 'WEB_PUSH_SUBJECT'],
    'CCTV gateway': ['CCTV_GATEWAY_URL', 'CCTV_GATEWAY_KEY', 'CCTV_PLAYBACK_ORIGINS'],
  };
  return Object.entries(groups).map(([service, keys]) => {
    const settings = keys.map((key) => ({ key, state: settingState(env[key]) }));
    return {
      service,
      status: settings.every((s) => s.state === 'PRESENT_UNVERIFIED')
        ? 'PRESENT_UNVERIFIED'
        : 'INCOMPLETE',
      settings,
    };
  });
}
