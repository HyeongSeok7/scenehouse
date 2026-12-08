import type { Metadata } from 'next';
import { StudioWorkspace } from './workspace';

export const metadata: Metadata = {
  title: '공연장 운영 | 씬하우스',
  description: '씬하우스 공연, 회차, 예약 및 현장 입장 관리',
  robots: { index: false, follow: false },
};

export default function StudioPage() {
  return <StudioWorkspace />;
}
