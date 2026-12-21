import type { Metadata } from 'next';
import { SchoolHomepage } from '@/components/SchoolHomepage';

export const metadata: Metadata = {
  title: 'Krypton | Make room for a better school day',
  description: 'Bring your school day together. Manage admissions, attendance, fees, learning and family conversations in one welcoming place.',
};

export default function Page() {
  return <SchoolHomepage />;
}
