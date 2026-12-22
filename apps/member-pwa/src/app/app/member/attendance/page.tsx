'use client';

import React from 'react';
import { AppShell } from '../../../../components/AppShell';
import { MemberAttendanceView } from '../../../../components/MemberAttendanceView';

export default function MemberAttendancePage() {
  return (
    <AppShell workspace="member" title="QR Attendance">
      <MemberAttendanceView />
    </AppShell>
  );
}
