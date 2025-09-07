import { Suspense } from 'react';
import CurrentStatusClient from '../../components/CurrentStatusClient';

export default function CurrentStatusPage() {
  return (
    <div style={{ paddingLeft: '20px' }}>
      <Suspense fallback={<div>Loading current status...</div>}>
        <CurrentStatusClient />
      </Suspense>
    </div>
  );
}
